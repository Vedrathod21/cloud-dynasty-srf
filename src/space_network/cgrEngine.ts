/**
 * SRF-001 Milestone 10 — Multi-Region Ground Federation, Predictive Contact-Graph Routing (CGR),
 * Space-to-Space Optical Inter-Satellite Link (OISL) Failover & Autonomous Global Workload Placement
 *
 * Pure software orbital routing & optimization engine (CCSDS/IETF BPv7 CGR inspired). Zero RF.
 */

export type PlacementObjective = 'balanced' | 'lowest_cost' | 'lowest_latency' | 'lowest_carbon';

export interface GroundStationRegion {
  station_id: string;
  name: string;
  region: string;
  latitude: number;
  longitude: number;
  online: boolean;
  gpu_tier: 'own_hybrid' | 'cloud_burst';
  available_vram_gb: number;
  electricity_usd_kwh: number;
  cloud_cost_per_job_usd: number;
  carbon_gco2_kwh: number;
  active_queue_depth: number;
  backhaul: string;
}

export interface OrbitalContactEdge {
  edge_id: string;
  from: string;
  to: string;
  link_type: 'ground_uplink' | 'oisl_laser' | 'ground_downlink';
  bandwidth_mbps: number;
  one_way_ms: number;
  window_open_sec: number;
  window_close_sec: number;
}

export interface CgrRouteResult {
  origin_village: string;
  destination_station: string;
  destination_name: string;
  objective: PlacementObjective;
  reachable: boolean;
  path: string[];
  hops: number;
  oisl_hops: number;
  used_space_to_space_failover: boolean;
  total_latency_ms: number;
  min_bandwidth_mbps: number;
  estimated_job_cost_usd: number;
  estimated_job_co2_g: number;
  placement_score: number;
  reasoning: string;
  candidate_scores: Array<{
    station_id: string;
    online: boolean;
    reachable: boolean;
    latency_ms: number;
    cost_usd: number;
    co2_g: number;
    score: number;
    oisl_hops: number;
  }>;
}

function defaultGroundStations(): GroundStationRegion[] {
  return [
    {
      station_id: 'gs-bengaluru',
      name: 'Bengaluru Ground Hub',
      region: 'India South',
      latitude: 12.97,
      longitude: 77.59,
      online: true,
      gpu_tier: 'own_hybrid',
      available_vram_gb: 208,
      electricity_usd_kwh: 0.12,
      cloud_cost_per_job_usd: 0.0,
      carbon_gco2_kwh: 610,
      active_queue_depth: 2,
      backhaul: '10GbE Fiber · Own 2×RTX4090 + Cloud IN-West',
    },
    {
      station_id: 'gs-leh',
      name: 'Leh High-Altitude Forward Station',
      region: 'India North (Ladakh)',
      latitude: 34.15,
      longitude: 77.58,
      online: true,
      gpu_tier: 'own_hybrid',
      available_vram_gb: 48,
      electricity_usd_kwh: 0.14,
      cloud_cost_per_job_usd: 0.0,
      carbon_gco2_kwh: 280,
      active_queue_depth: 1,
      backhaul: 'Solar Microgrid + Microwave · Own RTX4090',
    },
    {
      station_id: 'gs-singapore',
      name: 'Singapore Equatorial Teleport',
      region: 'APAC Hub',
      latitude: 1.35,
      longitude: 103.82,
      online: true,
      gpu_tier: 'cloud_burst',
      available_vram_gb: 320,
      electricity_usd_kwh: 0.18,
      cloud_cost_per_job_usd: 0.24,
      carbon_gco2_kwh: 405,
      active_queue_depth: 4,
      backhaul: '100GbE Subsea · Cloud H100/A100 Burst Pool',
    },
    {
      station_id: 'gs-svalbard',
      name: 'Svalbard Polar Ground Station',
      region: 'Arctic 78°N (Hydro)',
      latitude: 78.23,
      longitude: 15.41,
      online: true,
      gpu_tier: 'cloud_burst',
      available_vram_gb: 256,
      electricity_usd_kwh: 0.07,
      cloud_cost_per_job_usd: 0.19,
      carbon_gco2_kwh: 18,
      active_queue_depth: 1,
      backhaul: 'Polar Subsea Fiber · 100% Renewable Hydro GPU Pool',
    },
  ];
}

