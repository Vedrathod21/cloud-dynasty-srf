/**
 * SRF-001 Satellite Link Emulator
 * Cloud Dynasty Research Prototype (migrated from satellite_gateway/emulator/link_emulator.py)
 *
 * Pure software model simulating high-latency, bandwidth-limited, intermittent LEO
 * satellite links with configurable contact windows, packet loss, and delay.
 * Does NOT transmit any RF.
 */

export interface ContactWindowDict {
  start: number;
  end: number;
  duration: number;
  uplink_kbps: number;
  downlink_kbps: number;
  active: boolean;
}

export class ContactWindow {
  start: number;
  duration: number;
  uplink_kbps: number;
  downlink_kbps: number;

  constructor(params: {
    start: number;
    duration: number;
    uplink_kbps?: number;
    downlink_kbps?: number;
  }) {
    this.start = params.start;
    this.duration = params.duration;
    this.uplink_kbps = params.uplink_kbps ?? 256.0;
    this.downlink_kbps = params.downlink_kbps ?? 1024.0;
  }

  get end(): number {
    return this.start + this.duration;
  }

  isActive(now?: number): boolean {
    const t = now ?? Date.now() / 1000;
    return this.start <= t && t < this.end;
  }

  toDict(now?: number): ContactWindowDict {
    return {
      start: this.start,
      end: this.end,
      duration: this.duration,
      uplink_kbps: this.uplink_kbps,
      downlink_kbps: this.downlink_kbps,
      active: this.isActive(now),
    };
  }
}

export interface EmulatorConfig {
  base_latency_ms: number;
  jitter_ms: number;
  packet_loss: number;
  default_uplink_kbps: number;
  default_downlink_kbps: number;
  contact_windows: ContactWindow[];
  always_on: boolean;
}

interface QueuedPacket {
  id: string;
  deliverAt: number;
  data: Buffer;
  direction: 'up' | 'down';
  onDelivered?: (data: Buffer) => void;
}

export interface EmulatorEvent {
  timestamp: number;
  direction: 'up' | 'down';
  bytes: number;
  outcome: 'queued' | 'delivered' | 'dropped_loss' | 'rejected_no_contact';
  detail: string;
}

export class SatelliteLinkEmulator {
  config: EmulatorConfig;
  private upQueue: QueuedPacket[] = [];
  private downQueue: QueuedPacket[] = [];
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  events: EmulatorEvent[] = [];

  stats = {
    bytes_up: 0,
    bytes_down: 0,
    packets_dropped: 0,
    packets_delivered: 0,
    packets_rejected_no_contact: 0,
  };

  constructor(config?: Partial<EmulatorConfig>) {
    this.config = {
      base_latency_ms: config?.base_latency_ms ?? 600.0,
      jitter_ms: config?.jitter_ms ?? 80.0,
      packet_loss: config?.packet_loss ?? 0.02,
      default_uplink_kbps: config?.default_uplink_kbps ?? 128.0,
      default_downlink_kbps: config?.default_downlink_kbps ?? 512.0,
      contact_windows: config?.contact_windows ?? [],
      always_on: config?.always_on ?? false,
    };
  }

  private logEvent(ev: EmulatorEvent): void {
    this.events.unshift(ev);
    if (this.events.length > 40) {
      this.events.length = 40;
    }
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.timer = setInterval(() => this.tick(), 50);
  }

