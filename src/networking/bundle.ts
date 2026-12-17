/**
 * SRF-001 Networking · Bundle Protocol v7-Inspired Store-Carry-Forward Layer
 * Supports chunking, SHA-256 integrity, Ed25519 signatures, AES-256-GCM E2EE metadata,
 * fault injection (chunk corruption/drop), and selective delta chunk recovery.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DeviceIdentity, contentHash } from '../security/identity.js';

export enum BundleStatus {
  PENDING = 'pending',
  IN_TRANSIT = 'in_transit',
  HELD_NO_CONTACT = 'held_no_contact',
  CORRUPTED = 'corrupted',
  DELIVERED = 'delivered',
  EXPIRED = 'expired',
  FAILED = 'failed',
}

export interface ChunkDict {
  chunk_id: number;
  total_chunks: number;
  payload_b64: string;
  payload_hash: string;
  offset: number;
  corrupted?: boolean;
  missing?: boolean;
}

export class Chunk {
  readonly chunk_id: number;
  readonly total_chunks: number;
  payload: Buffer;
  readonly payload_hash: string;
  readonly offset: number;
  corrupted: boolean;
  missing: boolean;

  constructor(params: {
    chunk_id: number;
    total_chunks: number;
    payload: Buffer;
    payload_hash: string;
    offset?: number;
    corrupted?: boolean;
    missing?: boolean;
  }) {
    this.chunk_id = params.chunk_id;
    this.total_chunks = params.total_chunks;
    this.payload = params.payload;
    this.payload_hash = params.payload_hash;
    this.offset = params.offset ?? 0;
    this.corrupted = params.corrupted ?? false;
    this.missing = params.missing ?? false;
  }

  isHashValid(): boolean {
    if (this.missing) return false;
    return contentHash(this.payload) === this.payload_hash;
  }

  toDict(): ChunkDict {
    return {
      chunk_id: this.chunk_id,
      total_chunks: this.total_chunks,
      payload_b64: this.payload.toString('base64'),
      payload_hash: this.payload_hash,
      offset: this.offset,
      corrupted: this.corrupted,
      missing: this.missing,
    };
  }

  toSummary() {
    const hashValid = this.isHashValid();
    return {
      chunk_id: this.chunk_id,
      total_chunks: this.total_chunks,
      bytes: this.payload.length,
      offset: this.offset,
      expected_hash: this.payload_hash.slice(0, 12),
      actual_hash: this.missing ? 'MISSING' : contentHash(this.payload).slice(0, 12),
      valid: hashValid && !this.missing,
      missing: this.missing,
      corrupted: !hashValid && !this.missing,
    };
  }

  static fromDict(d: ChunkDict): Chunk {
    return new Chunk({
      chunk_id: d.chunk_id,
      total_chunks: d.total_chunks,
      payload: Buffer.from(d.payload_b64, 'base64'),
      payload_hash: d.payload_hash,
      offset: d.offset ?? 0,
      corrupted: d.corrupted ?? false,
      missing: d.missing ?? false,
    });
  }
}

export interface BundleDict {
  bundle_id: string;
  job_id: string;
  source_node: string;
  destination_node: string;
  created_at: number;
  expires_at: number;
  priority: string;
  status: BundleStatus;
  chunks: ChunkDict[];
  metadata: Record<string, unknown>;
  signature: string | null;
  hop_count: number;
  max_hops: number;
  route_trace: string[];
}

function canonicalSort(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalSort);
  }
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort()) {
      sorted[key] = canonicalSort(obj[key]);
    }
    return sorted;
  }
  return value;
}

export class Bundle {
  bundle_id: string;
  job_id: string;
  source_node: string;
  destination_node: string;
  created_at: number;
  expires_at: number;
  priority: string;
  status: BundleStatus;
  chunks: Chunk[];
  metadata: Record<string, unknown>;
  signature: string | null;
  hop_count: number;
  max_hops: number;
  route_trace: string[];

  constructor(params: {
    bundle_id: string;
    job_id: string;
    source_node: string;
    destination_node: string;
    created_at: number;
    expires_at: number;
    priority?: string;
    status?: BundleStatus;
    chunks?: Chunk[];
    metadata?: Record<string, unknown>;
    signature?: string | null;
    hop_count?: number;
    max_hops?: number;
    route_trace?: string[];
  }) {
    this.bundle_id = params.bundle_id;
    this.job_id = params.job_id;
    this.source_node = params.source_node;
    this.destination_node = params.destination_node;
    this.created_at = params.created_at;
    this.expires_at = params.expires_at;
    this.priority = params.priority ?? 'normal';
    this.status = params.status ?? BundleStatus.PENDING;
    this.chunks = params.chunks ?? [];
    this.metadata = params.metadata ? { ...params.metadata } : {};
    this.signature = params.signature ?? null;
    this.hop_count = params.hop_count ?? 0;
    this.max_hops = params.max_hops ?? 16;
    this.route_trace = params.route_trace ? [...params.route_trace] : [params.source_node];
  }

  private canonicalBytes(): Buffer {
    const data = canonicalSort({
      bundle_id: this.bundle_id,
      job_id: this.job_id,
      source_node: this.source_node,
      destination_node: this.destination_node,
      created_at: this.created_at,
      expires_at: this.expires_at,
      priority: this.priority,
      metadata: this.metadata,
      chunk_hashes: this.chunks.map((c) => c.payload_hash),
    });
    return Buffer.from(JSON.stringify(data), 'utf-8');
  }

  sign(identity: DeviceIdentity): void {
    this.signature = identity.sign(this.canonicalBytes());
  }

  verify(identity: DeviceIdentity): boolean {
    if (!this.signature) {
      return false;
    }
    return identity.verify(this.canonicalBytes(), this.signature);
  }

  isComplete(): boolean {
    if (this.chunks.length === 0) return false;
    const expected = this.chunks[0].total_chunks;
    if (this.chunks.length !== expected) return false;
    return this.chunks.every((c) => !c.missing && c.isHashValid());
  }

  damagedChunkIds(): number[] {
    return this.chunks.filter((c) => c.missing || !c.isHashValid()).map((c) => c.chunk_id);
  }

  reassemble(): Buffer {
    const ordered = [...this.chunks].sort((a, b) => a.chunk_id - b.chunk_id);
    return Buffer.concat(ordered.map((c) => c.payload));
  }

  toDict(): BundleDict {
    return {
      bundle_id: this.bundle_id,
      job_id: this.job_id,
      source_node: this.source_node,
      destination_node: this.destination_node,
      created_at: this.created_at,
      expires_at: this.expires_at,
      priority: this.priority,
      status: this.status,
      chunks: this.chunks.map((c) => c.toDict()),
      metadata: { ...this.metadata },
      signature: this.signature,
      hop_count: this.hop_count,
      max_hops: this.max_hops,
      route_trace: [...this.route_trace],
    };
  }

  toSummary() {
    const totalBytes = this.chunks.reduce((acc, c) => acc + c.payload.length, 0);
    const damaged = this.damagedChunkIds();
    return {
      bundle_id: this.bundle_id,
      job_id: this.job_id,
      source_node: this.source_node,
      destination_node: this.destination_node,
      created_at: this.created_at,
      expires_at: this.expires_at,
      priority: this.priority,
      status: this.status,
      chunk_count: this.chunks.length,
      total_chunks: this.chunks[0]?.total_chunks ?? 0,
      healthy_chunks: this.chunks.length - damaged.length,
      damaged_chunk_ids: damaged,
      payload_bytes: totalBytes,
      metadata: { ...this.metadata },
      encrypted: Boolean(this.metadata.e2ee_algorithm),
      signed: Boolean(this.signature),
      signature_preview: this.signature ? `${this.signature.slice(0, 20)}...` : null,
      hop_count: this.hop_count,
      max_hops: this.max_hops,
      route_trace: [...this.route_trace],
      chunks: this.chunks.map((c) => c.toSummary()),
    };
  }

  static fromDict(d: BundleDict): Bundle {
    return new Bundle({
      bundle_id: d.bundle_id,
      job_id: d.job_id,
      source_node: d.source_node,
      destination_node: d.destination_node,
      created_at: d.created_at,
      expires_at: d.expires_at,
      priority: d.priority ?? 'normal',
      status: (d.status as BundleStatus) ?? BundleStatus.PENDING,
      chunks: (d.chunks ?? []).map(Chunk.fromDict),
      metadata: d.metadata ? { ...d.metadata } : {},
      signature: d.signature ?? null,
      hop_count: d.hop_count ?? 0,
      max_hops: d.max_hops ?? 16,
      route_trace: d.route_trace ?? [d.source_node],
    });
  }
}

export function createBundle(params: {
  jobId: string;
  source: string;
  destination: string;
  payload: Buffer;
  identity: DeviceIdentity;
  chunkSize?: number;
  ttlSeconds?: number;
  priority?: string;
  metadata?: Record<string, unknown>;
}): Bundle {
  const chunkSize = Math.max(256, params.chunkSize ?? 8 * 1024);
  const ttlSeconds = params.ttlSeconds ?? 86400 * 7;
  const now = Date.now() / 1000;
  const chunks: Chunk[] = [];
  const total = Math.max(1, Math.ceil(params.payload.length / chunkSize));

  for (let i = 0; i < total; i++) {
    const start = i * chunkSize;
    const end = Math.min(start + chunkSize, params.payload.length);
    const piece = Buffer.from(params.payload.subarray(start, end));
    chunks.push(
      new Chunk({
        chunk_id: i,
        total_chunks: total,
        payload: piece,
        payload_hash: contentHash(piece),
        offset: start,
      })
    );
  }

  const bundle = new Bundle({
    bundle_id: crypto.randomUUID(),
    job_id: params.jobId,
    source_node: params.source,
    destination_node: params.destination,
    created_at: now,
    expires_at: now + ttlSeconds,
    priority: params.priority ?? 'normal',
    chunks,
    metadata: params.metadata ?? {},
    route_trace: [params.source],
  });
  bundle.sign(params.identity);
  return bundle;
}

export interface QueueBackingStore {
  upsertBundle(nodeId: string, bundle: BundleDict): void;
  loadNodeBundles(nodeId: string): BundleDict[];
  deleteBundle(nodeId: string, bundleId: string): void;
  clearNode(nodeId: string): void;
  logCustody(nodeId: string, bundleId: string, event: string, detail: string): void;
}

export class PersistentQueue {
  private readonly store = new Map<string, BundleDict>();
  readonly storageFile: string | null;
  readonly sqliteStore: QueueBackingStore | null;
  readonly ownerNodeId: string;

  constructor(options?: string | { nodeId: string; sqliteStore?: QueueBackingStore; storageFile?: string }) {
    if (typeof options === 'string') {
      this.storageFile = options;
      this.sqliteStore = null;
      this.ownerNodeId = path.basename(options, '.json');
    } else {
      this.storageFile = options?.storageFile ?? null;
      this.sqliteStore = options?.sqliteStore ?? null;
      this.ownerNodeId = options?.nodeId ?? 'memory-node';
    }
    if (this.sqliteStore || this.storageFile) {
      this.reloadFromDisk();
    }
  }

  get isDurable(): boolean {
    return Boolean(this.sqliteStore || this.storageFile);
  }

  get storageEngine(): 'sqlite_wal' | 'json_file' | 'memory' {
    if (this.sqliteStore) return 'sqlite_wal';
    if (this.storageFile) return 'json_file';
    return 'memory';
  }

  private persistAllJson(): void {
    if (!this.storageFile) return;
    try {
      const dir = path.dirname(this.storageFile);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const payload = JSON.stringify(Array.from(this.store.values()), null, 0);
      const tmp = `${this.storageFile}.tmp`;
      fs.writeFileSync(tmp, payload, 'utf-8');
      fs.renameSync(tmp, this.storageFile);
    } catch {}
  }

  /**
   * Simulates a cold node/gateway reboot: wipes in-memory state and rehydrates
   * every queued BPv7 bundle from durable SQLite WAL or atomic JSON storage.
   */
  reloadFromDisk(): number {
    this.store.clear();
    if (this.sqliteStore) {
      const items = this.sqliteStore.loadNodeBundles(this.ownerNodeId);
      for (const item of items) {
        if (item && typeof item.bundle_id === 'string') {
          this.store.set(item.bundle_id, item);
        }
      }
      this.sqliteStore.logCustody(
        this.ownerNodeId,
        '*',
        'COLD_REBOOT_REHYDRATE',
        `Reloaded ${this.store.size} bundle(s) from SQLite WAL`
      );
      return this.store.size;
    }
    if (!this.storageFile || !fs.existsSync(this.storageFile)) {
      return 0;
    }
    try {
      const raw = fs.readFileSync(this.storageFile, 'utf-8');
      const items = JSON.parse(raw) as BundleDict[];
      if (Array.isArray(items)) {
        for (const item of items) {
          if (item && typeof item.bundle_id === 'string') {
            this.store.set(item.bundle_id, item);
          }
        }
      }
    } catch {
      // Ignore corrupt/empty file on first boot
    }
    return this.store.size;
  }

  put(bundle: Bundle): void {
    const dict = bundle.toDict();
    this.store.set(bundle.bundle_id, dict);
    if (this.sqliteStore) {
      this.sqliteStore.upsertBundle(this.ownerNodeId, dict);
      this.sqliteStore.logCustody(
        this.ownerNodeId,
        bundle.bundle_id,
        'PUT',
        `status=${bundle.status} hop=${bundle.hop_count}`
      );
    } else {
      this.persistAllJson();
    }
  }

  get(bundleId: string): Bundle | null {
    const raw = this.store.get(bundleId);
    return raw ? Bundle.fromDict(raw) : null;
  }

  listAll(): Bundle[] {
    return Array.from(this.store.values())
      .map(Bundle.fromDict)
      .sort((a, b) => a.created_at - b.created_at);
  }

  listPending(): Bundle[] {
    return this.listAll().filter(
      (b) =>
        b.status === BundleStatus.PENDING ||
        b.status === BundleStatus.IN_TRANSIT ||
        b.status === BundleStatus.HELD_NO_CONTACT
    );
  }

  markDelivered(bundleId: string): void {
    const b = this.get(bundleId);
    if (b) {
      b.status = BundleStatus.DELIVERED;
      this.put(b);
    }
  }

  delete(bundleId: string): void {
    this.store.delete(bundleId);
    if (this.sqliteStore) {
      this.sqliteStore.deleteBundle(this.ownerNodeId, bundleId);
    } else {
      this.persistAllJson();
    }
  }

  clear(): void {
    this.store.clear();
    if (this.sqliteStore) {
      this.sqliteStore.clearNode(this.ownerNodeId);
    } else if (this.storageFile && fs.existsSync(this.storageFile)) {
      try {
        fs.unlinkSync(this.storageFile);
      } catch {
        // ignore cleanup failure
      }
    }
  }
}
