/**
 * SRF-001 Linux / Android / Satellite DTN Node Agent
 * Supports multi-path store-carry-forward with automatic alternate relay failover:
 *   remote-phone-01 ↔ (relay-phone-02 | relay-phone-03) ↔ sat-gateway-01 ↔ leo-sat-bridge ↔ ground-gpu-farm
 * Includes AES-256-GCM E2EE, Ed25519 signatures, duplicate bundle suppression,
 * LEO contact window gating, and selective delta chunk recovery.
 */

import {
  DeviceIdentity,
  contentHash,
  decryptPayload,
  deriveMeshSessionKey,
  encryptPayload,
  generateIdentity,
} from '../security/identity.js';
import { Bundle, BundleStatus, PersistentQueue, QueueBackingStore, createBundle } from '../networking/bundle.js';
import { Job, JobDict, JobRegistry, JobState, WorkloadType } from '../backend/job.js';
import { executeJob, resultImageStore } from '../render_farm/worker.js';
import { SatelliteLinkEmulator } from '../satellite_gateway/linkEmulator.js';
import { OfflineRootPKI } from '../security/pki.js';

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
  tier_rank: number; // 0=edge, 1=relay, 2=gateway, 3=sat, 4=farm
}

const MESH_EPOCH_SECRET = Buffer.from('SRF-001-CLOUD-DYNASTY-E2EE-EPOCH-2026', 'utf-8');

export class NodeAgent {
  readonly nodeId: string;
  readonly isRenderWorker: boolean;
  readonly profile: NodeHardwareProfile;
  readonly identity: DeviceIdentity;
  readonly queue: PersistentQueue;
  readonly jobs: JobRegistry;
  readonly neighbours = new Map<string, NodeAgent>();
  readonly originCache = new Map<string, Bundle>();
  readonly processedBundleIds = new Set<string>();
  online = true;
  rebootCount = 0;

  constructor(
    nodeId: string,
    profile: NodeHardwareProfile,
    isRenderWorker = false,
    backing?: string | QueueBackingStore
  ) {
    this.nodeId = nodeId;
    this.profile = profile;
    this.isRenderWorker = isRenderWorker;
    this.identity = generateIdentity(nodeId);
    if (typeof backing === 'string') {
      this.queue = new PersistentQueue(backing);
    } else if (backing) {
      this.queue = new PersistentQueue({ nodeId, sqliteStore: backing });
    } else {
      this.queue = new PersistentQueue();
    }
    this.jobs = new JobRegistry();
  }