export let groundStations: GroundStationRegion[] = defaultGroundStations();

// Orbital Contact Graph: 3 Remote Edge Regions -> 4 LEO Satellites (with 10 Gbps Optical ISL crosslinks) -> 4 Ground Stations
export const ORBITAL_CONTACT_PLAN: OrbitalContactEdge[] = [
  // Remote village uplinks to overhead LEO satellites
  { edge_id: 'UP-01', from: 'remote-spiti-in', to: 'leo-sat-01', link_type: 'ground_uplink', bandwidth_mbps: 12, one_way_ms: 28, window_open_sec: 0, window_close_sec: 480 },
  { edge_id: 'UP-02', from: 'remote-spiti-in', to: 'leo-sat-02', link_type: 'ground_uplink', bandwidth_mbps: 8, one_way_ms: 36, window_open_sec: 60, window_close_sec: 540 },
  { edge_id: 'UP-03', from: 'remote-patagonia-cl', to: 'leo-sat-03', link_type: 'ground_uplink', bandwidth_mbps: 10, one_way_ms: 31, window_open_sec: 0, window_close_sec: 420 },
  { edge_id: 'UP-04', from: 'remote-arctic-no', to: 'leo-sat-04', link_type: 'ground_uplink', bandwidth_mbps: 16, one_way_ms: 24, window_open_sec: 0, window_close_sec: 600 },

  // Space-to-Space Optical Inter-Satellite Links (OISL 10 Gbps bidirectional laser ring)
  { edge_id: 'ISL-12', from: 'leo-sat-01', to: 'leo-sat-02', link_type: 'oisl_laser', bandwidth_mbps: 10000, one_way_ms: 22, window_open_sec: 0, window_close_sec: 3600 },
  { edge_id: 'ISL-21', from: 'leo-sat-02', to: 'leo-sat-01', link_type: 'oisl_laser', bandwidth_mbps: 10000, one_way_ms: 22, window_open_sec: 0, window_close_sec: 3600 },
  { edge_id: 'ISL-23', from: 'leo-sat-02', to: 'leo-sat-03', link_type: 'oisl_laser', bandwidth_mbps: 10000, one_way_ms: 26, window_open_sec: 0, window_close_sec: 3600 },
  { edge_id: 'ISL-32', from: 'leo-sat-03', to: 'leo-sat-02', link_type: 'oisl_laser', bandwidth_mbps: 10000, one_way_ms: 26, window_open_sec: 0, window_close_sec: 3600 },
  { edge_id: 'ISL-34', from: 'leo-sat-03', to: 'leo-sat-04', link_type: 'oisl_laser', bandwidth_mbps: 10000, one_way_ms: 24, window_open_sec: 0, window_close_sec: 3600 },
  { edge_id: 'ISL-43', from: 'leo-sat-04', to: 'leo-sat-03', link_type: 'oisl_laser', bandwidth_mbps: 10000, one_way_ms: 24, window_open_sec: 0, window_close_sec: 3600 },
  { edge_id: 'ISL-14', from: 'leo-sat-01', to: 'leo-sat-04', link_type: 'oisl_laser', bandwidth_mbps: 10000, one_way_ms: 25, window_open_sec: 0, window_close_sec: 3600 },
  { edge_id: 'ISL-41', from: 'leo-sat-04', to: 'leo-sat-01', link_type: 'oisl_laser', bandwidth_mbps: 10000, one_way_ms: 25, window_open_sec: 0, window_close_sec: 3600 },

  // Space-to-Ground Downlinks to Multi-Region Ground Stations
  { edge_id: 'DN-01', from: 'leo-sat-01', to: 'gs-leh', link_type: 'ground_downlink', bandwidth_mbps: 80, one_way_ms: 26, window_open_sec: 0, window_close_sec: 480 },
  { edge_id: 'DN-02', from: 'leo-sat-01', to: 'gs-bengaluru', link_type: 'ground_downlink', bandwidth_mbps: 150, one_way_ms: 34, window_open_sec: 0, window_close_sec: 480 },
  { edge_id: 'DN-03', from: 'leo-sat-02', to: 'gs-singapore', link_type: 'ground_downlink', bandwidth_mbps: 240, one_way_ms: 30, window_open_sec: 0, window_close_sec: 540 },
  { edge_id: 'DN-04', from: 'leo-sat-03', to: 'gs-singapore', link_type: 'ground_downlink', bandwidth_mbps: 180, one_way_ms: 38, window_open_sec: 0, window_close_sec: 480 },
  { edge_id: 'DN-05', from: 'leo-sat-04', to: 'gs-svalbard', link_type: 'ground_downlink', bandwidth_mbps: 320, one_way_ms: 22, window_open_sec: 0, window_close_sec: 600 },
];

