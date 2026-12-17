/**
 * SRF-001 Backend · Distributed Job Lifecycle & Registry
 * Supports AI Image Generation, AI Video Generation, and 3D Blender Rendering
 */

import crypto from 'node:crypto';

export enum JobState {
  CREATED = 'CREATED',
  PACKAGED = 'PACKAGED',
  QUEUED = 'QUEUED',
  IN_TRANSIT = 'IN_TRANSIT',
  HELD_SATELLITE = 'HELD_SATELLITE',
  RECEIVED = 'RECEIVED',
  SCHEDULED = 'SCHEDULED',
  RENDERING = 'RENDERING',
  COMPRESSING = 'COMPRESSING',
  COMPLETED = 'COMPLETED',
  RETURNING = 'RETURNING',
  DELIVERED = 'DELIVERED',
  FAILED = 'FAILED',
  EXPIRED = 'EXPIRED',
  CANCELLED = 'CANCELLED',
}

export type WorkloadType = 'image_generation' | 'video_generation' | 'blender_render';

export interface JobDict {
  job_id: string;
  job_type: WorkloadType;
  source_node: string;
  prompt: string;
  width: number;
  height: number;
  priority: string;
  codec: string;
  state: JobState;
  created_at: number;
  updated_at: number;
  result_path: string | null;
  result_hash: string | null;
  error: string | null;
  stage_index: number;
  metadata: Record<string, unknown>;
}

const STATE_TO_STAGE: Record<JobState, number> = {
  [JobState.CREATED]: 1,
  [JobState.PACKAGED]: 2,
  [JobState.QUEUED]: 3,
  [JobState.IN_TRANSIT]: 4,
  [JobState.HELD_SATELLITE]: 5,
  [JobState.RECEIVED]: 8,
  [JobState.SCHEDULED]: 9,
  [JobState.RENDERING]: 10,
  [JobState.COMPRESSING]: 11,
  [JobState.COMPLETED]: 11,
  [JobState.RETURNING]: 12,
  [JobState.DELIVERED]: 14,
  [JobState.FAILED]: 10,
  [JobState.EXPIRED]: 5,
  [JobState.CANCELLED]: 1,
};

export class Job {
  job_id: string;
  job_type: WorkloadType;
  source_node: string;
  prompt: string;
  width: number;
  height: number;
  priority: string;
  codec: string;
  state: JobState;
  created_at: number;
  updated_at: number;
  result_path: string | null;
  result_hash: string | null;
  error: string | null;
  stage_index: number;
  metadata: Record<string, unknown>;

  constructor(params: {
    job_id: string;
    job_type: WorkloadType;
    source_node: string;
    prompt: string;
    width?: number;
    height?: number;
    priority?: string;
    codec?: string;
    state?: JobState;
    created_at?: number;
    updated_at?: number;
    result_path?: string | null;
    result_hash?: string | null;
    error?: string | null;
    stage_index?: number;
    metadata?: Record<string, unknown>;
  }) {
    const now = Date.now() / 1000;
    this.job_id = params.job_id;
    this.job_type = params.job_type;
    this.source_node = params.source_node;
    this.prompt = params.prompt;
    this.width = params.width ?? 640;
    this.height = params.height ?? 480;
    this.priority = params.priority ?? 'normal';
    this.codec = params.codec ?? 'zstd-png';
    this.state = params.state ?? JobState.CREATED;
    this.created_at = params.created_at ?? now;
    this.updated_at = params.updated_at ?? now;
    this.result_path = params.result_path ?? null;
    this.result_hash = params.result_hash ?? null;
    this.error = params.error ?? null;
    this.stage_index = params.stage_index ?? STATE_TO_STAGE[this.state] ?? 1;
    this.metadata = params.metadata ? { ...params.metadata } : {};
  }

  transition(newState: JobState, explicitStage?: number): void {
    this.state = newState;
    this.stage_index = explicitStage ?? STATE_TO_STAGE[newState] ?? this.stage_index;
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
      codec: this.codec,
      state: this.state,
      created_at: this.created_at,
      updated_at: this.updated_at,
      result_path: this.result_path,
      result_hash: this.result_hash,
      error: this.error,
      stage_index: this.stage_index,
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

export class JobRegistry {
  private readonly store = new Map<string, JobDict>();

  create(params: {
    job_type: WorkloadType;
    source_node: string;
    prompt: string;
    width?: number;
    height?: number;
    priority?: string;
    codec?: string;
    metadata?: Record<string, unknown>;
  }): Job {
    const idHex = crypto.randomBytes(6).toString('hex').toUpperCase();
    const job = new Job({
      job_id: `SRF-JOB-${idHex}`,
      job_type: params.job_type,
      source_node: params.source_node,
      prompt: params.prompt,
      width: params.width ?? 640,
      height: params.height ?? 480,
      priority: params.priority ?? 'normal',
      codec: params.codec ?? 'zstd-png',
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
