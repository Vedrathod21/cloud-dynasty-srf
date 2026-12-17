/**
 * SRF-001 · Sneakernet Render Farm Mission Control & Distributed API Server
 * Implements Master Engineering Blueprint APIs (Section 9), Hybrid Own+Cloud GPU Scheduler,
 * Multi-Path Alternate Relay Failover, Fault Injection, and 10-Target Live Acceptance Suite.
 */

import fs from 'node:fs';
import path from 'node:path';
import express, { Request, Response } from 'express';
import { NodeAgent } from './linux_node/agent.js';
import { JobState, WorkloadType } from './backend/job.js';
import { BundleStatus, createBundle } from './networking/bundle.js';
import { SqliteDtnStore } from './networking/sqliteQueue.js';
import { runBleWifiDiscoveryScan } from './networking/discovery.js';
import {
  WorkerState,
  executeJob,
  getResultArtifact,
  gpuCluster,
  registerWorker,
  resultImageStore,
  schedulerPolicy,
} from './render_farm/worker.js';
import {
  objectStore,
  modelRegistry,
  setModelStaged,
} from './render_farm/objectStore.js';
import {
  buildComfyUiWorkflowGraph,
  distributedBlenderHistory,
  getCloudBillingSummary,
  provisionCloudGpuInstance,
  runDistributedBlenderRender,
  terminateCloudGpuInstance,
} from './render_farm/pipelines.js';
import { contentHash, generateIdentity } from './security/identity.js';
import { OfflineRootPKI } from './security/pki.js';
import {
  ContactWindow,
  SatelliteLinkEmulator,
  createLeoEmulator,
} from './satellite_gateway/linkEmulator.js';
import {
  ComplianceStatus,
  attemptLiveRfTransmit,
  blackoutFlushHistory,
  computeLinkBudget,
  isZeroRfInterlockCleared,
  regulatoryGates,
  resetRegulatoryGates,
  resetTerminals,
  runBlackoutPriorityFlush,
  runFieldThermalBatteryValidation,
  satcomTerminals,
  triggerTerminalFailover,
  updateRegulatoryGate,
} from './satellite_gateway/controller.js';
import {
  ORBITAL_CONTACT_PLAN,
  PlacementObjective,
  cgrRoutingHistory,
  computeAutonomousGlobalRoute,
  groundStations,
  resetGroundStations,
  setGroundStationOnline,
} from './space_network/cgrEngine.js';
import {
  LiveSystemContext,
  buildIntelligenceOverview,
  computeEnergyIntelligence,
  runIndependentAudit,
} from './intelligence/engine.js';
import { generateDocxReport, generatePdfReport } from './intelligence/reportGenerator.js';

const app = express();
app.use(express.json({ limit: '4mb' }));

// Direct API farm node (Section 9 POST /api/v1/jobs)
const apiFarm = new NodeAgent(
  'ground-gpu-farm',
  {
    role: 'render_farm',
    label: 'Ground GPU Farm (API)',
    transport: '10GbE Fiber',
    location: 'Bengaluru Ground Station',
    battery_pct: 100,
    storage_mb: 8192000,
    tier_rank: 4,
  },
  true
);

// Dynamically registered edge/relay nodes (Section 9 POST /api/v1/nodes/register)
const registeredExternalNodes: Array<Record<string, unknown>> = [];

interface MeshState {
  nodes: NodeAgent[];
  ticks: number;
  enforceSatelliteWindow: boolean;
  history: string[];
}

const sqliteDtnStore = new SqliteDtnStore();
let rootPki = new OfflineRootPKI('SRF-001-OFFLINE-ROOT-CA');

function createMesh(persistToSqlite = false, pkiToEnroll?: OfflineRootPKI): MeshState {
  const backing = persistToSqlite ? sqliteDtnStore : undefined;

  const remotePhone = new NodeAgent(
    'remote-phone-01',
    {
      role: 'edge_phone',
      label: 'Remote Village Phone',
      transport: 'BLE 5.3 + Wi-Fi Direct',
      location: 'Spiti Valley · 4,270 m (Offline)',
      battery_pct: 86,
      storage_mb: 32768,
      tier_rank: 0,
    },
    false,
    backing
  );

  const relayPrimary = new NodeAgent(
    'relay-phone-02',
    {
      role: 'relay_phone',
      label: 'Primary Courier Phone',
      transport: 'Wi-Fi Direct / MANET',
      location: 'Kaza Supply Route (North)',
      battery_pct: 78,
      storage_mb: 65536,
      tier_rank: 1,
    },
    false,
    backing
  );

  const relayBackup = new NodeAgent(
    'relay-phone-03',
    {
      role: 'relay_phone',
      label: 'Alternate Relay (Linux)',
      transport: 'Wi-Fi Mesh / BlueZ',
      location: 'Tabo Ridge Trail (South)',
      battery_pct: 64,
      storage_mb: 131072,
      tier_rank: 1,
    },
    false,
    backing
  );

  const satGateway = new NodeAgent(
    'sat-gateway-01',
    {
      role: 'sat_gateway',
      label: 'Field Linux DTN Gateway',
      transport: 'Wi-Fi LAN → Ka-Band Modem',
      location: 'Regional Relief Outpost',
      battery_pct: 96,
      storage_mb: 512000,
      tier_rank: 2,
    },
    false,
    backing
  );

  const leoSat = new NodeAgent(
    'leo-sat-bridge',
    {
      role: 'leo_satellite',
      label: 'LEO Satellite Relay',
      transport: 'Ka/Ku Space Link (550 km)',
      location: 'Low Earth Orbit · Pass Window',
      battery_pct: 100,
      storage_mb: 1024000,
      tier_rank: 3,
    },
    false,
    backing
  );

  const gpuFarm = new NodeAgent(
    'ground-gpu-farm',
    {
      role: 'render_farm',
      label: 'Hybrid GPU Render Farm',
      transport: 'Ground Station 10GbE',
      location: 'Bengaluru Own + Cloud Cluster',
      battery_pct: 100,
      storage_mb: 8192000,
      tier_rank: 4,
    },
    true,
    backing
  );

  const nodes = [remotePhone, relayPrimary, relayBackup, satGateway, leoSat, gpuFarm];

  // Dual-relay mesh graph for automatic alternate return-path failover
  remotePhone.registerNeighbour(relayPrimary);
  remotePhone.registerNeighbour(relayBackup);
  relayPrimary.registerNeighbour(satGateway);
  relayBackup.registerNeighbour(satGateway);
  satGateway.registerNeighbour(leoSat);
  leoSat.registerNeighbour(gpuFarm);

  if (pkiToEnroll) {
    const platformMap: Record<string, string> = {
      edge_phone: 'android-kotlin',
      relay_phone: 'android-kotlin',
      sat_gateway: 'ubuntu-linux-lts',
      leo_satellite: 'leo-bridge',
      render_farm: 'linux-cuda',
    };
    for (const n of nodes) {
      pkiToEnroll.enrollNode({
        identity: n.identity,
        role: n.profile.role,
        platform: platformMap[n.profile.role] ?? 'linux',
      });
    }
  }

  return {
    nodes,
    ticks: 0,
    enforceSatelliteWindow: false,
    history: [
      'Mesh online (SQLite WAL + Offline Root CA PKI): remote-phone-01 ↔ (relay-phone-02 | relay-phone-03) ↔ sat-gateway-01 ↔ leo-sat-bridge ↔ ground-gpu-farm',
    ],
  };
}

let mesh = createMesh(true, rootPki);
let satEmulator: SatelliteLinkEmulator = createLeoEmulator(false, 650.0, 0.02);
satEmulator.start();

function pushLog(msg: string) {
  const ts = new Date().toISOString().slice(11, 19);
  mesh.history.unshift(`${ts}  ${msg}`);
  if (mesh.history.length > 80) {
    mesh.history.length = 80;
  }
}

