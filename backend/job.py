"""
SRF-001 Backend · Job Lifecycle & Registry
Cloud Dynasty Research Prototype
"""

from __future__ import annotations
import json
import time
import uuid
from dataclasses import dataclass, field, asdict
from enum import Enum
from pathlib import Path
from typing import Dict, Any, Optional, List


class JobState(str, Enum):
    CREATED = "CREATED"
    PACKAGED = "PACKAGED"
    QUEUED = "QUEUED"
    IN_TRANSIT = "IN_TRANSIT"
    RECEIVED = "RECEIVED"
    SCHEDULED = "SCHEDULED"
    RENDERING = "RENDERING"
    COMPLETED = "COMPLETED"
    RETURNING = "RETURNING"
    DELIVERED = "DELIVERED"
    FAILED = "FAILED"
    EXPIRED = "EXPIRED"
    CANCELLED = "CANCELLED"


@dataclass
class Job:
    job_id: str
    job_type: str  # image_generation | video_generation | blender_render
    source_node: str
    prompt: str
    width: int = 512
    height: int = 512
    priority: str = "normal"
    state: JobState = JobState.CREATED
    created_at: float = field(default_factory=time.time)
    updated_at: float = field(default_factory=time.time)
    result_path: Optional[str] = None
    result_hash: Optional[str] = None
    error: Optional[str] = None
    metadata: Dict[str, Any] = field(default_factory=dict)

    def transition(self, new_state: JobState) -> None:
        self.state = new_state
        self.updated_at = time.time()

    def to_dict(self) -> dict:
        d = asdict(self)
        d["state"] = self.state.value
        return d

    @classmethod
    def from_dict(cls, d: dict) -> "Job":
        d = dict(d)
        d["state"] = JobState(d["state"])
        return cls(**d)


class JobRegistry:
    def __init__(self, storage_dir: Path):
        self.storage_dir = storage_dir
        self.storage_dir.mkdir(parents=True, exist_ok=True)

    def _path(self, job_id: str) -> Path:
        return self.storage_dir / f"{job_id}.json"

    def create(
        self,
        job_type: str,
        source_node: str,
        prompt: str,
        width: int = 512,
        height: int = 512,
        priority: str = "normal",
        metadata: Optional[dict] = None,
    ) -> Job:
        job = Job(
            job_id=f"SRF-JOB-{uuid.uuid4().hex[:12].upper()}",
            job_type=job_type,
            source_node=source_node,
            prompt=prompt,
            width=width,
            height=height,
            priority=priority,
            metadata=metadata or {},
        )
        self.save(job)
        return job

    def save(self, job: Job) -> None:
        self._path(job.job_id).write_text(json.dumps(job.to_dict(), indent=2))

    def get(self, job_id: str) -> Optional[Job]:
        path = self._path(job_id)
        if not path.exists():
            return None
        return Job.from_dict(json.loads(path.read_text()))

    def list_jobs(self, state: Optional[JobState] = None) -> List[Job]:
        jobs = []
        for p in self.storage_dir.glob("*.json"):
            try:
                j = Job.from_dict(json.loads(p.read_text()))
                if state is None or j.state == state:
                    jobs.append(j)
            except Exception:
                continue
        return sorted(jobs, key=lambda j: j.created_at, reverse=True)
