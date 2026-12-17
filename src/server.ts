/**
 * SRF-001 Backend · Express API & DTN Research Prototype Server
 * Cloud Dynasty Research Prototype (migrated from backend/api.py & demo/run_e2e.py)
 */

import path from 'node:path';
import express, { Request, Response } from 'express';
import { NodeAgent } from './linux_node/agent.js';
import { JobState } from './backend/job.js';
import { executeJob, resultImageStore } from './render_farm/worker.js';
import { contentHash } from './security/identity.js';
import {
  ContactWindow,
  SatelliteLinkEmulator,
  createLeoEmulator,
} from './satellite_gateway/linkEmulator.js';

const app = express();
app.use(express.json({ limit: '2mb' }));

// Direct API farm node (matches backend/api.py get_farm())
const apiFarm = new NodeAgent('render-farm', true);

// 3-node DTN mesh for E2E demo (matches demo/run_e2e.py)
interface MeshState {
  user: NodeAgent;
  relay: NodeAgent;
  farm: NodeAgent;
  ticks: number;
  history: string[];
}

function createMesh(): MeshState {
  const user = new NodeAgent('user-phone-01', false);
  const relay = new NodeAgent('relay-phone-02', false);
  const farm = new NodeAgent('render-farm', true);
  user.registerNeighbour(relay);
  relay.registerNeighbour(farm);
  return {
    user,
    relay,
    farm,
    ticks: 0,
    history: ['Topology ready: user-phone-01 ↔ relay-phone-02 ↔ render-farm'],
  };
}

let mesh = createMesh();

// LEO Satellite Link Emulator (matches satellite_gateway/emulator/link_emulator.py)
let satEmulator: SatelliteLinkEmulator = createLeoEmulator(false, 650.0, 0.03);
satEmulator.start();

function meshSnapshot() {
  return {
    topology: ['user-phone-01', 'relay-phone-02', 'render-farm'],
    ticks: mesh.ticks,
    history: mesh.history.slice(0, 30),
    nodes: {
      user: mesh.user.status(),
      relay: mesh.relay.status(),
      farm: mesh.farm.status(),
    },
  };
}

function clampDim(val: unknown, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(64, Math.min(2048, Math.floor(n)));
}

function findJobEverywhere(jobId: string) {
  return (
    apiFarm.jobs.get(jobId) ||
    mesh.user.jobs.get(jobId) ||
    mesh.farm.jobs.get(jobId) ||
    mesh.relay.jobs.get(jobId)
  );
}

// --- Core FastAPI-migrated routes (backend/api.py) ---

app.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', project: 'SRF-001', brand: 'Cloud Dynasty' });
});