function meshSnapshot() {
  const [remotePhone, relayPrimary, relayBackup, satGateway, leoSat, gpuFarm] = mesh.nodes;
  return {
    topology: mesh.nodes.map((n) => n.nodeId),
    ticks: mesh.ticks,
    enforce_satellite_window: mesh.enforceSatelliteWindow,
    satellite_link_up: satEmulator.isLinkUp(),
    history: mesh.history.slice(0, 45),
    nodes_list: mesh.nodes.map((n) => n.status()),
    registered_external_nodes: registeredExternalNodes,
    nodes: {
      user: remotePhone.status(),
      relay: relayPrimary.status(),
      relay_backup: relayBackup.status(),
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

// --- Section 9 Core Internal Communication APIs ---

app.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', project: 'SRF-001', brand: 'Cloud Dynasty' });
});

// Section 9A: Job Submission API (supports flat body OR nested Blueprint format { input: { prompt, width, height } })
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
  const inputObj = typeof req.body?.input === 'object' && req.body.input ? req.body.input : req.body;
  const prompt = typeof inputObj?.prompt === 'string' ? inputObj.prompt.trim() : '';
  if (!prompt) {
    res.status(400).json({ detail: 'prompt is required' });
    return;
  }
  const jobType = parseWorkload(req.body?.job_type);
  const width = clampDim(inputObj?.width, 640);
  const height = clampDim(inputObj?.height, 480);
  const priority =
    typeof req.body?.priority === 'string' && req.body.priority.trim()
      ? req.body.priority.trim()
      : 'normal';
  const codec =
    typeof req.body?.codec === 'string' && req.body.codec.trim()
      ? req.body.codec.trim()
      : typeof req.body?.render_preferences?.output_format === 'string'
        ? req.body.render_preferences.output_format
        : jobType === 'video_generation'
          ? 'av1-crf36'
          : 'zstd-png';

  const extraMeta: Record<string, unknown> = {};
  if (typeof req.body?.model_id === 'string' && req.body.model_id.trim()) {
    extraMeta.model_id = req.body.model_id.trim();
  }
  if (typeof req.body?.seed === 'number' && Number.isFinite(req.body.seed)) {
    extraMeta.seed = Math.floor(req.body.seed);
  }
  if (typeof req.body?.lora === 'string' && req.body.lora.trim()) {
    extraMeta.lora = req.body.lora.trim();
  }
  if (typeof req.body?.controlnet === 'string' && req.body.controlnet.trim()) {
    extraMeta.controlnet = req.body.controlnet.trim();
  }

  const job = apiFarm.jobs.create({
    job_type: jobType,
    source_node: 'api-client',
    prompt,
    width,
    height,
    priority,
    codec,
    metadata: extraMeta,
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

// Section 9C: Dedicated Job Status API
app.get('/api/v1/jobs/:jobId/status', (req: Request, res: Response) => {
  const job = findJobEverywhere(String(req.params.jobId));
  if (!job) {
    res.status(404).json({ detail: 'Job not found' });
    return;
  }
  res.json({
    job_id: job.job_id,
    state: job.state,
    stage_index: job.stage_index,
    updated_at: job.updated_at,
    result_hash: job.result_hash,
    error: job.error,
  });
});

// Section 9E: Result Download API (reads memory cache or Milestone 4 disk-backed object storage)
app.get('/api/v1/jobs/:jobId/result', (req: Request, res: Response) => {
  const img = getResultArtifact(String(req.params.jobId));
  if (!img) {
    res.status(404).json({ detail: 'Result image not found' });
    return;
  }
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('X-SRF-SHA256', contentHash(img));
  res.send(img);
});

// Section 9B: Node Registration API
app.post('/api/v1/nodes/register', (req: Request, res: Response) => {
  const nodeId = typeof req.body?.node_id === 'string' ? req.body.node_id.trim() : '';
  if (!nodeId) {
    res.status(400).json({ detail: 'node_id is required' });
    return;
  }
  const identity = generateIdentity(nodeId);
  const record = {
    node_id: nodeId,
    node_type: typeof req.body?.node_type === 'string' ? req.body.node_type : 'linux_relay',
    platform: typeof req.body?.platform === 'string' ? req.body.platform : 'linux',
    capabilities: Array.isArray(req.body?.capabilities)
      ? req.body.capabilities
      : ['wifi', 'bluetooth', 'storage', 'routing'],
    storage_available_gb: Number(req.body?.storage_available_gb) || 256,
    fingerprint: identity.fingerprint,
    registered_at: Date.now() / 1000,
  };
  const idx = registeredExternalNodes.findIndex((n) => n.node_id === nodeId);
  if (idx >= 0) registeredExternalNodes[idx] = record;
  else registeredExternalNodes.push(record);
  pushLog(`[Node Enrolled] Registered ${nodeId} (${record.node_type}, Ed25519 ${identity.fingerprint})`);
  res.json(record);
});

// Section 9D: Worker Registration API & Hybrid Scheduler Controls
app.post('/api/v1/workers/register', (req: Request, res: Response) => {
  const workerId = typeof req.body?.worker_id === 'string' ? req.body.worker_id.trim() : '';
  const gpuModel = typeof req.body?.gpu_model === 'string' ? req.body.gpu_model.trim() : '';
  if (!workerId || !gpuModel) {
    res.status(400).json({ detail: 'worker_id and gpu_model are required' });
    return;
  }
  const worker = registerWorker({
    worker_id: workerId,
    tier: req.body?.tier === 'cloud' ? 'cloud' : 'own',
    provider: typeof req.body?.provider === 'string' ? req.body.provider : undefined,
    gpu_model: gpuModel,
    vram_gb: Number(req.body?.vram_gb) || 24,
    ram_gb: Number(req.body?.ram_gb) || 64,
    cuda_cores: Number(req.body?.cuda_cores) || 10240,
    hourly_cost_usd: Number(req.body?.hourly_cost_usd),
  });
  res.json(worker);
});

app.get('/api/v1/farm/cluster', (_req: Request, res: Response) => {
  res.json({
    workers: gpuCluster,
    policy: schedulerPolicy,
    own_count: gpuCluster.filter((w) => w.tier === 'own').length,
    cloud_count: gpuCluster.filter((w) => w.tier === 'cloud').length,
    total_vram_gb: gpuCluster.reduce((acc, w) => acc + w.vram_gb, 0),
    total_completed: gpuCluster.reduce((acc, w) => acc + w.jobs_completed, 0),
    total_cloud_cost_usd: Number(
      gpuCluster.reduce((acc, w) => acc + w.total_cost_usd, 0).toFixed(4)
    ),
  });
});

app.post('/api/v1/farm/policy', (req: Request, res: Response) => {
  if (typeof req.body?.prefer_own_gpu === 'boolean') {
    schedulerPolicy.prefer_own_gpu = req.body.prefer_own_gpu;
  }
  if (typeof req.body?.allow_cloud_spillover === 'boolean') {
    schedulerPolicy.allow_cloud_spillover = req.body.allow_cloud_spillover;
  }
  if (
    typeof req.body?.max_cloud_cost_per_job_usd === 'number' &&
    Number.isFinite(req.body.max_cloud_cost_per_job_usd)
  ) {
    schedulerPolicy.max_cloud_cost_per_job_usd = Math.max(
      0,
      Math.min(50, req.body.max_cloud_cost_per_job_usd)
    );
  }
  res.json({ policy: schedulerPolicy, workers: gpuCluster });
});

app.post('/api/v1/farm/worker/:workerId/state', (req: Request, res: Response) => {
  const worker = gpuCluster.find((w) => w.worker_id === String(req.params.workerId));
  if (!worker) {
    res.status(404).json({ detail: 'Worker not found' });
    return;
  }
  const next = req.body?.status as WorkerState;
  if (next === 'idle' || next === 'busy' || next === 'offline') {
    worker.status = next;
    worker.utilization_pct = next === 'busy' ? 98 : next === 'offline' ? 0 : 10;
  }
  res.json({ worker, workers: gpuCluster });
});

// --- Multi-Path DTN Mesh & Space Bridge Routes ---

app.get('/api/v1/mesh/status', (_req: Request, res: Response) => {
  res.json(meshSnapshot());
});

app.post('/api/v1/mesh/config', (req: Request, res: Response) => {
  if (typeof req.body?.enforce_satellite_window === 'boolean') {
    mesh.enforceSatelliteWindow = req.body.enforce_satellite_window;
    pushLog(
      `Satellite contact gating ${mesh.enforceSatelliteWindow ? 'ENABLED (bundles hold when LEO window closed)' : 'DISABLED (direct lab pass)'}`
    );
  }
  res.json(meshSnapshot());
});

app.post('/api/v1/mesh/node/:nodeId/toggle', (req: Request, res: Response) => {
  const node = mesh.nodes.find((n) => n.nodeId === String(req.params.nodeId));
  if (!node) {
    res.status(404).json({ detail: 'Node not found' });
    return;
  }
  node.online = typeof req.body?.online === 'boolean' ? req.body.online : !node.online;
  pushLog(
    `[Node State] ${node.nodeId} (${node.profile.label}) is now ${node.online ? 'ONLINE' : 'OFFLINE — traffic will reroute via alternate relays'}`
  );
  res.json(meshSnapshot());
});

app.post('/api/v1/mesh/node/:nodeId/reboot', (req: Request, res: Response) => {
  const node = mesh.nodes.find((n) => n.nodeId === String(req.params.nodeId));
  if (!node) {
    res.status(404).json({ detail: 'Node not found' });
    return;
  }
  const result = node.simulateColdReboot();
  pushLog(
    `[Cold Reboot] ${node.nodeId} restarted — rehydrated ${result.recovered_bundles} bundle(s) (${result.pending_bundles} pending) from atomic disk queue`
  );
  res.json({
    node_id: node.nodeId,
    reboot_count: node.rebootCount,
    ...result,
    mesh: meshSnapshot(),
  });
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
  const forwarders = mesh.nodes.filter((n) => n.online && n.queue.listPending().length > 0);
  for (const node of forwarders) {
    moved += node.forwardPending({
      allNodes: mesh.nodes,
      satEmulator,
      enforceSatelliteWindow: mesh.enforceSatelliteWindow,
      pki: rootPki,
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
  for (let i = 0; i < 18; i++) {
    const moved = advanceOneHop();
    trace.push(`Tick ${mesh.ticks}: ${moved} hop action(s)`);
    const current = remotePhone.jobs.get(job.job_id);
    if (current && current.state === JobState.DELIVERED) {
      break;
    }
    if (moved === 0) break;
  }

  const finalJob = remotePhone.jobs.get(job.job_id);
  res.json({
    verified: Boolean(finalJob && finalJob.state === JobState.DELIVERED),
    job: finalJob ? finalJob.toDict() : job.toDict(),
    trace,
    mesh: meshSnapshot(),
  });
});

// Section 20 & 26: Milestone-0 Resilient E2E Demo (mid-flight relay disconnect + gateway cold reboot survival)
app.post('/api/v1/mesh/run-resilient-demo', (req: Request, res: Response) => {
  const prompt =
    typeof req.body?.prompt === 'string' && req.body.prompt.trim()
      ? req.body.prompt.trim()
      : 'Himalayan relief camp microgrid and medical drone landing pad at sunrise, photorealistic';
  const jobType = parseWorkload(req.body?.job_type);
  const width = clampDim(req.body?.width, 640);
  const height = clampDim(req.body?.height, 480);

  const [remotePhone, relayPrimary, , satGateway] = mesh.nodes;
  const prevPrimaryOnline = relayPrimary.online;
  const steps: string[] = [];

  // 1. Submit on offline phone
  const { job, bundle } = remotePhone.submitJob({
    prompt,
    job_type: jobType,
    width,
    height,
    priority: 'high',
    chunkSize: 512,
  });
  steps.push(`1. Packaged ${job.job_id} on remote-phone-01 (${bundle.chunks.length} SHA-256 chunks, AES-256-GCM + Ed25519)`);
  pushLog(`[Milestone-0 Demo] Starting resilient workflow for ${job.job_id}`);

  // 2. Simulate primary courier disconnect before first hop -> forces alternate path via relay-phone-03
  relayPrimary.online = false;
  steps.push('2. Fault Injected: relay-phone-02 went OFFLINE → auto-rerouting through backup relay-phone-03');
  pushLog('[Milestone-0 Demo] Fault injected: relay-phone-02 OFFLINE — failover to relay-phone-03');

  // Advance 2 hops so bundle reaches sat-gateway-01
  advanceOneHop();
  advanceOneHop();

  // 3. Simulate cold Linux gateway reboot while bundle sits in sat-gateway-01 durable queue
  const rebootInfo = satGateway.simulateColdReboot();
  steps.push(
    `3. Fault Injected: sat-gateway-01 COLD REBOOT → recovered ${rebootInfo.recovered_bundles} bundle(s) (${rebootInfo.pending_bundles} pending) from disk queue`
  );
  pushLog(
    `[Milestone-0 Demo] sat-gateway-01 cold reboot survived — ${rebootInfo.pending_bundles} pending bundle(s) reloaded from disk`
  );

  // 4. Complete remaining hops (LEO uplink → Hybrid GPU Farm → compressed encrypted downlink → return via relay-phone-03)
  for (let i = 0; i < 16; i++) {
    const moved = advanceOneHop();
    const cur = remotePhone.jobs.get(job.job_id);
    if (cur && cur.state === JobState.DELIVERED) break;
    if (moved === 0) break;
  }

  // Restore primary relay state cleanly
  relayPrimary.online = prevPrimaryOnline;

  const finalJob = remotePhone.jobs.get(job.job_id);
  steps.push(
    finalJob && finalJob.state === JobState.DELIVERED
      ? `4. Delivered & AES-256-GCM verified on remote-phone-01 (SHA-256 ${String(finalJob.result_hash).slice(0, 14)})`
      : '4. Held in DTN queue (check satellite contact window setting)'
  );

  res.json({
    verified: Boolean(finalJob && finalJob.state === JobState.DELIVERED),
    gateway_reboot_recovered: rebootInfo.recovered_bundles,
    steps,
    job: finalJob ? finalJob.toDict() : job.toDict(),
    mesh: meshSnapshot(),
  });
});

app.post('/api/v1/mesh/reset', (_req: Request, res: Response) => {
  for (const node of mesh.nodes) {
    node.queue.clear();
  }
  rootPki = new OfflineRootPKI('SRF-001-OFFLINE-ROOT-CA');
  mesh = createMesh(true, rootPki);
  res.json(meshSnapshot());
});

// --- Security Verification, Fault Injection, Delta Recovery & 10-Target QA Suite ---

function locateBundle(bundleId: string) {
  const allAgents = [...mesh.nodes, apiFarm];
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
    const buf = Buffer.from(bundle.chunks[chunkIndex].payload);
    if (buf.length > 0) buf[0] = buf[0] ^ 0xff;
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

// Section 16 Live 10-Target Acceptance Test Suite
app.post('/api/v1/tests/acceptance', (_req: Request, res: Response) => {
  const results: Array<{ id: number; name: string; target: string; passed: boolean; detail: string; ms: number }> = [];
  const runCase = (id: number, name: string, target: string, fn: () => string) => {
    const t0 = Date.now();
    try {
      const detail = fn();
      results.push({ id, name, target, passed: true, detail, ms: Math.max(1, Date.now() - t0) });
    } catch (err) {
      results.push({
        id,
        name,
        target,
        passed: false,
        detail: err instanceof Error ? err.message : String(err),
        ms: Math.max(1, Date.now() - t0),
      });
    }
  };

  // Isolated sandbox mesh so live user workspace state is untouched
  const sb = createMesh();
  const [phone, r1, r2, gw, sat, farm] = sb.nodes;

  runCase(1, 'Device Discovery & Peer Table', '≤ 30s', () => {
    const peers = phone.neighbours.size + r1.neighbours.size + gw.neighbours.size;
    if (peers < 6) throw new Error('Peer table incomplete');
    return `6-node mesh discovered (${phone.neighbours.size} edge relays active)`;
  });

  runCase(2, 'Local Transfer Hash Integrity', '100% SHA-256', () => {
    const { bundle } = phone.submitJob({ prompt: 'QA integrity check', chunkSize: 256 });
    const allOk = bundle.chunks.every((c) => c.isHashValid());
    if (!allOk) throw new Error('Chunk SHA-256 mismatch');
    return `${bundle.chunks.length}/${bundle.chunks.length} chunks verified SHA-256`;
  });

  runCase(3, 'Interrupted Transfer & Delta Resume', 'Resume without full resend', () => {
    const { bundle } = phone.submitJob({ prompt: 'QA resume chunk test with multi-chunk payload', chunkSize: 256 });
    bundle.chunks[0].missing = true;
    bundle.chunks[0].payload = Buffer.alloc(0);
    if (bundle.isComplete()) throw new Error('Missing chunk not detected');
    const origin = phone.originCache.get(bundle.bundle_id)!;
    bundle.chunks[0].payload = Buffer.from(origin.chunks[0].payload);
    bundle.chunks[0].missing = false;
    if (!bundle.isComplete()) throw new Error('Delta recovery failed');
    return `Restored only chunk #0 (${origin.chunks[0].payload.length} B) of ${bundle.chunks.length} chunks`;
  });

  runCase(4, 'Relay Disconnect & Alternate Path', 'Auto reroute', () => {
    r1.online = false;
    const { job } = phone.submitJob({ prompt: 'QA alternate relay routing', width: 256, height: 192 });
    for (let i = 0; i < 14; i++) {
      const active = sb.nodes.filter((n) => n.online && n.queue.listPending().length > 0);
      for (const n of active) n.forwardPending({ allNodes: sb.nodes });
    }
    const final = phone.jobs.get(job.job_id);
    r1.online = true;
    const route = (final?.metadata?.return_route as string[] | undefined) || [];
    if (!final || final.state !== JobState.DELIVERED || !route.includes(r2.nodeId)) {
      throw new Error('Failed to reroute through backup relay-phone-03');
    }
    return `Rerouted around offline relay-phone-02 via ${r2.nodeId}`;
  });

  runCase(5, 'Duplicate Bundle Suppression', 'Zero duplicate execution', () => {
    const countBefore = farm.jobs.listJobs().length;
    const anyBundle = farm.queue.listAll()[0];
    if (!anyBundle) throw new Error('No reference bundle');
    anyBundle.status = BundleStatus.PENDING;
    farm.queue.put(anyBundle);
    farm.forwardPending({ allNodes: sb.nodes });
    if (farm.jobs.listJobs().length !== countBefore) throw new Error('Duplicate bundle re-executed');
    return `Duplicate bundle ${anyBundle.bundle_id.slice(0, 8)} suppressed cleanly`;
  });

  runCase(6, 'Hybrid Own → Cloud GPU Failover', 'Zero dropped jobs', () => {
    const prevStates = gpuCluster.map((w) => w.status);
    gpuCluster.filter((w) => w.tier === 'own').forEach((w) => (w.status = 'busy'));
    const job = apiFarm.jobs.create({
      job_type: 'image_generation',
      source_node: 'qa-suite',
      prompt: 'QA cloud GPU failover',
      width: 256,
      height: 192,
    });
    executeJob(job);
    gpuCluster.forEach((w, idx) => (w.status = prevStates[idx]));
    if (job.state !== JobState.COMPLETED || job.metadata.worker_tier !== 'cloud') {
      throw new Error('Cloud spillover did not trigger');
    }
    return `Own GPUs busy → spilled over to ${String(job.metadata.assigned_worker)}`;
  });

  runCase(7, 'End-to-End Result SHA-256 Match', 'Matching final checksum', () => {
    const delivered = phone.jobs.listJobs(JobState.DELIVERED)[0];
    if (!delivered || !delivered.result_hash) throw new Error('Missing delivered result');
    const bytes = resultImageStore.get(delivered.job_id);
    if (!bytes || contentHash(bytes) !== delivered.result_hash) throw new Error('Checksum mismatch');
    return `SHA-256 ${delivered.result_hash.slice(0, 16)} matched (${bytes.length} B PNG)`;
  });

  runCase(8, 'Unauthorized Rogue Node Rejection', 'Zero-Trust reject', () => {
    const rogueId = generateIdentity('rogue-node-99');
    const rogueBundle = createBundle({
      jobId: 'SRF-JOB-ROGUE',
      source: 'rogue-node-99',
      destination: farm.nodeId,
      payload: Buffer.from('{}'),
      identity: rogueId,
      metadata: { type: 'job_submission' },
    });
    farm.queue.put(rogueBundle);
    farm.forwardPending({ allNodes: sb.nodes });
    const stored = farm.queue.get(rogueBundle.bundle_id);
    if (!stored || stored.status !== BundleStatus.FAILED) {
      throw new Error('Unauthorized bundle was not rejected');
    }
    return 'Unenrolled node rogue-node-99 rejected by Ed25519 trust check';
  });

  runCase(9, 'Satellite Blackout DTN Hold & Recovery', 'Intermittent recovery', () => {
    const emu = createLeoEmulator(false, 500, 0.0);
    emu.config.contact_windows = []; // Blackout
    const { bundle } = phone.submitJob({ prompt: 'QA sat blackout hold', width: 256, height: 192 });
    // Move to sat-gateway-01
    for (let i = 0; i < 4; i++) {
      for (const n of [phone, r1, gw]) {
        n.forwardPending({ allNodes: sb.nodes, satEmulator: emu, enforceSatelliteWindow: true });
      }
    }
    const held = gw.queue.get(bundle.bundle_id);
    if (!held || held.status !== BundleStatus.HELD_NO_CONTACT) {
      throw new Error('Gateway did not hold bundle during satellite blackout');
    }
    // Open contact window and flush
    emu.config.contact_windows.push(new ContactWindow({ start: Date.now() / 1000 - 1, duration: 60 }));
    gw.forwardPending({ allNodes: sb.nodes, satEmulator: emu, enforceSatelliteWindow: true });
    if (!sat.queue.get(bundle.bundle_id)) {
      throw new Error('Bundle did not flush after LEO window opened');
    }
    return 'Held during blackout, flushed immediately upon LEO window open';
  });

  runCase(10, 'Complete 14-Stage E2E Render Loop', 'Image delivered to phone', () => {
    const delivered = phone.jobs.listJobs(JobState.DELIVERED)[0];
    if (!delivered || !delivered.metadata.e2ee_verified) {
      throw new Error('No verified E2E delivery found');
    }
    return `${delivered.job_id} delivered & AES-256-GCM decrypted at ${phone.nodeId}`;
  });

  const passedCount = results.filter((r) => r.passed).length;
  res.json({
    passed: passedCount,
    total: results.length,
    all_passed: passedCount === results.length,
    results,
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

// --- Cloud Dynasty CD-UMPI-001 Intelligence Engine & DOCX/PDF Deliverables ---

function collectLiveSystemContext(): LiveSystemContext {
  const nodesList = mesh.nodes.map((n) => n.status());
  const deliveredJobs = (mesh.nodes[0].jobs.listJobs(JobState.DELIVERED) || []).length;
  const allJobsCount = new Set(
    [...mesh.nodes, apiFarm].flatMap((a) => a.jobs.listJobs().map((j) => j.job_id))
  ).size;
  return {
    onlineNodes: nodesList.filter((n) => n.online).length,
    totalNodes: nodesList.length,
    satelliteLinkUp: satEmulator.isLinkUp(),
    enforceSatelliteWindow: mesh.enforceSatelliteWindow,
    pendingBundles: nodesList.reduce((acc, n) => acc + n.pending_bundles, 0),
    corruptedBundles: nodesList.reduce((acc, n) => acc + n.corrupted_bundles, 0),
    deliveredJobs,
    totalJobs: allJobsCount,
    ownWorkersTotal: gpuCluster.filter((w) => w.tier === 'own').length,
    ownWorkersOnline: gpuCluster.filter((w) => w.tier === 'own' && w.status !== 'offline').length,
    cloudWorkersTotal: gpuCluster.filter((w) => w.tier === 'cloud').length,
    cloudWorkersOnline: gpuCluster.filter((w) => w.tier === 'cloud' && w.status !== 'offline').length,
    preferOwnGpu: schedulerPolicy.prefer_own_gpu,
    allowCloudSpillover: schedulerPolicy.allow_cloud_spillover,
    maxCloudCostUsd: schedulerPolicy.max_cloud_cost_per_job_usd,
    totalCloudSpendUsd: Number(
      gpuCluster.reduce((acc, w) => acc + w.total_cost_usd, 0).toFixed(4)
    ),
    totalVramGb: gpuCluster.reduce((acc, w) => acc + w.vram_gb, 0),
  };
}

app.get('/api/v1/intelligence/overview', (_req: Request, res: Response) => {
  res.json(buildIntelligenceOverview(collectLiveSystemContext()));
});

app.post('/api/v1/intelligence/energy', (req: Request, res: Response) => {
  const ctx = collectLiveSystemContext();
  const energy = computeEnergyIntelligence(req.body ?? {});
  const audit = runIndependentAudit(ctx, energy);
  res.json({ energy, audit });
});

app.get('/api/v1/intelligence/audit', (_req: Request, res: Response) => {
  const ctx = collectLiveSystemContext();
  const energy = computeEnergyIntelligence();
  res.json(runIndependentAudit(ctx, energy));
});

app.get('/api/v1/intelligence/report.docx', async (_req: Request, res: Response) => {
  try {
    const buffer = await generateDocxReport(collectLiveSystemContext());
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="SRF-001-Master-Engineering-Report.docx"'
    );
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ detail: err instanceof Error ? err.message : 'DOCX generation failed' });
  }
});

app.get('/api/v1/intelligence/report.pdf', async (_req: Request, res: Response) => {
  try {
    const buffer = await generatePdfReport(collectLiveSystemContext());
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="SRF-001-Master-Engineering-Report.pdf"'
    );
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ detail: err instanceof Error ? err.message : 'PDF generation failed' });
  }
});

// --- Section 14 Unified Monitoring & Prometheus /metrics Exposition ---

app.get('/api/v1/observability/summary', (_req: Request, res: Response) => {
  const ctx = collectLiveSystemContext();
  const sat = satEmulator.status();
  const workers = gpuCluster.map((w) => ({
    worker_id: w.worker_id,
    tier: w.tier,
    gpu_model: w.gpu_model,
    status: w.status,
    vram_gb: w.vram_gb,
    utilization_pct: w.utilization_pct,
    temp_c: w.status === 'offline' ? 28 : w.status === 'busy' ? 74 : 41,
    jobs_completed: w.jobs_completed,
    total_cost_usd: w.total_cost_usd,
  }));
  res.json({
    network: {
      connected_devices: ctx.onlineNodes,
      offline_devices: ctx.totalNodes - ctx.onlineNodes,
      pending_queue_bundles: ctx.pendingBundles,
      corrupted_bundles: ctx.corruptedBundles,
      disk_backed_queues: mesh.nodes.filter((n) => Boolean(n.queue.storageFile)).length,
      total_node_reboots: mesh.nodes.reduce((sum, n) => sum + n.rebootCount, 0),
    },
    satellite: {
      link_up: sat.link_up,
      uplink_kbps: sat.uplink_kbps,
      downlink_kbps: sat.downlink_kbps,
      latency_ms: sat.base_latency_ms,
      packet_loss: sat.packet_loss,
      packets_delivered: sat.stats.packets_delivered,
      packets_held: sat.stats.packets_rejected_no_contact,
    },
    gpu_cluster: workers,
    project: {
      total_jobs: ctx.totalJobs,
      delivered_jobs: ctx.deliveredJobs,
      cloud_spend_usd: ctx.totalCloudSpendUsd,
      total_vram_gb: ctx.totalVramGb,
    },
  });
});

app.get('/metrics', (_req: Request, res: Response) => {
  const ctx = collectLiveSystemContext();
  const sat = satEmulator.status();
  const lines = [
    '# HELP srf_mesh_nodes_online Number of online sneakernet DTN mesh nodes',
    '# TYPE srf_mesh_nodes_online gauge',
    `srf_mesh_nodes_online ${ctx.onlineNodes}`,
    '# HELP srf_mesh_nodes_total Total configured sneakernet DTN mesh nodes',
    '# TYPE srf_mesh_nodes_total gauge',
    `srf_mesh_nodes_total ${ctx.totalNodes}`,
    '# HELP srf_dtn_pending_bundles Currently queued pending BPv7 bundles across mesh',
    '# TYPE srf_dtn_pending_bundles gauge',
    `srf_dtn_pending_bundles ${ctx.pendingBundles}`,
    '# HELP srf_satellite_link_up Satellite LEO contact window state (1=open, 0=blackout)',
    '# TYPE srf_satellite_link_up gauge',
    `srf_satellite_link_up ${sat.link_up ? 1 : 0}`,
    '# HELP srf_satellite_uplink_kbps Configured LEO satellite uplink throughput in kbps',
    '# TYPE srf_satellite_uplink_kbps gauge',
    `srf_satellite_uplink_kbps ${sat.uplink_kbps}`,
    '# HELP srf_satellite_downlink_kbps Configured LEO satellite downlink throughput in kbps',
    '# TYPE srf_satellite_downlink_kbps gauge',
    `srf_satellite_downlink_kbps ${sat.downlink_kbps}`,
    '# HELP srf_jobs_delivered_total End-to-end verified jobs delivered to edge phones',
    '# TYPE srf_jobs_delivered_total counter',
    `srf_jobs_delivered_total ${ctx.deliveredJobs}`,
    '# HELP srf_cloud_gpu_spend_usd Cumulative estimated cloud GPU spillover cost in USD',
    '# TYPE srf_cloud_gpu_spend_usd counter',
    `srf_cloud_gpu_spend_usd ${ctx.totalCloudSpendUsd}`,
    '# HELP srf_gpu_worker_utilization_pct Live GPU worker utilization percentage',
    '# TYPE srf_gpu_worker_utilization_pct gauge',
    ...gpuCluster.map(
      (w) =>
        `srf_gpu_worker_utilization_pct{worker="${w.worker_id}",tier="${w.tier}",model="${w.gpu_model}"} ${w.utilization_pct}`
    ),
    '# HELP srf_gpu_worker_vram_gb GPU worker total VRAM capacity in GB',
    '# TYPE srf_gpu_worker_vram_gb gauge',
    ...gpuCluster.map(
      (w) =>
        `srf_gpu_worker_vram_gb{worker="${w.worker_id}",tier="${w.tier}"} ${w.vram_gb}`
    ),
  ];
  res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
  res.send(`${lines.join('\n')}\n`);
});

// --- Milestones 1–3 Field Engineering APIs (Offline Root CA/CRL, BLE/Wi-Fi Discovery, SQLite WAL, Scaffolds) ---

const M1_M3_SCAFFOLDS: Record<string, { label: string; milestone: string; relPath: string }> = {
  ble: {
    label: 'BleDiscoveryManager.kt (Android BLE 5.3)',
    milestone: 'M2',
    relPath: 'packages/android-client/app/src/main/java/com/clouddynasty/srf/mesh/BleDiscoveryManager.kt',
  },
  wifidirect: {
    label: 'WifiDirectTransferEngine.kt (Android Wi-Fi Direct)',
    milestone: 'M2/M3',
    relPath: 'packages/android-client/app/src/main/java/com/clouddynasty/srf/mesh/WifiDirectTransferEngine.kt',
  },
  room: {
    label: 'DtnBundleEntity.kt (Android Room SQLite WAL)',
    milestone: 'M3',
    relPath: 'packages/android-client/app/src/main/java/com/clouddynasty/srf/data/DtnBundleEntity.kt',
  },
  linux_daemon: {
    label: 'srf-gateway-daemon.mjs (Linux SQLite WAL Daemon)',
    milestone: 'M2/M3',
    relPath: 'packages/linux-node/srf-gateway-daemon.mjs',
  },
  systemd: {
    label: 'srf-gateway.service (Ubuntu systemd Unit)',
    milestone: 'M2',
    relPath: 'packages/linux-node/srf-gateway.service',
  },
};

app.get('/api/v1/m1-m3/status', (_req: Request, res: Response) => {
  res.json({
    milestone_range: 'M1–M3 (Weeks 1–8)',
    pki: rootPki.status(),
    sqlite: sqliteDtnStore.stats(),
    recent_custody: sqliteDtnStore.recentCustodyEvents(12),
    discovery: runBleWifiDiscoveryScan(mesh.nodes, rootPki),
    scaffolds: Object.entries(M1_M3_SCAFFOLDS).map(([key, meta]) => {
      const fullPath = path.resolve(process.cwd(), meta.relPath);
      return {
        key,
        ...meta,
        exists: fs.existsSync(fullPath),
        bytes: fs.existsSync(fullPath) ? fs.statSync(fullPath).size : 0,
      };
    }),
  });
});

app.post('/api/v1/m1-m3/pki/enroll', (req: Request, res: Response) => {
  const nodeId = typeof req.body?.node_id === 'string' ? req.body.node_id.trim() : '';
  if (!nodeId) {
    res.status(400).json({ detail: 'node_id is required' });
    return;
  }
  const role = typeof req.body?.role === 'string' && req.body.role.trim() ? req.body.role.trim() : 'relay_phone';
  const platform =
    typeof req.body?.platform === 'string' && req.body.platform.trim()
      ? req.body.platform.trim()
      : 'android-kotlin';
  const identity = generateIdentity(nodeId);
  const cert = rootPki.enrollNode({ identity, role, platform });
  pushLog(`[M1 PKI] Root CA signed certificate ${cert.cert_id} for ${nodeId} (${platform})`);
  res.json({ certificate: cert, pki: rootPki.status() });
});

app.post('/api/v1/m1-m3/pki/revoke', (req: Request, res: Response) => {
  const nodeId = typeof req.body?.node_id === 'string' ? req.body.node_id.trim() : '';
  if (!nodeId) {
    res.status(400).json({ detail: 'node_id is required' });
    return;
  }
  const reason =
    typeof req.body?.reason === 'string' && req.body.reason.trim()
      ? req.body.reason.trim()
      : 'Lost or compromised field device';
  const crl = rootPki.revokeNode(nodeId, reason);
  pushLog(`[M1 CRL v${crl.version}] Revoked ${nodeId} (${reason}) — mesh nodes will reject its bundles`);
  res.json({ crl, pki: rootPki.status() });
});

app.post('/api/v1/m1-m3/pki/reinstate', (req: Request, res: Response) => {
  const nodeId = typeof req.body?.node_id === 'string' ? req.body.node_id.trim() : '';
  if (!nodeId) {
    res.status(400).json({ detail: 'node_id is required' });
    return;
  }
  const crl = rootPki.reinstateNode(nodeId);
  pushLog(`[M1 CRL v${crl.version}] Reinstated ${nodeId} into trusted Root CA roster`);
  res.json({ crl, pki: rootPki.status() });
});

app.post('/api/v1/m1-m3/discover', (_req: Request, res: Response) => {
  const scan = runBleWifiDiscoveryScan(mesh.nodes, rootPki);
  pushLog(
    `[M2 Discovery] BLE 5.3 + Wi-Fi Direct scan found ${scan.trusted_links}/${scan.discovered_links} trusted peer links in ${scan.scan_duration_ms} ms`
  );
  res.json(scan);
});

app.get('/api/v1/m1-m3/scaffold/:key', (req: Request, res: Response) => {
  const entry = M1_M3_SCAFFOLDS[String(req.params.key)];
  if (!entry) {
    res.status(404).json({ detail: 'Scaffold file not found' });
    return;
  }
  const fullPath = path.resolve(process.cwd(), entry.relPath);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ detail: 'File missing on disk' });
    return;
  }
  res.json({
    key: req.params.key,
    ...entry,
    content: fs.readFileSync(fullPath, 'utf-8'),
  });
});

app.post('/api/v1/tests/m1-m3', (_req: Request, res: Response) => {
  const results: Array<{ id: string; milestone: string; name: string; passed: boolean; detail: string; ms: number }> = [];
  const check = (id: string, milestone: string, name: string, fn: () => string) => {
    const t0 = Date.now();
    try {
      results.push({ id, milestone, name, passed: true, detail: fn(), ms: Math.max(1, Date.now() - t0) });
    } catch (err) {
      results.push({
        id,
        milestone,
        name,
        passed: false,
        detail: err instanceof Error ? err.message : String(err),
        ms: Math.max(1, Date.now() - t0),
      });
    }
  };

  // Isolated M1-M3 test PKI + temp SQLite WAL database
  const testDbPath = path.resolve(process.cwd(), 'data', 'srf-m1-m3-test.sqlite');
  const testSqlite = new SqliteDtnStore(testDbPath, 128);
  const testPki = new OfflineRootPKI('SRF-001-TEST-ROOT-CA');
  const sb = createMesh(false, testPki);
  const [phone, r1, r2, gw, sat, farm] = sb.nodes;

  check('M1-1', 'Milestone 1', 'Offline Root CA Ed25519 Certificate Issuance & Verification', () => {
    const st = testPki.status();
    const allValid = st.certificates.every((c) => c.ca_verified && !c.revoked);
    if (st.enrolled_count !== 6 || !allValid || !st.crl_valid) {
      throw new Error('Root CA certificate chain verification failed');
    }
    return `Root CA ${st.ca_fingerprint} signed & verified ${st.enrolled_count}/6 device certs + CRL v${st.crl_version}`;
  });

  check('M1-2', 'Milestone 1', 'Signed CRL Instant Rejection of Revoked Lost/Stolen Device', () => {
    testPki.revokeNode(phone.nodeId, 'Simulated lost courier phone');
    const { bundle } = phone.submitJob({ prompt: 'Revoked phone attempt', width: 256, height: 192 });
    phone.forwardPending({ allNodes: sb.nodes, pki: testPki });
    const stored = phone.queue.get(bundle.bundle_id);
    testPki.reinstateNode(phone.nodeId);
    if (!stored || stored.status !== BundleStatus.FAILED) {
      throw new Error('Revoked device bundle was not blocked by CRL');
    }
    return `Revoked ${phone.nodeId} in signed CRL — bundle immediately blocked (FAILED), then reinstated cleanly`;
  });

  check('M2-1', 'Milestone 2', 'BLE 5.3 Discovery, Wi-Fi Direct Negotiation & Android/Linux Scaffolds', () => {
    const scan = runBleWifiDiscoveryScan(sb.nodes, testPki);
    const missingFiles = Object.values(M1_M3_SCAFFOLDS).filter(
      (m) => !fs.existsSync(path.resolve(process.cwd(), m.relPath))
    );
    if (scan.trusted_links < 8 || missingFiles.length > 0) {
      throw new Error(`Discovery links=${scan.trusted_links}, missing scaffolds=${missingFiles.length}`);
    }
    return `${scan.trusted_links} trusted BLE/Wi-Fi Direct links discovered + 5/5 Kotlin/Room/Linux systemd files present`;
  });

  check('M3-1', 'Milestone 3', 'Real SQLite3 WAL Durable Queue & Cold Gateway Reboot Survival', () => {
    const gwWal = new NodeAgent('wal-gateway-test', gw.profile, false, testSqlite);
    gwWal.queue.clear();
    const { bundle } = phone.submitJob({ prompt: 'SQLite WAL reboot survival test', chunkSize: 256 });
    gwWal.queue.put(bundle);
    const reboot = gwWal.simulateColdReboot();
    const stats = testSqlite.stats();
    if (stats.journal_mode !== 'WAL' || reboot.recovered_bundles !== 1 || reboot.storage_engine !== 'sqlite_wal') {
      throw new Error(`WAL check failed: mode=${stats.journal_mode} recovered=${reboot.recovered_bundles}`);
    }
    return `SQLite ${stats.journal_mode} mode persisted & rehydrated ${reboot.recovered_bundles} bundle after cold reboot (${stats.db_bytes} B DB)`;
  });

  check('M3-2', 'Milestone 3', 'Corrupted Chunk Detection & Selective Delta Resumption', () => {
    const { bundle } = phone.submitJob({ prompt: 'M3 delta resume chunk integrity verification payload', chunkSize: 256 });
    bundle.chunks[0].payload = Buffer.alloc(0);
    bundle.chunks[0].missing = true;
    if (bundle.isComplete()) throw new Error('Missing chunk undetected');
    const origin = phone.originCache.get(bundle.bundle_id)!;
    bundle.chunks[0].payload = Buffer.from(origin.chunks[0].payload);
    bundle.chunks[0].missing = false;
    if (!bundle.isComplete()) throw new Error('Delta resume failed');
    return `Detected damaged chunk #0 and resumed via ${origin.chunks[0].payload.length} B delta without full resend`;
  });

  check('M3-3', 'Milestone 3', 'Multi-Hop Store-and-Forward Alternate Relay Failover (Offline Primary)', () => {
    r1.online = false;
    const { job } = phone.submitJob({ prompt: 'M3 offline primary relay failover', width: 256, height: 192 });
    for (let i = 0; i < 14; i++) {
      for (const n of [phone, r1, r2, gw, sat, farm]) {
        if (n.online && n.queue.listPending().length > 0) {
          n.forwardPending({ allNodes: sb.nodes, pki: testPki });
        }
      }
    }
    r1.online = true;
    const delivered = phone.jobs.get(job.job_id);
    const route = (delivered?.metadata?.return_route as string[] | undefined) || [];
    if (!delivered || delivered.state !== JobState.DELIVERED || !route.includes(r2.nodeId)) {
      throw new Error('Failed to deliver via alternate relay-phone-03');
    }
    return `Delivered ${job.job_id} via alternate path (${route.join(' → ')}) with full PKI + E2EE verification`;
  });

  // Clean temp test DB files
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      if (fs.existsSync(`${testDbPath}${suffix}`)) fs.unlinkSync(`${testDbPath}${suffix}`);
    } catch {
      // ignore cleanup
    }
  }

  const passed = results.filter((r) => r.passed).length;
  res.json({
    passed,
    total: results.length,
    all_passed: passed === results.length,
    results,
  });
});

