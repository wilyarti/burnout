#!/usr/bin/env python3
"""BURNOUT: Local Dev Server + Telemetry Collector & AI Playtest Analyzer.
Copyright (c) 2026 Zero Ultra Pty Ltd. SPDX-License-Identifier: BSD-2-Clause

Stdlib-only Python 3.
1. Dev server + collector mode (default):
   Serves web/ on http://127.0.0.1:8787 (refresh.html, index.html, WASM, etc.) AND
   accepts POST /telemetry batches (both same-origin and CORS from any localhost port),
   writing events to telemetry-logs/session-YYYYMMDD.jsonl and latest_snapshot.json.

2. Analyze mode (--analyze [file ...]):
   Aggregates one or more .jsonl collector logs or downloaded burnout-refresh-telemetry-*.json
   bundles and queries a local OpenAI-compatible AI endpoint (llama.cpp / Ollama / LM Studio)
   for a prioritized gameplay & UX improvement report.
"""
import argparse
import collections
import datetime
import glob
import http.server
import json
import os
import posixpath
import sys
import urllib.error
import urllib.parse
import urllib.request

DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8787
DEFAULT_WEB_DIR = "web"
DEFAULT_OUT_DIR = "telemetry-logs"
DEFAULT_AI_URL = "http://localhost:8080/v1/chat/completions"

MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js":   "application/javascript; charset=utf-8",
    ".mjs":  "application/javascript; charset=utf-8",
    ".css":  "text/css; charset=utf-8",
    ".wasm": "application/wasm",
    ".json": "application/json; charset=utf-8",
    ".svg":  "image/svg+xml",
    ".png":  "image/png",
    ".jpg":  "image/jpeg",
    ".webp": "image/webp",
    ".woff2": "font/woff2",
    ".txt":  "text/plain; charset=utf-8",
}


def ensure_dir(path):
    os.makedirs(path, exist_ok=True)


def today_log_path(out_dir):
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%d")
    return os.path.join(out_dir, f"session-{stamp}.jsonl")


