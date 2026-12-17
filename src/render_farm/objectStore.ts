import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { WorkloadType } from '../backend/job.js';

export type BucketName = 'inputs' | 'checkpoints' | 'outputs';

export interface StoredObjectMeta {
  bucket: BucketName;
  key: string;
  relative_path: string;
  size_bytes: number;
  sha256: string;
  content_type: string;
  created_at: string;
}

export interface ObjectStoreStats {
  storage_root: string;
  s3_compatible_layout: boolean;
  total_objects: number;
  total_bytes: number;
  buckets: Record<BucketName, { objects: number; bytes: number }>;
  recent_objects: StoredObjectMeta[];
}

export interface ModelArtifact {
  model_id: string;
  display_name: string;
  workload_type: WorkloadType;
  format: string;
  min_vram_gb: number;
  disk_footprint_gb: number;
  sha256_manifest: string;
  staged_on_ground_nvme: boolean;
  staged_at: string | null;
  default_params: {
    steps: number;
    cfg: number;
    resolution: string;
    codec_or_format: string;
  };
}

const DATA_ROOT = process.env.VERCEL
  ? path.resolve('/tmp', 'object-store')
  : path.resolve(process.cwd(), 'data', 'object-store');
const BUCKETS: BucketName[] = ['inputs', 'checkpoints', 'outputs'];

function sanitizeKey(rawKey: string): string {
  // Prevent path traversal and keep S3-like flat/nested clean keys
  const cleaned = rawKey
    .replace(/\\/g, '/')
    .replace(/\.\.+/g, '')
    .replace(/^\/+/, '')
    .replace(/[^a-zA-Z0-9._/-]/g, '_');
  if (!cleaned) {
    throw new Error('Invalid object key');
  }
  return cleaned;
}

class LocalObjectStore {
  private readonly rootDir: string;
  private readonly metaIndex = new Map<string, StoredObjectMeta>();

  constructor(rootDir: string = DATA_ROOT) {
    let resolved = rootDir;
    try {
      fs.mkdirSync(resolved, { recursive: true });
    } catch {
      resolved = path.resolve('/tmp', 'object-store');
      try {
        fs.mkdirSync(resolved, { recursive: true });
      } catch {}
    }
    this.rootDir = resolved;
    this.ensureBuckets();
    this.hydrateIndex();
  }

  private ensureBuckets(): void {
    try {
      fs.mkdirSync(this.rootDir, { recursive: true });
      for (const bucket of BUCKETS) {
        fs.mkdirSync(path.join(this.rootDir, bucket), { recursive: true });
      }
    } catch {}
  }

  private hydrateIndex(): void {
    for (const bucket of BUCKETS) {
      const bucketDir = path.join(this.rootDir, bucket);
      if (!fs.existsSync(bucketDir)) continue;
      this.scanDir(bucket, bucketDir, '');
    }
  }

  private scanDir(bucket: BucketName, dirPath: string, prefix: string): void {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      const key = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        this.scanDir(bucket, fullPath, key);
      } else if (entry.isFile()) {
        try {
          const buf = fs.readFileSync(fullPath);
          const stat = fs.statSync(fullPath);
          const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
          const ext = path.extname(entry.name).toLowerCase();
          const contentType =
            ext === '.png'
              ? 'image/png'
              : ext === '.json'
                ? 'application/json'
                : 'application/octet-stream';
          this.metaIndex.set(`${bucket}/${key}`, {
            bucket,
            key,
            relative_path: path.relative(process.cwd(), fullPath),
            size_bytes: buf.length,
            sha256,
            content_type: contentType,
            created_at: stat.mtime.toISOString(),
          });
        } catch {
          // Ignore transient unreadable files
        }
      }
    }
  }

  private resolveSafePath(bucket: BucketName, rawKey: string): { key: string; fullPath: string } {
    if (!BUCKETS.includes(bucket)) {
      throw new Error(`Unsupported bucket: ${bucket}`);
    }
    const key = sanitizeKey(rawKey);
    const bucketRoot = path.resolve(this.rootDir, bucket);
    const fullPath = path.resolve(bucketRoot, key);
    if (!fullPath.startsWith(bucketRoot + path.sep) && fullPath !== bucketRoot) {
      throw new Error('Object path escapes bucket root');
    }
    return { key, fullPath };
  }

  putObject(
    bucket: BucketName,
    rawKey: string,
    data: Buffer | string,
    contentType = 'application/octet-stream'
  ): StoredObjectMeta {
    const { key, fullPath } = this.resolveSafePath(bucket, rawKey);
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf-8');
    try {
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, buf);
    } catch {}
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
    const meta: StoredObjectMeta = {
      bucket,
      key,
      relative_path: path.relative(process.cwd(), fullPath),
      size_bytes: buf.length,
      sha256,
      content_type: contentType,
      created_at: new Date().toISOString(),
    };
    this.metaIndex.set(`${bucket}/${key}`, meta);
    return meta;
  }

  getObject(bucket: BucketName, rawKey: string): { buffer: Buffer; meta: StoredObjectMeta } | null {
    const { key, fullPath } = this.resolveSafePath(bucket, rawKey);
    if (!fs.existsSync(fullPath)) return null;
    const buffer = fs.readFileSync(fullPath);
    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    const existing = this.metaIndex.get(`${bucket}/${key}`);
    const meta: StoredObjectMeta = existing
      ? { ...existing, size_bytes: buffer.length, sha256 }
      : {
          bucket,
          key,
          relative_path: path.relative(process.cwd(), fullPath),
          size_bytes: buffer.length,
          sha256,
          content_type: key.endsWith('.png') ? 'image/png' : key.endsWith('.json') ? 'application/json' : 'application/octet-stream',
          created_at: fs.statSync(fullPath).mtime.toISOString(),
        };
    this.metaIndex.set(`${bucket}/${key}`, meta);
    return { buffer, meta };
  }

  verifyObjectIntegrity(bucket: BucketName, rawKey: string, expectedSha256?: string): {
    exists: boolean;
    verified: boolean;
    actual_sha256: string | null;
    size_bytes: number;
  } {
    const found = this.getObject(bucket, rawKey);
    if (!found) {
      return { exists: false, verified: false, actual_sha256: null, size_bytes: 0 };
    }
    const verified = expectedSha256 ? found.meta.sha256 === expectedSha256 : true;
    return {
      exists: true,
      verified,
      actual_sha256: found.meta.sha256,
      size_bytes: found.meta.size_bytes,
    };
  }

  deleteObject(bucket: BucketName, rawKey: string): boolean {
    const { key, fullPath } = this.resolveSafePath(bucket, rawKey);
    this.metaIndex.delete(`${bucket}/${key}`);
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
      return true;
    }
    return false;
  }

  listObjects(bucket?: BucketName): StoredObjectMeta[] {
    const all = Array.from(this.metaIndex.values());
    const filtered = bucket ? all.filter((o) => o.bucket === bucket) : all;
    return filtered.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  stats(): ObjectStoreStats {
    const buckets: Record<BucketName, { objects: number; bytes: number }> = {
      inputs: { objects: 0, bytes: 0 },
      checkpoints: { objects: 0, bytes: 0 },
      outputs: { objects: 0, bytes: 0 },
    };
    let totalObjects = 0;
    let totalBytes = 0;
    for (const meta of this.metaIndex.values()) {
      buckets[meta.bucket].objects += 1;
      buckets[meta.bucket].bytes += meta.size_bytes;
      totalObjects += 1;
      totalBytes += meta.size_bytes;
    }
    return {
      storage_root: path.relative(process.cwd(), this.rootDir),
      s3_compatible_layout: true,
      total_objects: totalObjects,
      total_bytes: totalBytes,
      buckets,
      recent_objects: this.listObjects().slice(0, 12),
    };
  }
}