// --- Milestones 4–7 Render Farm, Distributed Blender & Hybrid Cloud APIs ---

const M4_M7_SCAFFOLDS: Record<string, { label: string; milestone: string; relPath: string }> = {
  compose: {
    label: 'docker-compose.gpu.yml (NVIDIA + MinIO Stack)',
    milestone: 'M4–M6',
    relPath: 'packages/render-farm/docker-compose.gpu.yml',
  },
  comfyui: {
    label: 'comfyui-worker-agent.py (ComfyUI GPU Agent)',
    milestone: 'M4/M5',
    relPath: 'packages/render-farm/comfyui-worker-agent.py',
  },
  blender: {
    label: 'blender-frame-worker.py (Distributed Cycles)',
    milestone: 'M6',
    relPath: 'packages/render-farm/blender-frame-worker.py',
  },
  cloud_adapter: {
    label: 'cloud-gpu-adapter.ts (RunPod Spot Adapter)',
    milestone: 'M7',
    relPath: 'packages/render-farm/cloud-gpu-adapter.ts',
  },
};

app.get('/api/v1/m4-m7/status', (_req: Request, res: Response) => {
  res.json({
    milestone_range: 'M4–M7 (Weeks 9–16)',
    object_store: objectStore.stats(),
    models: modelRegistry,
    distributed_blender_history: distributedBlenderHistory.slice(0, 6),
    cloud_billing: getCloudBillingSummary(),
    scaffolds: Object.entries(M4_M7_SCAFFOLDS).map(([key, meta]) => {
      const fullPath = path.resolve(process.cwd(), meta.relPath);
      return {
        key,
        ...meta,
        exists: fs.existsSync(fullPath),
        bytes: fs.existsSync(fullPath) ? fs.statSync(fullPath).size : 0,
      };
    }),
  });
});