  stop(): void {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  isLinkUp(now?: number): boolean {
    if (this.config.always_on) return true;
    const t = now ?? Date.now() / 1000;
    return this.config.contact_windows.some((w) => w.isActive(t));
  }

  currentRates(now?: number): [number, number] {
    const t = now ?? Date.now() / 1000;
    for (const w of this.config.contact_windows) {
      if (w.isActive(t)) {
        return [w.uplink_kbps, w.downlink_kbps];
      }
    }
    return [this.config.default_uplink_kbps, this.config.default_downlink_kbps];
  }

  send(
    data: Buffer,
    direction: 'up' | 'down' = 'up',
    onDelivered?: (data: Buffer) => void
  ): { accepted: boolean; reason: string; estimated_delay_ms?: number } {
    const now = Date.now() / 1000;
    if (!this.isLinkUp(now) && !this.config.always_on) {
      this.stats.packets_rejected_no_contact += 1;
      this.logEvent({
        timestamp: now,
        direction,
        bytes: data.length,
        outcome: 'rejected_no_contact',
        detail: 'Link down — bundle held in DTN queue until next LEO contact window',
      });
      return { accepted: false, reason: 'no_contact_window' };
    }

    if (Math.random() < this.config.packet_loss) {
      this.stats.packets_dropped += 1;
      this.logEvent({
        timestamp: now,
        direction,
        bytes: data.length,
        outcome: 'dropped_loss',
        detail: `Simulated packet loss (rate ${(this.config.packet_loss * 100).toFixed(1)}%)`,
      });
      return { accepted: false, reason: 'simulated_packet_loss' };
    }

    const jitter = (Math.random() * 2 - 1) * this.config.jitter_ms;
    const latencyMs = Math.max(0, this.config.base_latency_ms + jitter);
    const [upKbps, downKbps] = this.currentRates(now);
    const rate = direction === 'up' ? upKbps : downKbps;
    const txTimeSec = rate > 0 ? (data.length * 8) / (rate * 1000.0) : 0;
    const totalDelayMs = latencyMs + txTimeSec * 1000;
    const deliverAt = now + totalDelayMs / 1000;

    const pkt: QueuedPacket = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
      deliverAt,
      data,
      direction,
      onDelivered,
    };

    if (direction === 'up') {
      this.upQueue.push(pkt);
      this.stats.bytes_up += data.length;
    } else {
      this.downQueue.push(pkt);
      this.stats.bytes_down += data.length;
    }

    this.logEvent({
      timestamp: now,
      direction,
      bytes: data.length,
      outcome: 'queued',
      detail: `In flight via LEO link (${Math.round(totalDelayMs)} ms total delay @ ${rate} kbps)`,
    });

    return { accepted: true, reason: 'queued', estimated_delay_ms: Math.round(totalDelayMs) };
  }

  private tick(): void {
    const now = Date.now() / 1000;
    for (const q of [this.upQueue, this.downQueue]) {
      while (q.length > 0 && q[0].deliverAt <= now) {
        const pkt = q.shift()!;
        try {
          pkt.onDelivered?.(pkt.data);
          this.stats.packets_delivered += 1;
          this.logEvent({
            timestamp: now,
            direction: pkt.direction,
            bytes: pkt.data.length,
            outcome: 'delivered',
            detail: `Delivered ${pkt.data.length} bytes (${pkt.direction}link)`,
          });
        } catch {
          // ignore callback errors
        }
      }
    }
  }

  addPeriodicContacts(
    periodS = 600.0,
    durationS = 90.0,
    count = 20,
    startOffset = 30.0
  ): void {
    const now = Date.now() / 1000;
    for (let i = 0; i < count; i++) {
      this.config.contact_windows.push(
        new ContactWindow({
          start: now + startOffset + i * periodS,
          duration: durationS,
          uplink_kbps: this.config.default_uplink_kbps,
          downlink_kbps: this.config.default_downlink_kbps,
        })
      );
    }
  }

  status() {
    const now = Date.now() / 1000;
    const [uplink_kbps, downlink_kbps] = this.currentRates(now);
    const activeWindows = this.config.contact_windows
      .filter((w) => w.end >= now)
      .slice(0, 6)
      .map((w) => w.toDict(now));

    return {
      running: this.running,
      link_up: this.isLinkUp(now),
      always_on: this.config.always_on,
      base_latency_ms: this.config.base_latency_ms,
      jitter_ms: this.config.jitter_ms,
      packet_loss: this.config.packet_loss,
      uplink_kbps,
      downlink_kbps,
      in_flight_up: this.upQueue.length,
      in_flight_down: this.downQueue.length,
      stats: { ...this.stats },
      contact_windows: activeWindows,
      recent_events: this.events.slice(0, 15),
    };
  }
}

export function createLeoEmulator(
  alwaysOn = false,
  latencyMs = 650.0,
  loss = 0.03
): SatelliteLinkEmulator {
  const emu = new SatelliteLinkEmulator({
    base_latency_ms: latencyMs,
    packet_loss: loss,
    always_on: alwaysOn,
    default_uplink_kbps: 200.0,
    default_downlink_kbps: 800.0,
  });
  if (!alwaysOn) {
    emu.addPeriodicContacts(480.0, 75.0, 12, 0.0);
  }
  return emu;
}
