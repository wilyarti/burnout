# BURNOUT / Bits Crush — HTML Pages, Server Interaction & Data Types

All 15 HTML pages in `wilyarti/burnout` are served as static assets by `bits_crush_srv` (or nginx in front of it). Five pages actively communicate with the Go backend (`server/bits_crush_srv`); the rest run purely client-side using `localStorage` and local static JSON/WASM assets.

---

## 1. HTML Pages & Server Interaction

| HTML File | Primary Scripts | Server Interaction |
| :--- | :--- | :--- |
| `web/bits_crush.html` | `bits_crush.js`, `sky_strike.js`, `auth_badge.js` | Full backend: Auth/Sync, Economy, Verified Runs, Scores, `/ws/lobby`, and BPN1 binary relay |
| `web/account.html` | `account.js`, `cloud_auth.js` | Auth (`/api/auth/*`), Cloud Save Sync (`/api/sync/*`), Profile, Stats, Sessions, Progress |
| `web/games.html` | `games.js`, `auth_badge.js` | Auth badge + background save sync (`/api/auth/me`, `/api/sync/*`) |
| `web/index.html` | `app.js`, `index_nk.js`, `auth_badge.js` | Auth/sync via `auth_badge.js`, static `leaderboard.json`, optional `/ai-proxy` |
| `web/refresh.html` | `refresh.js`, `telemetry.js`, `auth_badge.js` | Auth/sync via `auth_badge.js`, static `scoreboard.json`, optional AI/dev telemetry stream |
| `web/bits.html` | `bits_rush.js`, `theme_switcher.js` | Client-only (`localStorage` + local assets); no live backend API calls |
| `web/bubbles.html` | `bubbles_crush.js` | Client-only (`localStorage` + local assets); no live backend API calls |
| `web/bridge.html` | `bridge.js`, `theme_switcher.js` | Client-only (`localStorage` + local assets); no live backend API calls |
| `web/bit-puzzle.html` | `bit-puzzle.js`, `theme_switcher.js` | Client-only (`localStorage` + local assets); no live backend API calls |
| `web/chains.html` | `chains.js`, `theme_switcher.js` | Client-only (`localStorage` + local assets); no live backend API calls |
| `web/asm_bench.html` | `asm_bench.js` | Client-only (`localStorage` + local WASM); no live backend API calls |
| `web/skills.html` | `skills.js`, `theme_switcher.js` | Static documentation / curriculum view; no backend API calls |
| `web/docs.html` | `docs.js`, `theme_switcher.js` | Static documentation view; no backend API calls |
| `web/roadmap.html`, `docs/roadmap.html` | Inline `<script>` | Static roadmap views; no backend API calls |
| `android/bits_crush/app/src/main/assets/bits_crush.html` | Bundled `bits_crush.js` | Mobile WebView copy of `web/bits_crush.html` targeting the same `bits_crush_srv` APIs |

---

## 2. Server Transport Layers (`server/bits_crush_srv`)

### A. Auth & Cloud Save Sync (JSON over HTTPS)
Authenticated via `ch-authd` (`CH_AUTHD_URL`, default `http://127.0.0.1:8080`).
- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- `GET /api/sync/manifest` — returns save key hashes & revisions
- `GET /api/sync/pull` — pulls gzipped `localStorage` blobs from `user_saves`
- `POST /api/sync/push` — pushes updated `localStorage` blobs
- `DELETE /api/sync` — clears cloud saves

### B. Profile, Stats, Scores & Telemetry (JSON over HTTPS)
- `GET /api/profile`, `PUT /api/profile`, `POST /api/profile`
- `GET /api/stats`, `POST /api/stats`
- `GET /api/sessions`, `POST /api/sessions`
- `GET /api/progress`, `POST /api/progress`
- `POST /api/telemetry`
- `GET /api/games/summary` (public aggregate counts)
- `POST /api/scores`, `GET /api/scores/{game}/{board}`

