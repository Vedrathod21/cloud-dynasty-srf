/**
 * SRF-001 · Sneakernet Render Farm Mission Control & Distributed API Server
 * Cloud Dynasty Research Prototype
 */

import path from 'node:path';
import express, { Request, Response } from 'express';
import { NodeAgent } from './linux_node/agent.js';
import { JobState, WorkloadType } from './backend/job.js';
import { BundleStatus } from './networking/bundle.js';
import { executeJob, gpuCluster, resultImageStore } from './render_farm/worker.js';
import { contentHash } from './security/identity.js';
import {
  ContactWindow,
  SatelliteLinkEmulator,
  createLeoEmulator,
} from './satellite_gateway/linkEmulator.js';

const app = express();
app.use(express.json({ limit: '4mb' }));

// Direct API farm node (preserves backend/api.py contract)
const apiFarm = new NodeAgent(
  'ground-gpu-farm',
  {
    role: 'render_farm',
    label: 'Ground GPU Farm (API)',
    transport: '10GbE Fiber',
    location: 'Bengaluru Ground Station',
    battery_pct: 100,
    storage_mb: 2048000,
  },
  true
);

// 5-hop Hybrid Sneakernet + Space Bridge Topology
const ORDERED_PATH = [
  'remote-phone-01',
  'relay-phone-02',
  'sat-gateway-01',
  'leo-sat-bridge',
  'ground-gpu-farm',
];

interface MeshState {
  nodes: NodeAgent[];
  ticks: number;
  enforceSatelliteWindow: boolean;
  history: string[];
  activeHop: { from: string; to: string; bundle_id: string } | null;
}

function createMesh(): MeshState {
  const remotePhone = new NodeAgent('remote-phone-01', {
    role: 'edge_phone',
    label: 'Remote Village Phone',
    transport: 'BLE 5.3 + Wi-Fi Direct',
    location: 'Spiti Valley · 4,270 m (Offline)',
    battery_pct: 84,
    storage_mb: 32768,
  });

  const relayPhone = new NodeAgent('relay-phone-02', {
    role: 'relay_phone',
    label: 'Courier Relay Phone',
    transport: 'Wi-Fi Direct / MANET',
    location: 'Kaza Supply Route (Intermittent)',
    battery_pct: 71,
    storage_mb: 65536,
  });

  const satGateway = new NodeAgent('sat-gateway-01', {
    role: 'sat_gateway',
    label: 'Field Linux DTN Gateway',
    transport: 'Wi-Fi Mesh → Ka-Band Modem',
    location: 'Regional Relief Outpost',
    battery_pct: 96,
    storage_mb: 512000,
  });

  const leoSat = new NodeAgent('leo-sat-bridge', {
    role: 'leo_satellite',
    label: 'LEO Satellite Relay',
    transport: 'Ka/Ku Space Link (550 km)',
    location: 'Low Earth Orbit · Pass Window',
    battery_pct: 100,
    storage_mb: 1024000,
  });

  const gpuFarm = new NodeAgent(
    'ground-gpu-farm',
    {
      role: 'render_farm',
      label: 'Ground GPU Render Farm',
      transport: 'Ground Station 10GbE',
      location: 'Bengaluru Compute Cluster',
      battery_pct: 100,
      storage_mb: 8192000,
    },
    true
  );

  remotePhone.registerNeighbour(relayPhone);
  relayPhone.registerNeighbour(satGateway);
  satGateway.registerNeighbour(leoSat);
  leoSat.registerNeighbour(gpuFarm);

  return {
    nodes: [remotePhone, relayPhone, satGateway, leoSat, gpuFarm],
    ticks: 0,
    enforceSatelliteWindow: false,
    history: [
      'Mesh online: remote-phone-01 ↔ relay-phone-02 ↔ sat-gateway-01 ↔ leo-sat-bridge ↔ ground-gpu-farm',
    ],
    activeHop: null,
  };
}