app.get('/api/v1/jobs', (_req: Request, res: Response) => {
  const byId = new Map<string, ReturnType<typeof apiFarm.jobs.listJobs>[number]>();
  for (const agent of [mesh.farm, mesh.relay, mesh.user, apiFarm]) {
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
  const width = clampDim(req.body?.width, 512);
  const height = clampDim(req.body?.height, 512);
  const priority =
    typeof req.body?.priority === 'string' && req.body.priority.trim()
      ? req.body.priority.trim()
      : 'normal';

  const job = apiFarm.jobs.create({
    job_type: 'image_generation',
    source_node: 'api-client',
    prompt,
    width,
    height,
    priority,
  });
  job.transition(JobState.SCHEDULED);
  const completed = executeJob(job);
  apiFarm.jobs.save(completed);
  res.json(completed.toDict());
});

app.get('/api/v1/jobs/:jobId', (req: Request, res: Response) => {
  const jobId = String(req.params.jobId);
  const job = findJobEverywhere(jobId);
  if (!job) {
    res.status(404).json({ detail: 'Job not found' });
    return;
  }
  res.json(job.toDict());
});

app.get('/api/v1/jobs/:jobId/result', (req: Request, res: Response) => {
  const jobId = String(req.params.jobId);
  const img = resultImageStore.get(jobId);
  if (!img) {
    res.status(404).json({ detail: 'Result image not found' });
    return;
  }
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('X-SRF-SHA256', contentHash(img));
  res.send(img);
});

// --- DTN Mesh & End-to-End Demo routes (demo/run_e2e.py) ---

app.get('/api/v1/mesh/status', (_req: Request, res: Response) => {
  res.json(meshSnapshot());
});

app.post('/api/v1/mesh/submit', (req: Request, res: Response) => {
  const prompt =
    typeof req.body?.prompt === 'string' && req.body.prompt.trim()
      ? req.body.prompt.trim()
      : 'A majestic golden eagle soaring above the Himalayas at sunrise, cinematic lighting, ultra detailed';
  const width = clampDim(req.body?.width, 640);
  const height = clampDim(req.body?.height, 480);
  const priority = typeof req.body?.priority === 'string' ? req.body.priority : 'normal';

  const { job, bundle } = mesh.user.submitJob({ prompt, width, height, priority });
  mesh.history.unshift(
    `[Submit] ${mesh.user.nodeId} packaged ${job.job_id} into signed bundle ${bundle.bundle_id.slice(0, 8)} (${bundle.chunks.length} chunk(s))`
  );
  res.json({
    job: job.toDict(),
    bundle: bundle.toSummary(),
    mesh: meshSnapshot(),
  });
});

app.post('/api/v1/mesh/tick', (_req: Request, res: Response) => {
  let moved = 0;
  moved += mesh.user.processOnce();
  moved += mesh.relay.processOnce();
  moved += mesh.farm.processOnce();
  moved += mesh.farm.processOnce();
  moved += mesh.relay.processOnce();
  moved += mesh.user.processOnce();
  mesh.ticks += 1;
  mesh.history.unshift(`[Tick ${mesh.ticks}] ${moved} bundle action(s) processed across DTN mesh`);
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
  const width = clampDim(req.body?.width, 640);
  const height = clampDim(req.body?.height, 480);

  const { job, bundle } = mesh.user.submitJob({ prompt, width, height });
  const trace: string[] = [
    `User ${mesh.user.nodeId} submitted ${job.job_id} (bundle ${bundle.bundle_id.slice(0, 8)})`,
  ];

  for (let i = 0; i < 12; i++) {
    let moved = 0;
    moved += mesh.user.processOnce();
    moved += mesh.relay.processOnce();
    moved += mesh.farm.processOnce();
    moved += mesh.farm.processOnce();
    moved += mesh.relay.processOnce();
    moved += mesh.user.processOnce();
    mesh.ticks += 1;
    if (moved > 0) {
      trace.push(`Tick ${mesh.ticks}: ${moved} bundle(s) moved`);
    }
    const current = mesh.user.jobs.get(job.job_id);
    if (current && current.state === JobState.DELIVERED) {
      trace.push(
        `SUCCESS — ${job.job_id} DELIVERED to ${mesh.user.nodeId} (SHA-256 ${current.result_hash?.slice(0, 16)}...)`
      );
      break;
    }
  }

  for (const line of [...trace].reverse()) {
    mesh.history.unshift(`[E2E] ${line}`);
  }

  const finalJob = mesh.user.jobs.get(job.job_id);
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

app.post('/api/v1/bundles/:bundleId/verify', (req: Request, res: Response) => {
  const bundleId = String(req.params.bundleId);
  const agents = [mesh.user, mesh.relay, mesh.farm, apiFarm];
  let foundBundle = null;
  let foundOnNode = '';

  for (const agent of agents) {
    const b = agent.queue.get(bundleId);
    if (b) {
      foundBundle = b;
      foundOnNode = agent.nodeId;
      break;
    }
  }

  if (!foundBundle) {
    res.status(404).json({ detail: 'Bundle not found in node queues' });
    return;
  }

  const signer = agents.find((a) => a.nodeId === foundBundle.source_node);
  const signatureValid = signer ? foundBundle.verify(signer.identity) : false;
  const chunksIntegrityValid = foundBundle.chunks.every(
    (c) => contentHash(c.payload) === c.payload_hash
  );

  res.json({
    bundle_id: foundBundle.bundle_id,
    found_on_node: foundOnNode,
    source_node: foundBundle.source_node,
    destination_node: foundBundle.destination_node,
    signature_valid: signatureValid,
    chunks_integrity_valid: chunksIntegrityValid,
    is_complete: foundBundle.isComplete(),
    chunk_count: foundBundle.chunks.length,
    signer_public_key_b64: signer?.identity.public_key_b64 ?? null,
  });
});

// --- Satellite Link Emulator routes (satellite_gateway/emulator/link_emulator.py) ---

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
  satEmulator = createLeoEmulator(false, 650.0, 0.03);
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
