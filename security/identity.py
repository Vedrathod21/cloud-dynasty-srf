"""
SRF-001 Security · Device Identity & Trust
Cloud Dynasty Research Prototype
"""

from __future__ import annotations
import json
import hashlib
import base64
from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Optional
from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
    Ed25519PublicKey,
)
from cryptography.hazmat.primitives import serialization
from cryptography.exceptions import InvalidSignature


@dataclass
class DeviceIdentity:
    node_id: str
    public_key_b64: str
    private_key_pem: Optional[str] = None  # only stored locally

    def public_key(self) -> Ed25519PublicKey:
        return Ed25519PublicKey.from_public_bytes(
            base64.b64decode(self.public_key_b64)
        )

    def private_key(self) -> Ed25519PrivateKey:
        if not self.private_key_pem:
            raise ValueError("Private key not available on this node")
        return serialization.load_pem_private_key(
            self.private_key_pem.encode(), password=None
        )

    def sign(self, data: bytes) -> str:
        sig = self.private_key().sign(data)
        return base64.b64encode(sig).decode()

    def verify(self, data: bytes, signature_b64: str) -> bool:
        try:
            self.public_key().verify(base64.b64decode(signature_b64), data)
            return True
        except InvalidSignature:
            return False

    def to_public_dict(self) -> dict:
        return {"node_id": self.node_id, "public_key_b64": self.public_key_b64}


def generate_identity(node_id: str) -> DeviceIdentity:
    private_key = Ed25519PrivateKey.generate()
    public_key = private_key.public_key()
    public_b64 = base64.b64encode(
        public_key.public_bytes(
            encoding=serialization.Encoding.Raw,
            format=serialization.PublicFormat.Raw,
        )
    ).decode()
    private_pem = private_key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode()
    return DeviceIdentity(
        node_id=node_id,
        public_key_b64=public_b64,
        private_key_pem=private_pem,
    )


def save_identity(identity: DeviceIdentity, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    data = {
        "node_id": identity.node_id,
        "public_key_b64": identity.public_key_b64,
        "private_key_pem": identity.private_key_pem,
    }
    path.write_text(json.dumps(data, indent=2))


def load_identity(path: Path) -> DeviceIdentity:
    data = json.loads(path.read_text())
    return DeviceIdentity(**data)


def content_hash(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()