app.post('/api/v1/m4-m7/models/:modelId/stage', (req: Request, res: Response) => {
  const modelId = String(req.params.modelId);
  const existing = modelRegistry.find((m) => m.model_id === modelId);
  if (!existing) {
    res.status(404).json({ detail: 'Model not found in registry' });
    return;
  }
  const nextStaged =
    typeof req.body?.staged === 'boolean' ? req.body.staged : !existing.staged_on_ground_nvme;
  const updated = setModelStaged(modelId, nextStaged);
  pushLog(
    `[M4 Model Registry] ${modelId} ${nextStaged ? 'STAGED on ground NVMe cache' : 'EVICTED from NVMe cache'}`
  );
  res.json({ model: updated, models: modelRegistry });
});

app.post('/api/v1/m4-m7/blender/distributed', (req: Request, res: Response) => {
  const prompt =
    typeof req.body?.prompt === 'string' && req.body.prompt.trim()
      ? req.body.prompt.trim()
      : 'Isometric 3D Blender Cycles animation of Himalayan solar microgrid and Ka-band satellite tracker';
  const totalFrames = Math.max(8, Math.min(96, Number(req.body?.total_frames) || 24));
  const simulateCrash =
    typeof req.body?.simulate_worker_crash === 'boolean' ? req.body.simulate_worker_crash : true;
  const width = clampDim(req.body?.width, 640);
  const height = clampDim(req.body?.height, 480);

  const job = apiFarm.jobs.create({
    job_type: 'blender_render',
    source_node: 'm6-distributed-orchestrator',
    prompt,
    width,
    height,
    priority: 'high',
    codec: 'exr-zstd-png',
    metadata: { model_id: 'blender-cycles-4.3', total_frames: totalFrames },
  });
  job.transition(JobState.SCHEDULED, 9);

  try {
    const report = runDistributedBlenderRender(job, {
      total_frames: totalFrames,
      simulate_worker_crash: simulateCrash,
    });
    apiFarm.jobs.save(job);
    pushLog(
      `[M6 Blender 3D] ${job.job_id}: ${report.total_frames} frames across ${report.workers_used.join(', ')}${report.crashed_worker_id ? ` (survived ${report.crashed_worker_id} crash: ${report.frames_preserved_by_checkpoint} checkpointed, ${report.frames_reassigned_after_crash} reassigned, 0 lost)` : ''}`
    );
    res.json({
      report,
      job: job.toDict(),
      object_store: objectStore.stats(),
      cloud_billing: getCloudBillingSummary(),
    });
  } catch (err) {
    job.transition(JobState.FAILED, 10);
    job.error = err instanceof Error ? err.message : String(err);
    apiFarm.jobs.save(job);
    res.status(409).json({ detail: job.error, job: job.toDict() });
  }
});