### C. Arcade Economy & Verified Replays (JSON over HTTPS)
Used primarily by `web/bits_crush.html` (`bits_crush.js`):
- `GET /api/economy`
- `POST /api/economy/crate/open`, `POST /api/economy/crate/buy`
- `POST /api/economy/slot/spin`
- `POST /api/economy/powerup/use`
- `POST /api/economy/run/reward`
- `POST /api/runs/start` — issues `run_id` and deterministic RNG `seed`
- `POST /api/runs/submit` — replays `ReplayV1` inputs inside server-side `WasmVerifier`
- `GET /api/leaderboard`, `GET /api/replays/{id}`

### D. Real-Time Multiplayer (`GET /ws/lobby` & UDP `:8096`)
- **WebSocket Text JSON** (`/ws/lobby`):
  - Room lifecycle: `list_rooms`, `create`, `join`, `leave`, `ready`, `start`
  - Match state & combat: `state`, `sky_sync`, `attack`, `counter`, `ko`, `finish`
  - Optional voice signaling (opt-in per room): `voice_consent`, `voice_signal`
- **Binary BPN1 Frames** (`WebSocket BinaryMessage` or UDP `:8096` minted via `POST /api/net/session`):
  - Low-latency Sky Strike wingman position/shot sync and stat snapshots, protected by a 64-packet sliding replay window (`BpnReplayWindow`) and an 8-byte keyed BLAKE2b tag.

---

## 3. Core Data Types (Go Structs & Wire Payloads)

### Auth & Cloud Sync (`auth.go`, `store.go`)
- **`AuthUser`**: `{ id: uint32, username: string, isAdmin: bool }`
- **`UserSaveMeta`**: `{ key: string, hash: string, rev: uint32, updated_at: int64 }`
- **`UserSaveItem`**: `{ key: string, payload: json.RawMessage, rev: uint32, updated_at: int64 }`

### Profile, Stats & Scores (`stats_api.go`, `store.go`)
- **`PlayerProfile`**:
  `{ user_id: uint32, username: string, bytes_bank: int64, bytes_earned: int64, robot_calm: int64, total_sessions: uint32, total_play_sec: uint64, bit_bashes: uint64, mastered_count: uint32, campaign_done: uint32, refresh_region: uint32, bits_crush_best: uint32, last_game_id: string, updated_at: int64 }`
- **`GameStatRow`**:
  `{ user_id: uint32, game_id: string, plays: uint32, wins: uint32, best_score: int64, best_level: uint32, best_combo: uint32, total_score: int64, total_play_sec: uint64, streak: uint32, metrics?: json.RawMessage, last_played_at: int64 }`
- **`GameSessionRow`**:
  `{ id: int64, user_id: uint32, username: string, game_id: string, mode: string, score: int64, level: uint32, best_combo: uint32, duration_ms: uint32, completed: bool, meta?: json.RawMessage, created_at: int64 }`
- **`PuzzleProgressRow`**:
  `{ game_id: string, item_id: string, status: "seen"|"attempted"|"solved"|"mastered", best_cycles: uint32, best_size: uint32, attempts: uint32, meta?: json.RawMessage, updated_at: int64 }`
- **`GameScoreEntry`**:
  `{ id: int64, user_id: uint32, username: string, game_id: string, board_key: string, score: int64, meta?: json.RawMessage, verified: bool, created_at: int64 }`

### Economy & Verified Replays (`economy.go`, `replay.go`, `store.go`)
- **`UserEconomy`**:
  `{ economy_version: uint32, coins: uint32, spins: uint32, crates: uint32, passives_mask: uint32, passives: string[], total_crates_opened: uint32, pwr: [4]uint32, updated_at: int64, was_reset?: bool }`
  - `pwr` slots: `[0] emp`, `[1] freeze`, `[2] zap`, `[3] fever`
  - `passives_mask` bits: `1<<0 shield_plus`, `1<<1 combo_ext`, `1<<2 fever_fast`, `1<<3 gold_magnet`, `1<<4 slot_luck`, `1<<5 fast_bonus`, `1<<6 frost_cap`, `1<<7 prism_fx`
