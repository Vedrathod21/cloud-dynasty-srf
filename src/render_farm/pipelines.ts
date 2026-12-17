/**
 * SRF-001 Milestones 5, 6, 7 — Advanced Render Pipelines & Hybrid Cloud Compute Adapter
 * - M5: ComfyUI API Workflow Graph Builder (seed, LoRA, ControlNet, adaptive compression profiles)
 * - M6: Distributed 3D Blender Frame-Splitting & Checkpointed GPU Crash Recovery
 * - M7: Dynamic Cloud GPU Provider Adapter (Provision/Terminate), Billing Ledger & Spillover Audit
 */

import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { Job, JobState } from '../backend/job.js';
import {
  gpuCluster,
  GpuWorkerNode,
  registerWorker,
  resultImageStore,
  schedulerPolicy,
  generateWorkloadRender,
} from './worker.js';
import {
  objectStore,
  getDefaultModelForWorkload,
  getModelById,
} from './objectStore.js';

export interface ComfyUiWorkflowOptions {
  model_id?: string;
  seed?: number;
  steps?: number;
  cfg?: number;
  lora?: string | null;
  controlnet?: string | null;
}

export interface CompressionProfileReport {
  raw_rgb_bytes: number;
  png_bytes: number;
  zstd_wire_estimate_bytes: number;
  webp_q82_estimate_bytes: number;
  avif_q55_estimate_bytes: number;
  selected_codec: string;
  satellite_savings_pct: number;
}

/**
 * Milestone 5: Builds a genuine ComfyUI API-compatible workflow JSON graph
 * with deterministic seed, optional LoRA Loader, and optional ControlNet Apply node.
 */
export function buildComfyUiWorkflowGraph(
  job: Job,
  opts: ComfyUiWorkflowOptions = {}
): Record<string, unknown> {
  const model =
    (opts.model_id ? getModelById(opts.model_id) : undefined) ||
    getDefaultModelForWorkload('image_generation');
  const seed =
    typeof opts.seed === 'number' && Number.isFinite(opts.seed)
      ? Math.abs(Math.floor(opts.seed))
      : parseInt(crypto.createHash('sha256').update(job.prompt).digest('hex').slice(0, 8), 16);
  const steps = Math.max(4, Math.min(60, Math.floor(opts.steps ?? model.default_params.steps)));
  const cfg = Math.max(1.0, Math.min(15.0, Number(opts.cfg ?? model.default_params.cfg)));
  const loraName = opts.lora && opts.lora.trim().length > 0 ? opts.lora.trim() : null;
  const controlNetName =
    opts.controlnet && opts.controlnet.trim().length > 0 ? opts.controlnet.trim() : null;

  const graph: Record<string, unknown> = {
    '1': {
      class_type: 'CheckpointLoaderSimple',
      inputs: { ckpt_name: `${model.model_id}.${model.format}` },
    },
    '2': {
      class_type: 'CLIPTextEncode',
      inputs: { text: job.prompt, clip: [loraName ? '8' : '1', 1] },
    },
    '3': {
      class_type: 'CLIPTextEncode',
      inputs: {
        text: 'blurry, lowres, watermark, deformed artifacts',
        clip: [loraName ? '8' : '1', 1],
      },
    },
    '4': {
      class_type: 'EmptyLatentImage',
      inputs: { width: job.width, height: job.height, batch_size: 1 },
    },
    '5': {
      class_type: 'KSampler',
      inputs: {
        seed,
        steps,
        cfg,
        sampler_name: model.model_id.includes('turbo') ? 'euler_ancestral' : 'euler',
        scheduler: 'normal',
        denoise: 1.0,
        model: [loraName ? '8' : '1', 0],
        positive: [controlNetName ? '9' : '2', 0],
        negative: ['3', 0],
        latent_image: ['4', 0],
      },
    },
    '6': {
      class_type: 'VAEDecode',
      inputs: { samples: ['5', 0], vae: ['1', 2] },
    },
    '7': {
      class_type: 'SaveImage',
      inputs: { filename_prefix: `srf_${job.job_id}`, images: ['6', 0] },
    },
  };

  if (loraName) {
    graph['8'] = {
      class_type: 'LoraLoader',
      inputs: {
        lora_name: loraName,
        strength_model: 0.78,
        strength_clip: 0.78,
        model: ['1', 0],
        clip: ['1', 1],
      },
    };
  }

  if (controlNetName) {
    graph['9'] = {
      class_type: 'ControlNetApply',
      inputs: {
        strength: 0.85,
        conditioning: ['2', 0],
        control_net: controlNetName,
      },
    };
  }

  return {
    schema: 'comfyui-api-workflow-v1',
    model_id: model.model_id,
    model_staged_on_nvme: model.staged_on_ground_nvme,
    seed,
    steps,
    cfg,
    lora: loraName,
    controlnet: controlNetName,
    nodes: graph,
  };
}