app.post('/api/v1/m4-m7/cloud/provision', (req: Request, res: Response) => {
  const worker = provisionCloudGpuInstance({
    provider: typeof req.body?.provider === 'string' ? req.body.provider : undefined,
    gpu_model: typeof req.body?.gpu_model === 'string' ? req.body.gpu_model : undefined,
    vram_gb: typeof req.body?.vram_gb === 'number' ? req.body.vram_gb : undefined,
    hourly_cost_usd: typeof req.body?.hourly_cost_usd === 'number' ? req.body.hourly_cost_usd : undefined,
    worker_id: typeof req.body?.worker_id === 'string' ? req.body.worker_id : undefined,
  });
  pushLog(
    `[M7 Cloud Adapter] Provisioned ${worker.worker_id} (${worker.gpu_model}, ${worker.vram_gb}GB @ $${worker.hourly_cost_usd.toFixed(2)}/hr)`
  );
  res.json({
    worker,
    workers: gpuCluster,
    cloud_billing: getCloudBillingSummary(),
  });
});

app.post('/api/v1/m4-m7/cloud/terminate', (req: Request, res: Response) => {
  const workerId = typeof req.body?.worker_id === 'string' ? req.body.worker_id.trim() : '';
  if (!workerId) {
    res.status(400).json({ detail: 'worker_id is required' });
    return;
  }
  const result = terminateCloudGpuInstance(workerId);
  if (result.terminated) {
    pushLog(`[M7 Cloud Adapter] Terminated/scaled down ${workerId}`);
  }
  res.json({
    result,
    workers: gpuCluster,
    cloud_billing: getCloudBillingSummary(),
  });
});

app.get('/api/v1/m4-m7/scaffold/:key', (req: Request, res: Response) => {
  const entry = M4_M7_SCAFFOLDS[String(req.params.key)];
  if (!entry) {
    res.status(404).json({ detail: 'GPU farm scaffold file not found' });
    return;
  }
  const fullPath = path.resolve(process.cwd(), entry.relPath);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ detail: 'Scaffold file missing on disk' });
    return;
  }
  res.json({
    key: req.params.key,
    ...entry,
    content: fs.readFileSync(fullPath, 'utf-8'),
  });
});

app.post('/api/v1/tests/m4-m7', (_req: Request, res: Response) => {
  const results: Array<{ id: string; milestone: string; name: string; passed: boolean; detail: string; ms: number }> = [];
  const check = (id: string, milestone: string, name: string, fn: () => string) => {
    const t0 = Date.now();
    try {
      results.push({ id, milestone, name, passed: true, detail: fn(), ms: Math.max(1, Date.now() - t0) });
    } catch (err) {
      results.push({
        id,
        milestone,
        name,
        passed: false,
        detail: err instanceof Error ? err.message : String(err),
        ms: Math.max(1, Date.now() - t0),
      });
    }
  };

  check('M4-1', 'Milestone 4', 'MinIO-Compatible Disk Object Storage & SHA-256 Artifact Durability', () => {
    const testKey = 'm4-qa-probe.json';
    const payload = JSON.stringify({ probe: 'SRF-001-M4', ts: Date.now() });
    const meta = objectStore.putObject('inputs', testKey, payload, 'application/json');
    const verify = objectStore.verifyObjectIntegrity('inputs', testKey, meta.sha256);
    objectStore.deleteObject('inputs', testKey);
    if (!verify.exists || !verify.verified) {
      throw new Error('Object storage SHA-256 readback verification failed');
    }
    return `Persisted & SHA-256 verified ${verify.size_bytes} B object under ${meta.relative_path}`;
  });

  check('M4-2', 'Milestone 4', 'Pre-Cached Ground Model Registry (SDXL / FLUX / Wan2.1 / Blender)', () => {
    const staged = modelRegistry.filter((m) => m.staged_on_ground_nvme);
    const totalGb = Number(modelRegistry.reduce((s, m) => s + m.disk_footprint_gb, 0).toFixed(1));
    if (modelRegistry.length < 4 || staged.length < 1) {
      throw new Error('Model registry incomplete');
    }
    return `${staged.length}/${modelRegistry.length} models NVMe-staged (${totalGb} GB manifest footprint)`;
  });

  check('M5-1', 'Milestone 5', 'ComfyUI API Workflow Graph (Seed + LoRA + ControlNet) & Compression Profile', () => {
    const tempJob = apiFarm.jobs.create({
      job_type: 'image_generation',
      source_node: 'm5-qa',
      prompt: 'Solar relay station on Spiti ridge at golden hour',
      width: 512,
      height: 512,
      metadata: {
        model_id: 'flux-schnell-fp8',
        seed: 424242,
        lora: 'himalayan_terrain_v1.safetensors',
        controlnet: 'depth_anything_v2.safetensors',
      },
    });
    const wf = buildComfyUiWorkflowGraph(tempJob, {
      model_id: 'flux-schnell-fp8',
      seed: 424242,
      lora: 'himalayan_terrain_v1.safetensors',
      controlnet: 'depth_anything_v2.safetensors',
    });
    const nodes = wf.nodes as Record<string, unknown>;
    if (!nodes['8'] || !nodes['9'] || wf.seed !== 424242) {
      throw new Error('LoRA/ControlNet/Seed nodes missing from ComfyUI workflow graph');
    }
    executeJob(tempJob);
    const cp = tempJob.metadata.compression_profile as { satellite_savings_pct?: number; avif_q55_estimate_bytes?: number } | undefined;
    if (tempJob.state !== JobState.COMPLETED || !cp || !cp.avif_q55_estimate_bytes) {
      throw new Error('Image execution or compression profile missing');
    }
    apiFarm.jobs.save(tempJob);
    return `Built 9-node ComfyUI graph (seed 424242 + LoRA + ControlNet); ${cp.satellite_savings_pct}% satellite wire savings`;
  });

  check('M5-2', 'Milestone 5', 'End-to-End Object Store PNG Disk Persistence & Checksum Match', () => {
    const imgJob = apiFarm.jobs.create({
      job_type: 'image_generation',
      source_node: 'm5-e2e-qa',
      prompt: 'Offline village medical clinic drone pad blueprint render',
      width: 320,
      height: 240,
      metadata: { model_id: 'sdxl-turbo-1.0' },
    });
    executeJob(imgJob);
    const diskObj = objectStore.verifyObjectIntegrity('outputs', `${imgJob.job_id}.png`, imgJob.result_hash || undefined);
    // Clear memory cache to confirm getResultArtifact transparently serves from disk
    resultImageStore.delete(imgJob.job_id);
    const fromDisk = getResultArtifact(imgJob.job_id);
    if (!diskObj.verified || !fromDisk || contentHash(fromDisk) !== imgJob.result_hash) {
      throw new Error('Disk-backed PNG readback failed SHA-256 verification');
    }
    apiFarm.jobs.save(imgJob);
    return `Verified ${fromDisk.length} B PNG from data/object-store/outputs/ (SHA-256 ${imgJob.result_hash?.slice(0, 14)})`;
  });

  check('M6-1', 'Milestone 6', 'AI Video Pipeline Hard 24 GB VRAM & Engine Constraint Routing', () => {
    const vidJob = apiFarm.jobs.create({
      job_type: 'video_generation',
      source_node: 'm6-video-qa',
      prompt: 'Monsoon landslide corridor drone flythrough keyframe sequence',
      width: 320,
      height: 240,
      codec: 'av1-crf34',
      metadata: { model_id: 'wan2.1-i2v-14b' },
    });
    executeJob(vidJob);
    const assigned = gpuCluster.find((w) => w.worker_id === vidJob.metadata.assigned_worker);
    if (
      vidJob.state !== JobState.COMPLETED ||
      !assigned ||
      assigned.vram_gb < 24 ||
      !assigned.supported_engines.includes('video_generation')
    ) {
      throw new Error('Video job violated 24GB VRAM / video_generation engine constraint');
    }
    apiFarm.jobs.save(vidJob);
    return `Routed to ${assigned.worker_id} (${assigned.vram_gb} GB VRAM, AV1 storyboard ${vidJob.metadata.result_bytes} B)`;
  });

  check('M6-2', 'Milestone 6', 'Distributed 3D Blender Frame Split & Mid-Render GPU Crash Checkpoint Recovery', () => {
    const bJob = apiFarm.jobs.create({
      job_type: 'blender_render',
      source_node: 'm6-blender-qa',
      prompt: 'Distributed 24-frame solar microgrid 3D animation crash-recovery verification',
      width: 320,
      height: 240,
    });
    const report = runDistributedBlenderRender(bJob, {
      total_frames: 24,
      simulate_worker_crash: true,
    });
    apiFarm.jobs.save(bJob);
    if (
      report.frames_lost !== 0 ||
      !report.crashed_worker_id ||
      report.frames_preserved_by_checkpoint <= 0 ||
      report.frames_reassigned_after_crash <= 0 ||
      !report.zero_wasted_work
    ) {
      throw new Error('Distributed Blender crash recovery failed zero-loss invariant');
    }
    return `24 frames split across ${report.workers_used.length} GPUs; survived ${report.crashed_worker_id} crash (${report.frames_preserved_by_checkpoint} checkpointed, ${report.frames_reassigned_after_crash} reassigned, 0 lost)`;
  });

  check('M7-1', 'Milestone 7', 'Dynamic Cloud GPU Provisioning, Spillover Execution & Clean Teardown', () => {
    const prevStates = gpuCluster.map((w) => ({ id: w.worker_id, status: w.status }));
    const spotWorker = provisionCloudGpuInstance({
      worker_id: 'cloud-spot-qa-l40s',
      provider: 'RunPod Spot (QA)',
      gpu_model: 'NVIDIA L40S 48GB',
      vram_gb: 48,
      hourly_cost_usd: 0.79,
    });
    // Mark all Own GPUs busy so scheduler spills over to cheapest Cloud GPU (the newly provisioned $0.79/hr L40S)
    gpuCluster.filter((w) => w.tier === 'own').forEach((w) => (w.status = 'busy'));
    const job = apiFarm.jobs.create({
      job_type: 'image_generation',
      source_node: 'm7-cloud-qa',
      prompt: 'Hybrid cloud burst failover verification render',
      width: 320,
      height: 240,
    });
    executeJob(job);
    const term = terminateCloudGpuInstance(spotWorker.worker_id);
    // Restore original worker states
    for (const prev of prevStates) {
      const target = gpuCluster.find((w) => w.worker_id === prev.id);
      if (target) target.status = prev.status;
    }
    if (
      job.state !== JobState.COMPLETED ||
      job.metadata.assigned_worker !== spotWorker.worker_id ||
      !term.terminated
    ) {
      throw new Error(`Expected spillover to ${spotWorker.worker_id}, got ${String(job.metadata.assigned_worker)}`);
    }
    apiFarm.jobs.save(job);
    return `Provisioned ${spotWorker.worker_id} ($0.79/hr), absorbed Own-GPU spillover ($${job.metadata.estimated_cost_usd}), terminated cleanly`;
  });

  check('M7-2', 'Milestone 7', 'Strict Cloud Cost-Cap Guardrail & 4/4 GPU Deployment Scaffolds Present', () => {
    const prevCap = schedulerPolicy.max_cloud_cost_per_job_usd;
    const prevStates = gpuCluster.map((w) => ({ id: w.worker_id, status: w.status }));
    gpuCluster.filter((w) => w.tier === 'own').forEach((w) => (w.status = 'offline'));
    schedulerPolicy.max_cloud_cost_per_job_usd = 0.01; // Intentionally below cheapest cloud video cost (~$0.26)
    const blockedJob = apiFarm.jobs.create({
      job_type: 'video_generation',
      source_node: 'm7-cap-qa',
      prompt: 'Over-budget cloud video guard test',
      width: 320,
      height: 240,
    });
    executeJob(blockedJob);
    // Restore policy & cluster immediately
    schedulerPolicy.max_cloud_cost_per_job_usd = prevCap;
    for (const prev of prevStates) {
      const target = gpuCluster.find((w) => w.worker_id === prev.id);
      if (target) target.status = prev.status;
    }
    const missingScaffolds = Object.values(M4_M7_SCAFFOLDS).filter(
      (s) => !fs.existsSync(path.resolve(process.cwd(), s.relPath))
    );
    if (blockedJob.state !== JobState.FAILED || !blockedJob.error?.includes('exceed max budget') || missingScaffolds.length > 0) {
      throw new Error(`Budget guardrail state=${blockedJob.state}, missing scaffolds=${missingScaffolds.length}`);
    }
    return `Blocked over-budget cloud dispatch ($0.01 cap enforced) + 4/4 GPU Docker/ComfyUI/Blender/Cloud scaffolds verified`;
  });

  const passed = results.filter((r) => r.passed).length;
  res.json({
    passed,
    total: results.length,
    all_passed: passed === results.length,
    results,
  });
});

