/**
 * SRF-001 Linux Node Agent
 * Simulates a relay / gateway / worker node with DTN queue and Ed25519 identity.
 * Cloud Dynasty Research Prototype (migrated from linux_node/agent.py)
 */

import { DeviceIdentity, generateIdentity } from '../security/identity.js';
import { Bundle, BundleStatus, PersistentQueue, createBundle } from '../networking/bundle.js';
import { Job, JobDict, JobRegistry, JobState } from '../backend/job.js';
import { executeJob, resultImageStore } from '../render_farm/worker.js';

export class NodeAgent {
  readonly nodeId: string;
  readonly isRenderWorker: boolean;
  readonly identity: DeviceIdentity;
  readonly queue: PersistentQueue;
  readonly jobs: JobRegistry;
  readonly neighbours = new Map<string, NodeAgent>();

  constructor(nodeId: string, isRenderWorker = false) {
    this.nodeId = nodeId;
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
    width?: number;
    height?: number;
    priority?: string;
    destination?: string;
  }): { job: Job; bundle: Bundle } {
    const width = params.width ?? 512;
    const height = params.height ?? 512;
    const destination = params.destination ?? 'render-farm';

    const job = this.jobs.create({
      job_type: 'image_generation',
      source_node: this.nodeId,
      prompt: params.prompt,
      width,
      height,
      priority: params.priority ?? 'normal',
    });
    job.transition(JobState.PACKAGED);

    const payload = Buffer.from(JSON.stringify(job.toDict()), 'utf-8');
    const bundle = createBundle({
      jobId: job.job_id,
      source: this.nodeId,
      destination,
      payload,
      identity: this.identity,
      priority: params.priority ?? 'normal',
      metadata: { type: 'job_submission', prompt: params.prompt },
    });

    this.queue.put(bundle);
    job.transition(JobState.QUEUED);
    this.jobs.save(job);
    return { job, bundle };
  }

  private isDestination(bundle: Bundle): boolean {
    if (bundle.destination_node === this.nodeId) {
      return true;
    }
    if (
      this.isRenderWorker &&
      (bundle.destination_node === 'render-farm' || bundle.destination_node === 'farm')
    ) {
      return true;
    }
    return false;
  }

  forwardPending(): number {
    let forwarded = 0;
    for (const bundle of this.queue.listPending()) {
      if (this.isDestination(bundle)) {
        this.receiveBundle(bundle);
        forwarded += 1;
        continue;
      }

      // Prefer non-source neighbours and prefer render workers (matches Python agent.py)
      const candidates = Array.from(this.neighbours.entries()).sort((a, b) => {
        const workerDiff = (a[1].isRenderWorker ? 0 : 1) - (b[1].isRenderWorker ? 0 : 1);
        return workerDiff !== 0 ? workerDiff : a[0].localeCompare(b[0]);
      });

      for (const [nid, neighbour] of candidates) {
        if (nid === bundle.source_node && candidates.length > 1) {
          continue;
        }
        if (bundle.hop_count >= bundle.max_hops) {
          continue;
        }
        const forwardedBundle = Bundle.fromDict(bundle.toDict());
        forwardedBundle.hop_count += 1;
        forwardedBundle.status = BundleStatus.IN_TRANSIT;
        if (neighbour.queue.get(forwardedBundle.bundle_id) === null) {
          neighbour.queue.put(forwardedBundle);
        }
        this.queue.markDelivered(bundle.bundle_id);
        forwarded += 1;
        break;
      }
    }
    return forwarded;
  }

  private receiveBundle(bundle: Bundle): void {
    if (!bundle.isComplete()) {
      return;
    }
    const payload = bundle.reassemble();

    // Result path (binary PNG image)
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
      job.result_hash =
        typeof bundle.metadata.result_hash === 'string' ? bundle.metadata.result_hash : null;
      job.metadata.result_bytes = payload.length;
      job.transition(JobState.DELIVERED);
      this.jobs.save(job);
      this.queue.markDelivered(bundle.bundle_id);
      return;
    }

    // Job submission path (JSON)
    let data: JobDict;
    try {
      data = JSON.parse(payload.toString('utf-8')) as JobDict;
    } catch {
      this.queue.markDelivered(bundle.bundle_id);
      return;
    }

    if (bundle.metadata.type === 'job_submission') {
      let job = Job.fromDict(data);
      job.transition(JobState.RECEIVED);
      this.jobs.save(job);

      if (this.isRenderWorker) {
        job.transition(JobState.SCHEDULED);
        this.jobs.save(job);
        job = executeJob(job);
        this.jobs.save(job);

        const resultBytes = resultImageStore.get(job.job_id);
        if (job.state === JobState.COMPLETED && resultBytes) {
          const returnBundle = createBundle({
            jobId: job.job_id,
            source: this.nodeId,
            destination: job.source_node,
            payload: resultBytes,
            identity: this.identity,
            metadata: {
              type: 'job_result',
              result_hash: job.result_hash,
              original_job: job.job_id,
            },
          });
          this.queue.put(returnBundle);
          job.transition(JobState.RETURNING);
          this.jobs.save(job);
        }
      }
    }

    this.queue.markDelivered(bundle.bundle_id);
  }

  processOnce(): number {
    return this.forwardPending();
  }

  status() {
    const pending = this.queue.listPending();
    const allBundles = this.queue.listAll();
    const jobs = this.jobs.listJobs();
    return {
      node_id: this.nodeId,
      is_render_worker: this.isRenderWorker,
      public_key_b64: this.identity.public_key_b64,
      pending_bundles: pending.length,
      total_bundles: allBundles.length,
      total_jobs: jobs.length,
      neighbours: Array.from(this.neighbours.keys()),
      bundles: allBundles.map((b) => b.toSummary()),
      jobs: jobs.map((j) => j.toDict()),
    };
  }
}