- **`CrateReward`**:
  `{ kind: "passive"|"mega_pack", passive_index: uint32, passive_id?: string, coins_delta?: uint32, spins_delta?: uint32, pwr_delta?: [4]uint32 }`
- **`SlotResult`**:
  `{ syms: [3]uint32, tier: 0|1|2 }` *(0 = consolation, 1 = pair, 2 = triple)*
- **`ReplayV1`**:
  `{ v: int, tick_ms: float32, seed: uint32, field_h: float32, mode: uint32, morse_speed: uint32, itu_strict: uint32, key_mode: uint32, total_ticks: uint32, player_name?: string, events: { t: uint32, o: uint8, a?: int32 }[] }`
- **`LeaderboardEntry`**:
  `{ id: int64, user_id: uint32, player_name: string, mode: uint32, score: uint32, level: uint32, max_combo: uint32, gatekeepers: uint32, duration_ms: uint32, created_at: int64 }`

### Binary BPN1 Wire Packets (`bpn_proto.go`)
- **`BpnHeader`**: `GameID (uint8)`, `Opcode (uint8)`, `Flags (uint8)`, `SlotID (uint8)`, `SessionID (uint32)`, `Seq (uint32)` + trailing 8-byte BLAKE2b tag when HMAC flag is set.
- **`BpnSkyWing`**: `X, Y (uint16)`, `VX, VY (int16)`, `Bank (int8)`, `Shields, MaxShields, WeaponTier (uint8)`, `Alive, Fever (bool)`, `Morse (string)`.
- **`BpnSkyShot`**: `FX, FY, TX, TY, TargetID (uint16)`, `Char (byte)`, `Flags (uint8)`, `ColorRGBA (uint32)`.
- **`BpnUserStats`**: `Score, TotalXP, BytesEarned, ClientMs (uint32)`, `CalmAdded, Level, ComboBest, Clears, Flags (uint16)`.

---

## 4. MySQL Tables (`server/bits_crush_srv/store.go`)

| Table | Purpose |
| :--- | :--- |
| `player_profiles` | Per-user Bytes (`bytes_bank`, `bytes_earned`), calm, mastery/campaign counts, best score |
| `user_economy` | Per-user Bits Crush coins, spins, crates, power-up counts, and `passives_mask` |
| `game_stats` | Per-user, per-game plays, wins, streaks, best score/level/combo |
| `game_sessions` | Individual session history rows |
| `puzzle_progress` | Per-item puzzle status (`seen`, `attempted`, `solved`, `mastered`), best cycles/size |
| `scores` | Cross-game leaderboard entries (`verified` flag) |
| `leaderboard` | Verified Bits Crush WASM replay leaderboard |
| `run_tokens` | One-time `run_id` + RNG `seed` tokens for anti-cheat verification |
| `user_saves` | Gzipped client `localStorage` blobs synced across devices (includes Sky Strike Hangar) |
| `telemetry_events` | Client telemetry event log |

### Quick Root Inspection Query
```bash
DB=$(mysql -NBe "SELECT table_schema FROM information_schema.tables WHERE table_name='user_economy' LIMIT 1;")
mysql -t "$DB" -e "
SELECT
  COALESCE(p.user_id, e.user_id) AS uid,
  COALESCE(p.username, '(no profile)') AS user,
  COALESCE(e.coins, 0) AS coins,
  COALESCE(e.spins, 0) AS spins,
  COALESCE(e.crates, 0) AS crates,
  BIT_COUNT(COALESCE(e.passives_mask, 0)) AS passives,
  COALESCE(p.bytes_bank, 0) AS bytes_bank,
  COALESCE(p.mastered_count, 0) AS mastered,
  COALESCE(p.bits_crush_best, 0) AS bc_best
FROM player_profiles p
LEFT JOIN user_economy e ON e.user_id = p.user_id
ORDER BY coins DESC, bytes_bank DESC;
"
```
