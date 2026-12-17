"""Tests for DTN bundle creation, chunking and reassembly."""
import sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from security.identity import generate_identity, content_hash
from networking.bundle import create_bundle, PersistentQueue, BundleStatus


def test_create_and_reassemble(tmp_path):
    identity = generate_identity("src")
    payload = b"X" * 150_000  # force multiple chunks
    bundle = create_bundle(
        job_id="JOB-TEST",
        source="src",
        destination="dst",
        payload=payload,
        identity=identity,
        chunk_size=32_768,
    )
    assert bundle.is_complete()
    assert len(bundle.chunks) > 1
    assert bundle.reassemble() == payload
    assert bundle.verify(identity)


def test_persistent_queue(tmp_path):
    identity = generate_identity("n1")
    q = PersistentQueue(tmp_path / "q")
    payload = b"store-and-forward"
    b = create_bundle("J1", "n1", "n2", payload, identity)
    q.put(b)
    loaded = q.get(b.bundle_id)
    assert loaded is not None
    assert loaded.reassemble() == payload
    pending = q.list_pending()
    assert len(pending) == 1
    q.mark_delivered(b.bundle_id)
    pending2 = q.list_pending()
    assert len(pending2) == 0