let mesh = createMesh();
let satEmulator: SatelliteLinkEmulator = createLeoEmulator(false, 650.0, 0.02);
satEmulator.start();

function pushLog(msg: string) {
  const ts = new Date().toISOString().slice(11, 19);
  mesh.history.unshift(`${ts}  ${msg}`);
  if (mesh.history.length > 60) {
    mesh.history.length = 60;
  }
}

function meshSnapshot() {
  const [remotePhone, relayPhone, satGateway, leoSat, gpuFarm] = mesh.nodes;
  return {
    topology: ORDERED_PATH,
    ticks: mesh.ticks,
    enforce_satellite_window: mesh.enforceSatelliteWindow,
    satellite_link_up: satEmulator.isLinkUp(),
    history: mesh.history.slice(0, 40),
    nodes_list: mesh.nodes.map((n) => n.status()),
    // Backward-compatible keys for legacy clients
    nodes: {
      user: remotePhone.status(),
      relay: relayPhone.status(),
      gateway: satGateway.status(),
      satellite: leoSat.status(),
      farm: gpuFarm.status(),
    },
  };
}

function parseWorkload(raw: unknown): WorkloadType {
  if (raw === 'video_generation' || raw === 'blender_render') return raw;
  return 'image_generation';
}

function clampDim(val: unknown, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(160, Math.min(1024, Math.floor(n)));
}

function findJobEverywhere(jobId: string) {
  const candidates = [...mesh.nodes, apiFarm];
  let best = null;
  for (const agent of candidates) {
    const j = agent.jobs.get(jobId);
    if (j && (!best || j.updated_at >= best.updated_at)) {
      best = j;
    }
  }
  return best;
}

// --- Core Health & Job API (migrated backend/api.py + extended) ---

app.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', project: 'SRF-001', brand: 'Cloud Dynasty' });
});

app.get('/api/v1/jobs', (_req: Request, res: Response) => {
  const byId = new Map<string, ReturnType<typeof apiFarm.jobs.listJobs>[number]>();
  for (const agent of [...mesh.nodes, apiFarm]) {
    for (const j of agent.jobs.listJobs()) {
      const existing = byId.get(j.job_id);
      if (!existing || j.updated_at >= existing.updated_at) {
        byId.set(j.job_id, j);
      }
    }
  }
  const jobs = Array.from(byId.values())
    .sort((a, b) => b.created_at - a.created_at)
    .map((j) => j.toDict());
  res.json({ jobs, count: jobs.length });
});

app.post('/api/v1/jobs', (req: Request, res: Response) => {
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
  if (!prompt) {
    res.status(400).json({ detail: 'prompt is required' });
    return;
  }
  const jobType = parseWorkload(req.body?.job_type);
  const width = clampDim(req.body?.width, 640);
  const height = clampDim(req.body?.height, 480);
  const priority =
    typeof req.body?.priority === 'string' && req.body.priority.trim()
      ? req.body.priority.trim()
      : 'normal';
  const codec =
    typeof req.body?.codec === 'string' && req.body.codec.trim()
      ? req.body.codec.trim()
      : jobType === 'video_generation'
        ? 'av1-crf36'
        : 'zstd-png';

  const job = apiFarm.jobs.create({
    job_type: jobType,
    source_node: 'api-client',
    prompt,
    width,
    height,
    priority,
    codec,
  });
  job.transition(JobState.SCHEDULED, 9);
  const completed = executeJob(job);
  apiFarm.jobs.save(completed);
  res.json(completed.toDict());
});

app.get('/api/v1/jobs/:jobId', (req: Request, res: Response) => {
  const job = findJobEverywhere(String(req.params.jobId));
  if (!job) {
    res.status(404).json({ detail: 'Job not found' });
    return;
  }
  res.json(job.toDict());
});

