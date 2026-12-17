"""Integration test for the full mesh → render → return path."""
import sys
import shutil
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from linux_node.agent import NodeAgent


def test_full_pipeline(tmp_path):
    work = tmp_path / "runtime"
    user = NodeAgent("user", work / "user")
    relay = NodeAgent("relay", work / "relay")
    farm = NodeAgent("farm", work / "farm", is_render_worker=True)

    user.register_neighbour(relay)
    relay.register_neighbour(farm)

    job = user.submit_job(prompt="Test render of a silver cloud", width=256, height=256)

    for _ in range(15):
        user.process_once()
        relay.process_once()
        farm.process_once()
        farm.process_once()
        relay.process_once()
        user.process_once()

    final = user.jobs.get(job.job_id)
    assert final is not None
    assert final.state.value == "DELIVERED"
    assert final.result_path is not None
    assert Path(final.result_path).exists()
    assert final.result_hash is not None
    assert len(final.result_hash) == 64
