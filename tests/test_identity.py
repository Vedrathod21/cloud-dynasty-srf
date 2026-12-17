"""Tests for device identity and signatures."""
import sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from security.identity import generate_identity, content_hash


def test_generate_and_sign():
    id1 = generate_identity("node-A")
    id2 = generate_identity("node-B")
    data = b"hello srf-001"
    sig = id1.sign(data)
    assert id1.verify(data, sig)
    assert not id2.verify(data, sig)


def test_content_hash_deterministic():
    h1 = content_hash(b"cloud dynasty")
    h2 = content_hash(b"cloud dynasty")
    assert h1 == h2
    assert len(h1) == 64
