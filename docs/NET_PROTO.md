# BURNOUT Protocol Net v1 (`BPN1`)

Shared, zero-dependency, C99-portable little-endian binary wire format across every Burnout game and port, using the **exact same UDP crypto/auth pattern as CH40** (vendored Monocypher 4.0.3 keyed BLAKE2b-64 outer tag, constant-time compare, and 64-packet sliding replay window).

| Target | Library | Transport |
| --- | --- | --- |
| R36S (ARM64) & native C | `core/bpn_proto.h` (+ `core/third_party/monocypher/`) | Raw **UDP** datagrams (`<= 1200 B` MTU) |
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
| `8` | 4 | `session_id` | Issued at `ch-auth` handshake |
| `12` | 4 | `seq` | Monotonic sequence number checked by 64-packet sliding replay window |

## Auth & Drop Order (Mirrors CH40 `mn_auth`)

`ch-auth` remains untouched as the single auth service. On join, the client obtains a `session_id` + 32-byte `hop_key`. Every authenticated UDP datagram appends an **8-byte keyed BLAKE2b tag** (`BPN_FLAG_TAGGED | BPN_FLAG_HMAC_AUTH`):

```text
addr/blacklist -> magic/version/len -> constant-time tag verify -> 64-bit replay window -> slot latch
```

- **Never update the replay window before the tag verifies** (prevents spoofed seq-poisoning).
- **Drop-only on bad tag** (no disconnect/ban on random internet noise).
- **LAN / dev mode**: omit `BPN_FLAG_HMAC_AUTH` to use 4-byte IEEE CRC32 + 4-byte zero padding instead.
- Compile C clients with `-DBPN_USE_MONOCYPHER` and `core/third_party/monocypher/monocypher.c` to enable real keyed BLAKE2b-64.

## Two-Tier Sync Split

1. **Hot-path `NetFrame` (real-time, per game)** — 15–40 Hz over UDP (native) or WS `BinaryMessage` (browser). Server acts as a dumb relay: validate header/tag, stamp `slot_id`, fan out raw bytes with zero JSON allocs.
2. **Intermittent `BpnUserStats` (`0x10`, `28B`)** — sent on level clear, game over, or every ~15–30s so the server persists authoritative totals (**Shared Bytes**, **Robot Calm**, **XP**, **scores**, **clears**).

## Adding a New Game (4-Step Checklist)

1. Reserve the next `BPN_GAME_<NAME>` ID in `core/bpn_proto.h`, `web/bpn_proto.js`, and `server/bits_crush_srv/bpn_proto.go`.
2. Define its packed little-endian `NetFrame` structs (`0x40+` opcodes) with C99 negative-array size checks in `core/bpn_proto.h`.
3. Reuse `0x10` `BpnUserStats` for intermittent Bytes/Calm/XP/Score syncing so it plugs straight into the hub ledger.
4. Register the game card in `web/hub_economy.js` (`GAME_CATALOG`) so it automatically appears on `web/games.html`.
