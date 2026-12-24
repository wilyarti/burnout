# BURNOUT Protocol Net v1 (`BPN1`)

Shared, zero-dependency, little-endian binary wire format across:

| Target | Library | Transport |
| --- | --- | --- |
| R36S (ARM64) & native C | `core/bpn_proto.h` | Raw **UDP** datagrams (`<= 1200 B` MTU) |
| Browser WASM / JS | `web/bpn_proto.js` | **WebSocket `BinaryMessage`** (same bytes) |
| Go server (`bits_crush_srv`) | `server/bits_crush_srv/bpn_proto.go` | Both UDP listener & WS relay |

## Frame Layout

```text
[ BpnHeader (16B) | Payload (0..1176B) | Optional Tag (8B) ]
```

### `BpnHeader` (16 bytes, packed LE)

| Offset | Size | Field | Notes |
| --- | --- | --- | --- |
| `0` | 2 | `magic` | `'B','P'` (`0x42, 0x50`) |
| `2` | 1 | `version` | `1` |
| `3` | 1 | `game_id` | `0=SYS, 1=BITS_CRUSH, 2=SKY_STRIKE, 3=ECHO_CW, 4=MORSE_RX, 5=BITS_BLITZ, 6=BUBBLE_CRUSH, 7=BIT_PUZZLE, 8=CHAINS, 9=BRIDGE, 10=REFRESH, 11=CAMPAIGN, 12=ASM_BENCH` |
| `4` | 1 | `opcode` | Message type (`0x01..0x03` sys, `0x10` stats, `0x20..0x22` generic, `0x30..0x33` Sky Strike) |
| `5` | 1 | `flags` | `0x01=TAGGED`, `0x02=HMAC_AUTH`, `0x04=RELIABLE`, `0x08=HOST` |
| `6` | 1 | `slot_id` | Lobby slot `0..254` (`255` = unassigned; server stamps on relay) |
| `7` | 1 | `reserved` | `0` |
| `8` | 4 | `session_id` | Issued at handshake/auth |
| `12` | 4 | `seq` | Monotonic sequence number; drop datagrams where `(int32_t)(seq - last_seq) <= 0` |

### Trailing 8-Byte Tag & Auth (CH40-Compatible)
- **LAN / Dev mode** (`BPN_FLAG_TAGGED`, without `BPN_FLAG_HMAC_AUTH`): first 4 bytes = IEEE CRC32 over `[header | payload]`, next 4 bytes = `0`.
- **Authenticated Wi-Fi / Internet mode** (`BPN_FLAG_TAGGED | BPN_FLAG_HMAC_AUTH`): authenticate once during lobby join (using your existing `bits_crush_srv` session token or CH40's UDP auth handshake) to get `session_id` + secret key, then write the truncated 8-byte `HMAC-SHA256(key, header + payload)` into the trailing tag. You get **integrity + anti-spoofing** in the same 8 bytes without stacking CRC32 + HMAC.

## Two-Tier Sync Split

1. **Hot-path `NetFrame` (real-time, per game)**
   - Sent at 15–40 Hz over UDP (R36S) or WS `BinaryMessage` (browser).
   - Server acts as a **dumb relay** on the hot path: validate header/tag, stamp `slot_id`, fan out raw bytes to the room with zero JSON allocs.
   - Example — Sky Strike:
     - `0x30` `BpnSkyWing` (`20B` payload = `44B` tagged total) at 30–40 Hz.
     - `0x31` `BpnSkyWorldHead` (`16B`) + `enemy_count * 12B` + `bullet_count * 8B` at 15–30 Hz.
     - `0x32` `BpnSkyShot` (`16B`) on fire.
     - `0x33` `BpnSkyBrevity` (`4B`) on `SOS` / `EMP` / `FOX`.
2. **Intermittent `BpnUserStats` (`0x10`, `28B`)**
   - Sent on level clear, game over, or every ~15–30 seconds.
   - Server persists authoritative totals: **Shared Bytes**, **Robot Calm**, **Learning Mastery XP**, **high scores / leaderboards**, and **lobby session state**.

## What the Server Holds vs Client

| Server holds (authoritative) | Client holds (ephemeral / local) |
| --- | --- |
| Auth / `session_id` / room `slot_id` map | High-FPS rendering, particles, camera shake |
| Active lobby membership & host election | Local audio / sidetone / metronome |
| Persisted Bytes bank, Calm, XP, scores, replays | Per-frame physics smoothing / interpolation |
| Leaderboards & BKT cross-device sync | Offline play queue (flushed on reconnect) |

## Adding a New Game (4-Step Checklist)

1. Reserve the next `BPN_GAME_<NAME>` ID in `core/bpn_proto.h`, `web/bpn_proto.js`, and `server/bits_crush_srv/bpn_proto.go`.
2. Define its packed little-endian `NetFrame` structs (`0x40+` opcodes) with `_Static_assert(sizeof(...) == N)` in `core/bpn_proto.h`.
3. Reuse `0x10` `BpnUserStats` for intermittent Bytes/Calm/XP/Score syncing so it plugs straight into the hub ledger.
4. Register the game card in `web/hub_economy.js` (`GAME_CATALOG`) so it automatically appears on `web/games.html`.