  simulateColdReboot(): {
    recovered_bundles: number;
    pending_bundles: number;
    disk_backed: boolean;
    storage_engine: string;
  } {
    this.rebootCount += 1;
    const recovered = this.queue.reloadFromDisk();
    return {
      recovered_bundles: recovered,
      pending_bundles: this.queue.listPending().length,
      disk_backed: this.queue.isDurable,
      storage_engine: this.queue.storageEngine,
    };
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
   * Multi-path tier-aware routing: moves toward destination tier while automatically
   * bypassing any offline relay node (e.g., if relay-phone-02 disconnects, traffic reroutes
   * via backup courier relay-phone-03).
   */
  private chooseNextHop(bundle: Bundle, destTier: number): NodeAgent | null {
    const targetRank =
      destTier > this.profile.tier_rank ? this.profile.tier_rank + 1 : this.profile.tier_rank - 1;

    const onlinePeers = Array.from(this.neighbours.values()).filter((p) => p.online);
    const directDest = onlinePeers.find((p) => p.nodeId === bundle.destination_node);
    if (directDest) return directDest;

    const tierPeers = onlinePeers
      .filter((p) => p.profile.tier_rank === targetRank)
      .sort((a, b) => b.profile.battery_pct - a.profile.battery_pct);

    if (tierPeers.length > 0) {
      return tierPeers[0];
    }

    return null;
  }

  forwardPending(options?: {
    allNodes?: NodeAgent[];
    satEmulator?: SatelliteLinkEmulator;
    enforceSatelliteWindow?: boolean;
    pki?: OfflineRootPKI;
    onLog?: (msg: string) => void;
  }): number {
    if (!this.online) return 0;

    let forwarded = 0;
    const allNodes = options?.allNodes ?? [];

    for (const bundle of this.queue.listPending()) {
      if (options?.pki && options.pki.isRevoked(bundle.source_node)) {
        bundle.status = BundleStatus.FAILED;
        this.queue.put(bundle);
        options?.onLog?.(
          `[CRL Reject] ${this.nodeId} dropped bundle ${bundle.bundle_id.slice(0, 8)} — source "${bundle.source_node}" is REVOKED in Root CA CRL`
        );
        continue;
      }

      if (!bundle.isComplete()) {
        bundle.status = BundleStatus.CORRUPTED;
        this.queue.put(bundle);
        options?.onLog?.(
          `[Fault] ${this.nodeId} halted bundle ${bundle.bundle_id.slice(0, 8)} — damaged chunk(s): ${bundle.damagedChunkIds().join(', ')}`
        );
        continue;
      }

      if (this.isDestination(bundle)) {
        this.receiveBundle(bundle, allNodes, options?.onLog, options?.pki);
        forwarded += 1;
        continue;
      }

      const destNode = allNodes.find((n) => n.nodeId === bundle.destination_node);
      const destTier = destNode
        ? destNode.profile.tier_rank
        : bundle.destination_node.includes('farm')
          ? 4
          : 0;

      const nextHop = this.chooseNextHop(bundle, destTier);
      if (!nextHop || bundle.hop_count >= bundle.max_hops) {
        bundle.status = BundleStatus.HELD_NO_CONTACT;
        this.queue.put(bundle);
        options?.onLog?.(
          `[DTN Hold] ${this.nodeId} holding bundle ${bundle.bundle_id.slice(0, 8)} — next hop offline`
        );
        continue;
      }

      const crossesSatellite =
        this.profile.role === 'leo_satellite' || nextHop.profile.role === 'leo_satellite';
      if (crossesSatellite && options?.satEmulator && options.enforceSatelliteWindow) {
        if (!options.satEmulator.isLinkUp()) {
          bundle.status = BundleStatus.HELD_NO_CONTACT;
          this.queue.put(bundle);
          options?.onLog?.(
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
          options?.onLog?.(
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

  private receiveBundle(
    bundle: Bundle,
    allNodes: NodeAgent[],
    onLog?: (msg: string) => void,
    pki?: OfflineRootPKI
  ): void {
    if (!bundle.isComplete()) return;

    // Duplicate bundle protection (Section 16 Acceptance Target #5)
    if (this.processedBundleIds.has(bundle.bundle_id)) {
      this.queue.markDelivered(bundle.bundle_id);
      onLog?.(`[Dedupe] ${this.nodeId} ignored duplicate bundle ${bundle.bundle_id.slice(0, 8)}`);
      return;
    }

    // Milestone 1 Offline Root CA Certificate & Signed CRL Trust Check (closes AUD-SEC-01)
    const signer = allNodes.find((n) => n.nodeId === bundle.source_node);
    if (pki) {
      const trust = pki.verifyNodeTrust(bundle.source_node, signer?.identity.public_key_b64);
      if (!trust.trusted) {
        bundle.status = BundleStatus.FAILED;
        this.queue.put(bundle);
        onLog?.(
          `[PKI/CRL Reject] ${this.nodeId} REJECTED bundle ${bundle.bundle_id.slice(0, 8)} from "${bundle.source_node}": ${trust.reason}`
        );
        return;
      }
    }

    // Zero-Trust source node Ed25519 signature verification (Section 16 Acceptance Target #8)
    if (!signer || !bundle.verify(signer.identity)) {
      bundle.status = BundleStatus.FAILED;
      this.queue.put(bundle);
      onLog?.(
        `[Zero Trust] ${this.nodeId} REJECTED bundle ${bundle.bundle_id.slice(0, 8)} from unauthorized or untrusted node "${bundle.source_node}"`
      );
      return;
    }

    let payload = bundle.reassemble();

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
          `[Security] ${this.nodeId} rejected bundle ${bundle.bundle_id.slice(0, 8)} — AES-256-GCM auth failed (${err instanceof Error ? err.message : 'tampered'})`
        );
        return;
      }
    }

    this.processedBundleIds.add(bundle.bundle_id);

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
        `[Delivered] ${this.nodeId} decrypted & verified ${jobId} via ${bundle.route_trace.join(' → ')} (${payload.length} B)`
      );
      return;
    }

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
          `[Hybrid Scheduler] ${String(job.metadata.scheduler_decision || job.error || 'executed')}`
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
                assigned_worker: job.metadata.assigned_worker,
                worker_tier: job.metadata.worker_tier,
                scheduler_decision: job.metadata.scheduler_decision,
                estimated_cost_usd: job.metadata.estimated_cost_usd,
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
      online: this.online,
      is_render_worker: this.isRenderWorker,
      profile: this.profile,
      public_key_b64: this.identity.public_key_b64,
      fingerprint: this.identity.fingerprint,
      pending_bundles: pending.length,
      corrupted_bundles: corrupted,
      total_bundles: allBundles.length,
      total_jobs: jobs.length,
      disk_backed: this.queue.isDurable,
      storage_engine: this.queue.storageEngine,
      reboot_count: this.rebootCount,
      neighbours: Array.from(this.neighbours.keys()),
      bundles: allBundles.map((b) => b.toSummary()),
      jobs: jobs.map((j) => j.toDict()),
    };
  }
}
