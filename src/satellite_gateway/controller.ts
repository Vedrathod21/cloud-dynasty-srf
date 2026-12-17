/**
 * SRF-001 Milestones 8 & 9 — Satellite Gateway Controller, Ka/Ku Link Budget Engine,
 * Priority AOS Burst Scheduler, Authorized Terminal Failover & India Satcom Zero-RF Interlock
 *
 * Pure software simulation & compliance controller. Emits ZERO RF energy.
 */

import crypto from 'node:crypto';

export type WeatherProfile = 'clear' | 'light_rain' | 'monsoon_storm';
export type ComplianceStatus = 'pending' | 'in_review' | 'cleared';

export interface LinkBudgetInput {
  altitude_km?: number;
  elevation_deg?: number;
  weather?: WeatherProfile;
  uplink_kbps?: number;
  downlink_kbps?: number;
  pass_duration_sec?: number;
}

export interface LinkBudgetReport {
  altitude_km: number;
  elevation_deg: number;
  slant_range_km: number;
  weather: WeatherProfile;
  fspl_downlink_db: number;
  fspl_uplink_db: number;
  rain_fade_db: number;
  effective_margin_db: number;
  modcod: string;
  derating_factor: number;
  effective_uplink_kbps: number;
  effective_downlink_kbps: number;
  pass_duration_sec: number;
  max_uplink_mb_per_pass: number;
  max_downlink_mb_per_pass: number;
  modem_active_watts: number;
  modem_sleep_watts: number;
  link_viable: boolean;
}

export function computeLinkBudget(input: LinkBudgetInput = {}): LinkBudgetReport {
  const altitudeKm = Math.max(300, Math.min(35786, Number(input.altitude_km ?? 550)));
  const elevationDeg = Math.max(10, Math.min(90, Number(input.elevation_deg ?? 35)));
  const weather: WeatherProfile =
    input.weather === 'light_rain' || input.weather === 'monsoon_storm' ? input.weather : 'clear';
  const nomUp = Math.max(16, Math.min(50000, Number(input.uplink_kbps ?? 200)));
  const nomDown = Math.max(32, Math.min(100000, Number(input.downlink_kbps ?? 800)));
  const passDurationSec = Math.max(30, Math.min(1800, Number(input.pass_duration_sec ?? 420)));

  // Spherical Earth slant range: d = sqrt((Re + h)^2 - (Re*cos(el))^2) - Re*sin(el)
  const Re = 6371;
  const elRad = (elevationDeg * Math.PI) / 180;
  const slantRangeKm =
    Math.sqrt(Math.pow(Re + altitudeKm, 2) - Math.pow(Re * Math.cos(elRad), 2)) - Re * Math.sin(elRad);

  // Free-space path loss: FSPL(dB) = 92.45 + 20*log10(d_km) + 20*log10(f_GHz)
  const fsplDown = 92.45 + 20 * Math.log10(slantRangeKm) + 20 * Math.log10(19.5);
  const fsplUp = 92.45 + 20 * Math.log10(slantRangeKm) + 20 * Math.log10(29.0);

  // Simplified ITU-R P.838 Ka-band attenuation profile
  const rainFadeDb = weather === 'monsoon_storm' ? 9.8 : weather === 'light_rain' ? 3.2 : 0.4;
  // Reference LEO terminal EIRP + G/T link budget baseline (~15.5 dB clear-sky nominal margin at 550 km / 35 deg)
  const rangePenaltyDb = 20 * Math.log10(slantRangeKm / 890);
  const effectiveMarginDb = Number((15.5 - rangePenaltyDb - rainFadeDb).toFixed(2));

  let modcod = '16APSK 3/4 (High Efficiency)';
  let derating = 1.0;
  if (effectiveMarginDb < 2.0) {
    modcod = 'QPSK 1/3 (Deep Fade Survival)';
    derating = 0.35;
  } else if (effectiveMarginDb < 6.0) {
    modcod = 'QPSK 1/2 (Rain-Fade ACM)';
    derating = 0.58;
  } else if (effectiveMarginDb < 11.0) {
    modcod = '8PSK 2/3 (Moderate ACM)';
    derating = 0.82;
  }

  const effUp = Math.max(16, Math.round(nomUp * derating));
  const effDown = Math.max(32, Math.round(nomDown * derating));
  const maxUpMb = Number(((effUp * passDurationSec) / 8 / 1024).toFixed(2));
  const maxDownMb = Number(((effDown * passDurationSec) / 8 / 1024).toFixed(2));

  return {
    altitude_km: altitudeKm,
    elevation_deg: elevationDeg,
    slant_range_km: Number(slantRangeKm.toFixed(1)),
    weather,
    fspl_downlink_db: Number(fsplDown.toFixed(1)),
    fspl_uplink_db: Number(fsplUp.toFixed(1)),
    rain_fade_db: rainFadeDb,
    effective_margin_db: effectiveMarginDb,
    modcod,
    derating_factor: derating,
    effective_uplink_kbps: effUp,
    effective_downlink_kbps: effDown,
    pass_duration_sec: passDurationSec,
    max_uplink_mb_per_pass: maxUpMb,
    max_downlink_mb_per_pass: maxDownMb,
    modem_active_watts: 42,
    modem_sleep_watts: 6,
    link_viable: effectiveMarginDb >= 0.5,
  };
}

