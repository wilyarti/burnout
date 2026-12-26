// BURNOUT: Automated verification for BPN1 Binary Bayesian Weights, 3-Stage Quick Fox WASM,
// Per-Letter A-Z Morse BKT, Cross-Game Difficulty Escalation, & 14-Game Completion Codes.
// Run: node tests/test_bayes_protocol.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Minimal localStorage + window polyfill for Node execution
const memStore = new Map();
globalThis.localStorage = {
  getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
  setItem: (k, v) => { memStore.set(k, String(v)); },
  removeItem: (k) => { memStore.delete(k); },
  clear: () => { memStore.clear(); },
};
globalThis.window = {
  addEventListener: () => {},
  dispatchEvent: () => {},
};
globalThis.CustomEvent = class CustomEvent {
  constructor(type, init) { this.type = type; this.detail = init?.detail; }
};

const bpn = await import('../web/bpn_proto.js');
const bayes = await import('../web/bayes_engine.js');

// 1. Verify BPN1 Binary Bayesian Weights codec (128B payload, 152B CRC-tagged frame)
{
  const frameBuf = bayes.packBayesBinaryFrame();
  assert.equal(frameBuf.byteLength, 16 + 128 + 8, 'BPN1 Bayesian frame must be 152 bytes');
  const dec = bpn.bpnDecodeFrame(frameBuf);
  assert.ok(dec, 'BPN1 frame CRC32 decode must succeed');
  assert.equal(dec.opcode, bpn.BPN_OP.BAYES_WEIGHTS);
  const w = bpn.bpnDecodeBayesWeights(dec.payload);
  assert.ok(w, 'BpnBayesWeights decode must succeed');
  assert.equal(w.morsePKnow.length, 26);
  assert.equal(w.morseSamples.length, 26);
  assert.equal(w.gameSkill.length, 16);
}

// 2. Verify BPN1 Binary Game Complete codec (48B payload, 72B CRC-tagged frame)
{
  const payload = bpn.bpnEncodeGameComplete({
    gameId: bpn.BPN_GAME.QUICK_FOX,
    stage: 3,
    level: 48,
    score: 98765,
    completedAt: 1766700000,
    code: 'BRN-QFOX-1234-ABCD-9F0E',
  });
  assert.equal(payload.byteLength, 48, 'BpnGameComplete payload must be 48 bytes');
  const frame = bpn.bpnEncodeFrame({
    gameId: bpn.BPN_GAME.QUICK_FOX,
    opcode: bpn.BPN_OP.GAME_COMPLETE,
    payload,
    addCrcTag: true,
  });
  assert.equal(frame.byteLength, 16 + 48 + 8, 'BPN1 GameComplete frame must be 72 bytes');
  const dec = bpn.bpnDecodeFrame(frame);
  const gc = bpn.bpnDecodeGameComplete(dec.payload);
  assert.equal(gc.gameId, bpn.BPN_GAME.QUICK_FOX);
  assert.equal(gc.stage, 3);
  assert.equal(gc.level, 48);
  assert.equal(gc.score, 98765);
  assert.equal(gc.code, 'BRN-QFOX-1234-ABCD-9F0E');
}

// 3. Verify Per-Letter A-Z Morse Bayesian posterior updates
{
  const before = bayes.getMorseLetterStats().find((x) => x.char === 'Q').pKnow;
  for (let i = 0; i < 6; i++) bayes.recordMorseObservation('Q', true, { gameId: 'quick_fox', rtMs: 420, formGrade: 1 });
  const afterHit = bayes.getMorseLetterStats().find((x) => x.char === 'Q').pKnow;
  assert.ok(afterHit > before + 0.4, `Expected Q mastery to rise sharply (${before} -> ${afterHit})`);
  bayes.recordMorseObservation('Q', false, { gameId: 'sky_strike', rtMs: 1200, formGrade: 3 });
  const afterMiss = bayes.getMorseLetterStats().find((x) => x.char === 'Q').pKnow;
  assert.ok(afterMiss < afterHit, `Expected miss to lower Q posterior (${afterHit} -> ${afterMiss})`);
}

// 4. Verify Cross-Game Difficulty Escalation + Unique Completion Codes across all 14 games
{
  const baseSkyDiff = bayes.getCrossGameDifficulty('sky_strike').speedMult;
  const res1 = bayes.markGameCompleted('quick_fox', { score: 42000, level: 48, stage: 3, silent: true });
  assert.ok(res1 && res1.isFirst && res1.record.code.startsWith('BRN-QFOX-'));
  const res2 = bayes.markGameCompleted('bit_puzzle', { score: 1200, level: 8, stage: 1, silent: true });
  assert.ok(res2 && res2.record.code.startsWith('BRN-BPZL-'));
  assert.notEqual(res1.record.code, res2.record.code, 'Every game must get a unique completion code');

  const escalatedSkyDiff = bayes.getCrossGameDifficulty('sky_strike').speedMult;
  assert.ok(escalatedSkyDiff > baseSkyDiff, `Expected completing other games to raise Sky Strike pressure (${baseSkyDiff} -> ${escalatedSkyDiff})`);

  // Verify idempotent code stability on repeat completion
  const res1Again = bayes.markGameCompleted('quick_fox', { score: 50000, level: 48, stage: 3, silent: true });
  assert.equal(res1Again.record.code, res1.record.code, 'First-minted completion code must stay stable');
  assert.equal(res1Again.isFirst, false);

  // Verify all 14 canonical game endpoints exist
  assert.equal(Object.keys(bayes.GAME_ENDPOINTS).length, 14);
}

// 5. Verify 3-Stage Quick Fox (48 Levels) & Bayesian WASM Exports in web/bits_crush.wasm
{
  const wasmBytes = readFileSync(new URL('../web/bits_crush.wasm', import.meta.url));
  const { instance } = await WebAssembly.instantiate(wasmBytes, {});
  const W = instance.exports;
  W.bcw_init(0xCAFEBABE);
  W.bcw_set_game_mode(4); // BC_MODE_PANGRAM (Quick Fox)
  W.bcw_start_run();

  assert.equal(W.bcw_pangram_count(), 48, 'Quick Fox must have 48 levels (3 stages x 16)');
  assert.equal(W.bcw_pangram_stages(), 3, 'Quick Fox must have 3 stages');
  assert.equal(W.bcw_pangram_stage(), 1);
  assert.equal(W.bcw_pangram_level_in_stage(), 1);

  W.bcw_pangram_set_stage(1);
  assert.equal(W.bcw_pangram_stage(), 2);
  assert.equal(W.bcw_pangram_idx(), 16);

  W.bcw_pangram_set_stage(2);
  assert.equal(W.bcw_pangram_stage(), 3);
  assert.equal(W.bcw_pangram_idx(), 32);

  W.bcw_set_difficulty_mult(1.45);
  assert.ok(Math.abs(W.bcw_difficulty_mult() - 1.45) < 0.01);

  // Key 'E' (.) on Stage 1 Level 1 ("EE TT...") and verify Morse observation queue emits it
  W.bcw_pangram_set_stage(0);
  W.bcw_morse_tap(0);
  assert.ok(W.bcw_obs_count() >= 1, 'Morse hit must push observation into obs_queue');
  const packed = W.bcw_pop_morse_obs();
  assert.equal(packed & 0xff, 'E'.charCodeAt(0));
  assert.equal((packed >>> 8) & 1, 1);
}

console.log('ALL BAYESIAN PROTOCOL, 3-STAGE QUICK FOX WASM & 14-GAME COMPLETION TESTS PASSED!');