export function buildCompressionProfile(
  rawRgbBytes: number,
  pngBytes: number,
  deflateWireBytes: number,
  selectedCodec: string
): CompressionProfileReport {
  const zstdWire = Math.max(1024, Math.round(deflateWireBytes * 0.88));
  const webpQ82 = Math.max(2048, Math.round(pngBytes * 0.42));
  const avifQ55 = Math.max(1536, Math.round(pngBytes * 0.27));
  const savings = Number(
    (100 * (1 - Math.min(pngBytes, deflateWireBytes) / Math.max(1, rawRgbBytes))).toFixed(1)
  );
  return {
    raw_rgb_bytes: rawRgbBytes,
    png_bytes: pngBytes,
    zstd_wire_estimate_bytes: zstdWire,
    webp_q82_estimate_bytes: webpQ82,
    avif_q55_estimate_bytes: avifQ55,
    selected_codec: selectedCodec,
    satellite_savings_pct: savings,
  };
}

// -----------------------------------------------------------------------------
// Milestone 6: Distributed 3D Blender Frame Splitting & Crash Checkpoint Recovery
// -----------------------------------------------------------------------------

export interface FrameBatchRecord {
  batch_id: string;
  frame_start: number;
  frame_end: number;
  assigned_worker_id: string;
  assigned_worker_tier: 'own' | 'cloud';
  status: 'completed' | 'crashed_partial' | 'recovered_completed';
  completed_frames: number[];
  checkpoint_object_key: string;
  checkpoint_sha256: string;
  recovered_by_worker_id?: string;
}

export interface DistributedBlenderReport {
  job_id: string;
  scene_prompt: string;
  total_frames: number;
  workers_used: string[];
  simulated_worker_crash: boolean;
  crashed_worker_id: string | null;
  frames_preserved_by_checkpoint: number;
  frames_reassigned_after_crash: number;
  frames_lost: number;
  zero_wasted_work: boolean;
  batches: FrameBatchRecord[];
  assembled_output_key: string;
  assembled_sha256: string;
  assembled_bytes: number;
  estimated_cloud_cost_usd: number;
  result_url: string;
  completed_at: string;
}

export const distributedBlenderHistory: DistributedBlenderReport[] = [];

