/**
 * SRF-001 Security · Device Identity & Trust
 * Cloud Dynasty Research Prototype (migrated from security/identity.py)
 */

import crypto from 'node:crypto';

// RFC 8410 ASN.1 SPKI prefix for 32-byte raw Ed25519 public key
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

export interface PublicIdentityDict {
  node_id: string;
  public_key_b64: string;
}

export class DeviceIdentity {
  readonly node_id: string;
  readonly public_key_b64: string;
  readonly private_key_pem?: string;

  constructor(node_id: string, public_key_b64: string, private_key_pem?: string) {
    this.node_id = node_id;
    this.public_key_b64 = public_key_b64;
    this.private_key_pem = private_key_pem;
  }

  publicKey(): crypto.KeyObject {
    const raw = Buffer.from(this.public_key_b64, 'base64');
    const spki = Buffer.concat([ED25519_SPKI_PREFIX, raw]);
    return crypto.createPublicKey({ key: spki, format: 'der', type: 'spki' });
  }

  privateKey(): crypto.KeyObject {
    if (!this.private_key_pem) {
      throw new Error('Private key not available on this node');
    }
    return crypto.createPrivateKey({
      key: this.private_key_pem,
      format: 'pem',
      type: 'pkcs8',
    });
  }

  sign(data: Buffer): string {
    const sig = crypto.sign(null, data, this.privateKey());
    return sig.toString('base64');
  }

  verify(data: Buffer, signatureB64: string): boolean {
    try {
      const sig = Buffer.from(signatureB64, 'base64');
      return crypto.verify(null, data, this.publicKey(), sig);
    } catch {
      return false;
    }
  }

  toPublicDict(): PublicIdentityDict {
    return {
      node_id: this.node_id,
      public_key_b64: this.public_key_b64,
    };
  }
}

export function generateIdentity(nodeId: string): DeviceIdentity {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const spkiDer = publicKey.export({ type: 'spki', format: 'der' }) as Buffer;
  const rawPub = spkiDer.subarray(spkiDer.length - 32);
  const publicB64 = rawPub.toString('base64');
  const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  return new DeviceIdentity(nodeId, publicB64, privatePem);
}

export function contentHash(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}
