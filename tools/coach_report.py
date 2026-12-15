#!/usr/bin/env python3
"""BURNOUT: EMP repair. Copyright (c) 2026 Zero Ultra Pty Ltd.
SPDX-License-Identifier: BSD-2-Clause (see LICENSE)

Offline playability analytics for Issue #78.
Reads exported .jsonl coach session logs + docs/course_map.json and computes
per-node median time vs est_minutes, attempts, hint-level distribution,
drop-off, and difficulty spikes (time/est > 2.0).
Optional --llm-url sends ONLY the aggregated summary (never raw logs) for
rebalance suggestions.
"""
import argparse
import json
import statistics
import sys
import urllib.request
from pathlib import Path


def load_course_map(path: Path) -> dict:
    if not path.exists():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    return {str(n["slug"]): n for n in data.get("nodes", [])}


def load_jsonl(paths) -> list:
    records = []
    for p in paths:
        for line in Path(p).read_text(encoding="utf-8").splitlines():
            s = line.strip()
            if not s:
                continue
            try:
                records.append(json.loads(s))
            except json.JSONDecodeError:
                continue
    return records


def analyze_sessions(records: list, course_map: dict) -> dict:
    # Group by (session_id, node_slug)
    by_node = {}
    for rec in records:
        node = str(rec.get("node") or rec.get("region_slug") or "")
        if not node:
            continue
        sess = str(rec.get("session") or "s0")
        ev = rec.get("event") or rec.get("kind") or ""
        t_ms = float(rec.get("t_ms", 0))

        nd = by_node.setdefault(node, {
            "sessions": {},
            "attempts": 0,
            "hints": {"1": 0, "2": 0, "3": 0, "4": 0},
        })
        st = nd["sessions"].setdefault(sess, {
            "start_ms": None,
            "end_ms": None,
            "completed": False,
            "attempts": 0,
        })
        if st["start_ms"] is None or t_ms < st["start_ms"]:
            st["start_ms"] = t_ms
        if ev in ("run", "attempt"):
            nd["attempts"] += 1
            st["attempts"] += 1
        elif ev == "hint":
            lv = str(int(rec.get("level", 1)))
            if lv in nd["hints"]:
                nd["hints"][lv] += 1
        elif ev in ("complete", "repaired", "done"):
            st["completed"] = True
            st["end_ms"] = t_ms

    nodes_out = []
    spikes = []
    for slug, nd in sorted(by_node.items()):
        est_min = float(course_map.get(slug, {}).get("est_minutes", 1.0))
        durations = []
        entered = len(nd["sessions"])
        completed = 0
        for st in nd["sessions"].values():
            if st["completed"] and st["start_ms"] is not None and st["end_ms"] is not None:
                completed += 1
                durations.append(max(0.0, (st["end_ms"] - st["start_ms"]) / 60000.0))
        med_min = round(statistics.median(durations), 3) if durations else 0.0
        ratio = round(med_min / est_min, 3) if est_min > 0 else 0.0
        drop_off = entered - completed
        is_spike = bool(durations and ratio > 2.0)
        row = {
            "node": slug,
            "est_minutes": est_min,
            "median_minutes": med_min,
            "time_est_ratio": ratio,
            "sessions_entered": entered,
            "sessions_completed": completed,
            "drop_off": drop_off,
            "attempts": nd["attempts"],
            "hint_levels": nd["hints"],
            "spike": is_spike,
        }
        nodes_out.append(row)
        if is_spike:
            spikes.append(slug)

    return {
        "total_records": len(records),
        "nodes": nodes_out,
        "spikes": spikes,
    }


def query_llm_rebalance(report: dict, url: str, model: str) -> str:
    payload = {
        "model": model,
        "stream": False,
        "messages": [
            {
                "role": "system",
                "content": "You analyze aggregated game progression telemetry and suggest concise difficulty/budget rebalances.",
            },
            {
                "role": "user",
                "content": f"Aggregated playability report:\n{json.dumps(report, indent=2)}\n\nList concise rebalance suggestions for any spikes or drop-off nodes.",
            },
        ],
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        return data.get("message", {}).get("content") or data.get("response") or ""


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Analyze BURNOUT coach .jsonl session logs.")
    ap.add_argument("logs", nargs="+", help="Path(s) to .jsonl session log files")
    ap.add_argument("--course-map", default="docs/course_map.json", help="Path to course_map.json")
    ap.add_argument("--json", action="store_true", help="Output JSON report")
    ap.add_argument("--llm-url", default="", help="Optional LLM endpoint URL for aggregated rebalance query")
    ap.add_argument("--llm-model", default="llama3.2:3b", help="LLM model name when --llm-url is set")
    args = ap.parse_args(argv)

    cmap = load_course_map(Path(args.course_map))
    recs = load_jsonl(args.logs)
    report = analyze_sessions(recs, cmap)

    if args.json:
        print(json.dumps(report, indent=2))
    else:
        print(f"BURNOUT Coach Report ({report['total_records']} records, {len(report['nodes'])} nodes)")
        print(f"{'Node':<18} {'Med(m)':>7} {'Est(m)':>7} {'Ratio':>6} {'Att':>5} {'Drop':>5} {'Hints(1/2/3/4)':>15} {'Flag'}")
        for r in report["nodes"]:
            h = r["hint_levels"]
            hstr = f"{h['1']}/{h['2']}/{h['3']}/{h['4']}"
            flag = "SPIKE" if r["spike"] else ""
            print(f"{r['node']:<18} {r['median_minutes']:>7.2f} {r['est_minutes']:>7.2f} {r['time_est_ratio']:>6.2f} "
                  f"{r['attempts']:>5} {r['drop_off']:>5} {hstr:>15} {flag}")
        if report["spikes"]:
            print("Spikes (time/est > 2.0):", ", ".join(report["spikes"]))

    if args.llm_url:
        suggestion = query_llm_rebalance(report, args.llm_url, args.llm_model)
        print("\n--- LLM Rebalance Suggestions ---\n" + suggestion)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