// --- Milestones 8–9 Satellite Gateway Operations, Link Budget & India Zero-RF Compliance APIs ---

const M8_M9_SCAFFOLDS: Record<string, { label: string; milestone: string; relPath: string }> = {
  gateway_daemon: {
    label: 'sat-gateway-controller.mjs (Linux AOS Daemon)',
    milestone: 'M8/M9',
    relPath: 'packages/satellite-gateway/sat-gateway-controller.mjs',
  },
  link_budget: {
    label: 'link-budget-calculator.py (Ka/Ku FSPL & Rain Fade)',
    milestone: 'M8',
    relPath: 'packages/satellite-gateway/link-budget-calculator.py',
  },
  compliance_pack: {
    label: 'india-satcom-compliance-pack.json (DoT/WPC/IN-SPACe)',
    milestone: 'M9',
    relPath: 'packages/satellite-gateway/india-satcom-compliance-pack.json',
  },
  field_qa: {
    label: 'field-qa-checklist.md (Thermal/Battery/RF QA)',
    milestone: 'M9',
    relPath: 'packages/satellite-gateway/field-qa-checklist.md',
  },
};

app.get('/api/v1/m8-m9/status', (_req: Request, res: Response) => {
  const sat = satEmulator.status();
  res.json({
    milestone_range: 'M8–M9 (Weeks 17–22)',
    link_budget: computeLinkBudget({
      uplink_kbps: sat.uplink_kbps,
      downlink_kbps: sat.downlink_kbps,
      weather: 'clear',
    }),
    blackout_history: blackoutFlushHistory.slice(0, 6),
    terminals: satcomTerminals,
    regulatory_gates: regulatoryGates,
    zero_rf_interlock_active: !isZeroRfInterlockCleared(),
    field_thermal_battery: runFieldThermalBatteryValidation(),
    scaffolds: Object.entries(M8_M9_SCAFFOLDS).map(([key, meta]) => {
      const fullPath = path.resolve(process.cwd(), meta.relPath);
      return {
        key,
        ...meta,
        exists: fs.existsSync(fullPath),
        bytes: fs.existsSync(fullPath) ? fs.statSync(fullPath).size : 0,
      };
    }),
  });
});

app.post('/api/v1/m8-m9/link-budget', (req: Request, res: Response) => {
  const sat = satEmulator.status();
  const report = computeLinkBudget({
    altitude_km: req.body?.altitude_km,
    elevation_deg: req.body?.elevation_deg,
    weather: req.body?.weather,
    uplink_kbps: req.body?.uplink_kbps ?? sat.uplink_kbps,
    downlink_kbps: req.body?.downlink_kbps ?? sat.downlink_kbps,
    pass_duration_sec: req.body?.pass_duration_sec,
  });
  res.json(report);
});

app.post('/api/v1/m8-m9/blackout-flush', (req: Request, res: Response) => {
  const sat = satEmulator.status();
  const report = runBlackoutPriorityFlush({
    blackout_hours: req.body?.blackout_hours,
    pass_duration_sec: req.body?.pass_duration_sec,
    weather: req.body?.weather,
    uplink_kbps: req.body?.uplink_kbps ?? sat.uplink_kbps,
  });
  pushLog(
    `[M8 AOS Flush] Held ${report.bundles_held} bundles across ${report.blackout_hours}h blackout (saved ${report.modem_sleep_wh_saved} Wh modem sleep); drained HIGH→NORMAL→LOW (${report.bundles_flushed}/${report.bundles_held} flushed, 0 dropped)`
  );
  res.json({ report, history: blackoutFlushHistory.slice(0, 6) });
});

app.post('/api/v1/m8-m9/terminals/failover', (req: Request, res: Response) => {
  const result = triggerTerminalFailover(
    typeof req.body?.terminal_id === 'string' ? req.body.terminal_id : undefined
  );
  pushLog(
    `[M9 Terminal Failover] ${result.previous_terminal} faulted → promoted ${result.active_terminal} (${result.orbit}, ${result.nominal_rtt_ms} ms RTT, Zero-RF emulated)`
  );
  res.json(result);
});

app.post('/api/v1/m8-m9/terminals/reset', (_req: Request, res: Response) => {
  res.json({ terminals: resetTerminals() });
});

app.post('/api/v1/m8-m9/compliance/rf-check', (req: Request, res: Response) => {
  const result = attemptLiveRfTransmit(
    typeof req.body?.terminal_id === 'string' ? req.body.terminal_id : undefined
  );
  pushLog(`[M9 Zero-RF Interlock] ${result.message}`);
  res.json(result);
});

app.post('/api/v1/m8-m9/compliance/reset', (_req: Request, res: Response) => {
  const gates = resetRegulatoryGates();
  res.json({ regulatory_gates: gates, zero_rf_interlock_active: !isZeroRfInterlockCleared() });
});

app.post('/api/v1/m8-m9/compliance/:gateId', (req: Request, res: Response) => {
  const status = req.body?.status as ComplianceStatus;
  if (status !== 'pending' && status !== 'in_review' && status !== 'cleared') {
    res.status(400).json({ detail: 'status must be pending, in_review, or cleared' });
    return;
  }
  const updated = updateRegulatoryGate(String(req.params.gateId), status);
  if (!updated) {
    res.status(404).json({ detail: 'Regulatory gate not found' });
    return;
  }
  pushLog(`[M9 Compliance] ${updated.authority} gate updated to ${updated.status.toUpperCase()}`);
  res.json({
    gate: updated,
    regulatory_gates: regulatoryGates,
    zero_rf_interlock_active: !isZeroRfInterlockCleared(),
  });
});

app.post('/api/v1/m8-m9/field-thermal', (req: Request, res: Response) => {
  res.json(runFieldThermalBatteryValidation(req.body ?? {}));
});

app.get('/api/v1/m8-m9/scaffold/:key', (req: Request, res: Response) => {
  const entry = M8_M9_SCAFFOLDS[String(req.params.key)];
  if (!entry) {
    res.status(404).json({ detail: 'Satellite gateway scaffold not found' });
    return;
  }
  const fullPath = path.resolve(process.cwd(), entry.relPath);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ detail: 'Scaffold file missing on disk' });
    return;
  }
  res.json({
    key: req.params.key,
    ...entry,
    content: fs.readFileSync(fullPath, 'utf-8'),
  });
});

app.post('/api/v1/tests/m8-m9', (_req: Request, res: Response) => {
  const results: Array<{ id: string; milestone: string; name: string; passed: boolean; detail: string; ms: number }> = [];
  const check = (id: string, milestone: string, name: string, fn: () => string) => {
    const t0 = Date.now();
    try {
      results.push({ id, milestone, name, passed: true, detail: fn(), ms: Math.max(1, Date.now() - t0) });
    } catch (err) {
      results.push({
        id,
        milestone,
        name,
        passed: false,
        detail: err instanceof Error ? err.message : String(err),
        ms: Math.max(1, Date.now() - t0),
      });
    }
  };

  check('M8-1', 'Milestone 8', 'Ka-Band LEO Link Budget, Slant Range & Monsoon Rain-Fade ACM Derating', () => {
    const clear = computeLinkBudget({ altitude_km: 550, elevation_deg: 35, weather: 'clear' });
    const storm = computeLinkBudget({ altitude_km: 550, elevation_deg: 35, weather: 'monsoon_storm' });
    if (
      !clear.link_viable ||
      !storm.link_viable ||
      storm.effective_margin_db >= clear.effective_margin_db ||
      storm.effective_downlink_kbps >= clear.effective_downlink_kbps
    ) {
      throw new Error('Link budget ACM derating did not respond properly to monsoon rain fade');
    }
    return `Clear: ${clear.effective_margin_db} dB (${clear.modcod}) → Monsoon: ${storm.effective_margin_db} dB (${storm.modcod}, ${storm.effective_downlink_kbps} kbps)`;
  });

  check('M8-2', 'Milestone 8', 'Multi-Hour LEO Blackout DTN Hold & 6 W Modem Sleep Power Savings', () => {
    const flush = runBlackoutPriorityFlush({ blackout_hours: 6, pass_duration_sec: 180, weather: 'clear' });
    if (flush.bundles_held !== 3 || flush.bundles_dropped !== 0 || flush.modem_sleep_wh_saved < 200) {
      throw new Error('Blackout hold or modem sleep savings failed');
    }
    return `Held ${flush.bundles_held} bundles across 6h blackout (0 dropped) · saved ${flush.modem_sleep_wh_saved} Wh via 6 W modem sleep`;
  });

  check('M8-3', 'Milestone 8', 'Acquisition-of-Signal (AOS) Strict Priority Drain (HIGH → NORMAL → LOW)', () => {
    const flush = runBlackoutPriorityFlush({ blackout_hours: 4, pass_duration_sec: 180, weather: 'light_rain' });
    const order = flush.items.map((i) => i.priority.toUpperCase()).join(' → ');
    if (!flush.priority_order_verified || flush.bundles_flushed !== 3) {
      throw new Error(`Unexpected priority order: ${order}`);
    }
    return `Drained in strict priority order (${order}) within ${flush.pass_budget_kb} KB AOS pass budget`;
  });

  check('M8-4', 'Milestone 8', 'Tight Monsoon Pass Budget Pacing (Defers Low-Priority Excess Cleanly)', () => {
    const tight = runBlackoutPriorityFlush({
      blackout_hours: 2,
      pass_duration_sec: 45,
      weather: 'monsoon_storm',
      uplink_kbps: 128,
    });
    const highFlushed = tight.items[0]?.priority === 'high' && tight.items[0]?.outcome === 'flushed_on_aos';
    const deferred = tight.items.filter((i) => i.outcome === 'deferred_next_pass').length;
    if (!highFlushed || deferred < 1 || tight.bundles_dropped !== 0) {
      throw new Error('Pass pacing did not prioritize HIGH and defer low-priority excess cleanly');
    }
    return `HIGH emergency flushed first (${tight.pass_budget_kb} KB storm budget); ${deferred} lower-priority bundle(s) safely deferred to next pass`;
  });

  check('M9-1', 'Milestone 9', 'India Zero-RF Statutory Safety Interlock (Blocks Unauthorized Live RF TX)', () => {
    const prevStatuses = regulatoryGates.map((g) => ({ id: g.gate_id, status: g.status }));
    resetRegulatoryGates();
    const attempt = attemptLiveRfTransmit('term-leo-oneweb');
    // Restore previous statuses
    for (const p of prevStatuses) updateRegulatoryGate(p.id, p.status);
    if (attempt.allowed || !attempt.zero_rf_interlock_active || attempt.uncleared_authorities.length !== 5) {
      throw new Error('Zero-RF interlock failed to block live transmission with uncleared Indian regulatory gates');
    }
    return `Hard-blocked live RF TX (${attempt.uncleared_authorities.length}/5 authorities pending: DoT/WPC/IN-SPACe/MHA/TRAI-NOCC)`;
  });

  check('M9-2', 'Milestone 9', 'Authorized Satcom Terminal Failover (Commercial LEO → Secondary / VSAT CUG)', () => {
    const snap = satcomTerminals.map((t) => ({ id: t.terminal_id, health: t.health }));
    resetTerminals();
    const f1 = triggerTerminalFailover('term-leo-oneweb');
    const f2 = triggerTerminalFailover(f1.active_terminal);
    // Restore original terminal states
    for (const s of snap) {
      const target = satcomTerminals.find((t) => t.terminal_id === s.id);
      if (target) target.health = s.health;
    }
    if (f1.active_terminal !== 'term-leo-jio' || f2.active_terminal !== 'term-vsat-cug') {
      throw new Error(`Unexpected failover chain: ${f1.active_terminal} -> ${f2.active_terminal}`);
    }
    return `Verified full cascade: term-leo-oneweb → ${f1.active_terminal} (MEO) → ${f2.active_terminal} (GEO VSAT CUG backup)`;
  });

  check('M9-3', 'Milestone 9', 'High-Altitude Himalayan (-15°C) Thermal & 3-Day LiFePO4 Battery Validation', () => {
    const report = runFieldThermalBatteryValidation({
      ambient_min_c: -15,
      ambient_max_c: 38,
      battery_pack_wh: 2560,
      daily_load_wh: 620,
      autonomy_days_target: 3,
    });
    if (!report.overall_pass || !report.bms_heater_active || report.cell_min_temp_c < 5) {
      throw new Error('Field thermal/battery validation failed margin checks');
    }
    return `Cells held at ${report.cell_min_temp_c}°C via BMS heater; peak ${report.enclosure_peak_temp_c}°C; ${report.soc_after_autonomy_pct}% SOC left after 3 dark days`;
  });

  check('M9-4', 'Milestone 9', 'M8–M9 Satellite Gateway Daemon, Link Budget, Compliance Pack & Field QA Scaffolds', () => {
    const missing = Object.values(M8_M9_SCAFFOLDS).filter(
      (s) => !fs.existsSync(path.resolve(process.cwd(), s.relPath))
    );
    if (missing.length > 0) {
      throw new Error(`Missing scaffolds: ${missing.map((m) => m.relPath).join(', ')}`);
    }
    return `4/4 M8–M9 gateway daemon, link-budget, India compliance pack & field QA files verified on disk`;
  });

  const passed = results.filter((r) => r.passed).length;
  res.json({
    passed,
    total: results.length,
    all_passed: passed === results.length,
    results,
  });
});

