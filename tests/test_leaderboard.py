#!/usr/bin/env python3
"""Offline unit test for tools/leaderboard.py + tools/verify_score (Issue #58).
No Sentry token or network required."""
import base64
import json
import os
import struct
import subprocess
import sys
import tempfile


def make_replay(level_id, words):
    buf = bytearray(struct.pack("<BBBBHH", ord("B"), 1, 0, 0, level_id, len(words)))
    for w in words:
        buf.extend(struct.pack("<I", w & 0xFFFFFFFF))
    return base64.b64encode(bytes(buf)).decode("ascii")


def main():
    # Puzzle 0 (Boot Camp Watch): addi x1, x0, 5 (0x00500093) -> 1 instruction, 1 cycle.
    # Let's check actual puzzle 0 solution via verify_score first.
    valid_words = [0x00500093]
    valid_b64 = make_replay(0, valid_words)
    proc = subprocess.run(
        ["./tools/verify_score", "--level", "0", "--cycles", "1", "--size", "1", "--replay", valid_b64],
        capture_output=True, text=True,
    )
    assert proc.returncode == 0, f"Expected valid puzzle 0 replay to pass: {proc.stderr}"

    # Tampered: wrong cycles
    bad_cyc = subprocess.run(
        ["./tools/verify_score", "--level", "0", "--cycles", "0", "--size", "1", "--replay", valid_b64],
        capture_output=True, text=True,
    )
    assert bad_cyc.returncode != 0, "Expected wrong cycles to be rejected"

    # Tampered: wrong level
    bad_lvl = subprocess.run(
        ["./tools/verify_score", "--level", "1", "--cycles", "1", "--size", "1", "--replay", valid_b64],
        capture_output=True, text=True,
    )
    assert bad_lvl.returncode != 0, "Expected wrong level to be rejected"

    # Tampered: truncated replay
    bad_trunc = subprocess.run(
        ["./tools/verify_score", "--level", "0", "--cycles", "1", "--size", "1", "--replay", valid_b64[:6]],
        capture_output=True, text=True,
    )
    assert bad_trunc.returncode != 0, "Expected truncated replay to be rejected"

    # Slightly slower valid solution (nop + addi x1, x0, 5 -> 2 instructions, 2 cycles)
    slow_b64 = make_replay(0, [0x00000013, 0x00500093])
    half = len(valid_b64) // 2

    fixture = {
        "7d": [
            {"name": "Alice", "level": 0, "cycles": 2, "size": 2, "replay": slow_b64, "timestamp": "2026-12-15T01:00:00Z"},
            {"name": "Alice", "level": 0, "cycles": 1, "size": 1, "replay": valid_b64, "timestamp": "2026-12-15T02:00:00Z"},
            {"name": "Bob_Chunk", "level": 0, "cycles": 1, "size": 1, "replay0": valid_b64[:half], "replay1": valid_b64[half:], "timestamp": "2026-12-15T03:00:00Z"},
            {"name": "Cheater", "level": 0, "cycles": 0, "size": 1, "replay": valid_b64, "timestamp": "2026-12-15T03:00:00Z"},
            {"name": "admin", "level": 0, "cycles": 1, "size": 1, "replay": valid_b64, "timestamp": "2026-12-15T03:00:00Z"},
            {"name": "TestBot", "level": 0, "cycles": 1, "size": 1, "replay": valid_b64, "test": "1", "timestamp": "2026-12-15T03:00:00Z"},
            {"name": "TooOld", "level": 0, "cycles": 1, "size": 1, "replay": valid_b64, "timestamp": "2025-01-01T00:00:00Z"},
        ],
        "all": [],
    }
    fixture["all"] = fixture["7d"]

    with tempfile.TemporaryDirectory() as td:
        fx_path = os.path.join(td, "fixture.json")
        out_path = os.path.join(td, "leaderboard.json")
        with open(fx_path, "w", encoding="utf-8") as fh:
            json.dump(fixture, fh)

        res = subprocess.run(
            [sys.executable, "tools/leaderboard.py", "--fixture", fx_path, "--out", out_path, "--verifier", "./tools/verify_score"],
            capture_output=True, text=True,
        )
        assert res.returncode == 0, f"leaderboard.py failed: {res.stderr}"
        with open(out_path, "r", encoding="utf-8") as fh:
            out = json.load(fh)

        lvl0 = out["levels"]["0"]
        names_c = [r["name"] for r in lvl0["cycles"]]
        assert names_c == ["Alice", "Bob_Chunk"], f"Unexpected leaderboard rows: {lvl0}"
        assert lvl0["cycles"][0]["cycles"] == 1 and lvl0["cycles"][0]["size"] == 1

    # Also verify unconfigured run (no SENTRY_READ_TOKEN) exits 0 cleanly
    env = {k: v for k, v in os.environ.items() if k not in ("SENTRY_READ_TOKEN", "SENTRY_ORG")}
    unconf = subprocess.run([sys.executable, "tools/leaderboard.py"], env=env, capture_output=True, text=True)
    assert unconf.returncode == 0, f"Unconfigured leaderboard.py should exit 0: {unconf.stderr}"
    assert "not configured" in unconf.stdout.lower()

    print("leaderboard offline tests ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())
