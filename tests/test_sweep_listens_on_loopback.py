"""Where a sweep's Ray processes listen.

A real sweep runs in a process of its own, as the platform's processes import Ray, and that
process lists every socket its Ray processes listen on while the sweep runs, and what its
environment holds of Ray's switch once the sweep has ended.
"""

from __future__ import annotations

import ipaddress
import json
import os
import subprocess
import sys
import textwrap
from typing import TYPE_CHECKING

import pytest

if TYPE_CHECKING:
    from pathlib import Path

pytestmark = pytest.mark.ray_cluster

LISTENERS = "LISTENERS "
"""What the line of the sweep's output that lists its listeners starts with."""

SWITCH = "SWITCH "
"""What the line that states the process's own value of Ray's switch starts with."""

NODE = "NODE "
"""What the line that states the address Ray gives a node of the process starts with."""

_SWEEP = textwrap.dedent(
    """
    import json
    import os
    import sys
    import threading
    import time
    from pathlib import Path

    import psutil


    def listening(found, done):
        import ray

        while not ray.is_initialized():
            time.sleep(0.05)
        own = psutil.Process()
        while not done.is_set():
            for process in own.children(recursive=True):
                try:
                    name = process.name()
                    for held in process.net_connections(kind="inet"):
                        if held.laddr and held.status in (
                            psutil.CONN_LISTEN,
                            psutil.CONN_NONE,
                        ):
                            found.add((name, held.laddr.ip))
                except (psutil.NoSuchProcess, psutil.AccessDenied):
                    pass
            time.sleep(0.2)


    def main():
        from traitform_mcp.pipelines.training.hpo import RAY_CLUSTERS_ENV, tune_search

        found = set()
        done = threading.Event()
        watcher = threading.Thread(target=listening, args=(found, done), daemon=True)
        watcher.start()

        def objective_fn(config, report):
            time.sleep(3)
            report(1.0)

        tune_search(
            objective_fn=objective_fn,
            param_space={"optimizer.head_lr": {"type": "loguniform", "low": 1e-5, "high": 1e-2}},
            metric="objective", mode="min", num_samples=1, search_alg="random",
            scheduler={"name": "fifo"}, max_concurrent=1,
            baseline_params=None, resources_per_trial={"cpu": 1}, split_draws=1,
            sweep_dir=Path(sys.argv[1]), seed=0
        )
        done.set()
        watcher.join()
        print("LISTENERS " + json.dumps(sorted(found)), flush=True)
        print("SWITCH " + json.dumps(os.environ.get(RAY_CLUSTERS_ENV)), flush=True)


    if __name__ == "__main__":
        main()
    """
)


def test_a_sweeps_ray_processes_listen_on_the_loopback_alone_and_join_no_cluster(
    tmp_path: Path,
) -> None:
    """A sweep starts a Ray cluster of its own whose every listener is on the loopback.

    The sweep's process is started with Ray's switch for clusters of several computers on, as
    Linux has it, and with ``RAY_ADDRESS`` naming a cluster that is not there. The sweep still
    runs to its end, so it joined none, and of the sockets its Ray processes held open for
    arrivals, the head's own among them, none is at an address outside the loopback. The
    process's environment holds the switch as it was started with, so a program it starts after
    the sweep inherits nothing of the sweep's.
    """
    pytest.importorskip("ray")
    from traitform_mcp.pipelines.training.hpo import RAY_CLUSTERS_ENV

    script = tmp_path / "run_sweep.py"
    script.write_text(_SWEEP, encoding="utf-8", newline="\n")

    ran = subprocess.run(
        [sys.executable, str(script), str(tmp_path / "sweep")],
        env={
            **os.environ,
            "TRAITFORM_WORKSPACE": str(tmp_path.parent),
            "RAY_ADDRESS": "127.0.0.1:9",
            RAY_CLUSTERS_ENV: "1",
            "PYTHONUNBUFFERED": "1",
        },
        capture_output=True,
        text=True,
        timeout=240,
        check=False,
    )

    assert ran.returncode == 0, ran.stdout + ran.stderr
    assert (tmp_path / "sweep").is_dir(), ran.stdout + ran.stderr
    (listed,) = (
        line.removeprefix(LISTENERS)
        for line in ran.stdout.splitlines()
        if line.startswith(LISTENERS)
    )
    listeners = [(name, address) for name, address in json.loads(listed)]
    assert any(name.startswith("gcs_server") for name, _ in listeners), (
        listeners
    )
    assert any(name.startswith("raylet") for name, _ in listeners), listeners
    elsewhere = [
        (name, address)
        for name, address in listeners
        if not ipaddress.ip_address(address).is_loopback
    ]
    assert elsewhere == []
    (switch,) = (
        json.loads(line.removeprefix(SWITCH))
        for line in ran.stdout.splitlines()
        if line.startswith(SWITCH)
    )
    assert switch == "1"


_REACH = textwrap.dedent(
    """
    import json
    import os

    from traitform_mcp.pipelines.training.hpo import RAY_CLUSTERS_ENV, build_scheduler

    build_scheduler({"name": "fifo"}, hyperparam_mutations={})
    import ray

    print("SWITCH " + json.dumps(os.environ.get(RAY_CLUSTERS_ENV)), flush=True)
    print("NODE " + json.dumps(ray.util.get_node_ip_address()), flush=True)
    """
)


@pytest.mark.parametrize("started_with", ["1", None])
def test_a_process_that_reaches_ray_through_the_sweeps_code_keeps_its_environment(
    started_with: str | None, tmp_path: Path
) -> None:
    """Ray's switch is in a process's environment afterward as it was before, set or absent.

    The process is started with the switch on, as Linux has it, or with none. Ray, first
    imported by the sweep's own code, gives a node of the process the loopback address either
    way.
    """
    pytest.importorskip("ray")
    from traitform_mcp.pipelines.training.hpo import RAY_CLUSTERS_ENV

    script = tmp_path / "reach_ray.py"
    script.write_text(_REACH, encoding="utf-8", newline="\n")
    env = {
        name: value
        for name, value in os.environ.items()
        if name != RAY_CLUSTERS_ENV
    }
    if started_with is not None:
        env[RAY_CLUSTERS_ENV] = started_with

    ran = subprocess.run(
        [sys.executable, str(script)],
        env=env,
        capture_output=True,
        text=True,
        timeout=240,
        check=False,
    )

    assert ran.returncode == 0, ran.stdout + ran.stderr
    (switch,) = (
        json.loads(line.removeprefix(SWITCH))
        for line in ran.stdout.splitlines()
        if line.startswith(SWITCH)
    )
    (node,) = (
        json.loads(line.removeprefix(NODE))
        for line in ran.stdout.splitlines()
        if line.startswith(NODE)
    )
    assert switch == started_with
    assert ipaddress.ip_address(node).is_loopback