app.get('/api/v1/jobs/:jobId/result', (req: Request, res: Response) => {
  const img = resultImageStore.get(String(req.params.jobId));
  if (!img) {
    res.status(404).json({ detail: 'Result image not found' });
    return;
  }
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('X-SRF-SHA256', contentHash(img));
  res.send(img);
});

app.get('/api/v1/farm/cluster', (_req: Request, res: Response) => {
  res.json({
    workers: gpuCluster,
    total_vram_gb: gpuCluster.reduce((acc, w) => acc + w.vram_gb, 0),
    total_completed: gpuCluster.reduce((acc, w) => acc + w.jobs_completed, 0),
  });
});

// --- 5-Hop DTN Mesh & Space Bridge Routes ---

app.get('/api/v1/mesh/status', (_req: Request, res: Response) => {
  res.json(meshSnapshot());
});

app.post('/api/v1/mesh/config', (req: Request, res: Response) => {
  if (typeof req.body?.enforce_satellite_window === 'boolean') {
    mesh.enforceSatelliteWindow = req.body.enforce_satellite_window;
    pushLog(
      `Satellite contact gating ${mesh.enforceSatelliteWindow ? 'ENABLED (bundles hold when LEO window closed)' : 'DISABLED (direct test mode)'}`
    );
  }
  res.json(meshSnapshot());
});

app.post('/api/v1/mesh/submit', (req: Request, res: Response) => {
  const prompt =
    typeof req.body?.prompt === 'string' && req.body.prompt.trim()
      ? req.body.prompt.trim()
      : 'A majestic golden eagle soaring above the Himalayas at sunrise, cinematic lighting, ultra detailed';
  const jobType = parseWorkload(req.body?.job_type);
  const width = clampDim(req.body?.width, 640);
  const height = clampDim(req.body?.height, 480);
  const priority = typeof req.body?.priority === 'string' ? req.body.priority : 'normal';
  const codec = typeof req.body?.codec === 'string' ? req.body.codec : 'zstd-png';
  const chunkSize = Math.max(256, Math.min(65536, Number(req.body?.chunk_size) || 512));

  const remotePhone = mesh.nodes[0];
  const { job, bundle } = remotePhone.submitJob({
    prompt,
    job_type: jobType,
    width,
    height,
    priority,
    codec,
    chunkSize,
  });
  pushLog(
    `[Submit] ${remotePhone.nodeId} packaged ${job.job_id} (${jobType}) → AES-256-GCM + Ed25519 (${bundle.chunks.length} chunks)`
  );
  res.json({
    job: job.toDict(),
    bundle: bundle.toSummary(),
    mesh: meshSnapshot(),
  });
});

function advanceOneHop(): number {
  let moved = 0;
  // Snapshot pending bundles before moving so each tick advances strictly 1 hop per bundle
  const forwarders = mesh.nodes.filter((n) => n.queue.listPending().length > 0);
  for (const node of forwarders) {
    moved += node.forwardPending({
      orderedPath: ORDERED_PATH,
      satEmulator,
      enforceSatelliteWindow: mesh.enforceSatelliteWindow,
      onLog: pushLog,
    });
  }
  mesh.ticks += 1;
  return moved;
}

app.post('/api/v1/mesh/tick', (_req: Request, res: Response) => {
  const moved = advanceOneHop();
  res.json({
    tick: mesh.ticks,
    moved,
    mesh: meshSnapshot(),
  });
});