def make_handler(web_dir, out_dir):
    ensure_dir(out_dir)
    web_root = os.path.abspath(web_dir)
    latest_path = os.path.join(out_dir, "latest_snapshot.json")

    class CollectorHandler(http.server.BaseHTTPRequestHandler):
        def _send_cors(self):
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")

        def _send_json(self, code, obj):
            body = json.dumps(obj).encode("utf-8")
            self.send_response(code)
            self._send_cors()
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _serve_static(self, raw_path):
            clean = posixpath.normpath(urllib.parse.unquote(raw_path)).lstrip("/")
            if not clean or clean == ".":
                clean = "index.html"
            full = os.path.abspath(os.path.join(web_root, clean))
            if not (full == web_root or full.startswith(web_root + os.sep)) or not os.path.isfile(full):
                self._send_json(404, {"error": f"not found: /{clean}"})
                return
            ext = os.path.splitext(full)[1].lower()
            ctype = MIME_TYPES.get(ext, "application/octet-stream")
            with open(full, "rb") as fh:
                data = fh.read()
            self.send_response(200)
            self._send_cors()
            self.send_header("Content-Type", ctype)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def log_message(self, fmt, *args):
            # Keep stdout clean for telemetry event summaries
            return

        def do_OPTIONS(self):
            self.send_response(204)
            self._send_cors()
            self.end_headers()

        def do_GET(self):
            parsed = urllib.parse.urlsplit(self.path)
            path = parsed.path
            if path == "/health":
                self._send_json(200, {
                    "ok": True,
                    "web_dir": web_root,
                    "log_file": today_log_path(out_dir),
                    "latest_snapshot": latest_path,
                })
                return
            if path == "/latest":
                if os.path.exists(latest_path):
                    with open(latest_path, "r", encoding="utf-8") as fh:
                        data = json.load(fh)
                    self._send_json(200, data)
                else:
                    self._send_json(404, {"error": "no snapshot received yet"})
                return
            self._serve_static(path)

        def _handle_ai_proxy(self):
            length = int(self.headers.get("Content-Length", "0") or 0)
            if length <= 0 or length > 2_000_000:
                self._send_json(400, {"ok": False, "error": "invalid proxy payload size"})
                return
            raw = self.rfile.read(length)
            try:
                req_obj = json.loads(raw.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                self._send_json(400, {"ok": False, "error": f"bad json: {exc}"})
                return

            target = str(req_obj.get("url") or "").strip()
            method = str(req_obj.get("method") or "POST").upper()
            if method not in ("GET", "POST"):
                self._send_json(400, {"ok": False, "error": f"unsupported method: {method}"})
                return

            parsed = urllib.parse.urlsplit(target)
            host = (parsed.hostname or "").lower()
            if parsed.scheme not in ("http", "https") or host not in ("localhost", "127.0.0.1", "::1"):
                self._send_json(403, {"ok": False, "error": "AI proxy only allows localhost / 127.0.0.1 URLs"})
                return

            candidates = [target]
            if host == "localhost":
                alt_netloc = f"127.0.0.1:{parsed.port}" if parsed.port else "127.0.0.1"
                candidates.append(urllib.parse.urlunsplit((parsed.scheme, alt_netloc, parsed.path, parsed.query, "")))
            elif host == "127.0.0.1":
                alt_netloc = f"localhost:{parsed.port}" if parsed.port else "localhost"
                candidates.append(urllib.parse.urlunsplit((parsed.scheme, alt_netloc, parsed.path, parsed.query, "")))

            payload_bytes = None
            headers = {}
            if method == "POST":
                body_obj = req_obj.get("body")
                payload_bytes = json.dumps(body_obj if body_obj is not None else {}).encode("utf-8")
                headers["Content-Type"] = "application/json"

            timeout = 8 if method == "GET" else 45
            last_err = ""
            for cand in candidates:
                up_req = urllib.request.Request(cand, data=payload_bytes, headers=headers, method=method)
                try:
                    with urllib.request.urlopen(up_req, timeout=timeout) as resp:
                        resp_raw = resp.read().decode("utf-8", errors="replace")
                        try:
                            resp_data = json.loads(resp_raw)
                        except json.JSONDecodeError:
                            resp_data = resp_raw
                        self._send_json(200, {
                            "ok": True,
                            "status": resp.status,
                            "url": cand,
                            "data": resp_data,
                        })
                        return
                except urllib.error.HTTPError as exc:
                    err_body = exc.read().decode("utf-8", errors="replace")[:300]
                    self._send_json(200, {
                        "ok": False,
                        "status": exc.code,
                        "url": cand,
                        "error": f"HTTP {exc.code}: {err_body or exc.reason}",
                    })
                    return
                except (urllib.error.URLError, TimeoutError, OSError) as exc:
                    reason = getattr(exc, "reason", exc)
                    last_err = str(reason)

            self._send_json(200, {
                "ok": False,
                "status": 0,
                "url": target,
                "error": f"Could not connect to {target} ({last_err}). Check that your local model server is running on port {parsed.port or 80}.",
            })

        def do_POST(self):
            parsed = urllib.parse.urlsplit(self.path)
            if parsed.path == "/ai-proxy":
                self._handle_ai_proxy()
                return
            if not parsed.path.startswith("/telemetry"):
                self._send_json(404, {"error": "use POST /telemetry or POST /ai-proxy"})
                return
            length = int(self.headers.get("Content-Length", "0") or 0)
            if length <= 0 or length > 2_000_000:
                self._send_json(400, {"error": "invalid payload size"})
                return
            raw = self.rfile.read(length)
            try:
                payload = json.loads(raw.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                self._send_json(400, {"error": f"bad json: {exc}"})
                return

            received_at = datetime.datetime.now(datetime.timezone.utc).isoformat()
            events = payload.get("events") or []
            snap = payload.get("snapshot") or {}

            log_path = today_log_path(out_dir)
            with open(log_path, "a", encoding="utf-8") as fh:
                for ev in events:
                    record = {"received_at": received_at, **ev}
                    fh.write(json.dumps(record, separators=(",", ":")) + "\n")

            if snap:
                with open(latest_path, "w", encoding="utf-8") as fh:
                    json.dump({"received_at": received_at, "snapshot": snap}, fh, indent=2)

            kinds = collections.Counter(ev.get("kind", "?") for ev in events)
            friction = (snap.get("metrics") or {}).get("friction") or []
            mt = (snap.get("runtime") or {}).get("memtree") or {}
            summary = ", ".join(f"{k}x{v}" for k, v in kinds.most_common(5))
            reg_str = f"R{mt.get('activeRegion')} ({mt.get('repairedCount', 0)}/10)" if mt else ""
            fr_str = f" | FRICTION: {', '.join(friction)}" if friction else ""
            print(f"[{received_at[11:19]}] +{len(events)} ev {reg_str}: {summary}{fr_str}", flush=True)

            self._send_json(200, {"ok": True, "stored": len(events), "log_file": log_path})

    return CollectorHandler


def load_records(paths):
    events = []
    snapshots = []
    for p in paths:
        if not os.path.exists(p):
            continue
        with open(p, "r", encoding="utf-8") as fh:
            text = fh.read().strip()
        if not text:
            continue
        if p.endswith(".jsonl"):
            for line in text.splitlines():
                line = line.strip()
                if not line:
                    continue
                try:
                    events.append(json.loads(line))
                except json.JSONDecodeError:
                    continue
        else:
            try:
                obj = json.loads(text)
            except json.JSONDecodeError:
                continue
            if isinstance(obj, dict):
                if "events" in obj and isinstance(obj["events"], list):
                    events.extend(obj["events"])
                if "snapshot" in obj:
                    snapshots.append(obj["snapshot"])
                elif "runtime" in obj and "metrics" in obj:
                    snapshots.append(obj)
    return events, snapshots


def build_digest(events, snapshots):
    sessions = set()
    kind_counts = collections.Counter()
    click_targets = collections.Counter()
    locked_ops = collections.Counter()
    region_runs = collections.defaultdict(lambda: {"ok": 0, "par": 0, "over_budget": 0, "incomplete": 0})
    errors = []
    rage_clicks = []

    for ev in events:
        if ev.get("sid"):
            sessions.add(ev["sid"])
        k = ev.get("kind", "unknown")
        d = ev.get("data") or {}
        kind_counts[k] += 1
        if k == "ui_click":
            lbl = d.get("id") or d.get("label") or d.get("tag") or "?"
            click_targets[f"{d.get('panel', '?')}:{lbl}"] += 1
        elif k == "region_op_locked_click":
            locked_ops[f"R{d.get('rid')}:{d.get('op')}"] += 1
        elif k == "region_run":
            rid = str(d.get("rid", "?"))
            out = d.get("outcome", "incomplete")
            if out in region_runs[rid]:
                region_runs[rid][out] += 1
        elif k == "ux_rage_click":
            rage_clicks.append(d)
        elif k == "runtime_error":
            errors.append(d)

    latest_snap = snapshots[-1] if snapshots else None
    return {
        "sessions": len(sessions),
        "total_events": len(events),
        "top_event_kinds": dict(kind_counts.most_common(15)),
        "top_click_targets": dict(click_targets.most_common(12)),
        "locked_op_confusion": dict(locked_ops.most_common(10)),
        "region_run_outcomes": dict(region_runs),
        "rage_clicks": rage_clicks[-10:],
        "runtime_errors": errors[-10:],
        "latest_metrics": (latest_snap or {}).get("metrics"),
        "latest_memtree": ((latest_snap or {}).get("runtime") or {}).get("memtree"),
    }


def query_ai(ai_url, model, digest, focus):
    system = (
        "You are a gameplay and UX telemetry analyst reviewing playtest data from BURNOUT Refresh "
        "(a RISC-V assembly memory-repair game). Identify the highest-impact UX friction, pacing "
        "bottlenecks, unclear affordances, or balance issues evidenced by the metrics, and propose "
        "concrete fixes ranked by impact."
    )
    user = (f"Focus: {focus}\n\n" if focus else "") + "AGGREGATED TELEMETRY:\n" + json.dumps(digest, indent=2)
    body = json.dumps({
        "model": model,
        "temperature": 0.25,
        "max_tokens": 600,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
    }).encode("utf-8")
    req = urllib.request.Request(ai_url, data=body, headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=60) as resp:
        res = json.loads(resp.read().decode("utf-8"))
    return res["choices"][0]["message"]["content"].strip()


def main():
    ap = argparse.ArgumentParser(description="BURNOUT local dev server, telemetry collector & AI analyzer")
    ap.add_argument("--host", default=DEFAULT_HOST, help=f"Bind host (default {DEFAULT_HOST})")
    ap.add_argument("--port", type=int, default=DEFAULT_PORT, help=f"Bind port (default {DEFAULT_PORT})")
    ap.add_argument("--web", default=DEFAULT_WEB_DIR, help=f"Static web directory (default {DEFAULT_WEB_DIR})")
    ap.add_argument("--out", default=DEFAULT_OUT_DIR, help=f"Output log directory (default {DEFAULT_OUT_DIR})")
    ap.add_argument("--analyze", nargs="*", metavar="FILE", help="Analyze telemetry .jsonl/.json logs with local AI")
    ap.add_argument("--ai-url", default=DEFAULT_AI_URL, help=f"OpenAI-compatible endpoint (default {DEFAULT_AI_URL})")
    ap.add_argument("--model", default="local", help="Model name for --analyze (default local)")
    ap.add_argument("--focus", default="", help="Optional developer focus question for --analyze")
    ap.add_argument("--no-ai", action="store_true", help="Print aggregated JSON digest without calling AI")
    args = ap.parse_args()

    if args.analyze is not None:
        files = args.analyze
        if not files:
            files = sorted(glob.glob(os.path.join(args.out, "*.jsonl")) + glob.glob(os.path.join(args.out, "*.json")))
        if not files:
            print(f"No telemetry logs found in {args.out}/ (or pass file paths to --analyze).", file=sys.stderr)
            sys.exit(1)
        events, snaps = load_records(files)
        digest = build_digest(events, snaps)
        print("=== TELEMETRY DIGEST ===")
        print(json.dumps(digest, indent=2))
        if not args.no_ai:
            print(f"\n=== AI ANALYSIS ({args.ai_url}, model={args.model}) ===")
            try:
                print(query_ai(args.ai_url, args.model, digest, args.focus))
            except (urllib.error.URLError, TimeoutError, KeyError, json.JSONDecodeError) as exc:
                print(f"Could not reach AI endpoint {args.ai_url}: {exc}", file=sys.stderr)
                sys.exit(2)
        return

    server = http.server.ThreadingHTTPServer((args.host, args.port), make_handler(args.web, args.out))
    base = f"http://{args.host}:{args.port}"
    print(f"BURNOUT Dev Server & Telemetry Collector running at {base}")
    print(f"  Refresh : {base}/refresh.html")
    print(f"  Course  : {base}/index.html")
    print(f"  Stream  : POST {base}/telemetry  -> ./{args.out}/")
    print(f"  AI Proxy: POST {base}/ai-proxy   (bypasses browser CORS for local LLMs)")
    print("  (Also accepts cross-origin telemetry from IDE preview / other localhost ports)")
    print("Press Ctrl+C to stop.\n", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped telemetry collector.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
