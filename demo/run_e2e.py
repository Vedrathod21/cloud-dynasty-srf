#!/usr/bin/env python3
"""
SRF-001 End-to-End Demo
Cloud Dynasty Research Prototype

Simulates:
  User Phone  →  Relay Phone  →  Linux Gateway / Render Worker  →  Result back
"""

from __future__ import annotations
import sys
import time
import shutil
from pathlib import Path

# Make project root importable
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from linux_node.agent import NodeAgent


def main() -> int:
    print("=" * 60)
    print("  CLOUD DYNASTY · SRF-001  ·  End-to-End Demo")
    print("  Beyond Boundaries. Beyond Time.")
    print("=" * 60)

    work = ROOT / "demo" / "runtime"
    if work.exists():
        shutil.rmtree(work)
    work.mkdir(parents=True)

    # Create three nodes
    user = NodeAgent("user-phone-01", work / "user")
    relay = NodeAgent("relay-phone-02", work / "relay")
    farm = NodeAgent("render-farm", work / "farm", is_render_worker=True)

    # Wire topology: user ↔ relay ↔ farm
    user.register_neighbour(relay)
    relay.register_neighbour(farm)

    print("\n[1] Topology ready")
    print(f"    {user.node_id} ↔ {relay.node_id} ↔ {farm.node_id}")

    # Submit a job from the user phone
    print("\n[2] User submits AI image generation job...")
    job = user.submit_job(
        prompt="A majestic golden eagle soaring above the Himalayas at sunrise, cinematic lighting, ultra detailed",
        width=640,
        height=480,
    )
    print(f"    Job ID : {job.job_id}")
    print(f"    State  : {job.state.value}")

    # Process the network for a few ticks
    print("\n[3] Forwarding through DTN mesh...")
    for tick in range(12):
        moved = 0
        moved += user.process_once()
        moved += relay.process_once()
        moved += farm.process_once()
        # Also let result travel back
        moved += farm.process_once()
        moved += relay.process_once()
        moved += user.process_once()
        if moved:
            print(f"    Tick {tick+1}: {moved} bundle(s) moved")
        time.sleep(0.05)

    # Check final state
    final = user.jobs.get(job.job_id)
    print("\n[4] Final Job State")
    print(f"    State       : {final.state.value if final else 'MISSING'}")
    print(f"    Result Path : {final.result_path if final else '—'}")
    print(f"    Result Hash : {final.result_hash if final else '—'}")

    if final and final.state.value == "DELIVERED" and final.result_path:
        result_file = Path(final.result_path)
        if result_file.exists():
            print(f"\n[5] SUCCESS — Result delivered ({result_file.stat().st_size} bytes)")
            print(f"    Saved at: {result_file}")
            print("\n" + "=" * 60)
            print("  END-TO-END PIPELINE VERIFIED")
            print("=" * 60)
            return 0

    print("\n[5] FAILURE — Job did not complete successfully")
    print("    User status :", user.status())
    print("    Relay status:", relay.status())
    print("    Farm status :", farm.status())
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
