"""
SRF-001 Networking · Simplified Bundle Protocol (BPv7-inspired)
Store-Carry-Forward with chunking, integrity and signatures.
Cloud Dynasty Research Prototype
"""

from __future__ import annotations
import json
import time
import uuid
from dataclasses import dataclass, field, asdict
from enum import Enum
from pathlib import Path
from typing import List, Optional, Dict, Any
from security.identity import DeviceIdentity, content_hash


class BundleStatus(str, Enum):
    PENDING = "pending"
    IN_TRANSIT = "in_transit"
    DELIVERED = "delivered"
    EXPIRED = "expired"
    FAILED = "failed"


@dataclass
class Chunk:
    chunk_id: int
    total_chunks: int
    payload: bytes
    payload_hash: str
    offset: int = 0

    def to_dict(self) -> dict:
        return {
            "chunk_id": self.chunk_id,
            "total_chunks": self.total_chunks,
            "payload_b64": __import__("base64").b64encode(self.payload).decode(),
            "payload_hash": self.payload_hash,
            "offset": self.offset,
        }

    @classmethod
    def from_dict(cls, d: dict) -> "Chunk":
        import base64
        return cls(
            chunk_id=d["chunk_id"],
            total_chunks=d["total_chunks"],
            payload=base64.b64decode(d["payload_b64"]),
            payload_hash=d["payload_hash"],
            offset=d.get("offset", 0),
        )


@dataclass
class Bundle:
    bundle_id: str
    job_id: str
    source_node: str
    destination_node: str
    created_at: float
    expires_at: float
    priority: str = "normal"
    status: BundleStatus = BundleStatus.PENDING
    chunks: List[Chunk] = field(default_factory=list)
    metadata: Dict[str, Any] = field(default_factory=dict)
    signature: Optional[str] = None
    hop_count: int = 0
    max_hops: int = 16

    def sign(self, identity: DeviceIdentity) -> None:
        canonical = self._canonical_bytes()
        self.signature = identity.sign(canonical)

    def verify(self, identity: DeviceIdentity) -> bool:
        if not self.signature:
            return False
        return identity.verify(self._canonical_bytes(), self.signature)

    def _canonical_bytes(self) -> bytes:
        # Sign everything except the signature field itself
        data = {
            "bundle_id": self.bundle_id,
            "job_id": self.job_id,
            "source_node": self.source_node,
            "destination_node": self.destination_node,
            "created_at": self.created_at,
            "expires_at": self.expires_at,
            "priority": self.priority,
            "metadata": self.metadata,
            "chunk_hashes": [c.payload_hash for c in self.chunks],
        }
        return json.dumps(data, sort_keys=True).encode()

    def is_complete(self) -> bool:
        if not self.chunks:
            return False
        return len(self.chunks) == self.chunks[0].total_chunks

    def reassemble(self) -> bytes:
        ordered = sorted(self.chunks, key=lambda c: c.chunk_id)
        return b"".join(c.payload for c in ordered)

    def to_dict(self) -> dict:
        return {
            "bundle_id": self.bundle_id,
            "job_id": self.job_id,
            "source_node": self.source_node,
            "destination_node": self.destination_node,
            "created_at": self.created_at,
            "expires_at": self.expires_at,
            "priority": self.priority,
            "status": self.status.value,
            "chunks": [c.to_dict() for c in self.chunks],
            "metadata": self.metadata,
            "signature": self.signature,
            "hop_count": self.hop_count,
            "max_hops": self.max_hops,
        }

    @classmethod
    def from_dict(cls, d: dict) -> "Bundle":
        chunks = [Chunk.from_dict(c) for c in d.get("chunks", [])]
        return cls(
            bundle_id=d["bundle_id"],
            job_id=d["job_id"],
            source_node=d["source_node"],
            destination_node=d["destination_node"],
            created_at=d["created_at"],
            expires_at=d["expires_at"],
            priority=d.get("priority", "normal"),
            status=BundleStatus(d.get("status", "pending")),
            chunks=chunks,
            metadata=d.get("metadata", {}),
            signature=d.get("signature"),
            hop_count=d.get("hop_count", 0),
            max_hops=d.get("max_hops", 16),
        )


def create_bundle(
    job_id: str,
    source: str,
    destination: str,
    payload: bytes,
    identity: DeviceIdentity,
    chunk_size: int = 64 * 1024,
    ttl_seconds: int = 86400 * 7,
    priority: str = "normal",
    metadata: Optional[dict] = None,
) -> Bundle:
    """Create a signed, chunked bundle from payload."""
    now = time.time()
    chunks: List[Chunk] = []
    total = (len(payload) + chunk_size - 1) // chunk_size or 1

    for i in range(total):
        start = i * chunk_size
        end = min(start + chunk_size, len(payload))
        piece = payload[start:end]
        chunks.append(
            Chunk(
                chunk_id=i,
                total_chunks=total,
                payload=piece,
                payload_hash=content_hash(piece),
                offset=start,
            )
        )

    bundle = Bundle(
        bundle_id=str(uuid.uuid4()),
        job_id=job_id,
        source_node=source,
        destination_node=destination,
        created_at=now,
        expires_at=now + ttl_seconds,
        priority=priority,
        chunks=chunks,
        metadata=metadata or {},
    )
    bundle.sign(identity)
    return bundle


class PersistentQueue:
    """Simple file-based persistent store-and-forward queue."""

    def __init__(self, storage_dir: Path):
        self.storage_dir = storage_dir
        self.storage_dir.mkdir(parents=True, exist_ok=True)

    def _path(self, bundle_id: str) -> Path:
        return self.storage_dir / f"{bundle_id}.json"

    def put(self, bundle: Bundle) -> None:
        path = self._path(bundle.bundle_id)
        path.write_text(json.dumps(bundle.to_dict(), indent=2))

    def get(self, bundle_id: str) -> Optional[Bundle]:
        path = self._path(bundle_id)
        if not path.exists():
            return None
        return Bundle.from_dict(json.loads(path.read_text()))

    def list_pending(self) -> List[Bundle]:
        result = []
        for p in self.storage_dir.glob("*.json"):
            try:
                b = Bundle.from_dict(json.loads(p.read_text()))
                if b.status in (BundleStatus.PENDING, BundleStatus.IN_TRANSIT):
                    result.append(b)
            except Exception:
                continue
        return sorted(result, key=lambda b: b.created_at)

    def mark_delivered(self, bundle_id: str) -> None:
        b = self.get(bundle_id)
        if b:
            b.status = BundleStatus.DELIVERED
            self.put(b)

    def delete(self, bundle_id: str) -> None:
        path = self._path(bundle_id)
        if path.exists():
            path.unlink()