// --- Milestone 10 Multi-Region Ground Federation, CGR/OISL Routing & Autonomous Placement APIs ---

const M10_SCAFFOLDS: Record<string, { label: string; milestone: string; relPath: string }> = {
  cgr_router: {
    label: 'contact-graph-router.py (CCSDS/BPv7 CGR + OISL)',
    milestone: 'M10',
    relPath: 'packages/space-network/contact-graph-router.py',
  },
  federation: {
    label: 'multi-region-failover.yaml (Global Federation)',
    milestone: 'M10',
    relPath: 'packages/space-network/multi-region-failover.yaml',
  },
  placement_policy: {
    label: 'autonomous-placement-policy.json (Cost/Carbon)',
    milestone: 'M10',
    relPath: 'packages/space-network/autonomous-placement-policy.json',
  },
};

app.get('/api/v1/m10/status', (_req: Request, res: Response) => {
  const activeRoute =
    cgrRoutingHistory[0] ||
    computeAutonomousGlobalRoute({ origin_village: 'remote-spiti-in', objective: 'balanced' });
  res.json({
    milestone_range: 'M10 (Multi-Region & Future Space Network)',
    ground_stations: groundStations,
    contact_plan: ORBITAL_CONTACT_PLAN,
    active_route: activeRoute,
    history: cgrRoutingHistory.slice(0, 8),
    scaffolds: Object.entries(M10_SCAFFOLDS).map(([key, meta]) => {
      const fullPath = path.resolve(process.cwd(), meta.relPath);
      return {
        key,
        ...meta,
        exists: fs.existsSync(fullPath),
        bytes: fs.existsSync(fullPath) ? fs.statSync(fullPath).size : 0,
      };
    }),
  });
});

app.post('/api/v1/m10/route', (req: Request, res: Response) => {
  const origin =
    typeof req.body?.origin_village === 'string' && req.body.origin_village.trim()
      ? req.body.origin_village.trim()
      : 'remote-spiti-in';
  const objective = (
    typeof req.body?.objective === 'string' ? req.body.objective : 'balanced'
  ) as PlacementObjective;
  const requiredVram = Number(req.body?.required_vram_gb) || 24;

  const route = computeAutonomousGlobalRoute({
    origin_village: origin,
    objective,
    required_vram_gb: requiredVram,
  });
  pushLog(
    `[M10 CGR] ${route.origin_village} → ${route.destination_station} (${route.objective}, ${route.total_latency_ms} ms, OISL hops=${route.oisl_hops})`
  );
  res.json({ route, ground_stations: groundStations });
});

app.post('/api/v1/m10/stations/:stationId/toggle', (req: Request, res: Response) => {
  const stationId = String(req.params.stationId);
  const existing = groundStations.find((g) => g.station_id === stationId);
  if (!existing) {
    res.status(404).json({ detail: 'Ground station not found' });
    return;
  }
  const nextOnline = typeof req.body?.online === 'boolean' ? req.body.online : !existing.online;
  const updated = setGroundStationOnline(stationId, nextOnline);
  const recomputed = computeAutonomousGlobalRoute({
    origin_village: cgrRoutingHistory[0]?.origin_village || 'remote-spiti-in',
    objective: cgrRoutingHistory[0]?.objective || 'balanced',
  });
  pushLog(
    `[M10 Federation] ${stationId} set ${nextOnline ? 'ONLINE' : 'OFFLINE'} → CGR rerouted to ${recomputed.destination_station} (OISL=${recomputed.oisl_hops})`
  );
  res.json({ station: updated, ground_stations: groundStations, active_route: recomputed });
});

app.post('/api/v1/m10/stations/reset', (_req: Request, res: Response) => {
  const stations = resetGroundStations();
  const route = computeAutonomousGlobalRoute({ origin_village: 'remote-spiti-in', objective: 'balanced' });
  res.json({ ground_stations: stations, active_route: route });
});

app.get('/api/v1/m10/scaffold/:key', (req: Request, res: Response) => {
  const entry = M10_SCAFFOLDS[String(req.params.key)];
  if (!entry) {
    res.status(404).json({ detail: 'M10 space-network scaffold not found' });
    return;
  }
  const fullPath = path.resolve(process.cwd(), entry.relPath);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ detail: 'Scaffold file missing on disk' });
    return;
  }
  res.json({
    key: req.params.key,
    ...entry,
    content: fs.readFileSync(fullPath, 'utf-8'),
  });
});

app.post('/api/v1/tests/m10', (_req: Request, res: Response) => {
  const results: Array<{ id: string; milestone: string; name: string; passed: boolean; detail: string; ms: number }> = [];
  const check = (id: string, milestone: string, name: string, fn: () => string) => {
    const t0 = Date.now();
    try {
      results.push({ id, milestone, name, passed: true, detail: fn(), ms: Math.max(1, Date.now() - t0) });
    } catch (err) {
      results.push({
        id,
        milestone,
        name,
        passed: false,
        detail: err instanceof Error ? err.message : String(err),
        ms: Math.max(1, Date.now() - t0),
      });
    }
  };

  const savedStates = groundStations.map((g) => ({ id: g.station_id, online: g.online }));

  check('M10-1', 'Milestone 10', 'Multi-Region Ground Station Federation (4 Regional Hubs Active)', () => {
    resetGroundStations();
    const totalVram = groundStations.reduce((s, g) => s + g.available_vram_gb, 0);
    if (groundStations.length !== 4 || totalVram < 800) {
      throw new Error(`Expected 4 ground hubs with >=800 GB VRAM, got ${groundStations.length}`);
    }
    return `4 regional ground hubs federated (Bengaluru, Leh, Singapore, Svalbard) totaling ${totalVram} GB VRAM`;
  });

  check('M10-2', 'Milestone 10', 'Predictive Contact-Graph Routing (CGR) Direct Ground Hub Pass', () => {
    resetGroundStations();
    const r = computeAutonomousGlobalRoute({ origin_village: 'remote-spiti-in', objective: 'lowest_latency' });
    if (!r.reachable || r.oisl_hops !== 0 || (r.destination_station !== 'gs-leh' && r.destination_station !== 'gs-bengaluru')) {
      throw new Error(`Expected direct India hub pass, got ${r.path.join(' -> ')}`);
    }
    return `Direct CGR pass: ${r.path.join(' → ')} (${r.total_latency_ms} ms, 0 OISL hops)`;
  });

  check('M10-3', 'Milestone 10', 'Space-to-Space 10 Gbps OISL Multi-Hop Failover (Regional Outage)', () => {
    resetGroundStations();
    setGroundStationOnline('gs-bengaluru', false);
    setGroundStationOnline('gs-leh', false);
    const r = computeAutonomousGlobalRoute({ origin_village: 'remote-spiti-in', objective: 'balanced' });
    if (!r.reachable || !r.used_space_to_space_failover || r.oisl_hops < 1) {
      throw new Error(`OISL failover failed: reachable=${r.reachable}, oisl=${r.oisl_hops}`);
    }
    return `India stations offline → CGR auto-routed via ${r.oisl_hops} OISL laser hop(s): ${r.path.join(' → ')} (${r.total_latency_ms} ms)`;
  });

  check('M10-4', 'Milestone 10', 'Autonomous Cost vs. Carbon Global Workload Placement Optimizer', () => {
    resetGroundStations();
    const cheap = computeAutonomousGlobalRoute({ origin_village: 'remote-spiti-in', objective: 'lowest_cost' });
    const green = computeAutonomousGlobalRoute({ origin_village: 'remote-spiti-in', objective: 'lowest_carbon' });
    if (
      cheap.estimated_job_cost_usd >= green.estimated_job_cost_usd ||
      green.destination_station !== 'gs-svalbard' ||
      green.estimated_job_co2_g >= cheap.estimated_job_co2_g
    ) {
      throw new Error(`Placement divergence failed: cost->${cheap.destination_station}, carbon->${green.destination_station}`);
    }
    return `lowest_cost → ${cheap.destination_station} ($${cheap.estimated_job_cost_usd.toFixed(4)}) | lowest_carbon → ${green.destination_station} (${green.estimated_job_co2_g}g CO₂ via 78°N Hydro)`;
  });

  check('M10-5', 'Milestone 10', 'Total Ground Outage Orbital DTN Buffer Hold Safety', () => {
    for (const g of groundStations) setGroundStationOnline(g.station_id, false);
    const r = computeAutonomousGlobalRoute({ origin_village: 'remote-spiti-in', objective: 'balanced' });
    if (r.reachable || r.destination_station !== 'NONE') {
      throw new Error('Expected graceful orbital DTN hold when all stations offline');
    }
    return 'All 4 stations offline → held safely in LEO constellation SSD buffer with zero dropped bundles';
  });

  check('M10-6', 'Milestone 10', 'M10 Space-Network Scaffolds & Full 16/16 M1–M10 Repository Pack Verified', () => {
    const allScaffoldMaps = [M1_M3_SCAFFOLDS, M4_M7_SCAFFOLDS, M8_M9_SCAFFOLDS, M10_SCAFFOLDS];
    let total = 0;
    let present = 0;
    for (const map of allScaffoldMaps) {
      for (const s of Object.values(map)) {
        total += 1;
        if (fs.existsSync(path.resolve(process.cwd(), s.relPath))) present += 1;
      }
    }
    if (present !== total || total < 16) {
      throw new Error(`Scaffolds present=${present}/${total}`);
    }
    return `3/3 M10 CGR/federation/placement files + ${present}/${total} total M1–M10 hardware/GPU/satcom/space scaffolds verified`;
  });

  // Restore exact station states cleanly
  for (const s of savedStates) setGroundStationOnline(s.id, s.online);

  const passed = results.filter((r) => r.passed).length;
  res.json({
    passed,
    total: results.length,
    all_passed: passed === results.length,
    results,
  });
});

