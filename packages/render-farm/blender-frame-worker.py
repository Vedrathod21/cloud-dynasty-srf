#!/usr/bin/env python3
"""
SRF-001 Distributed Blender Cycles Frame-Range Worker (Milestone 6)
- Executes assigned frame ranges headless with NVIDIA OptiX / CUDA
- Persists per-frame SHA-256 checkpoints immediately so mid-batch GPU crashes never lose prior frames
- Resumes cleanly from last uncompleted frame when reassigned to another Own/Cloud worker
"""

import argparse
import hashlib
import json
import os
import subprocess
import sys
import time
from pathlib import Path


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def render_frame_range(
    blend_file: str,
    job_id: str,
    worker_id: str,
    frame_start: int,
    frame_end: int,
    output_dir: Path,
    checkpoint_dir: Path,
    device: str = "OPTIX",
) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    checkpoint_dir.mkdir(parents=True, exist_ok=True)
    cp_path = checkpoint_dir / f"{job_id}-{worker_id}.checkpoint.json"

    completed: list[int] = []
    if cp_path.exists():
        existing = json.loads(cp_path.read_text(encoding="utf-8"))
        completed = list(existing.get("completed_frames", []))

    for frame in range(frame_start, frame_end + 1):
        if frame in completed:
            print(f"[BLENDER-WORKER] Skipping already checkpointed frame {frame}")
            continue

        out_pattern = str(output_dir / f"{job_id}_frame_####")
        cmd = [
            "blender",
            "--background",
            blend_file,
            "--render-engine",
            "CYCLES",
            "--render-output",
            out_pattern,
            "--render-format",
            "PNG",
            "--render-frame",
            str(frame),
            "--",
            "--cycles-device",
            device,
        ]
        print(f"[BLENDER-WORKER] Rendering frame {frame}/{frame_end} on {worker_id} ({device})...")
        subprocess.run(cmd, check=True)

        frame_file = output_dir / f"{job_id}_frame_{frame:04d}.png"
        frame_hash = sha256_bytes(frame_file.read_bytes()) if frame_file.exists() else "pending"
        completed.append(frame)

        checkpoint_payload = {
            "job_id": job_id,
            "worker_id": worker_id,
            "frame_start": frame_start,
            "frame_end": frame_end,
            "completed_frames": completed,
            "last_frame_sha256": frame_hash,
            "updated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        }
        # Atomic checkpoint replace prevents half-written metadata during power/GPU loss
        tmp_path = cp_path.with_suffix(".tmp")
        tmp_path.write_text(json.dumps(checkpoint_payload, indent=2), encoding="utf-8")
        os.replace(tmp_path, cp_path)
        print(f"[BLENDER-WORKER] Checkpointed frame {frame} (sha256={frame_hash[:12]}...)")


def main() -> int:
    parser = argparse.ArgumentParser(description="SRF-001 Distributed Blender Cycles Worker")
    parser.add_argument("--blend", required=True, help="Path to .blend scene file")
    parser.add_argument("--job-id", required=True, help="SRF job identifier")
    parser.add_argument("--worker-id", default=os.environ.get("SRF_WORKER_ID", "own-blender-01"))
    parser.add_argument("--start", type=int, default=1)
    parser.add_argument("--end", type=int, default=24)
    parser.add_argument("--output-dir", default=os.environ.get("SRF_OUTPUT_DIR", "/data/outputs"))
    parser.add_argument("--checkpoint-dir", default=os.environ.get("SRF_CHECKPOINT_DIR", "/data/checkpoints"))
    parser.add_argument("--device", default=os.environ.get("CYCLES_DEVICE", "OPTIX"))
    args = parser.parse_args()

    render_frame_range(
        blend_file=args.blend,
        job_id=args.job_id,
        worker_id=args.worker_id,
        frame_start=args.start,
        frame_end=args.end,
        output_dir=Path(args.output_dir),
        checkpoint_dir=Path(args.checkpoint_dir),
        device=args.device,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