export const cgrRoutingHistory: CgrRouteResult[] = [];

export function setGroundStationOnline(stationId: string, online: boolean): GroundStationRegion | null {
  const gs = groundStations.find((s) => s.station_id === stationId);
  if (!gs) return null;
  gs.online = online;
  return gs;
}

export function resetGroundStations(): GroundStationRegion[] {
  groundStations = defaultGroundStations();
  return groundStations;
}

/**
 * Earliest-Arrival Contact-Graph Router (Dijkstra over active orbital contact edges).
 */
function findEarliestArrivalPath(
  origin: string,
  destination: string
): {
  reachable: boolean;
  path: string[];
  latencyMs: number;
  oislHops: number;
  minBandwidthMbps: number;
} {
  const dist = new Map<string, number>();
  const prev = new Map<string, { node: string; edge: OrbitalContactEdge }>();
  const visited = new Set<string>();

  dist.set(origin, 0);

  while (true) {
    let current: string | null = null;
    let bestD = Infinity;
    for (const [node, d] of dist.entries()) {
      if (!visited.has(node) && d < bestD) {
        bestD = d;
        current = node;
      }
    }
    if (!current || current === destination) break;
    visited.add(current);

    for (const edge of ORBITAL_CONTACT_PLAN) {
      if (edge.from !== current) continue;
      // Skip offline destination ground stations
      const targetGs = groundStations.find((g) => g.station_id === edge.to);
      if (targetGs && !targetGs.online) continue;

      const cand = bestD + edge.one_way_ms;
      if (cand < (dist.get(edge.to) ?? Infinity)) {
        dist.set(edge.to, cand);
        prev.set(edge.to, { node: current, edge });
      }
    }
  }

  if (!dist.has(destination) || dist.get(destination) === Infinity) {
    return { reachable: false, path: [], latencyMs: Infinity, oislHops: 0, minBandwidthMbps: 0 };
  }

  const path: string[] = [];
  let cursor: string | undefined = destination;
  let oislHops = 0;
  let minBw = Infinity;
  while (cursor) {
    path.unshift(cursor);
    const step = prev.get(cursor);
    if (!step) break;
    if (step.edge.link_type === 'oisl_laser') oislHops += 1;
    if (step.edge.bandwidth_mbps < minBw) minBw = step.edge.bandwidth_mbps;
    cursor = step.node;
  }

  return {
    reachable: true,
    path,
    latencyMs: dist.get(destination)!,
    oislHops,
    minBandwidthMbps: minBw === Infinity ? 0 : minBw,
  };
}

/**
 * Milestone 10 Autonomous Global Workload Placement & CGR Engine:
 * Evaluates every online ground station via Contact-Graph Routing and picks the optimal
 * cluster based on requested objective (balanced, lowest_cost, lowest_latency, lowest_carbon).
 */
