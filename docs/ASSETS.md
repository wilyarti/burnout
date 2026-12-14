# BURNOUT Assets & Attribution

BURNOUT uses **procedural code** for all graphics, sprites, animations, and sound effects, plus one locally bundled open-source font. No third-party image or audio files are shipped, and no original assets from Hexa are used.

## Typography
- **Nunito** (`web/Nunito.woff2`): SIL Open Font License 1.1 (OFL-1.1), bundled locally for offline/strict-CSP use in the Soft theme.

## Procedural Visuals & Sprites
- **Repair Robot (`web/world.js`, `drawRobot`)**: Procedural HTML5 Canvas rounded-rectangle robot with blinking visor, antenna, waving/squish poses, and confetti puffs. Reused on the Circuit Overworld map, the Soft-theme register shelf, and the Bits field.
- **Circuit Overworld Map (`web/world.js`, `createWorld`)**: Procedural pastel sky, rolling hills, clouds, winding circuit path, and 9 interactive hardware area nodes (`REG` through `BOOT`).
- **Bits Field (`web/bits.js`)**: Procedural pastel balloons (Soft) and chip packages (Focus/Neon), dotted star ribbon, and shock-ring bursts.
- **Bloom & Particles (`web/bloom.js`, `web/theme.js`)**: Procedural WebGL/Canvas glow and confetti bursts; respects `prefers-reduced-motion`.

## Procedural WebAudio Synthesis (`web/sfx.js`, `web/bits.js`)
- All sound effects are generated at runtime via the Web Audio API (`OscillatorNode`, `GainNode`, `BiquadFilterNode`) and **muted by default** until toggled in Settings or Bits.
- **Soft theme**: gentle sine/triangle marimba, bell, and warm chime envelopes (`SFX_TAP` 520→580 Hz, `SFX_STEP` 440→480 Hz, `SFX_FLIP` 660→700 Hz, `SFX_POP` G5–B5–E6 triad + soft bandpass puff, `SFX_OK` C5–E5–G5 chord, `SFX_WIN`/`SFX_UNLOCK` C5–E5–G5–C6 arpeggio, `SFX_WRAP` G4→G5 roll, `SFX_DRAIN`/`SFX_ERR` gentle triangle drop).
- **Focus / Neon themes**: crisp square/sawtooth chiptune voices.

## Logic Attribution
- **Mini game logic**: Bits (and the Hex pairs extension) mini game logic is based on **Hexa** by Wilyarti Howard. Zero original art, audio, or source files from Hexa are included.
- **License**: BURNOUT is Copyright (c) 2026 Zero Ultra Pty Ltd, licensed under `BSD-2-Clause`.