// -----------------------------------------------------------------------------
// Milestone 8: Multi-Hour Blackout Hold & Priority AOS Burst Flush Simulator
// -----------------------------------------------------------------------------

export interface PriorityFlushItem {
  bundle_id: string;
  job_id: string;
  priority: 'high' | 'normal' | 'low';
  workload: string;
  payload_kb: number;
  held_status: 'HELD_NO_CONTACT';
  flush_order: number;
  tx_time_sec: number;
  outcome: 'flushed_on_aos' | 'deferred_next_pass';
}

export interface BlackoutFlushReport {
  run_id: string;
  blackout_hours: number;
  pass_duration_sec: number;
  weather: WeatherProfile;
  effective_uplink_kbps: number;
  pass_budget_kb: number;
  modem_sleep_wh_saved: number;
  bundles_held: number;
  bundles_flushed: number;
  bundles_dropped: number;
  priority_order_verified: boolean;
  items: PriorityFlushItem[];
  executed_at: string;
}

export const blackoutFlushHistory: BlackoutFlushReport[] = [];

const PRIORITY_WEIGHT: Record<'high' | 'normal' | 'low', number> = {
  high: 0,
  normal: 1,
  low: 2,
};

export function runBlackoutPriorityFlush(options: {
  blackout_hours?: number;
  pass_duration_sec?: number;
  weather?: WeatherProfile;
  uplink_kbps?: number;
} = {}): BlackoutFlushReport {
  const blackoutHours = Math.max(0.5, Math.min(48, Number(options.blackout_hours ?? 4)));
  const passDurationSec = Math.max(30, Math.min(900, Number(options.pass_duration_sec ?? 180)));
  const weather: WeatherProfile =
    options.weather === 'light_rain' || options.weather === 'monsoon_storm'
      ? options.weather
      : 'clear';
  const budget = computeLinkBudget({
    weather,
    uplink_kbps: options.uplink_kbps ?? 200,
    pass_duration_sec: passDurationSec,
  });

  // Intentionally enqueue in reverse order (LOW, NORMAL, HIGH) during blackout to prove strict priority sorting on AOS
  const queuedDuringBlackout: Array<{
    bundle_id: string;
    job_id: string;
    priority: 'high' | 'normal' | 'low';
    workload: string;
    payload_kb: number;
  }> = [
    {
      bundle_id: `BP7-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      job_id: 'SRF-M8-BULK-01',
      priority: 'low',
      workload: 'blender_render (village CAD archive)',
      payload_kb: 420,
    },
    {
      bundle_id: `BP7-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      job_id: 'SRF-M8-STD-02',
      priority: 'normal',
      workload: 'image_generation (crop health map)',
      payload_kb: 185,
    },
    {
      bundle_id: `BP7-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      job_id: 'SRF-M8-EMERG-03',
      priority: 'high',
      workload: 'video_generation (flood rescue corridor)',
      payload_kb: 240,
    },
  ];

  const sortedForAos = [...queuedDuringBlackout].sort(
    (a, b) => PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority]
  );

  const passBudgetKb = Math.floor((budget.effective_uplink_kbps * passDurationSec) / 8);
  let consumedKb = 0;
  const items: PriorityFlushItem[] = [];

  sortedForAos.forEach((b, idx) => {
    const txTimeSec = Number(((b.payload_kb * 8) / Math.max(1, budget.effective_uplink_kbps)).toFixed(2));
    const fits = consumedKb + b.payload_kb <= passBudgetKb;
    if (fits) consumedKb += b.payload_kb;
    items.push({
      ...b,
      held_status: 'HELD_NO_CONTACT',
      flush_order: idx + 1,
      tx_time_sec: txTimeSec,
      outcome: fits ? 'flushed_on_aos' : 'deferred_next_pass',
    });
  });

  const priorityOrderVerified =
    items[0]?.priority === 'high' &&
    items[1]?.priority === 'normal' &&
    items[2]?.priority === 'low';

  const modemSleepWhSaved = Number(((budget.modem_active_watts - budget.modem_sleep_watts) * blackoutHours).toFixed(1));

  const report: BlackoutFlushReport = {
    run_id: `AOS-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    blackout_hours: blackoutHours,
    pass_duration_sec: passDurationSec,
    weather,
    effective_uplink_kbps: budget.effective_uplink_kbps,
    pass_budget_kb: passBudgetKb,
    modem_sleep_wh_saved: modemSleepWhSaved,
    bundles_held: items.length,
    bundles_flushed: items.filter((i) => i.outcome === 'flushed_on_aos').length,
    bundles_dropped: 0,
    priority_order_verified: priorityOrderVerified,
    items,
    executed_at: new Date().toISOString(),
  };

  blackoutFlushHistory.unshift(report);
  if (blackoutFlushHistory.length > 10) blackoutFlushHistory.pop();
  return report;
}

// -----------------------------------------------------------------------------
// Milestone 9: Authorized Satcom Terminals, Failover & India Zero-RF Interlock
// -----------------------------------------------------------------------------

export interface SatcomTerminalProfile {
  terminal_id: string;
  name: string;
  orbit: 'LEO' | 'MEO' | 'GEO';
  band: string;
  nominal_rtt_ms: number;
  uplink_kbps: number;
  downlink_kbps: number;
  health: 'standby' | 'active_emulated' | 'faulted';
  role: 'primary' | 'secondary' | 'backup_vsat';
  rf_tx_enabled: boolean;
}

export const satcomTerminals: SatcomTerminalProfile[] = [
  {
    terminal_id: 'term-leo-oneweb',
    name: 'Commercial LEO · OneWeb India Partner',
    orbit: 'LEO',
    band: 'Ku-Band (12/14 GHz)',
    nominal_rtt_ms: 65,
    uplink_kbps: 2000,
    downlink_kbps: 12000,
    health: 'active_emulated',
    role: 'primary',
    rf_tx_enabled: false,
  },
  {
    terminal_id: 'term-leo-jio',
    name: 'Commercial LEO/MEO · Jio Satellite (SES)',
    orbit: 'MEO',
    band: 'Ka-Band (19/29 GHz)',
    nominal_rtt_ms: 145,
    uplink_kbps: 1500,
    downlink_kbps: 8000,
    health: 'standby',
    role: 'secondary',
    rf_tx_enabled: false,
  },
  {
    terminal_id: 'term-vsat-cug',
    name: 'Captive VSAT CUG · ISRO GSAT Backup',
    orbit: 'GEO',
    band: 'Extended C / Ku-Band',
    nominal_rtt_ms: 640,
    uplink_kbps: 512,
    downlink_kbps: 2048,
    health: 'standby',
    role: 'backup_vsat',
    rf_tx_enabled: false,
  },
];

export interface RegulatoryGate {
  gate_id: string;
  authority: string;
  requirement: string;
  portal_or_reference: string;
  status: ComplianceStatus;
  updated_at: string;
}

function defaultRegulatoryGates(): RegulatoryGate[] {
  const ts = new Date().toISOString();
  return [
    {
      gate_id: 'dot_authorisation',
      authority: 'DoT (India)',
      requirement: 'Telecommunications Act 2023 & 2026 GMPCS / Captive VSAT CUG Authorisation',
      portal_or_reference: 'Saral Sanchar Portal',
      status: 'in_review',
      updated_at: ts,
    },
    {
      gate_id: 'wpc_spectrum_eta',
      authority: 'WPC Wing',
      requirement: 'Frequency Assignment, SACFA Siting Clearance, WOL & Equipment Type Approval (ETA)',
      portal_or_reference: 'WPC / SACFA Filing',
      status: 'pending',
      updated_at: ts,
    },
    {
      gate_id: 'inspace_clearance',
      authority: 'IN-SPACe',
      requirement: 'Non-Indian LEO Constellation & Ground Station Authorisation',
      portal_or_reference: 'IN-SPACe Digital Portal',
      status: 'pending',
      updated_at: ts,
    },
    {
      gate_id: 'mha_security_gateway',
      authority: 'MHA / Security',
      requirement: 'Indian Gateway Locality, Lawful Interception & National Security Clearance',
      portal_or_reference: 'DoT Security Wing / MHA',
      status: 'pending',
      updated_at: ts,
    },
    {
      gate_id: 'trai_nocc_carrier',
      authority: 'TRAI / NOCC',
      requirement: 'SCN Provider Compliance & NOCC Carrier Plan Sign-Off prior to live RF',
      portal_or_reference: 'NOCC Sikandrabad',
      status: 'pending',
      updated_at: ts,
    },
  ];
}

export let regulatoryGates: RegulatoryGate[] = defaultRegulatoryGates();

export function updateRegulatoryGate(gateId: string, status: ComplianceStatus): RegulatoryGate | null {
  const gate = regulatoryGates.find((g) => g.gate_id === gateId);
  if (!gate) return null;
  gate.status = status;
  gate.updated_at = new Date().toISOString();
  return gate;
}

export function resetRegulatoryGates(): RegulatoryGate[] {
  regulatoryGates = defaultRegulatoryGates();
  return regulatoryGates;
}

export function isZeroRfInterlockCleared(): boolean {
  return regulatoryGates.every((g) => g.status === 'cleared');
}

export function attemptLiveRfTransmit(terminalId?: string): {
  allowed: boolean;
  zero_rf_interlock_active: boolean;
  terminal_id: string;
  uncleared_authorities: string[];
  message: string;
} {
  const active =
    (terminalId ? satcomTerminals.find((t) => t.terminal_id === terminalId) : undefined) ||
    satcomTerminals.find((t) => t.health === 'active_emulated') ||
    satcomTerminals[0];
  const uncleared = regulatoryGates.filter((g) => g.status !== 'cleared').map((g) => g.authority);

  if (uncleared.length > 0) {
    active.rf_tx_enabled = false;
    return {
      allowed: false,
      zero_rf_interlock_active: true,
      terminal_id: active.terminal_id,
      uncleared_authorities: uncleared,
      message: `ZERO-RF INTERLOCK BLOCKED LIVE TX on ${active.terminal_id}: pending clearances from ${uncleared.join(', ')}. Operating strictly in software emulation mode.`,
    };
  }

  return {
    allowed: true,
    zero_rf_interlock_active: false,
    terminal_id: active.terminal_id,
    uncleared_authorities: [],
    message: `All 5 Indian regulatory gates cleared for ${active.terminal_id}. Ready for authorized Stage 3 hardware terminal handoff (no RF hardware attached in this container).`,
  };
}

export function triggerTerminalFailover(faultedTerminalId?: string): {
  previous_terminal: string;
  active_terminal: string;
  orbit: string;
  nominal_rtt_ms: number;
  terminals: SatcomTerminalProfile[];
} {
  const current =
    (faultedTerminalId ? satcomTerminals.find((t) => t.terminal_id === faultedTerminalId) : undefined) ||
    satcomTerminals.find((t) => t.health === 'active_emulated') ||
    satcomTerminals[0];

  current.health = 'faulted';
  current.rf_tx_enabled = false;

  const next = satcomTerminals.find((t) => t.terminal_id !== current.terminal_id && t.health !== 'faulted');
  if (!next) {
    // Reset all except current if all were faulted
    for (const t of satcomTerminals) {
      if (t.terminal_id !== current.terminal_id) t.health = 'standby';
    }
  }
  const promoted =
    satcomTerminals.find((t) => t.terminal_id !== current.terminal_id && t.health === 'standby') ||
    satcomTerminals[0];
  promoted.health = 'active_emulated';

  return {
    previous_terminal: current.terminal_id,
    active_terminal: promoted.terminal_id,
    orbit: promoted.orbit,
    nominal_rtt_ms: promoted.nominal_rtt_ms,
    terminals: satcomTerminals,
  };
}

export function resetTerminals(): SatcomTerminalProfile[] {
  satcomTerminals[0].health = 'active_emulated';
  satcomTerminals[1].health = 'standby';
  satcomTerminals[2].health = 'standby';
  satcomTerminals.forEach((t) => (t.rf_tx_enabled = false));
  return satcomTerminals;
}

// -----------------------------------------------------------------------------
// Milestone 9: Field Thermal & LiFePO4 Battery Stress Validation
// -----------------------------------------------------------------------------

export interface FieldThermalBatteryReport {
  site_profile: string;
  ambient_min_c: number;
  ambient_max_c: number;
  battery_pack_wh: number;
  daily_load_wh: number;
  autonomy_days_target: number;
  bms_heater_active: boolean;
  cell_min_temp_c: number;
  enclosure_peak_temp_c: number;
  soc_after_autonomy_pct: number;
  cold_charge_safe: boolean;
  thermal_margin_ok: boolean;
  autonomy_margin_ok: boolean;
  overall_pass: boolean;
  notes: string[];
}

export function runFieldThermalBatteryValidation(params: {
  ambient_min_c?: number;
  ambient_max_c?: number;
  battery_pack_wh?: number;
  daily_load_wh?: number;
  autonomy_days_target?: number;
} = {}): FieldThermalBatteryReport {
  const ambientMinC = Math.max(-40, Math.min(20, Number(params.ambient_min_c ?? -15)));
  const ambientMaxC = Math.max(15, Math.min(55, Number(params.ambient_max_c ?? 38)));
  const batteryWh = Math.max(500, Math.min(20000, Number(params.battery_pack_wh ?? 2560)));
  const dailyLoadWh = Math.max(150, Math.min(5000, Number(params.daily_load_wh ?? 620)));
  const autonomyDays = Math.max(1, Math.min(7, Number(params.autonomy_days_target ?? 3)));

  // LiFePO4 cells cannot be charged below 0°C -> insulated IP66 battery box with 12W BMS self-heater maintains +5°C
  const bmsHeaterActive = ambientMinC < 2;
  const heaterDailyWh = bmsHeaterActive ? Math.round((2 - ambientMinC) * 4.5) : 0;
  const cellMinTempC = bmsHeaterActive ? Math.max(5, ambientMinC + 20) : ambientMinC;
  const enclosurePeakTempC = Number((ambientMaxC + 14.5).toFixed(1)); // Passive aluminum heatsink + IP66 solar shield

  const totalWhRequired = (dailyLoadWh + heaterDailyWh) * autonomyDays;
  const remainingWh = Math.max(0, batteryWh - totalWhRequired);
  const socAfterAutonomyPct = Number(((remainingWh / batteryWh) * 100).toFixed(1));

  const coldChargeSafe = cellMinTempC >= 4;
  const thermalMarginOk = enclosurePeakTempC <= 65; // Industrial SBC max 70°C
  const autonomyMarginOk = socAfterAutonomyPct >= 15; // 15% graceful shutdown floor

  return {
    site_profile: 'Spiti Valley High-Altitude Field Gateway (4,270 m · IP66)',
    ambient_min_c: ambientMinC,
    ambient_max_c: ambientMaxC,
    battery_pack_wh: batteryWh,
    daily_load_wh: dailyLoadWh + heaterDailyWh,
    autonomy_days_target: autonomyDays,
    bms_heater_active: bmsHeaterActive,
    cell_min_temp_c: Number(cellMinTempC.toFixed(1)),
    enclosure_peak_temp_c: enclosurePeakTempC,
    soc_after_autonomy_pct: socAfterAutonomyPct,
    cold_charge_safe: coldChargeSafe,
    thermal_margin_ok: thermalMarginOk,
    autonomy_margin_ok: autonomyMarginOk,
    overall_pass: coldChargeSafe && thermalMarginOk && autonomyMarginOk,
    notes: [
      bmsHeaterActive
        ? `BMS 12W self-heating pad engaged at ${ambientMinC}°C (+${heaterDailyWh} Wh/day) keeping LiFePO4 cells at ${cellMinTempC.toFixed(1)}°C`
        : 'Ambient temperature within nominal LiFePO4 charging window',
      `IP66 passive heatsink + solar radiation shield holds internal peak to ${enclosurePeakTempC}°C (limit 65°C)`,
      `After ${autonomyDays} dark days, remaining battery reserve is ${socAfterAutonomyPct}% (graceful SQLite WAL shutdown floor: 15%)`,
    ],
  };
}
