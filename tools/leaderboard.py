#!/usr/bin/env python3
"""BURNOUT leaderboard aggregator (Issue #58, Radio Map Trending pattern).
Stdlib-only Python 3. Queries Sentry tracemetrics for `burnout_score` events
(or reads a local fixture JSON for offline tests), verifies every replay with
`tools/verify_score`, filters names via `tools/name_blocklist.txt`, dedupes by
(name, level) keeping best, keeps top 20 per level per metric, and writes
`web/leaderboard.json`.
"""
import argparse
import datetime
import json
import os
import re
import subprocess
import sys
import urllib.parse
import urllib.request

NAME_RE = re.compile(r"^[A-Za-z0-9 _-]{3,16}$")
NOT_BEFORE = "2026-12-01T00:00:00Z"
TOP_N = 20


def load_blocklist(path):
    blocked = []
    if not path or not os.path.exists(path):
        return blocked
    with open(path, "r", encoding="utf-8") as fh:
        for line in fh:
            term = line.strip().lower()
            if term and not term.startswith("#"):
                blocked.append(term)
    return blocked


def valid_name(name, blocklist):
    if not isinstance(name, str):
        return None
    clean = " ".join(name.strip().split())
    if not NAME_RE.match(clean):
        return None
    low = clean.lower()
    for term in blocklist:
        if term in low:
            return None
    return clean


def reassemble_replay(row):
    """Reassemble either a single `replay` attribute or chunked `replay0..replayN`."""
    if row.get("replay"):
        return str(row["replay"]).strip()
    parts = []
    for i in range(16):
        key = f"replay{i}"
        val = row.get(key)
        if val is None or val == "":
            if i == 0:
                return ""
            break
        parts.append(str(val))
    return "".join(parts).strip()


def verify_row(verifier_bin, level, cycles, size, replay):
    if not replay:
        return False
    try:
        proc = subprocess.run(
            [
                verifier_bin,
                "--level", str(level),
                "--cycles", str(cycles),
                "--size", str(size),
                "--replay", replay,
            ],
            capture_output=True,
            text=True,
            timeout=5,
        )
        return proc.returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


def fetch_sentry_rows(token, org, project, stats_period):
    base = f"https://sentry.io/api/0/organizations/{urllib.parse.quote(org)}/events/"
    params = [
        ("dataset", "tracemetrics"),
        ("query", "metric.name:burnout_score !test:1"),
        ("statsPeriod", stats_period),
        ("per_page", "100"),
    ]
    if project:
        params.append(("project", project))
    for field in (
        "level", "cycles", "size", "name", "ver", "replay",
        "replay0", "replay1", "replay2", "replay3", "timestamp", "test"
    ):
        params.append(("field", field))
    url = base + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(
        url,
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/json",
            "User-Agent": "Burnout-Leaderboard-Action/1.0",
        },
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    return payload.get("data", []) if isinstance(payload, dict) else []


def aggregate_rows(rows, verifier_bin, blocklist):
    """Verify, filter, dedupe by (name, level), and sort top 20 per metric."""
    # Map level_str -> name_lower -> best entry for cycles and best entry for size
    best_cycles = {}
    best_size = {}

    for row in rows:
        if not isinstance(row, dict):
            continue
        if str(row.get("test", "")).strip() == "1":
            continue
        ts = row.get("timestamp")
        if isinstance(ts, str) and ts and ts < NOT_BEFORE:
            continue

        name = valid_name(row.get("name"), blocklist)
        if not name:
            continue

        try:
            level = int(row["level"])
            cycles = int(row["cycles"])
            size = int(row["size"])
        except (KeyError, TypeError, ValueError):
            continue
        if level < 0 or cycles < 0 or size <= 0:
            continue

        replay = reassemble_replay(row)
        if not verify_row(verifier_bin, level, cycles, size, replay):
            continue

        lkey = str(level)
        nkey = name.lower()
        entry = {"name": name, "cycles": cycles, "size": size}

        c_map = best_cycles.setdefault(lkey, {})
        prev_c = c_map.get(nkey)
        if prev_c is None or (cycles, size) < (prev_c["cycles"], prev_c["size"]):
            c_map[nkey] = entry

        s_map = best_size.setdefault(lkey, {})
        prev_s = s_map.get(nkey)
        if prev_s is None or (size, cycles) < (prev_s["size"], prev_s["cycles"]):
            s_map[nkey] = entry

    levels_out = {}
    all_levels = sorted(set(best_cycles.keys()) | set(best_size.keys()), key=lambda x: int(x))
    for lkey in all_levels:
        c_list = sorted(
            best_cycles.get(lkey, {}).values(),
            key=lambda e: (e["cycles"], e["size"], e["name"].lower()),
        )[:TOP_N]
        s_list = sorted(
            best_size.get(lkey, {}).values(),
            key=lambda e: (e["size"], e["cycles"], e["name"].lower()),
        )[:TOP_N]
        levels_out[lkey] = {"cycles": c_list, "size": s_list}
    return levels_out


def strip_generated(doc):
    if not isinstance(doc, dict):
        return doc
    copy = dict(doc)
    copy.pop("generated", None)
    return copy


def main():
    ap = argparse.ArgumentParser(description="Build Burnout web/leaderboard.json")
    ap.add_argument("--out", default="web/leaderboard.json")
    ap.add_argument("--verifier", default="tools/verify_score")
    ap.add_argument("--blocklist", default="tools/name_blocklist.txt")
    ap.add_argument("--fixture", default="", help="Offline JSON fixture of Sentry rows")
    ap.add_argument("--check-changed", action="store_true",
                    help="Only write --out if content changed (ignoring generated timestamp)")
    args = ap.parse_args()

    blocklist = load_blocklist(args.blocklist)
    rows_7d = []
    rows_all = []

    if args.fixture:
        with open(args.fixture, "r", encoding="utf-8") as fh:
            fx = json.load(fh)
        if isinstance(fx, list):
            rows_7d = fx
            rows_all = fx
        elif isinstance(fx, dict):
            rows_7d = fx.get("7d", fx.get("data", []))
            rows_all = fx.get("all", fx.get("data", rows_7d))
    else:
        token = os.environ.get("SENTRY_READ_TOKEN", "").strip()
        org = os.environ.get("SENTRY_ORG", "").strip()
        project = os.environ.get("SENTRY_PROJECT", "").strip()
        if not token or not org:
            print("Leaderboard not configured (SENTRY_READ_TOKEN / SENTRY_ORG not set); exiting 0.")
            return 0
        rows_7d = fetch_sentry_rows(token, org, project, "7d")
        rows_all = fetch_sentry_rows(token, org, project, "90d")

    levels_7d = aggregate_rows(rows_7d, args.verifier, blocklist)
    levels_all = aggregate_rows(rows_all, args.verifier, blocklist)

    now_iso = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    out_doc = {
        "generated": now_iso,
        "since": NOT_BEFORE,
        "levels": levels_all,
        "windows": {
            "7d": levels_7d,
            "all": levels_all,
        },
    }

    if args.check_changed and os.path.exists(args.out):
        try:
            with open(args.out, "r", encoding="utf-8") as fh:
                old_doc = json.load(fh)
            if strip_generated(old_doc) == strip_generated(out_doc):
                print("Leaderboard unchanged; skipping write.")
                return 0
        except (OSError, ValueError):
            pass

    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump(out_doc, fh, indent=2)
        fh.write("\n")
    print(f"Wrote {args.out} ({len(levels_all)} levels).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
