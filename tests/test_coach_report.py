#!/usr/bin/env python3
"""Offline unit test for tools/coach_report.py (Issue #78)."""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "tools" / "coach_report.py"
FIXTURE = ROOT / "tests" / "fixtures" / "coach_session.jsonl"
CMAP = ROOT / "docs" / "course_map.json"


def main():
    proc = subprocess.run(
        [sys.executable, str(SCRIPT), str(FIXTURE), "--course-map", str(CMAP), "--json"],
        capture_output=True,
        text=True,
        check=True,
    )
    rep = json.loads(proc.stdout)
    assert rep["total_records"] == 17, f"expected 17 records, got {rep['total_records']}"
    by_node = {r["node"]: r for r in rep["nodes"]}
    assert "reg0" in by_node and "reg1" in by_node
    # reg0: s1=0.75m, s2=1.0m -> median 0.875m vs est 1.0m -> not a spike
    assert not by_node["reg0"]["spike"], f"reg0 should not spike: {by_node['reg0']}"
    assert by_node["reg0"]["drop_off"] == 0
    # reg1: s1=6.0m, s2=7.0m -> median 6.5m vs est 1.5m -> ratio > 4 -> SPIKE, s3 dropped off
    assert by_node["reg1"]["spike"], f"reg1 should spike: {by_node['reg1']}"
    assert "reg1" in rep["spikes"]
    assert by_node["reg1"]["drop_off"] == 1
    assert by_node["reg1"]["hint_levels"] == {"1": 2, "2": 2, "3": 1, "4": 1}

    # Also verify human-readable table output runs cleanly
    proc_txt = subprocess.run(
        [sys.executable, str(SCRIPT), str(FIXTURE), "--course-map", str(CMAP)],
        capture_output=True,
        text=True,
        check=True,
    )
    assert "SPIKE" in proc_txt.stdout
    print("coach_report offline tests ok")


if __name__ == "__main__":
    main()
