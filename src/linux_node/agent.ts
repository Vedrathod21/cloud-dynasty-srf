/**
 * SRF-001 Linux / Android / Satellite DTN Node Agent
 * Supports 5-hop store-carry-forward routing:
 *   remote-phone-01 ↔ relay-phone-02 ↔ sat-gateway-01 ↔ leo-sat-bridge ↔ ground-gpu-farm
 * with AES-256-GCM end-to-end encryption, Ed25519 signatures, LEO contact window gating,
 * and selective delta chunk recovery.
 */

import {
  DeviceIdentity,
  contentHash,
  decryptPayload,
  deriveMeshSessionKey,
  encryptPayload,
  generateIdentity,
} from '../security/identity.js';
import { Bundle, BundleStatus, PersistentQueue, createBundle } from '../networking/bundle.js';
import { Job, JobDict, JobRegistry, JobState, WorkloadType } from '../backend/job.js';
import { executeJob, resultImageStore } from '../render_farm/worker.js';
import { SatelliteLinkEmulator } from '../satellite_gateway/linkEmulator.js';

export type NodeRole =
  | 'edge_phone'
  | 'relay_phone'
  | 'sat_gateway'
  | 'leo_satellite'
  | 'render_farm';

export interface NodeHardwareProfile {
  role: NodeRole;
  label: string;
  transport: string;
  location: string;
  battery_pct: number;
  storage_mb: number;
}

// Shared mesh epoch secret for E2EE session key derivation between endpoints
const MESH_EPOCH_SECRET = Buffer.from('SRF-001-CLOUD-DYNASTY-E2EE-EPOCH-2026', 'utf-8');

export class NodeAgent {
  readonly nodeId: string;
  readonly isRenderWorker: boolean;
  readonly profile: NodeHardwareProfile;
  readonly identity: DeviceIdentity;
  readonly queue: PersistentQueue;
  readonly jobs: JobRegistry;
  readonly neighbours = new Map<string, NodeAgent>();
  // Keeps pristine copies of originally created bundles so selective delta chunk retransmission works
  readonly originCache = new Map<string, Bundle>();

  constructor(nodeId: string, profile: NodeHardwareProfile, isRenderWorker = false) {
    this.nodeId = nodeId;
    this.profile = profile;
    this.isRenderWorker = isRenderWorker;
    this.identity = generateIdentity(nodeId);
    this.queue = new PersistentQueue();
    this.jobs = new JobRegistry();
  }

  registerNeighbour(other: NodeAgent): void {
    this.neighbours.set(other.nodeId, other);
    other.neighbours.set(this.nodeId, this);
  }

  submitJob(params: {
    prompt: string;
    job_type?: WorkloadType;
    width?: number;
    height?: number;
    priority?: string;
    codec?: string;
    chunkSize?: number;
    destination?: string;
  }): { job: Job; bundle: Bundle } {
    const width = params.width ?? 640;
    const height = params.height ?? 480;
    const destination = params.destination ?? 'ground-gpu-farm';
    const jobType: WorkloadType = params.job_type ?? 'image_generation';

    const job = this.jobs.create({
      job_type: jobType,
      source_node: this.nodeId,
      prompt: params.prompt,
      width,
      height,
      priority: params.priority ?? 'normal',
      codec: params.codec ?? 'zstd-png',
    });
    job.transition(JobState.PACKAGED, 2);

    // End-to-end AES-256-GCM encrypt the job specification so intermediate relay phones cannot read it
    const plaintext = Buffer.from(JSON.stringify(job.toDict()), 'utf-8');
    const e2eeKey = deriveMeshSessionKey(this.nodeId, destination, MESH_EPOCH_SECRET);
    const envelope = encryptPayload(plaintext, e2eeKey);

    const bundle = createBundle({
      jobId: job.job_id,
      source: this.nodeId,
      destination,
      payload: envelope.ciphertext,
      identity: this.identity,
      chunkSize: params.chunkSize ?? 512,
      priority: params.priority ?? 'normal',
      metadata: {
        type: 'job_submission',
        job_type: jobType,
        e2ee_algorithm: envelope.algorithm,
        iv_b64: envelope.iv_b64,
        auth_tag_b64: envelope.auth_tag_b64,
        plaintext_sha256: contentHash(plaintext),
      },
    });

    this.originCache.set(bundle.bundle_id, Bundle.fromDict(bundle.toDict()));
    this.queue.put(bundle);
    job.transition(JobState.QUEUED, 3);
    this.jobs.save(job);
    return { job, bundle };
  }

  private isDestination(bundle: Bundle): boolean {
    if (bundle.destination_node === this.nodeId) return true;
    if (
      this.isRenderWorker &&
      (bundle.destination_node === 'ground-gpu-farm' ||
        bundle.destination_node === 'render-farm' ||
        bundle.destination_node === 'farm')
    ) {
      return true;
    }
    return false;
  }

