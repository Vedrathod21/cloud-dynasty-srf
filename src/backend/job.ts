/**
 * SRF-001 Backend · Job Lifecycle & Registry
 * Cloud Dynasty Research Prototype (migrated from backend/job.py)
 */

import crypto from 'node:crypto';

export enum JobState {
  CREATED = 'CREATED',
  PACKAGED = 'PACKAGED',
  QUEUED = 'QUEUED',
  IN_TRANSIT = 'IN_TRANSIT',
  RECEIVED = 'RECEIVED',
  SCHEDULED = 'SCHEDULED',
  RENDERING = 'RENDERING',
  COMPLETED = 'COMPLETED',
  RETURNING = 'RETURNING',
  DELIVERED = 'DELIVERED',
  FAILED = 'FAILED',
  EXPIRED = 'EXPIRED',
  CANCELLED = 'CANCELLED',
}

export interface JobDict {
  job_id: string;
  job_type: string;
  source_node: string;
  prompt: string;
  width: number;
  height: number;
  priority: string;
  state: JobState;
  created_at: number;
  updated_at: number;
  result_path: string | null;
  result_hash: string | null;
  error: string | null;
  metadata: Record<string, unknown>;
}

export class Job {
  job_id: string;
  job_type: string;
  source_node: string;
  prompt: string;
  width: number;
  height: number;
  priority: string;
  state: JobState;
  created_at: number;
  updated_at: number;
  result_path: string | null;
  result_hash: string | null;
  error: string | null;
  metadata: Record<string, unknown>;

  constructor(params: {
    job_id: string;
    job_type: string;
    source_node: string;
    prompt: string;
    width?: number;
    height?: number;
    priority?: string;
    state?: JobState;
    created_at?: number;
    updated_at?: number;
    result_path?: string | null;
    result_hash?: string | null;
    error?: string | null;
    metadata?: Record<string, unknown>;
  }) {
    const now = Date.now() / 1000;
    this.job_id = params.job_id;
    this.job_type = params.job_type;
    this.source_node = params.source_node;
    this.prompt = params.prompt;
    this.width = params.width ?? 512;
    this.height = params.height ?? 512;
    this.priority = params.priority ?? 'normal';
    this.state = params.state ?? JobState.CREATED;
    this.created_at = params.created_at ?? now;
    this.updated_at = params.updated_at ?? now;
    this.result_path = params.result_path ?? null;
    this.result_hash = params.result_hash ?? null;
    this.error = params.error ?? null;
    this.metadata = params.metadata ? { ...params.metadata } : {};
  }

  transition(newState: JobState): void {
    this.state = newState;
    this.updated_at = Date.now() / 1000;
  }

  toDict(): JobDict {
    return {
      job_id: this.job_id,
      job_type: this.job_type,
      source_node: this.source_node,
      prompt: this.prompt,
      width: this.width,
      height: this.height,
      priority: this.priority,
      state: this.state,
      created_at: this.created_at,
      updated_at: this.updated_at,
      result_path: this.result_path,
      result_hash: this.result_hash,
      error: this.error,
      metadata: { ...this.metadata },
    };
  }

  static fromDict(d: JobDict): Job {
    return new Job({
      ...d,
      state: d.state as JobState,
      metadata: d.metadata ? { ...d.metadata } : {},
    });
  }
}

/**
 * In-memory JobRegistry (replaces filesystem JSON storage for ephemeral AI Studio container).
 */
export class JobRegistry {
  private readonly store = new Map<string, JobDict>();

  create(params: {
    job_type: string;
    source_node: string;
    prompt: string;
    width?: number;
    height?: number;
    priority?: string;
    metadata?: Record<string, unknown>;
  }): Job {
    const idHex = crypto.randomBytes(6).toString('hex').toUpperCase();
    const job = new Job({
      job_id: `SRF-JOB-${idHex}`,
      job_type: params.job_type,
      source_node: params.source_node,
      prompt: params.prompt,
      width: params.width ?? 512,
      height: params.height ?? 512,
      priority: params.priority ?? 'normal',
      metadata: params.metadata ?? {},
    });
    this.save(job);
    return job;
  }

  save(job: Job): void {
    this.store.set(job.job_id, job.toDict());
  }

  get(jobId: string): Job | null {
    const raw = this.store.get(jobId);
    return raw ? Job.fromDict(raw) : null;
  }

  listJobs(state?: JobState): Job[] {
    const jobs: Job[] = [];
    for (const raw of this.store.values()) {
      const job = Job.fromDict(raw);
      if (!state || job.state === state) {
        jobs.push(job);
      }
    }
    return jobs.sort((a, b) => b.created_at - a.created_at);
  }

  clear(): void {
    this.store.clear();
  }
}