app.post('/api/v1/mesh/run-e2e', (req: Request, res: Response) => {
  const prompt =
    typeof req.body?.prompt === 'string' && req.body.prompt.trim()
      ? req.body.prompt.trim()
      : 'A majestic golden eagle soaring above the Himalayas at sunrise, cinematic lighting, ultra detailed';
  const jobType = parseWorkload(req.body?.job_type);
  const width = clampDim(req.body?.width, 640);
  const height = clampDim(req.body?.height, 480);
  const priority = typeof req.body?.priority === 'string' ? req.body.priority : 'normal';
  const codec = typeof req.body?.codec === 'string' ? req.body.codec : 'zstd-png';
  const chunkSize = Math.max(256, Math.min(65536, Number(req.body?.chunk_size) || 512));

  const remotePhone = mesh.nodes[0];
  const { job, bundle } = remotePhone.submitJob({
    prompt,
    job_type: jobType,
    width,
    height,
    priority,
    codec,
    chunkSize,
  });
  pushLog(
    `[E2E Start] ${remotePhone.nodeId} submitted ${job.job_id} (${jobType}, bundle ${bundle.bundle_id.slice(0, 8)})`
  );

  const trace: string[] = [];
  for (let i = 0; i < 16; i++) {
    const moved = advanceOneHop();
    trace.push(`Tick ${mesh.ticks}: ${moved} hop action(s)`);
    const current = remotePhone.jobs.get(job.job_id);
    if (current && current.state === JobState.DELIVERED) {
      break;
    }
    if (moved === 0) {
      break;
    }
  }

  const finalJob = remotePhone.jobs.get(job.job_id);
  res.json({
    verified: Boolean(finalJob && finalJob.state === JobState.DELIVERED),
    job: finalJob ? finalJob.toDict() : job.toDict(),
    trace,
    mesh: meshSnapshot(),
  });
});

app.post('/api/v1/mesh/reset', (_req: Request, res: Response) => {
  mesh = createMesh();
  res.json(meshSnapshot());
});

// --- Security Verification, Fault Injection & Resumable Chunk Recovery ---

function locateBundle(bundleId: string) {
  const allAgents = [...mesh.nodes, apiFarm];
  // Prefer the furthest node holding a non-delivered copy
  let fallback = null;
  for (let i = allAgents.length - 1; i >= 0; i--) {
    const agent = allAgents[i];
    const b = agent.queue.get(bundleId);
    if (b) {
      if (b.status !== BundleStatus.DELIVERED) {
        return { agent, bundle: b };
      }
      if (!fallback) fallback = { agent, bundle: b };
    }
  }
  return fallback;
}

app.post('/api/v1/bundles/:bundleId/verify', (req: Request, res: Response) => {
  const found = locateBundle(String(req.params.bundleId));
  if (!found) {
    res.status(404).json({ detail: 'Bundle not found in node queues' });
    return;
  }
  const { agent, bundle } = found;
  const signer = [...mesh.nodes, apiFarm].find((a) => a.nodeId === bundle.source_node);
  const signatureValid = signer ? bundle.verify(signer.identity) : false;
  const damaged = bundle.damagedChunkIds();

  pushLog(
    `[Verify] bundle ${bundle.bundle_id.slice(0, 8)} on ${agent.nodeId}: Ed25519=${signatureValid ? 'VALID' : 'INVALID'}, chunks=${bundle.chunks.length - damaged.length}/${bundle.chunks.length}`
  );

  res.json({
    bundle_id: bundle.bundle_id,
    found_on_node: agent.nodeId,
    source_node: bundle.source_node,
    destination_node: bundle.destination_node,
    e2ee_algorithm: bundle.metadata.e2ee_algorithm ?? 'none',
    signature_valid: signatureValid,
    chunks_integrity_valid: damaged.length === 0,
    damaged_chunk_ids: damaged,
    is_complete: bundle.isComplete(),
    chunk_count: bundle.chunks.length,
    signer_fingerprint: signer?.identity.fingerprint ?? null,
    signer_public_key_b64: signer?.identity.public_key_b64 ?? null,
  });
});