export const objectStore = new LocalObjectStore();

// Pre-installed Ground Render Farm Model Registry (Milestone 4)
export const modelRegistry: ModelArtifact[] = [
  {
    model_id: 'sdxl-turbo-1.0',
    display_name: 'SDXL Turbo 1.0 (FP16)',
    workload_type: 'image_generation',
    format: 'safetensors',
    min_vram_gb: 8,
    disk_footprint_gb: 6.9,
    sha256_manifest: '9f8e7d6c5b4a3210fedcba98765432100123456789abcdef0123456789abcdef',
    staged_on_ground_nvme: true,
    staged_at: new Date().toISOString(),
    default_params: {
      steps: 8,
      cfg: 2.0,
      resolution: '1024x1024',
      codec_or_format: 'WebP-Q82 / PNG',
    },
  },
  {
    model_id: 'flux-schnell-fp8',
    display_name: 'FLUX.1 Schnell (FP8 E4M3)',
    workload_type: 'image_generation',
    format: 'safetensors',
    min_vram_gb: 16,
    disk_footprint_gb: 11.8,
    sha256_manifest: '4a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef9876543210fedcba',
    staged_on_ground_nvme: true,
    staged_at: new Date().toISOString(),
    default_params: {
      steps: 4,
      cfg: 1.0,
      resolution: '1024x1024',
      codec_or_format: 'AVIF-Q55 / PNG',
    },
  },
  {
    model_id: 'wan2.1-i2v-14b',
    display_name: 'Wan 2.1 Video Gen 14B (FP8)',
    workload_type: 'video_generation',
    format: 'safetensors',
    min_vram_gb: 24,
    disk_footprint_gb: 17.4,
    sha256_manifest: '7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b7c6d',
    staged_on_ground_nvme: true,
    staged_at: new Date().toISOString(),
    default_params: {
      steps: 24,
      cfg: 5.5,
      resolution: '1280x720@24fps',
      codec_or_format: 'AV1 CRF34 / H.265',
    },
  },
  {
    model_id: 'blender-cycles-4.3',
    display_name: 'Blender 4.3 Cycles OptiX/CUDA',
    workload_type: 'blender_render',
    format: 'container-image',
    min_vram_gb: 12,
    disk_footprint_gb: 3.2,
    sha256_manifest: '1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f',
    staged_on_ground_nvme: true,
    staged_at: new Date().toISOString(),
    default_params: {
      steps: 128,
      cfg: 1.0,
      resolution: '1920x1080 (EXR→PNG)',
      codec_or_format: 'Distributed Frame Range',
    },
  },
];

export function getModelById(modelId: string): ModelArtifact | undefined {
  return modelRegistry.find((m) => m.model_id === modelId);
}

export function getDefaultModelForWorkload(workloadType: WorkloadType): ModelArtifact {
  const stagedMatch = modelRegistry.find(
    (m) => m.workload_type === workloadType && m.staged_on_ground_nvme
  );
  if (stagedMatch) return stagedMatch;
  return modelRegistry.find((m) => m.workload_type === workloadType) || modelRegistry[0];
}

export function setModelStaged(modelId: string, staged: boolean): ModelArtifact | null {
  const model = getModelById(modelId);
  if (!model) return null;
  model.staged_on_ground_nvme = staged;
  model.staged_at = staged ? new Date().toISOString() : null;
  return model;
}