  /**
   * Deterministic next-hop selection across our linear 5-hop sneakernet + satellite topology
   * without bouncing back to the previous hop.
   */
  private chooseNextHop(bundle: Bundle, orderedPath: string[]): NodeAgent | null {
    const myIdx = orderedPath.indexOf(this.nodeId);
    const destIdx = orderedPath.indexOf(bundle.destination_node);
    if (myIdx !== -1 && destIdx !== -1 && myIdx !== destIdx) {
      const step = destIdx > myIdx ? 1 : -1;
      const targetId = orderedPath[myIdx + step];
      const peer = this.neighbours.get(targetId);
      if (peer) return peer;
    }

    // Fallback to generic neighbour routing
    const candidates = Array.from(this.neighbours.values());
    const lastHop = bundle.route_trace[bundle.route_trace.length - 2];
    return candidates.find((n) => n.nodeId !== lastHop) ?? candidates[0] ?? null;
  }

  forwardPending(options?: {
    orderedPath?: string[];
    satEmulator?: SatelliteLinkEmulator;
    enforceSatelliteWindow?: boolean;
    onLog?: (msg: string) => void;
  }): number {
    let forwarded = 0;
    const orderedPath = options?.orderedPath ?? [
      'remote-phone-01',
      'relay-phone-02',
      'sat-gateway-01',
      'leo-sat-bridge',
      'ground-gpu-farm',
    ];

    for (const bundle of this.queue.listPending()) {
      // Block forwarding if chunks were corrupted/dropped until recovered
      if (!bundle.isComplete()) {
        bundle.status = BundleStatus.CORRUPTED;
        this.queue.put(bundle);
        options?.onLog?.(
          `[Fault] ${this.nodeId} halted bundle ${bundle.bundle_id.slice(0, 8)} — damaged chunk(s): ${bundle.damagedChunkIds().join(', ')}`
        );
        continue;
      }

      if (this.isDestination(bundle)) {
        this.receiveBundle(bundle, options?.onLog);
        forwarded += 1;
        continue;
      }

      const nextHop = this.chooseNextHop(bundle, orderedPath);
      if (!nextHop || bundle.hop_count >= bundle.max_hops) {
        continue;
      }

      // Check satellite contact window whenever crossing into or out of LEO satellite bridge
      const crossesSatellite =
        this.profile.role === 'leo_satellite' || nextHop.profile.role === 'leo_satellite';
      if (crossesSatellite && options?.satEmulator && options.enforceSatelliteWindow) {
        if (!options.satEmulator.isLinkUp()) {
          bundle.status = BundleStatus.HELD_NO_CONTACT;
          this.queue.put(bundle);
          options.onLog?.(
            `[DTN Hold] ${this.nodeId} holding bundle ${bundle.bundle_id.slice(0, 8)} — LEO satellite window closed`
          );
          continue;
        }
        const direction = nextHop.profile.role === 'leo_satellite' ? 'up' : 'down';
        const txBytes = bundle.chunks.reduce((sum, c) => sum + c.payload.length, 0);
        const satTx = options.satEmulator.send(Buffer.alloc(Math.min(65536, txBytes), 0x53), direction);
        if (!satTx.accepted) {
          bundle.status = BundleStatus.HELD_NO_CONTACT;
          this.queue.put(bundle);
          options.onLog?.(
            `[Sat Retry] ${this.nodeId} → ${nextHop.nodeId} frame dropped (${satTx.reason}) — kept in DTN queue`
          );
          continue;
        }
      }

      const nextBundle = Bundle.fromDict(bundle.toDict());
      nextBundle.hop_count += 1;
      nextBundle.status = BundleStatus.IN_TRANSIT;
      if (!nextBundle.route_trace.includes(nextHop.nodeId)) {
        nextBundle.route_trace.push(nextHop.nodeId);
      }

      if (nextHop.queue.get(nextBundle.bundle_id) === null) {
        nextHop.queue.put(nextBundle);
      }
      this.queue.markDelivered(bundle.bundle_id);

      const linkType = crossesSatellite
        ? 'LEO Satcom'
        : this.profile.role === 'edge_phone'
          ? 'BLE + Wi-Fi Direct'
          : 'Wi-Fi Direct / MANET';
      options?.onLog?.(
        `[Hop ${nextBundle.hop_count}] ${this.nodeId} → ${nextHop.nodeId} via ${linkType} (bundle ${bundle.bundle_id.slice(0, 8)}, ${bundle.chunks.length} chunks)`
      );
      forwarded += 1;
    }

    return forwarded;
  }

