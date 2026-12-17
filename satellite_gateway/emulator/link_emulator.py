"""
SRF-001 Satellite Link Emulator
Cloud Dynasty Research Prototype

Simulates high-latency, bandwidth-limited, intermittent satellite links
with configurable contact windows, packet loss and delay.
Does NOT transmit any real RF. Pure software model for testing DTN recovery.
"""

from __future__ import annotations
import time
import random
import threading
from dataclasses import dataclass, field
from typing import Callable, Optional, List, Deque
from collections import deque
import logging

logger = logging.getLogger("srf.sat_emulator")


@dataclass
class ContactWindow:
    """A period when the satellite link is available."""
    start: float          # unix timestamp
    duration: float       # seconds
    uplink_kbps: float = 256.0
    downlink_kbps: float = 1024.0

    @property
    def end(self) -> float:
        return self.start + self.duration

    def is_active(self, now: Optional[float] = None) -> bool:
        t = now or time.time()
        return self.start <= t < self.end


@dataclass
class EmulatorConfig:
    base_latency_ms: float = 600.0          # typical LEO RTT ~500-800ms one-way ~300ms
    jitter_ms: float = 80.0
    packet_loss: float = 0.02               # 2%
    default_uplink_kbps: float = 128.0
    default_downlink_kbps: float = 512.0
    contact_windows: List[ContactWindow] = field(default_factory=list)
    always_on: bool = False                 # for terrestrial testing


class SatelliteLinkEmulator:
    """
    Wraps a send function with satellite-like behaviour.
    Usage:
        emu = SatelliteLinkEmulator(config)
        emu.send(payload_bytes, direction="up")   # queues and delivers later
    """

    def __init__(self, config: Optional[EmulatorConfig] = None):
        self.config = config or EmulatorConfig()
        self._up_queue: Deque[tuple[float, bytes, Callable]] = deque()
        self._down_queue: Deque[tuple[float, bytes, Callable]] = deque()
        self._lock = threading.Lock()
        self._running = False
        self._thread: Optional[threading.Thread] = None
        self.stats = {
            "bytes_up": 0,
            "bytes_down": 0,
            "packets_dropped": 0,
            "packets_delivered": 0,
        }

    def start(self) -> None:
        if self._running:
            return
        self._running = True
        self._thread = threading.Thread(target=self._worker, daemon=True)
        self._thread.start()
        logger.info("Satellite link emulator started")

    def stop(self) -> None:
        self._running = False
        if self._thread:
            self._thread.join(timeout=2.0)

    def is_link_up(self, now: Optional[float] = None) -> bool:
        if self.config.always_on:
            return True
        t = now or time.time()
        return any(w.is_active(t) for w in self.config.contact_windows)

    def current_rates(self, now: Optional[float] = None) -> tuple[float, float]:
        """Return (uplink_kbps, downlink_kbps) for the active window or defaults."""
        t = now or time.time()
        for w in self.config.contact_windows:
            if w.is_active(t):
                return w.uplink_kbps, w.downlink_kbps
        return self.config.default_uplink_kbps, self.config.default_downlink_kbps

    def send(
        self,
        data: bytes,
        direction: str = "up",
        on_delivered: Optional[Callable[[bytes], None]] = None,
    ) -> bool:
        """
        Queue data for delayed delivery.
        Returns False if dropped due to simulated loss or no contact.
        """
        if not self.is_link_up() and not self.config.always_on:
            logger.debug("Link down — bundle will wait in DTN queue (emulator rejects)")
            return False

        if random.random() < self.config.packet_loss:
            self.stats["packets_dropped"] += 1
            logger.debug("Simulated packet loss")
            return False

        latency = self.config.base_latency_ms + random.uniform(
            -self.config.jitter_ms, self.config.jitter_ms
        )
        deliver_at = time.time() + (latency / 1000.0)

        # Simple bandwidth accounting (very approximate)
        up_kbps, down_kbps = self.current_rates()
        rate = up_kbps if direction == "up" else down_kbps
        tx_time = (len(data) * 8) / (rate * 1000.0) if rate > 0 else 0
        deliver_at += tx_time

        item = (deliver_at, data, on_delivered or (lambda _: None))
        with self._lock:
            if direction == "up":
                self._up_queue.append(item)
                self.stats["bytes_up"] += len(data)
            else:
                self._down_queue.append(item)
                self.stats["bytes_down"] += len(data)
        return True

    def _worker(self) -> None:
        while self._running:
            now = time.time()
            delivered = []
            with self._lock:
                for q in (self._up_queue, self._down_queue):
                    while q and q[0][0] <= now:
                        deliver_at, data, cb = q.popleft()
                        delivered.append((data, cb))
            for data, cb in delivered:
                try:
                    cb(data)
                    self.stats["packets_delivered"] += 1
                except Exception as e:
                    logger.exception("Delivery callback failed: %s", e)
            time.sleep(0.05)

    def add_periodic_contacts(
        self,
        period_s: float = 600.0,
        duration_s: float = 90.0,
        count: int = 20,
        start_offset: float = 30.0,
    ) -> None:
        """Generate a series of LEO-like contact windows."""
        now = time.time()
        for i in range(count):
            self.config.contact_windows.append(
                ContactWindow(
                    start=now + start_offset + i * period_s,
                    duration=duration_s,
                    uplink_kbps=self.config.default_uplink_kbps,
                    downlink_kbps=self.config.default_downlink_kbps,
                )
            )


def create_leo_emulator(
    always_on: bool = False,
    latency_ms: float = 650.0,
    loss: float = 0.03,
) -> SatelliteLinkEmulator:
    cfg = EmulatorConfig(
        base_latency_ms=latency_ms,
        packet_loss=loss,
        always_on=always_on,
        default_uplink_kbps=200.0,
        default_downlink_kbps=800.0,
    )
    emu = SatelliteLinkEmulator(cfg)
    if not always_on:
        emu.add_periodic_contacts(period_s=480.0, duration_s=75.0, count=12)
    return emu