export function computeAutonomousGlobalRoute(params: {
  origin_village?: string;
  objective?: PlacementObjective;
  required_vram_gb?: number;
  job_kwh?: number;
} = {}): CgrRouteResult {
  const origin = (params.origin_village || 'remote-spiti-in').trim();
  const objective: PlacementObjective =
    params.objective === 'lowest_cost' ||
    params.objective === 'lowest_latency' ||
    params.objective === 'lowest_carbon'
      ? params.objective
      : 'balanced';
  const reqVram = Math.max(8, Math.min(256, Number(params.required_vram_gb ?? 24)));
  const jobKwh = Math.max(0.01, Math.min(5, Number(params.job_kwh ?? 0.08)));

  const weights: Record<PlacementObjective, { cost: number; latency: number; carbon: number }> = {
    balanced: { cost: 0.4, latency: 0.35, carbon: 0.25 },
    lowest_cost: { cost: 0.75, latency: 0.15, carbon: 0.1 },
    lowest_latency: { cost: 0.15, latency: 0.75, carbon: 0.1 },
    lowest_carbon: { cost: 0.15, latency: 0.1, carbon: 0.75 },
  };
  const w = weights[objective];

  const candidates: Array<{
    station: GroundStationRegion;
    route: ReturnType<typeof findEarliestArrivalPath>;
    costUsd: number;
    co2G: number;
    score: number;
  }> = [];

  for (const gs of groundStations) {
    const route =
      gs.online && gs.available_vram_gb >= reqVram
        ? findEarliestArrivalPath(origin, gs.station_id)
        : { reachable: false, path: [], latencyMs: Infinity, oislHops: 0, minBandwidthMbps: 0 };

    const costUsd = Number((gs.cloud_cost_per_job_usd + gs.electricity_usd_kwh * jobKwh).toFixed(4));
    const co2G = Number((gs.carbon_gco2_kwh * jobKwh).toFixed(2));

    // Normalized lower-is-better composite score (0 = ideal, higher = worse)
    const normCost = costUsd / 0.3;
    const normLatency = route.reachable ? route.latencyMs / 120 : 10;
    const normCarbon = co2G / 60;
    const score = route.reachable
      ? Number((w.cost * normCost + w.latency * normLatency + w.carbon * normCarbon).toFixed(4))
      : 999;

    candidates.push({ station: gs, route, costUsd, co2G, score });
  }

  const reachableCandidates = candidates
    .filter((c) => c.route.reachable)
    .sort((a, b) => a.score - b.score);

  const candidateScores = candidates.map((c) => ({
    station_id: c.station.station_id,
    online: c.station.online,
    reachable: c.route.reachable,
    latency_ms: c.route.reachable ? c.route.latencyMs : -1,
    cost_usd: c.costUsd,
    co2_g: c.co2G,
    score: c.score,
    oisl_hops: c.route.oislHops,
  }));

  if (reachableCandidates.length === 0) {
    return {
      origin_village: origin,
      destination_station: 'NONE',
      destination_name: 'All Ground Stations Offline — Holding in Orbital DTN Buffer',
      objective,
      reachable: false,
      path: [origin],
      hops: 0,
      oisl_hops: 0,
      used_space_to_space_failover: false,
      total_latency_ms: 0,
      min_bandwidth_mbps: 0,
      estimated_job_cost_usd: 0,
      estimated_job_co2_g: 0,
      placement_score: 999,
      reasoning: 'Zero reachable ground stations meeting VRAM requirement; bundles stored safely on LEO constellation SSDs.',
      candidate_scores: candidateScores,
    };
  }

  const best = reachableCandidates[0];
  const result: CgrRouteResult = {
    origin_village: origin,
    destination_station: best.station.station_id,
    destination_name: best.station.name,
    objective,
    reachable: true,
    path: best.route.path,
    hops: Math.max(0, best.route.path.length - 1),
    oisl_hops: best.route.oislHops,
    used_space_to_space_failover: best.route.oislHops > 0,
    total_latency_ms: best.route.latencyMs,
    min_bandwidth_mbps: best.route.minBandwidthMbps,
    estimated_job_cost_usd: best.costUsd,
    estimated_job_co2_g: best.co2G,
    placement_score: best.score,
    reasoning:
      best.route.oislHops > 0
        ? `Objective '${objective}' selected ${best.station.name} via ${best.route.oislHops} space-to-space 10 Gbps OISL hop(s) (${best.route.latencyMs} ms, $${best.costUsd.toFixed(4)}, ${best.co2G}g CO₂)`
        : `Objective '${objective}' selected direct ground hub ${best.station.name} (${best.route.latencyMs} ms, $${best.costUsd.toFixed(4)}, ${best.co2G}g CO₂)`,
    candidate_scores: candidateScores,
  };

  cgrRoutingHistory.unshift(result);
  if (cgrRoutingHistory.length > 12) cgrRoutingHistory.pop();
  return result;
}