  private receiveBundle(bundle: Bundle, onLog?: (msg: string) => void): void {
    if (!bundle.isComplete()) return;
    let payload = bundle.reassemble();

    // Decrypt AES-256-GCM end-to-end payload if encrypted
    if (
      bundle.metadata.e2ee_algorithm === 'AES-256-GCM' &&
      typeof bundle.metadata.iv_b64 === 'string' &&
      typeof bundle.metadata.auth_tag_b64 === 'string'
    ) {
      try {
        const key = deriveMeshSessionKey(bundle.source_node, this.nodeId, MESH_EPOCH_SECRET);
        payload = decryptPayload(payload, key, bundle.metadata.iv_b64, bundle.metadata.auth_tag_b64);
      } catch (err) {
        bundle.status = BundleStatus.FAILED;
        this.queue.put(bundle);
        onLog?.(
          `[Security] ${this.nodeId} rejected bundle ${bundle.bundle_id.slice(0, 8)} — AES-256-GCM auth tag verification failed (${err instanceof Error ? err.message : 'tampered'})`
        );
        return;
      }
    }

    // Return path: compressed binary render result delivered back to original phone
    if (bundle.metadata.type === 'job_result') {
      const jobId =
        typeof bundle.metadata.original_job === 'string'
          ? bundle.metadata.original_job
          : bundle.job_id;
      let job = this.jobs.get(jobId);
      if (!job) {
        job = new Job({
          job_id: jobId,
          job_type: 'image_generation',
          source_node: this.nodeId,
          prompt: '',
        });
      }
      resultImageStore.set(jobId, payload);
      job.result_path = `/api/v1/jobs/${jobId}/result`;
      job.result_hash = contentHash(payload);
      job.metadata = {
        ...job.metadata,
        ...(typeof bundle.metadata.render_summary === 'object' && bundle.metadata.render_summary
          ? (bundle.metadata.render_summary as Record<string, unknown>)
          : {}),
        delivered_bytes: payload.length,
        e2ee_verified: true,
        return_route: bundle.route_trace,
      };
      job.transition(JobState.DELIVERED, 14);
      this.jobs.save(job);
      this.queue.markDelivered(bundle.bundle_id);
      onLog?.(
        `[Delivered] ${this.nodeId} decrypted & verified ${jobId} (${payload.length} B, SHA-256 ${job.result_hash.slice(0, 12)})`
      );
      return;
    }

    // Forward path: job submission arrives at ground GPU render farm
    let data: JobDict;
    try {
      data = JSON.parse(payload.toString('utf-8')) as JobDict;
    } catch {
      this.queue.markDelivered(bundle.bundle_id);
      return;
    }

    if (bundle.metadata.type === 'job_submission') {
      let job = Job.fromDict(data);
      job.transition(JobState.RECEIVED, 8);
      this.jobs.save(job);

      if (this.isRenderWorker) {
        job.transition(JobState.SCHEDULED, 9);
        this.jobs.save(job);
        job = executeJob(job);
        this.jobs.save(job);
        onLog?.(
          `[GPU Farm] ${this.nodeId} rendered ${job.job_id} (${job.job_type}) on ${String(job.metadata.assigned_gpu ?? 'GPU')}`
        );

        const resultBytes = resultImageStore.get(job.job_id);
        if (job.state === JobState.COMPLETED && resultBytes) {
          const returnKey = deriveMeshSessionKey(this.nodeId, job.source_node, MESH_EPOCH_SECRET);
          const envelope = encryptPayload(resultBytes, returnKey);
          const returnBundle = createBundle({
            jobId: job.job_id,
            source: this.nodeId,
            destination: job.source_node,
            payload: envelope.ciphertext,
            identity: this.identity,
            chunkSize: 8192,
            priority: job.priority,
            metadata: {
              type: 'job_result',
              result_hash: job.result_hash,
              original_job: job.job_id,
              e2ee_algorithm: envelope.algorithm,
              iv_b64: envelope.iv_b64,
              auth_tag_b64: envelope.auth_tag_b64,
              render_summary: {
                assigned_gpu: job.metadata.assigned_gpu,
                render_engine: job.metadata.render_engine,
                raw_rgb_bytes: job.metadata.raw_rgb_bytes,
                compression_ratio: job.metadata.compression_ratio,
                deflate_wire_bytes: job.metadata.deflate_wire_bytes,
              },
            },
          });
          this.originCache.set(returnBundle.bundle_id, Bundle.fromDict(returnBundle.toDict()));
          this.queue.put(returnBundle);
          job.transition(JobState.RETURNING, 12);
          this.jobs.save(job);
          onLog?.(
            `[Downlink] ${this.nodeId} encrypted & chunked result bundle ${returnBundle.bundle_id.slice(0, 8)} (${returnBundle.chunks.length} chunks, ${resultBytes.length} B)`
          );
        }
      }
    }

    this.queue.markDelivered(bundle.bundle_id);
  }

  status() {
    const pending = this.queue.listPending();
    const allBundles = this.queue.listAll();
    const jobs = this.jobs.listJobs();
    const corrupted = allBundles.filter((b) => !b.isComplete()).length;
    return {
      node_id: this.nodeId,
      is_render_worker: this.isRenderWorker,
      profile: this.profile,
      public_key_b64: this.identity.public_key_b64,
      fingerprint: this.identity.fingerprint,
      pending_bundles: pending.length,
      corrupted_bundles: corrupted,
      total_bundles: allBundles.length,
      total_jobs: jobs.length,
      neighbours: Array.from(this.neighbours.keys()),
      bundles: allBundles.map((b) => b.toSummary()),
      jobs: jobs.map((j) => j.toDict()),
    };
  }
}