app.post('/api/v1/bundles/:bundleId/fault', (req: Request, res: Response) => {
  const found = locateBundle(String(req.params.bundleId));
  if (!found) {
    res.status(404).json({ detail: 'Bundle not found' });
    return;
  }
  const { agent, bundle } = found;
  const mode = typeof req.body?.mode === 'string' ? req.body.mode : 'corrupt_chunk';
  const chunkIndex = Math.max(
    0,
    Math.min(bundle.chunks.length - 1, Number(req.body?.chunk_id) || 0)
  );

  if (mode === 'drop_chunk') {
    bundle.chunks[chunkIndex].missing = true;
    bundle.chunks[chunkIndex].payload = Buffer.alloc(0);
    bundle.status = BundleStatus.CORRUPTED;
    pushLog(
      `[Fault Injected] Dropped chunk #${chunkIndex} of bundle ${bundle.bundle_id.slice(0, 8)} on ${agent.nodeId}`
    );
  } else if (mode === 'tamper_signature') {
    bundle.signature = bundle.signature
      ? `X${bundle.signature.slice(1)}`
      : 'TAMPERED_SIGNATURE_INVALID';
    pushLog(
      `[Fault Injected] Tampered Ed25519 signature of bundle ${bundle.bundle_id.slice(0, 8)} on ${agent.nodeId}`
    );
  } else {
    // Flip a byte inside the target chunk to trigger SHA-256 mismatch
    const buf = Buffer.from(bundle.chunks[chunkIndex].payload);
    if (buf.length > 0) {
      buf[0] = buf[0] ^ 0xff;
    } else {
      bundle.chunks[chunkIndex].payload = Buffer.from([0xde, 0xad]);
    }
    bundle.chunks[chunkIndex].payload = buf;
    bundle.chunks[chunkIndex].corrupted = true;
    bundle.status = BundleStatus.CORRUPTED;
    pushLog(
      `[Fault Injected] Bit-flipped chunk #${chunkIndex} of bundle ${bundle.bundle_id.slice(0, 8)} on ${agent.nodeId}`
    );
  }

  agent.queue.put(bundle);
  res.json({
    bundle: bundle.toSummary(),
    mesh: meshSnapshot(),
  });
});

app.post('/api/v1/bundles/:bundleId/recover', (req: Request, res: Response) => {
  const found = locateBundle(String(req.params.bundleId));
  if (!found) {
    res.status(404).json({ detail: 'Bundle not found' });
    return;
  }
  const { agent, bundle } = found;
  const originNode = [...mesh.nodes, apiFarm].find((a) => a.originCache.has(bundle.bundle_id));
  const cleanOrigin = originNode?.originCache.get(bundle.bundle_id);
  if (!cleanOrigin) {
    res.status(404).json({ detail: 'Origin retransmission cache unavailable for this bundle' });
    return;
  }

  const damagedIds = bundle.damagedChunkIds();
  let bytesRetransmitted = 0;
  for (const cid of damagedIds) {
    const cleanChunk = cleanOrigin.chunks.find((c) => c.chunk_id === cid);
    const targetChunk = bundle.chunks.find((c) => c.chunk_id === cid);
    if (cleanChunk && targetChunk) {
      targetChunk.payload = Buffer.from(cleanChunk.payload);
      targetChunk.corrupted = false;
      targetChunk.missing = false;
      bytesRetransmitted += cleanChunk.payload.length;
    }
  }
  // Restore valid signature if it was tampered
  const signatureRestored = bundle.signature !== cleanOrigin.signature;
  if (signatureRestored) {
    bundle.signature = cleanOrigin.signature;
  }
  if (bundle.status === BundleStatus.CORRUPTED) {
    bundle.status = BundleStatus.PENDING;
  }
  agent.queue.put(bundle);

  const totalBytes = bundle.chunks.reduce((s, c) => s + c.payload.length, 0);
  const bandwidthSavedPct =
    totalBytes > 0 ? Number((((totalBytes - bytesRetransmitted) / totalBytes) * 100).toFixed(1)) : 0;

  pushLog(
    `[Delta Recovery] Retransmitted ${damagedIds.length} chunk(s) (${bytesRetransmitted} B / ${totalBytes} B, saved ${bandwidthSavedPct}% link bandwidth)`
  );

  res.json({
    recovered_chunks: damagedIds,
    signature_restored: signatureRestored,
    bytes_retransmitted: bytesRetransmitted,
    total_bundle_bytes: totalBytes,
    bandwidth_saved_pct: bandwidthSavedPct,
    bundle: bundle.toSummary(),
    mesh: meshSnapshot(),
  });
});

