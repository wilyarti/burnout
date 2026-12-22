# Bits Crush Authoritative Go Server (`bits_crush_srv`)

Lightweight pure-Go server (`wazero` + pure-Go SQLite, zero `cgo`) that:
1. Issues HMAC-signed, single-use run seeds (`POST /api/runs/start`).
2. Verifies every submitted run by replaying its fixed-10ms input log inside the exact same `web/bits_crush.wasm` C99 core (`POST /api/runs/submit`) — never trusting client-reported scores.
3. Rejects speedhacks (wall-clock check), replay-resubmissions (single-use tokens), and robotic zero-jitter macros.
4. Stores gzipped replays (~1–2 KB each) in SQLite so anyone can watch and hear the #1 player's exact codes, Morse straight-key rhythm, and mistakes (`GET /api/leaderboard`, `GET /api/replays/{id}`).

## Quick Start
```bash
cd server/bits_crush_srv
go mod tidy
BITS_CRUSH_HMAC_SECRET="change-me-to-a-long-random-secret" \
  go run . -addr :8095 -wasm ../../web/bits_crush.wasm -web ../../web
```

Then open `http://localhost:8095/bits_crush.html` in your browser.