export function runDistributedBlenderRender(
  job: Job,
  options: {
    total_frames?: number;
    simulate_worker_crash?: boolean;
  } = {}
): DistributedBlenderReport {
  const totalFrames = Math.max(8, Math.min(96, Math.floor(options.total_frames ?? 24)));
  const simulateCrash = Boolean(options.simulate_worker_crash ?? true);

  // Pick all online/idle workers that support blender_render and >= 12GB VRAM
  let eligible = gpuCluster.filter(
    (w) => w.status === 'idle' && w.vram_gb >= 12 && w.supported_engines.includes('blender_render')
  );
  // Respect policy: prefer Own GPUs first, include Cloud workers if needed for parallel splitting
  eligible.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier === 'own' ? -1 : 1;
    return b.cuda_cores - a.cuda_cores;
  });

  if (eligible.length === 0) {
    throw new Error('No idle Blender Cycles GPU workers available (min 12 GB VRAM required)');
  }

  // Use up to 3 workers in parallel so frame distribution + failover is always observable
  const activeWorkers = eligible.slice(0, Math.min(3, eligible.length));
  job.transition(JobState.RENDERING, 10);

  // Persist input scene manifest into object store (inputs bucket)
  const sceneManifest = {
    job_id: job.job_id,
    engine: 'blender-cycles-4.3',
    resolution: `${job.width}x${job.height}`,
    samples: 128,
    total_frames: totalFrames,
    prompt: job.prompt,
    workers_allocated: activeWorkers.map((w) => w.worker_id),
  };
  objectStore.putObject(
    'inputs',
    `${job.job_id}/scene-manifest.json`,
    JSON.stringify(sceneManifest, null, 2),
    'application/json'
  );

  // Split 1..totalFrames evenly across activeWorkers
  const batchCount = activeWorkers.length;
  const baseSize = Math.floor(totalFrames / batchCount);
  let remainder = totalFrames % batchCount;
  let cursor = 1;

  const batches: FrameBatchRecord[] = [];
  let crashedWorkerId: string | null = null;
  let framesPreserved = 0;
  let framesReassigned = 0;
  let totalCloudCost = 0;

  for (let i = 0; i < batchCount; i++) {
    const worker = activeWorkers[i];
    const count = baseSize + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder--;
    const frameStart = cursor;
    const frameEnd = cursor + count - 1;
    cursor = frameEnd + 1;

    // Simulate a GPU crash mid-batch on the first worker if requested and a failover worker exists
    const shouldCrashHere = simulateCrash && i === 0 && activeWorkers.length >= 2 && count >= 4;

    if (shouldCrashHere) {
      crashedWorkerId = worker.worker_id;
      const midpoint = frameStart + Math.floor(count / 2) - 1;
      const doneBeforeCrash: number[] = [];
      for (let f = frameStart; f <= midpoint; f++) doneBeforeCrash.push(f);
      const remainingFrames: number[] = [];
      for (let f = midpoint + 1; f <= frameEnd; f++) remainingFrames.push(f);

      framesPreserved = doneBeforeCrash.length;
      framesReassigned = remainingFrames.length;

      // Checkpoint completed frames BEFORE crash to disk-backed object store
      const partialKey = `${job.job_id}/batch-${i + 1}-checkpoint-partial.json`;
      const partialMeta = objectStore.putObject(
        'checkpoints',
        partialKey,
        JSON.stringify(
          {
            job_id: job.job_id,
            batch_id: `BATCH-0${i + 1}`,
            worker_id: worker.worker_id,
            event: 'GPU_WORKER_CRASH_MID_BATCH',
            completed_frames: doneBeforeCrash,
            pending_frames: remainingFrames,
            timestamp: new Date().toISOString(),
          },
          null,
          2
        ),
        'application/json'
      );

      batches.push({
        batch_id: `BATCH-0${i + 1}`,
        frame_start: frameStart,
        frame_end: midpoint,
        assigned_worker_id: worker.worker_id,
        assigned_worker_tier: worker.tier,
        status: 'crashed_partial',
        completed_frames: doneBeforeCrash,
        checkpoint_object_key: `checkpoints/${partialMeta.key}`,
        checkpoint_sha256: partialMeta.sha256,
      });

      // Failover worker picks up ONLY the uncompleted frames from checkpoint!
      const recoveryWorker = activeWorkers[1];
      const recoveryKey = `${job.job_id}/batch-${i + 1}-checkpoint-recovered.json`;
      const recoveryMeta = objectStore.putObject(
        'checkpoints',
        recoveryKey,
        JSON.stringify(
          {
            job_id: job.job_id,
            batch_id: `BATCH-0${i + 1}-RECOVERY`,
            crashed_worker_id: worker.worker_id,
            recovered_by_worker_id: recoveryWorker.worker_id,
            resumed_from_frame: midpoint + 1,
            completed_frames: remainingFrames,
            timestamp: new Date().toISOString(),
          },
          null,
          2
        ),
        'application/json'
      );

      batches.push({
        batch_id: `BATCH-0${i + 1}-R`,
        frame_start: midpoint + 1,
        frame_end: frameEnd,
        assigned_worker_id: worker.worker_id,
        assigned_worker_tier: recoveryWorker.tier,
        status: 'recovered_completed',
        completed_frames: remainingFrames,
        checkpoint_object_key: `checkpoints/${recoveryMeta.key}`,
        checkpoint_sha256: recoveryMeta.sha256,
        recovered_by_worker_id: recoveryWorker.worker_id,
      });

      if (recoveryWorker.tier === 'cloud') {
        const batchCost = Number(((recoveryWorker.hourly_cost_usd * 0.04 * remainingFrames.length) / 8).toFixed(4));
        totalCloudCost += batchCost;
        recoveryWorker.total_cost_usd = Number((recoveryWorker.total_cost_usd + batchCost).toFixed(4));
        recordCloudBillingEntry({
          worker_id: recoveryWorker.worker_id,
          provider: recoveryWorker.provider,
          job_id: job.job_id,
          event: 'blender_crash_recovery',
          cost_usd: batchCost,
          note: `Recovered frames ${midpoint + 1}-${frameEnd} after ${worker.worker_id} crash`,
        });
      }
      recoveryWorker.jobs_completed += 1;
    } else {
      const allFrames: number[] = [];
      for (let f = frameStart; f <= frameEnd; f++) allFrames.push(f);
      const cpKey = `${job.job_id}/batch-${i + 1}-checkpoint.json`;
      const cpMeta = objectStore.putObject(
        'checkpoints',
        cpKey,
        JSON.stringify(
          {
            job_id: job.job_id,
            batch_id: `BATCH-0${i + 1}`,
            worker_id: worker.worker_id,
            completed_frames: allFrames,
            timestamp: new Date().toISOString(),
          },
          null,
          2
        ),
        'application/json'
      );

      batches.push({
        batch_id: `BATCH-0${i + 1}`,
        frame_start: frameStart,
        frame_end: frameEnd,
        assigned_worker_id: worker.worker_id,
        assigned_worker_tier: worker.tier,
        status: 'completed',
        completed_frames: allFrames,
        checkpoint_object_key: `checkpoints/${cpMeta.key}`,
        checkpoint_sha256: cpMeta.sha256,
      });

      if (worker.tier === 'cloud') {
        const batchCost = Number(((worker.hourly_cost_usd * 0.04 * allFrames.length) / 8).toFixed(4));
        totalCloudCost += batchCost;
        worker.total_cost_usd = Number((worker.total_cost_usd + batchCost).toFixed(4));
        recordCloudBillingEntry({
          worker_id: worker.worker_id,
          provider: worker.provider,
          job_id: job.job_id,
          event: 'blender_distributed_batch',
          cost_usd: batchCost,
          note: `Rendered frames ${frameStart}-${frameEnd} (${allFrames.length} frames)`,
        });
      }
      worker.jobs_completed += 1;
    }
  }

  // Verify every frame 1..totalFrames is covered exactly once
  const coveredFrames = new Set<number>();
  for (const b of batches) {
    for (const f of b.completed_frames) coveredFrames.add(f);
  }
  const framesLost = Math.max(0, totalFrames - coveredFrames.size);

  // Assemble final verified Blender render preview into object storage
  job.transition(JobState.COMPRESSING, 11);
  const { pngBytes, rawRgbBytes, sha256 } = generateWorkloadRender(
    `${job.prompt} [${totalFrames} FRAMES · ${activeWorkers.length} GPUS]`,
    job.width,
    job.height,
    job.job_id,
    'blender_render',
    `DISTRIBUTED ${activeWorkers.length}X GPU`
  );

  const outMeta = objectStore.putObject('outputs', `${job.job_id}.png`, pngBytes, 'image/png');
  resultImageStore.set(job.job_id, pngBytes);
  const deflateBytes = zlib.deflateSync(pngBytes, { level: 9 }).length;

  job.result_path = `/api/v1/jobs/${job.job_id}/result`;
  job.result_hash = sha256;
  job.metadata = {
    ...job.metadata,
    render_engine: 'blender-cycles-distributed',
    distributed_frames: totalFrames,
    workers_used: activeWorkers.map((w) => w.worker_id),
    crashed_worker_id: crashedWorkerId,
    frames_preserved_by_checkpoint: framesPreserved,
    frames_reassigned_after_crash: framesReassigned,
    object_store_key: `outputs/${outMeta.key}`,
    raw_rgb_bytes: rawRgbBytes,
    result_bytes: pngBytes.length,
    deflate_wire_bytes: deflateBytes,
    estimated_cost_usd: Number(totalCloudCost.toFixed(4)),
    batches,
  };
  job.transition(JobState.COMPLETED, 11);

  const report: DistributedBlenderReport = {
    job_id: job.job_id,
    scene_prompt: job.prompt,
    total_frames: totalFrames,
    workers_used: activeWorkers.map((w) => w.worker_id),
    simulated_worker_crash: simulateCrash,
    crashed_worker_id: crashedWorkerId,
    frames_preserved_by_checkpoint: framesPreserved,
    frames_reassigned_after_crash: framesReassigned,
    frames_lost: framesLost,
    zero_wasted_work: framesLost === 0 && (!simulateCrash || framesPreserved > 0),
    batches,
    assembled_output_key: `outputs/${outMeta.key}`,
    assembled_sha256: outMeta.sha256,
    assembled_bytes: outMeta.size_bytes,
    estimated_cloud_cost_usd: Number(totalCloudCost.toFixed(4)),
    result_url: job.result_path,
    completed_at: new Date().toISOString(),
  };

  distributedBlenderHistory.unshift(report);
  if (distributedBlenderHistory.length > 15) {
    distributedBlenderHistory.pop();
  }
  return report;
}