// --- Satellite Link Emulator Routes ---

app.get('/api/v1/satellite/status', (_req: Request, res: Response) => {
  res.json(satEmulator.status());
});

app.post('/api/v1/satellite/config', (req: Request, res: Response) => {
  const b = req.body ?? {};
  if (typeof b.always_on === 'boolean') satEmulator.config.always_on = b.always_on;
  if (typeof b.base_latency_ms === 'number' && Number.isFinite(b.base_latency_ms)) {
    satEmulator.config.base_latency_ms = Math.max(0, Math.min(10000, b.base_latency_ms));
  }
  if (typeof b.jitter_ms === 'number' && Number.isFinite(b.jitter_ms)) {
    satEmulator.config.jitter_ms = Math.max(0, Math.min(5000, b.jitter_ms));
  }
  if (typeof b.packet_loss === 'number' && Number.isFinite(b.packet_loss)) {
    satEmulator.config.packet_loss = Math.max(0, Math.min(1, b.packet_loss));
  }
  if (typeof b.default_uplink_kbps === 'number' && Number.isFinite(b.default_uplink_kbps)) {
    satEmulator.config.default_uplink_kbps = Math.max(1, Math.min(100000, b.default_uplink_kbps));
  }
  if (typeof b.default_downlink_kbps === 'number' && Number.isFinite(b.default_downlink_kbps)) {
    satEmulator.config.default_downlink_kbps = Math.max(
      1,
      Math.min(100000, b.default_downlink_kbps)
    );
  }
  if (b.close_windows_now === true) {
    satEmulator.config.always_on = false;
    const now = Date.now() / 1000;
    satEmulator.config.contact_windows = satEmulator.config.contact_windows.filter(
      (w) => w.start > now
    );
  }
  if (b.open_window_seconds && Number(b.open_window_seconds) > 0) {
    const dur = Math.min(600, Math.max(5, Number(b.open_window_seconds)));
    satEmulator.config.contact_windows.unshift(
      new ContactWindow({
        start: Date.now() / 1000,
        duration: dur,
        uplink_kbps: satEmulator.config.default_uplink_kbps,
        downlink_kbps: satEmulator.config.default_downlink_kbps,
      })
    );
  }
  res.json(satEmulator.status());
});

app.post('/api/v1/satellite/send', (req: Request, res: Response) => {
  const direction = req.body?.direction === 'down' ? 'down' : 'up';
  const payloadSize = Number(req.body?.size_bytes);
  const text = typeof req.body?.payload === 'string' ? req.body.payload : '';
  const data =
    Number.isFinite(payloadSize) && payloadSize > 0
      ? Buffer.alloc(Math.min(262144, Math.floor(payloadSize)), 0x41)
      : Buffer.from(text || 'SRF-001 DTN test bundle frame', 'utf-8');

  const result = satEmulator.send(data, direction);
  res.json({ result, status: satEmulator.status() });
});

app.post('/api/v1/satellite/reset', (_req: Request, res: Response) => {
  satEmulator.stop();
  satEmulator = createLeoEmulator(false, 650.0, 0.02);
  satEmulator.start();
  res.json(satEmulator.status());
});

// Static web console
const publicDir = path.resolve(process.cwd(), 'public');
app.use(express.static(publicDir));

app.get('*', (_req: Request, res: Response) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.listen(PORT, HOST, () => {
  console.log(`SRF-001 · Sneakernet Render Farm server running on http://${HOST}:${PORT}`);
});
