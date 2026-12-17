"""
SRF-001 Diffusers / ComfyUI-ready Worker
Cloud Dynasty Research Prototype

Uses Hugging Face Diffusers when available (CPU or CUDA).
Falls back to the deterministic Pillow placeholder if models cannot be loaded.
Designed so a real ComfyUI instance can be swapped in via the same interface.
"""

from __future__ import annotations
import io
import logging
import os
import time
from pathlib import Path
from typing import Optional, Tuple

from backend.job import Job, JobState
from security.identity import content_hash

logger = logging.getLogger("srf.diffusers_worker")

# Optional heavy imports
_pipe = None
_device = "cpu"


def _try_load_pipeline(model_id: str = "runwayml/stable-diffusion-v1-5"):
    global _pipe, _device
    if _pipe is not None:
        return True
    try:
        import torch
        from diffusers import StableDiffusionPipeline
        _device = "cuda" if torch.cuda.is_available() else "cpu"
        logger.info("Loading Diffusers pipeline on %s ...", _device)
        _pipe = StableDiffusionPipeline.from_pretrained(
            model_id,
            safety_checker=None,
            requires_safety_checker=False,
        )
        if _device == "cuda":
            _pipe = _pipe.to("cuda")
            try:
                _pipe.enable_attention_slicing()
            except Exception:
                pass
        else:
            # CPU – keep it light
            _pipe = _pipe.to("cpu")
        logger.info("Pipeline ready on %s", _device)
        return True
    except Exception as e:
        logger.warning("Diffusers not available or failed to load: %s — using placeholder", e)
        _pipe = None
        return False


def generate_with_diffusers(
    prompt: str,
    width: int = 512,
    height: int = 512,
    steps: int = 20,
    guidance: float = 7.5,
    seed: Optional[int] = None,
) -> Tuple[bytes, str]:
    """Returns (png_bytes, sha256). Raises if pipeline unavailable."""
    if not _try_load_pipeline():
        raise RuntimeError("Diffusers pipeline not loaded")

    import torch
    generator = None
    if seed is not None:
        generator = torch.Generator(device=_device).manual_seed(seed)

    # Clamp size for CPU friendliness
    w = min(width, 768)
    h = min(height, 768)
    if _device == "cpu":
        w = min(w, 512)
        h = min(h, 512)
        steps = min(steps, 15)

    result = _pipe(
        prompt,
        width=w,
        height=h,
        num_inference_steps=steps,
        guidance_scale=guidance,
        generator=generator,
    )
    image = result.images[0]
    buf = io.BytesIO()
    image.save(buf, format="PNG", optimize=True)
    data = buf.getvalue()
    return data, content_hash(data)


def generate_placeholder(prompt: str, width: int, height: int, job_id: str) -> Tuple[bytes, str]:
    """Fallback used when Diffusers cannot run."""
    from render_farm.worker import generate_placeholder_image
    return generate_placeholder_image(prompt, width, height, job_id)


def execute_job(job: Job, output_dir: Path, prefer_diffusers: bool = True) -> Job:
    """
    Unified entry point used by the NodeAgent.
    Tries Diffusers first; falls back to placeholder.
    """
    output_dir.mkdir(parents=True, exist_ok=True)
    job.transition(JobState.RENDERING)

    if job.job_type not in ("image_generation", "txt2img"):
        job.transition(JobState.FAILED)
        job.error = f"Unsupported job_type: {job.job_type}"
        return job

    try:
        use_real = prefer_diffusers and os.environ.get("SRF_USE_DIFFUSERS", "1") != "0"
        if use_real:
            try:
                png_bytes, digest = generate_with_diffusers(
                    prompt=job.prompt,
                    width=job.width,
                    height=job.height,
                    steps=int(job.metadata.get("steps", 20)),
                    seed=job.metadata.get("seed"),
                )
                engine = "diffusers"
            except Exception as e:
                logger.warning("Diffusers failed (%s), falling back to placeholder", e)
                png_bytes, digest = generate_placeholder(
                    job.prompt, job.width, job.height, job.job_id
                )
                engine = "placeholder"
        else:
            png_bytes, digest = generate_placeholder(
                job.prompt, job.width, job.height, job.job_id
            )
            engine = "placeholder"

        out_path = output_dir / f"{job.job_id}.png"
        out_path.write_bytes(png_bytes)
        job.result_path = str(out_path)
        job.result_hash = digest
        job.metadata["render_engine"] = engine
        job.transition(JobState.COMPLETED)
    except Exception as e:
        job.transition(JobState.FAILED)
        job.error = str(e)

    return job
