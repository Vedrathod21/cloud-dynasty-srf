/**
 * SRF-001 Milestone 1 · Offline Root CA PKI & Signed Certificate Revocation List (CRL)
 * Closes Audit Finding AUD-SEC-01:
 *   - Issues Ed25519 certificates signed by the SRF-001 Offline Root CA
 *   - Maintains a compact signed CRL that can be broadcast across LEO satellite passes
 *   - Immediately rejects bundles from revoked (lost/stolen) or uncertified devices
 */

import crypto from 'node:crypto';
import { DeviceIdentity, generateIdentity } from './identity.js';

export interface DeviceCertificate {
  cert_id: string;
  node_id: string;
  role: string;
  platform: string;
  public_key_b64: string;
  fingerprint: string;
  issued_at: number;
  expires_at: number;
  issuer: string;
  ca_signature: string;
}

export interface RevokedEntry {
  node_id: string;
  fingerprint: string;
  reason: string;
  revoked_at: number;
}

export interface SignedCRL {
  issuer: string;
  version: number;
  updated_at: number;
  revoked: RevokedEntry[];
  ca_signature: string;
}

export class OfflineRootPKI {
  readonly caIdentity: DeviceIdentity;
  private readonly certificates = new Map<string, DeviceCertificate>();
  private readonly revoked = new Map<string, RevokedEntry>();
  private crlVersion = 1;
  private crlSignature = '';
  private crlUpdatedAt = Date.now() / 1000;

  constructor(caId = 'SRF-001-OFFLINE-ROOT-CA') {
    this.caIdentity = generateIdentity(caId);
    this.resignCRL();
  }

  private canonicalCertPayload(cert: Omit<DeviceCertificate, 'ca_signature'>): Buffer {
    return Buffer.from(
      JSON.stringify({
        cert_id: cert.cert_id,
        expires_at: cert.expires_at,
        fingerprint: cert.fingerprint,
        issued_at: cert.issued_at,
        issuer: cert.issuer,
        node_id: cert.node_id,
        platform: cert.platform,
        public_key_b64: cert.public_key_b64,
        role: cert.role,
      }),
      'utf-8'
    );
  }

  private canonicalCrlPayload(version: number, updatedAt: number, entries: RevokedEntry[]): Buffer {
    const sorted = [...entries].sort((a, b) => a.node_id.localeCompare(b.node_id));
    return Buffer.from(
      JSON.stringify({
        issuer: this.caIdentity.node_id,
        revoked: sorted,
        updated_at: updatedAt,
        version,
      }),
      'utf-8'
    );
  }

  private resignCRL(): void {
    this.crlUpdatedAt = Date.now() / 1000;
    const entries = Array.from(this.revoked.values());
    this.crlSignature = this.caIdentity.sign(
      this.canonicalCrlPayload(this.crlVersion, this.crlUpdatedAt, entries)
    );
  }

  enrollNode(params: {
    identity: DeviceIdentity;
    role: string;
    platform: string;
    validityDays?: number;
  }): DeviceCertificate {
    const now = Date.now() / 1000;
    const ttl = (params.validityDays ?? 365) * 86400;
    const base: Omit<DeviceCertificate, 'ca_signature'> = {
      cert_id: `CERT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      node_id: params.identity.node_id,
      role: params.role,
      platform: params.platform,
      public_key_b64: params.identity.public_key_b64,
      fingerprint: params.identity.fingerprint,
      issued_at: now,
      expires_at: now + ttl,
      issuer: this.caIdentity.node_id,
    };
    const ca_signature = this.caIdentity.sign(this.canonicalCertPayload(base));
    const cert: DeviceCertificate = { ...base, ca_signature };
    this.certificates.set(cert.node_id, cert);
    return cert;
  }

  revokeNode(nodeId: string, reason = 'Lost or compromised field device'): SignedCRL {
    const cert = this.certificates.get(nodeId);
    this.revoked.set(nodeId, {
      node_id: nodeId,
      fingerprint: cert?.fingerprint ?? 'unknown',
      reason,
      revoked_at: Date.now() / 1000,
    });
    this.crlVersion += 1;
    this.resignCRL();
    return this.getSignedCRL();
  }

  reinstateNode(nodeId: string): SignedCRL {
    if (this.revoked.delete(nodeId)) {
      this.crlVersion += 1;
      this.resignCRL();
    }
    return this.getSignedCRL();
  }

  isRevoked(nodeId: string): boolean {
    return this.revoked.has(nodeId);
  }

  verifyCertificate(cert: DeviceCertificate): boolean {
    const { ca_signature, ...base } = cert;
    const now = Date.now() / 1000;
    if (now > cert.expires_at) return false;
    return this.caIdentity.verify(this.canonicalCertPayload(base), ca_signature);
  }

  verifyNodeTrust(nodeId: string, publicKeyB64?: string): { trusted: boolean; reason: string } {
    if (this.revoked.has(nodeId)) {
      const entry = this.revoked.get(nodeId)!;
      return {
        trusted: false,
        reason: `Revoked in CRL v${this.crlVersion} (${entry.reason})`,
      };
    }
    const cert = this.certificates.get(nodeId);
    if (!cert) {
      return { trusted: false, reason: 'No SRF-001 Root CA certificate enrolled' };
    }
    if (publicKeyB64 && cert.public_key_b64 !== publicKeyB64) {
      return { trusted: false, reason: 'Public key mismatch against enrolled CA certificate' };
    }
    if (!this.verifyCertificate(cert)) {
      return { trusted: false, reason: 'Invalid or expired Root CA Ed25519 signature' };
    }
    return { trusted: true, reason: `Verified by ${this.caIdentity.node_id} (${cert.cert_id})` };
  }

  getSignedCRL(): SignedCRL {
    return {
      issuer: this.caIdentity.node_id,
      version: this.crlVersion,
      updated_at: this.crlUpdatedAt,
      revoked: Array.from(this.revoked.values()),
      ca_signature: this.crlSignature,
    };
  }

  verifyCRL(crl: SignedCRL): boolean {
    return this.caIdentity.verify(
      this.canonicalCrlPayload(crl.version, crl.updated_at, crl.revoked),
      crl.ca_signature
    );
  }

  status() {
    const crl = this.getSignedCRL();
    return {
      ca_id: this.caIdentity.node_id,
      ca_fingerprint: this.caIdentity.fingerprint,
      ca_public_key_b64: this.caIdentity.public_key_b64,
      enrolled_count: this.certificates.size,
      revoked_count: this.revoked.size,
      crl_version: crl.version,
      crl_valid: this.verifyCRL(crl),
      crl,
      certificates: Array.from(this.certificates.values()).map((c) => ({
        ...c,
        revoked: this.revoked.has(c.node_id),
        ca_verified: this.verifyCertificate(c),
      })),
    };
  }
}
