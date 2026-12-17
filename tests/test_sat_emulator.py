"""Tests for the satellite link emulator."""
import sys
import time
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from satellite_gateway.emulator.link_emulator import (
    SatelliteLinkEmulator,
    EmulatorConfig,
    create_leo_emulator,
)


def test_always_on_delivery():
    emu = create_leo_emulator(always_on=True, latency_ms=50.0, loss=0.0)
    emu.start()
    received = []
    ok = emu.send(b"hello-sat", direction="up", on_delivered=lambda d: received.append(d))
    assert ok
    deadline = time.time() + 2.0
    while not received and time.time() < deadline:
        time.sleep(0.05)
    emu.stop()
    assert received == [b"hello-sat"]
    assert emu.stats["packets_delivered"] >= 1


def test_link_down_rejects():
    cfg = EmulatorConfig(always_on=False, contact_windows=[])
    emu = SatelliteLinkEmulator(cfg)
    ok = emu.send(b"no-window")
    assert ok is False
