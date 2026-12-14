# BURNOUT: design rules (locked)

These apply to every chapter, mini game and look. Read before building anything. Gemini: your issues point here.

## Teaching
- **No intellectual gatekeeping.** Assume the player knows nothing and is not stupid. Never write "obviously", "simply", "just" or "as you know". Explain a jargon word the moment it first appears (one short line, with the picture), then use it normally.
- **Show before asking.** Every new idea is shown happening first, then copied, then done alone: **Watch -> Copy -> Do** (see chapter 0). Hints are always available and never cost anything.
- **No shaming.** No punishing timers, no streak loss, no "wrong!" screens. A mismatch is a gentle amber shake and a hint. Timed modes are optional and only offered after calm practice (Bits: calm is the default, timed unlocks after 5 calm pops).
- **Learn by doing.** Mechanical and procedural, minimal reading: one short line per screen, the real names (x1, li, add, register) stay on screen next to what they do.

## Look and feel
- **Default theme is Soft:** warm cream background, pastel panels (mint, peach, lavender, sky, butter), big rounded corners, soft shadows, chunky buttons that squish on tap, rounded font (Nunito, bundled, SIL OFL: web/OFL-Nunito.txt). Numbers are round pebbles that hop; x0 is a grey drain; success is a short calm confetti puff or a wiggle.
- **Technical details are behind "Show details"** (off by default in Soft): the 32-bit binary row, hex, pc, cycle counters, machine code. State: g_machine.details.
- **Focus** (dark, flat) and **Neon** (original RING palette and bloom) are options in the settings sheet. One theme value in g_machine.theme; CSS variables in web/style.css; palette helpers in web/palette.js.
- Respect prefers-reduced-motion. No idle animation. Motion only where it teaches.
- **Tap only, phone first.** No typing, no hover, 44 px minimum targets, one thumb.

## Code
- Flat C99 in core/, one static state struct (g_machine, mini games included), no malloc, fixed arrays, deterministic seeded PRNG passed in, switch on the ISA enum. Logic returns events; it never draws.
- Thin ES6 in web/: renders from the C state and forwards taps. Text via textContent, no innerHTML. CSP stays strict (no CDN, no inline script).
- No CI ceremony beyond the Pages workflow. `make test` (native ASan/UBSan tests + WASM smoke) must pass before every push.
- New logic gets native tests in tests/test_core.c and a WASM smoke check in tests/smoke.mjs.

## Assets
- Procedural (canvas/CSS shapes, WebAudio synthesis) by default.
- Otherwise CC0 only: Kenney, sfxr/jsfxr-generated sounds, Freesound CC0. CC-BY (game-icons.net) only with credit in the About sheet and docs.
- **Never use the Hexa original images, audio or fonts.** Only its logic is ported ("Mini game logic based on Hexa by Wilyarti Howard").