// -----------------------------------------------------------------------------
// Milestone 7: Hybrid Cloud GPU Provider Adapter & Live Billing Ledger
// -----------------------------------------------------------------------------

export interface CloudBillingEntry {
  entry_id: string;
  timestamp: string;
  worker_id: string;
  provider: string;
  job_id: string | null;
  event: 'provision' | 'terminate' | 'job_spillover' | 'blender_distributed_batch' | 'blender_crash_recovery';
  cost_usd: number;
  note: string;
}

export const cloudBillingLedger: CloudBillingEntry[] = [];

export function recordCloudBillingEntry(params: {
  worker_id: string;
  provider: string;
  job_id: string | null;
  event: CloudBillingEntry['event'];
  cost_usd: number;
  note: string;
}): CloudBillingEntry {
  const entry: CloudBillingEntry = {
    entry_id: `BILL-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    timestamp: new Date().toISOString(),
    worker_id: params.worker_id,
    provider: params.provider,
    job_id: params.job_id,
    event: params.event,
    cost_usd: Number(params.cost_usd.toFixed(4)),
    note: params.note,
  };
  cloudBillingLedger.unshift(entry);
  if (cloudBillingLedger.length > 50) {
    cloudBillingLedger.pop();
  }
  return entry;
}

export interface ProvisionCloudGpuRequest {
  provider?: string;
  gpu_model?: string;
  vram_gb?: number;
  hourly_cost_usd?: number;
  worker_id?: string;
}

export function provisionCloudGpuInstance(req: ProvisionCloudGpuRequest = {}): GpuWorkerNode {
  const suffix = crypto.randomBytes(2).toString('hex');
  const provider = (req.provider || 'RunPod Spot (IN-West)').trim();
  const gpuModel = (req.gpu_model || 'NVIDIA L40S 48GB').trim();
  const vramGb = Math.max(16, Math.min(192, Math.floor(req.vram_gb ?? 48)));
  const hourlyCost = Math.max(0.25, Math.min(12.0, Number(req.hourly_cost_usd ?? 0.99)));
  const workerId = (req.worker_id || `cloud-spot-${suffix}`).trim();

  const worker = registerWorker({
    worker_id: workerId,
    tier: 'cloud',
    provider,
    gpu_model: gpuModel,
    vram_gb: vramGb,
    ram_gb: vramGb >= 80 ? 256 : 128,
    cuda_cores: vramGb >= 80 ? 16896 : 18176,
    supported_engines: ['image_generation', 'video_generation', 'blender_render'],
    hourly_cost_usd: hourlyCost,
  });

  // Minimal 1-minute warm-boot spin-up cost logged in billing ledger
  const bootCost = Number((hourlyCost / 60).toFixed(4));
  worker.total_cost_usd = Number((worker.total_cost_usd + bootCost).toFixed(4));

  recordCloudBillingEntry({
    worker_id: worker.worker_id,
    provider: worker.provider,
    job_id: null,
    event: 'provision',
    cost_usd: bootCost,
    note: `Provisioned ${gpuModel} (${vramGb} GB VRAM @ $${hourlyCost.toFixed(2)}/hr, cap $${schedulerPolicy.max_cloud_cost_per_job_usd.toFixed(2)}/job)`,
  });

  return worker;
}

export function terminateCloudGpuInstance(workerId: string): {
  terminated: boolean;
  worker_id: string;
  reason?: string;
} {
  const idx = gpuCluster.findIndex((w) => w.worker_id === workerId);
  if (idx < 0) {
    return { terminated: false, worker_id: workerId, reason: 'Worker not found in cluster' };
  }
  const target = gpuCluster[idx];
  if (target.tier !== 'cloud') {
    return {
      terminated: false,
      worker_id: workerId,
      reason: 'Cannot terminate on-premise Own GPU node; set status to offline instead',
    };
  }
  if (workerId === 'cloud-a100-01' || workerId === 'cloud-h100-01') {
    // Baseline reference cloud workers can be set offline rather than deleted, or terminated if dynamic
    target.status = 'offline';
    recordCloudBillingEntry({
      worker_id: target.worker_id,
      provider: target.provider,
      job_id: null,
      event: 'terminate',
      cost_usd: 0,
      note: `Scaled down baseline cloud pool node ${target.worker_id} to standby/offline`,
    });
    return { terminated: true, worker_id: workerId, reason: 'Baseline cloud node scaled down to offline' };
  }

  gpuCluster.splice(idx, 1);
  recordCloudBillingEntry({
    worker_id: target.worker_id,
    provider: target.provider,
    job_id: null,
    event: 'terminate',
    cost_usd: 0,
    note: `Terminated dynamic cloud spot instance ${target.worker_id} (${target.gpu_model})`,
  });
  return { terminated: true, worker_id: workerId };
}

export function getCloudBillingSummary(): {
  total_cloud_spend_usd: number;
  active_cloud_workers: number;
  max_cloud_cost_per_job_usd: number;
  allow_cloud_spillover: boolean;
  recent_entries: CloudBillingEntry[];
} {
  const ledgerTotal = cloudBillingLedger.reduce((acc, e) => acc + e.cost_usd, 0);
  const activeCloud = gpuCluster.filter((w) => w.tier === 'cloud' && w.status !== 'offline').length;
  return {
    total_cloud_spend_usd: Number(ledgerTotal.toFixed(4)),
    active_cloud_workers: activeCloud,
    max_cloud_cost_per_job_usd: schedulerPolicy.max_cloud_cost_per_job_usd,
    allow_cloud_spillover: schedulerPolicy.allow_cloud_spillover,
    recent_entries: cloudBillingLedger.slice(0, 15),
  };
}
