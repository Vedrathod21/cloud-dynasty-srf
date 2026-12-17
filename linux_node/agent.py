"""
SRF-001 Linux Node Agent
Simulates a relay / gateway / worker node with DTN queue.
Cloud Dynasty Research Prototype
"""

from __future__ import annotations
import json
import time
from pathlib import Path
from typing import Optional, List
from security.identity import DeviceIdentity, generate_identity, save_identity, load_identity
from networking.bundle import Bundle, PersistentQueue, create_bundle, BundleStatus
from backend.job import Job, JobRegistry, JobState
try:
    from render_farm.diffusers_worker import execute_job
except ImportError:
    from render_farm.worker import execute_job


class NodeAgent:
    def __init__(self, node_id: str, base_dir: Path, is_render_worker: bool = False):
        self.node_id = node_id
        self.base_dir = base_dir
        self.base_dir.mkdir(parents=True, exist_ok=True)
        self.is_render_worker = is_render_worker

        id_path = self.base_dir / "identity.json"
        if id_path.exists():
            self.identity = load_identity(id_path)
        else:
            self.identity = generate_identity(node_id)
            save_identity(self.identity, id_path)

        self.queue = PersistentQueue(self.base_dir / "dtn_queue")
        self.jobs = JobRegistry(self.base_dir / "jobs")
        self.results_dir = self.base_dir / "results"
        self.results_dir.mkdir(exist_ok=True)

        # Simple neighbour table (in real system this would be discovered)
        self.neighbours: dict[str, "NodeAgent"] = {}

    def register_neighbour(self, other: "NodeAgent") -> None:
        self.neighbours[other.node_id] = other
        other.neighbours[self.node_id] = self

    def submit_job(
        self,
        prompt: str,
        width: int = 512,
        height: int = 512,
        destination: str = "render-farm",
    ) -> Job:
        """User-facing: create a job and package it as a DTN bundle."""
        job = self.jobs.create(
            job_type="image_generation",
            source_node=self.node_id,
            prompt=prompt,
            width=width,
            height=height,
        )
        job.transition(JobState.PACKAGED)

        # Package job metadata
        payload = json.dumps(job.to_dict()).encode()
        bundle = create_bundle(
            job_id=job.job_id,
            source=self.node_id,
            destination=destination,
            payload=payload,
            identity=self.identity,
            metadata={"type": "job_submission", "prompt": prompt},
        )
        self.queue.put(bundle)
        job.transition(JobState.QUEUED)
        self.jobs.save(job)
        return job

    def _is_destination(self, bundle: Bundle) -> bool:
        if bundle.destination_node == self.node_id:
            return True
        if self.is_render_worker and bundle.destination_node in ("render-farm", "farm"):
            return True
        return False

    def forward_pending(self) -> int:
        """Try to forward all pending bundles to known neighbours or process locally."""
        forwarded = 0
        for bundle in list(self.queue.list_pending()):
            if self._is_destination(bundle):
                self._receive_bundle(bundle)
                forwarded += 1
                continue

            # Forward to a suitable neighbour (prefer non-source, prefer render workers)
            candidates = list(self.neighbours.items())
            # Prefer farm / worker nodes first
            candidates.sort(key=lambda x: (0 if x[1].is_render_worker else 1, x[0]))
            for nid, neighbour in candidates:
                if nid == bundle.source_node and len(candidates) > 1:
                    continue  # avoid bouncing back immediately
                if bundle.hop_count >= bundle.max_hops:
                    continue
                new_bundle = Bundle.from_dict(bundle.to_dict())
                new_bundle.hop_count += 1
                new_bundle.status = BundleStatus.IN_TRANSIT
                if neighbour.queue.get(new_bundle.bundle_id) is None:
                    neighbour.queue.put(new_bundle)
                self.queue.mark_delivered(bundle.bundle_id)
                forwarded += 1
                break
        return forwarded

    def _receive_bundle(self, bundle: Bundle) -> None:
        if not bundle.is_complete():
            return
        payload = bundle.reassemble()

        # Result path (binary image)
        if bundle.metadata.get("type") == "job_result":
            job_id = bundle.metadata.get("original_job") or bundle.job_id
            job = self.jobs.get(job_id)
            if job is None:
                # Create a minimal job record if we never had it
                from backend.job import Job as JobCls
                job = JobCls(
                    job_id=job_id,
                    job_type="image_generation",
                    source_node=self.node_id,
                    prompt="",
                )
            out = self.results_dir / f"{job_id}_result.png"
            out.write_bytes(payload)
            job.result_path = str(out)
            job.result_hash = bundle.metadata.get("result_hash")
            job.transition(JobState.DELIVERED)
            self.jobs.save(job)
            self.queue.mark_delivered(bundle.bundle_id)
            return

        # Job submission path (JSON)
        try:
            data = json.loads(payload.decode())
        except Exception:
            self.queue.mark_delivered(bundle.bundle_id)
            return

        if bundle.metadata.get("type") == "job_submission":
            job = Job.from_dict(data)
            job.transition(JobState.RECEIVED)
            self.jobs.save(job)

            if self.is_render_worker:
                job.transition(JobState.SCHEDULED)
                self.jobs.save(job)
                job = execute_job(job, self.results_dir)
                self.jobs.save(job)

                if job.state == JobState.COMPLETED and job.result_path:
                    result_bytes = Path(job.result_path).read_bytes()
                    return_bundle = create_bundle(
                        job_id=job.job_id,
                        source=self.node_id,
                        destination=job.source_node,
                        payload=result_bytes,
                        identity=self.identity,
                        metadata={
                            "type": "job_result",
                            "result_hash": job.result_hash,
                            "original_job": job.job_id,
                        },
                    )
                    self.queue.put(return_bundle)
                    job.transition(JobState.RETURNING)
                    self.jobs.save(job)

        self.queue.mark_delivered(bundle.bundle_id)

    def process_once(self) -> int:
        """Single processing tick."""
        return self.forward_pending()

    def status(self) -> dict:
        pending = self.queue.list_pending()
        jobs = self.jobs.list_jobs()
        return {
            "node_id": self.node_id,
            "is_render_worker": self.is_render_worker,
            "pending_bundles": len(pending),
            "total_jobs": len(jobs),
            "neighbours": list(self.neighbours.keys()),
        }
