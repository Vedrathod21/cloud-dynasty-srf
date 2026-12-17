"""
SRF-001 Backend · Minimal FastAPI surface
Cloud Dynasty Research Prototype
"""

from __future__ import annotations
from pathlib import Path
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from typing import Optional
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from linux_node.agent import NodeAgent

app = FastAPI(
    title="SRF-001 · Sneakernet Render Farm",
    description="Cloud Dynasty Research Prototype API",
    version="0.1.0",
)

# Single in-process farm node for demo
_farm: Optional[NodeAgent] = None


def get_farm() -> NodeAgent:
    global _farm
    if _farm is None:
        _farm = NodeAgent("render-farm", Path("/tmp/srf_api_farm"), is_render_worker=True)
    return _farm


class JobCreate(BaseModel):
    prompt: str
    width: int = Field(512, ge=64, le=2048)
    height: int = Field(512, ge=64, le=2048)
    priority: str = "normal"


@app.get("/health")
def health():
    return {"status": "ok", "project": "SRF-001", "brand": "Cloud Dynasty"}


@app.post("/api/v1/jobs")
def create_job(body: JobCreate):
    farm = get_farm()
    # For API demo we submit directly onto the farm node
    job = farm.jobs.create(
        job_type="image_generation",
        source_node="api-client",
        prompt=body.prompt,
        width=body.width,
        height=body.height,
        priority=body.priority,
    )
    from render_farm.worker import execute_job
    job.transition(job.state.__class__("SCHEDULED"))
    job = execute_job(job, farm.results_dir)
    farm.jobs.save(job)
    return job.to_dict()


@app.get("/api/v1/jobs/{job_id}")
def get_job(job_id: str):
    farm = get_farm()
    job = farm.jobs.get(job_id)
    if not job:
        raise HTTPException(404, "Job not found")
    return job.to_dict()
