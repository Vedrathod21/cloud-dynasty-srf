"""
SRF-001 Render Farm · Mock AI Image Generation Worker
Cloud Dynasty Research Prototype

In production this module would call ComfyUI / Diffusers / Blender.
Here we generate a deterministic placeholder image so the full pipeline
can be tested end-to-end without GPU hardware.
"""

from __future__ import annotations
import io
import time
from pathlib import Path
from typing import Tuple
from PIL import Image, ImageDraw, ImageFont
from security.identity import content_hash
from backend.job import Job, JobState


def generate_placeholder_image(
    prompt: str,
    width: int = 512,
    height: int = 512,
    job_id: str = "",
) -> Tuple[bytes, str]:
    """
    Create a visually identifiable placeholder PNG.
    Returns (png_bytes, sha256_hex).
    """
    # Deterministic background colour from prompt hash
    h = content_hash(prompt.encode())
    r = int(h[0:2], 16)
    g = int(h[2:4], 16)
    b = int(h[4:6], 16)

    img = Image.new("RGB", (width, height), color=(r % 180 + 40, g % 180 + 40, b % 180 + 40))
    draw = ImageDraw.Draw(img)

    # Decorative border
    draw.rectangle([8, 8, width - 9, height - 9], outline=(200, 180, 120), width=4)

    # Title
    title = "CLOUD DYNASTY · SRF-001"
    draw.text((24, 24), title, fill=(255, 240, 200))

    # Job info
    draw.text((24, 60), f"Job: {job_id}", fill=(220, 220, 220))
    draw.text((24, 90), f"Size: {width}×{height}", fill=(200, 200, 200))

    # Prompt (wrapped)
    y = 140
    max_chars = max(20, (width - 48) // 8)
    words = prompt.split()
    line = ""
    for w in words:
        test = (line + " " + w).strip()
        if len(test) > max_chars:
            draw.text((24, y), line, fill=(255, 255, 255))
            y += 28
            line = w
            if y > height - 80:
                break
        else:
            line = test
    if line and y <= height - 80:
        draw.text((24, y), line, fill=(255, 255, 255))

    # Footer
    draw.text((24, height - 40), "Mock Render · Research Prototype", fill=(180, 180, 160))

    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    data = buf.getvalue()
    return data, content_hash(data)


def execute_job(job: Job, output_dir: Path) -> Job:
    """
    Execute a single job on this worker.
    Updates job state and writes result.
    """
    output_dir.mkdir(parents=True, exist_ok=True)
    job.transition(JobState.RENDERING)

    if job.job_type != "image_generation":
        job.transition(JobState.FAILED)
        job.error = f"Unsupported job_type in mock worker: {job.job_type}"
        return job

    # Simulate some processing time
    time.sleep(0.3)

    try:
        png_bytes, digest = generate_placeholder_image(
            prompt=job.prompt,
            width=job.width,
            height=job.height,
            job_id=job.job_id,
        )
        out_path = output_dir / f"{job.job_id}.png"
        out_path.write_bytes(png_bytes)
        job.result_path = str(out_path)
        job.result_hash = digest
        job.transition(JobState.COMPLETED)
    except Exception as e:
        job.transition(JobState.FAILED)
        job.error = str(e)

    return job