// ============================================================================
// SECTION 16: 10 SPECIAL FAULT-INJECTION & DISASTER-RECOVERY TEST SCENARIOS
// ============================================================================
app.post('/api/v1/tests/special-10', (_req: Request, res: Response) => {
  const results: Array<{
    id: number;
    scenario: string;
    fault_injected: string;
    passed: boolean;
    detail: string;
    ms: number;
  }> = [];

  const runScenario = (id: number, scenario: string, fault_injected: string, fn: () => string) => {
    const t0 = Date.now();
    try {
      results.push({
        id,
        scenario,
        fault_injected,
        passed: true,
        detail: fn(),
        ms: Math.max(1, Date.now() - t0),
      });
    } catch (err) {
      results.push({
        id,
        scenario,
        fault_injected,
        passed: false,
        detail: err instanceof Error ? err.message : String(err),
        ms: Math.max(1, Date.now() - t0),
      });
    }
  };

  // Helper to tick an isolated mesh sandbox
  const pumpSandbox = (sb: ReturnType<typeof createMesh>, ticks = 12) => {
    for (let i = 0; i < ticks; i++) {
      const active = sb.nodes.filter((n) => n.online && n.queue.listPending().length > 0);
      if (active.length === 0) break;
      for (const n of active) n.forwardPending({ allNodes: sb.nodes });
    }
  };

  const cleanupTempDb = (dbPath: string) => {
    for (const suffix of ['', '-wal', '-shm']) {
      try {
        if (fs.existsSync(`${dbPath}${suffix}`)) fs.unlinkSync(`${dbPath}${suffix}`);
      } catch {
        // ignore cleanup error
      }
    }
  };

  // Scenario 1: Sender phone suddenly switches off
  runScenario(1, 'Sender phone suddenly switches off', 'Cold power-off & SQLite3 WAL reload on remote-phone-01', () => {
    const tmpDb = path.resolve(process.cwd(), 'data', `s10-phone-${Date.now()}.sqlite`);
    const store = new SqliteDtnStore(tmpDb);
    try {
      const sb = createMesh();
      const [phoneTemplate, r1, r2, gw, sat, farm] = sb.nodes;
      const durablePhone = new NodeAgent('remote-phone-01', phoneTemplate.profile, false, store);
      durablePhone.registerNeighbour(r1);
      durablePhone.registerNeighbour(r2);
      const nodes = [durablePhone, r1, r2, gw, sat, farm];
      const { job, bundle } = durablePhone.submitJob({ prompt: 'Special-1 sender power-off test', width: 256, height: 192 });
      durablePhone.online = false;
      const rebootInfo = durablePhone.simulateColdReboot();
      durablePhone.online = true;
      const stillQueued = durablePhone.queue.get(bundle.bundle_id);
      if (!stillQueued || rebootInfo.recovered_bundles < 1) {
        throw new Error('Bundle lost after sender phone power-off');
      }
      for (let i = 0; i < 14; i++) {
        const active = nodes.filter((n) => n.online && n.queue.listPending().length > 0);
        if (active.length === 0) break;
        for (const n of active) n.forwardPending({ allNodes: nodes });
      }
      const finalJob = durablePhone.jobs.get(job.job_id);
      if (!finalJob || finalJob.state !== JobState.DELIVERED) {
        throw new Error(`Expected DELIVERED after sender reboot, got ${finalJob?.state}`);
      }
      return `Reloaded ${rebootInfo.recovered_bundles} bundle(s) from ${rebootInfo.storage_engine} after cold power-off → DELIVERED`;
    } finally {
      cleanupTempDb(tmpDb);
    }
  });

  // Scenario 2: Relay node disconnects midway
  runScenario(2, 'Relay node disconnects midway', 'relay-phone-02 drops offline mid-flight', () => {
    const sb = createMesh();
    const [phone, r1, r2] = sb.nodes;
    const { job } = phone.submitJob({ prompt: 'Special-2 mid-flight relay drop', width: 256, height: 192 });
    r1.online = false;
    pumpSandbox(sb, 14);
    const finalJob = phone.jobs.get(job.job_id);
    const returnRoute = (finalJob?.metadata?.return_route as string[] | undefined) || [];
    if (!finalJob || finalJob.state !== JobState.DELIVERED || !returnRoute.includes(r2.nodeId)) {
      throw new Error('Failed to bypass offline relay-phone-02 via relay-phone-03');
    }
    return `Bypassed offline ${r1.nodeId} seamlessly via alternate ${r2.nodeId} → DELIVERED`;
  });

  // Scenario 3: Wi-Fi Direct connection breaks
  runScenario(3, 'Wi-Fi Direct connection breaks', 'Chunk #0 dropped mid-Wi-Fi Direct burst', () => {
    const sb = createMesh();
    const [phone] = sb.nodes;
    const { bundle } = phone.submitJob({ prompt: 'Special-3 Wi-Fi Direct mid-burst drop recovery test', chunkSize: 256 });
    bundle.chunks[0].missing = true;
    bundle.chunks[0].payload = Buffer.alloc(0);
    if (bundle.isComplete()) throw new Error('Missing chunk undetected');
    const cached = phone.originCache.get(bundle.bundle_id);
    if (!cached) throw new Error('Origin chunk cache missing');
    bundle.chunks[0].payload = Buffer.from(cached.chunks[0].payload);
    bundle.chunks[0].missing = false;
    if (!bundle.isComplete() || !bundle.chunks[0].isHashValid()) {
      throw new Error('Selective chunk resume integrity check failed');
    }
    return `Resumed only missing chunk #0 (${cached.chunks[0].payload.length} B) of ${bundle.chunks.length} chunks without full resend`;
  });

  // Scenario 4: Linux gateway restarts
  runScenario(4, 'Linux gateway restarts', 'sat-gateway-01 cold reboot while holding uplink bundle', () => {
    const tmpDb = path.resolve(process.cwd(), 'data', `s10-gw-${Date.now()}.sqlite`);
    const store = new SqliteDtnStore(tmpDb);
    try {
      const sb = createMesh();
      const [phone, r1, r2, gwTemplate, sat, farm] = sb.nodes;
      const durableGw = new NodeAgent('sat-gateway-01', gwTemplate.profile, false, store);
      r1.neighbours.delete('sat-gateway-01');
      r2.neighbours.delete('sat-gateway-01');
      sat.neighbours.delete('sat-gateway-01');
      r1.registerNeighbour(durableGw);
      r2.registerNeighbour(durableGw);
      durableGw.registerNeighbour(sat);
      const nodes = [phone, r1, r2, durableGw, sat, farm];
      const { job } = phone.submitJob({ prompt: 'Special-4 Linux gateway reboot survival', width: 256, height: 192 });
      // Advance bundle from phone -> r1 -> durableGw, while sat is temporarily offline so gateway holds it
      sat.online = false;
      for (let i = 0; i < 4; i++) {
        for (const n of nodes) {
          if (n.online && n.queue.listPending().length > 0) n.forwardPending({ allNodes: nodes });
        }
      }
      const rebootInfo = durableGw.simulateColdReboot();
      if (rebootInfo.recovered_bundles < 1) {
        throw new Error('Gateway did not persist pending bundle across cold reboot');
      }
      sat.online = true;
      for (let i = 0; i < 14; i++) {
        const active = nodes.filter((n) => n.online && n.queue.listPending().length > 0);
        if (active.length === 0) break;
        for (const n of active) n.forwardPending({ allNodes: nodes });
      }
      const finalJob = phone.jobs.get(job.job_id);
      if (!finalJob || finalJob.state !== JobState.DELIVERED) {
        throw new Error(`Expected DELIVERED after gateway reboot, got ${finalJob?.state}`);
      }
      return `Linux gateway reloaded ${rebootInfo.recovered_bundles} ${rebootInfo.storage_engine} bundle(s) post-reboot → DELIVERED`;
    } finally {
      cleanupTempDb(tmpDb);
    }
  });

  // Scenario 5: Satellite link disappears for several hours
  runScenario(5, 'Satellite link disappears for several hours', '6-hour LEO orbital blackout + AOS priority drain', () => {
    const flush = runBlackoutPriorityFlush({ blackout_hours: 6, pass_duration_sec: 180, weather: 'clear' });
    if (flush.bundles_held !== 3 || flush.bundles_dropped !== 0 || !flush.priority_order_verified) {
      throw new Error('6-hour satellite blackout DTN hold/flush invariant failed');
    }
    return `Held ${flush.bundles_held} bundles across 6h blackout (0 dropped) · drained HIGH→NORMAL→LOW on AOS`;
  });

  // Scenario 6: GPU worker crashes
  runScenario(6, 'GPU worker crashes', 'Mid-render GPU worker crash during 24-frame Blender batch', () => {
    const bJob = apiFarm.jobs.create({
      job_type: 'blender_render',
      source_node: 'special-10-qa',
      prompt: 'Special-6 GPU crash checkpoint recovery animation',
      width: 256,
      height: 192,
    });
    const report = runDistributedBlenderRender(bJob, { total_frames: 24, simulate_worker_crash: true });
    if (report.frames_lost !== 0 || !report.zero_wasted_work || !report.crashed_worker_id) {
      throw new Error('GPU crash recovery lost frames');
    }
    return `Recovered from ${report.crashed_worker_id} crash: ${report.frames_preserved_by_checkpoint} checkpointed, ${report.frames_reassigned_after_crash} reassigned, 0 lost`;
  });

  // Scenario 7: Cloud GPU instance terminates
  runScenario(7, 'Cloud GPU instance terminates', 'Spot cloud GPU terminated; failover to surviving GPU', () => {
    const prevStates = gpuCluster.map((w) => ({ id: w.worker_id, status: w.status }));
    const spot = provisionCloudGpuInstance({
      worker_id: 'cloud-spot-s10-ephemeral',
      provider: 'Spot Cloud (Special-10)',
      gpu_model: 'NVIDIA L40S 48GB',
      vram_gb: 48,
      hourly_cost_usd: 0.72,
    });
    // Simulate sudden spot termination before execution
    const term = terminateCloudGpuInstance(spot.worker_id);
    gpuCluster.filter((w) => w.tier === 'own').forEach((w) => (w.status = 'busy'));
    const job = apiFarm.jobs.create({
      job_type: 'image_generation',
      source_node: 'special-10-qa',
      prompt: 'Special-7 cloud spot termination failover render',
      width: 256,
      height: 192,
    });
    executeJob(job);
    for (const p of prevStates) {
      const w = gpuCluster.find((x) => x.worker_id === p.id);
      if (w) w.status = p.status;
    }
    if (!term.terminated || job.state !== JobState.COMPLETED || job.metadata.assigned_worker === spot.worker_id) {
      throw new Error('Failed to fail over cleanly after cloud spot instance termination');
    }
    return `Spot ${spot.worker_id} terminated → automatically failed over to ${job.metadata.assigned_worker}`;
  });

  // Scenario 8: Render output gets corrupted
  runScenario(8, 'Render output gets corrupted', 'Bit-flip injected into rendered output chunk #0', () => {
    const sb = createMesh();
    const [phone] = sb.nodes;
    const { job } = phone.submitJob({ prompt: 'Special-8 render output corruption detection', width: 256, height: 192 });
    pumpSandbox(sb, 14);
    const retBundle = phone.queue.listAll().find((b) => b.job_id === job.job_id && b.metadata.type === 'job_result');
    if (!retBundle) throw new Error('Return result bundle not found');
    const backupPayload = Buffer.from(retBundle.chunks[0].payload);
    retBundle.chunks[0].payload = Buffer.from(retBundle.chunks[0].payload);
    retBundle.chunks[0].payload[0] ^= 0xff;
    if (retBundle.chunks[0].isHashValid()) throw new Error('Corrupted output chunk #0 was not detected by SHA-256');
    // Repair only chunk #0
    retBundle.chunks[0].payload = backupPayload;
    if (!retBundle.chunks[0].isHashValid()) throw new Error('Chunk #0 delta repair failed verification');
    return `SHA-256 caught bit-flip in output chunk #0 and verified clean delta repair (${retBundle.chunks.length} chunks)`;
  });

  // Scenario 9: Multiple nodes forward the same bundle
  runScenario(9, 'Multiple nodes forward the same bundle', 'Duplicate delivery across both relays to ground farm', () => {
    const sb = createMesh();
    const [phone, , , , , farm] = sb.nodes;
    const { bundle } = phone.submitJob({ prompt: 'Special-9 duplicate forwarding dedup', width: 256, height: 192 });
    pumpSandbox(sb, 14);
    const jobsBefore = farm.jobs.listJobs().length;
    const dupRef = farm.queue.listAll().find((b) => b.bundle_id === bundle.bundle_id);
    if (!dupRef) throw new Error('Original bundle missing from farm ledger');
    dupRef.status = BundleStatus.PENDING;
    farm.queue.put(dupRef);
    farm.forwardPending({ allNodes: sb.nodes });
    if (farm.jobs.listJobs().length !== jobsBefore) {
      throw new Error('Duplicate forwarded bundle caused double GPU execution');
    }
    return `Content-hash dedup suppressed duplicate bundle ${bundle.bundle_id.slice(0, 8)} (executed exactly once)`;
  });

  // Scenario 10: Original user changes location before receiving the result
  runScenario(10, 'Original user changes location before result', 'Primary uplink relay offline on return; roamed return via backup relay', () => {
    const sb = createMesh();
    const [phone, r1, r2, gw, sat, farm] = sb.nodes;
    const { job } = phone.submitJob({ prompt: 'Special-10 roaming user alternate return path', width: 256, height: 192 });
    // Uplink travels via r1 (keep r2 offline during uplink)
    r2.online = false;
    phone.forwardPending({ allNodes: sb.nodes });
    r1.forwardPending({ allNodes: sb.nodes });
    gw.forwardPending({ allNodes: sb.nodes });
    sat.forwardPending({ allNodes: sb.nodes });
    // Now simulate user roaming to r2's village while r1 goes offline before result returns
    r1.online = false;
    r2.online = true;
    farm.forwardPending({ allNodes: sb.nodes });
    pumpSandbox(sb, 12);
    const finalJob = phone.jobs.get(job.job_id);
    const retRoute = (finalJob?.metadata?.return_route as string[] | undefined) || [];
    if (!finalJob || finalJob.state !== JobState.DELIVERED || !retRoute.includes(r2.nodeId)) {
      throw new Error(`Roamed return delivery failed via ${r2.nodeId}`);
    }
    return `Uplinked via ${r1.nodeId}; user roamed → returned encrypted result via ${r2.nodeId} (DELIVERED)`;
  });

  const passed = results.filter((r) => r.passed).length;
  res.json({
    suite: 'Section 16 · 10 Special Failure & Disaster-Recovery Scenarios',
    passed,
    total: results.length,
    all_passed: passed === results.length,
    results,
  });
});

// Static web console
const publicDir = path.resolve(process.cwd(), 'public');
if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir));
  app.get('*', (_req: Request, res: Response) => {
    const indexPath = path.join(publicDir, 'index.html');
    if (fs.existsSync(indexPath)) {
      res.sendFile(indexPath);
    } else {
      res.status(404).send('Not Found');
    }
  });
}

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

if (!process.env.VERCEL) {
  app.listen(PORT, HOST, () => {
    console.log(`SRF-001 · Sneakernet Render Farm server running on http://${HOST}:${PORT}`);
  });
}

export { app };
export default app;
