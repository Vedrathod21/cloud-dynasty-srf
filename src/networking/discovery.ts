/**
 * SRF-001 Milestone 2 · BLE 5.3 Beacon Discovery & Wi-Fi Direct Group Negotiation Engine
 * Models realistic low-power BLE advertisements + automatic high-speed Wi-Fi Direct burst handoff
 * across Android smartphones and Linux DTN gateways.
 */

import { NodeAgent } from '../linux_node/agent.js';
import { OfflineRootPKI } from '../security/pki.js';

export interface DiscoveredPeerRecord {
  observer_node: string;
  peer_node: string;
  peer_label: string;
  peer_role: string;
  ble_rssi_dbm: number;
  link_quality_pct: number;
  wifi_direct_ready: boolean;
  wifi_direct_go_intent: number;
  est_burst_mbps: number;
  battery_pct: number;
  storage_free_mb: number;
  pki_trusted: boolean;
  pki_status: string;
  selected_transport: 'BLE 5.3 + Wi-Fi Direct' | 'Wi-Fi LAN / MANET' | 'Ka-Band LEO Space Link' | 'BLOCKED (Untrusted/Offline)';
}

export interface DiscoveryScanReport {
  scanned_at: string;
  scan_duration_ms: number;
  ble_service_uuid: string;
  discovered_links: number;
  trusted_links: number;
  peers: DiscoveredPeerRecord[];
}

export const SRF_BLE_SERVICE_UUID = '0000SRF1-0000-1000-8000-00805F9B34FB';

export function runBleWifiDiscoveryScan(nodes: NodeAgent[], pki: OfflineRootPKI): DiscoveryScanReport {
  const t0 = Date.now();
  const peers: DiscoveredPeerRecord[] = [];

  for (const node of nodes) {
    if (!node.online) continue;
    for (const neighbour of node.neighbours.values()) {
      const trust = pki.verifyNodeTrust(neighbour.nodeId, neighbour.identity.public_key_b64);
      const isSat = node.profile.role === 'leo_satellite' || neighbour.profile.role === 'leo_satellite';
      const baseRssi = isSat ? -102 : neighbour.profile.role === 'sat_gateway' ? -54 : -61;
      const jitter = ((node.nodeId.length * 7 + neighbour.nodeId.length * 13) % 9) - 4;
      const rssi = neighbour.online ? baseRssi + jitter : -127;
      const quality = neighbour.online ? Math.max(15, Math.min(99, Math.round((rssi + 115) * 1.45))) : 0;

      const wifiDirectReady =
        neighbour.online &&
        trust.trusted &&
        !isSat &&
        (node.profile.role === 'edge_phone' || neighbour.profile.role === 'relay_phone');

      const goIntent = neighbour.profile.role === 'sat_gateway' ? 14 : neighbour.profile.role === 'relay_phone' ? 9 : 4;
      const estBurstMbps = !neighbour.online || !trust.trusted ? 0 : isSat ? 0.8 : wifiDirectReady ? 42.5 : 180.0;

      const selected_transport: DiscoveredPeerRecord['selected_transport'] =
        !neighbour.online || !trust.trusted
          ? 'BLOCKED (Untrusted/Offline)'
          : isSat
            ? 'Ka-Band LEO Space Link'
            : wifiDirectReady
              ? 'BLE 5.3 + Wi-Fi Direct'
              : 'Wi-Fi LAN / MANET';

      peers.push({
        observer_node: node.nodeId,
        peer_node: neighbour.nodeId,
        peer_label: neighbour.profile.label,
        peer_role: neighbour.profile.role,
        ble_rssi_dbm: rssi,
        link_quality_pct: quality,
        wifi_direct_ready: wifiDirectReady,
        wifi_direct_go_intent: goIntent,
        est_burst_mbps: estBurstMbps,
        battery_pct: neighbour.profile.battery_pct,
        storage_free_mb: neighbour.profile.storage_mb,
        pki_trusted: trust.trusted,
        pki_status: trust.reason,
        selected_transport,
      });
    }
  }

  return {
    scanned_at: new Date().toISOString(),
    scan_duration_ms: Math.max(12, Date.now() - t0 + 18),
    ble_service_uuid: SRF_BLE_SERVICE_UUID,
    discovered_links: peers.length,
    trusted_links: peers.filter((p) => p.pki_trusted && p.link_quality_pct > 0).length,
    peers,
  };
}
