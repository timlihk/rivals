// Capture the Flag respawn waves (src/ctf_wave.js): players and bots share one rule on the rules' clock.
import test from 'node:test';
import assert from 'node:assert/strict';
import { waveLeft, waveDelay, waveHold } from '../src/ctf_wave.js';
import { stepRespawnHold, holdRespawn } from '../src/respawn_hold.js';

test('waveDelay: a death waits for the next boundary at least the respawn time away', () => {
  assert.equal(waveDelay(0, 10, 4), 10);
  assert.equal(waveDelay(3, 10, 4), 7);
  assert.equal(waveDelay(7, 10, 4), 13, 'only 3 s to the next wave: the one after');
  assert.equal(waveDelay(6, 10, 4), 4, 'exactly the respawn time to the boundary');
  assert.equal(waveDelay(NaN, 10, 4), 10);
});

test('waveLeft: seconds to the next boundary, never 0 on a boundary', () => {
  assert.equal(waveLeft(3, 10), 7);
  assert.equal(waveLeft(10, 10), 10);
  assert.equal(waveLeft(0, 0), 0);
});

test('waveHold: the normal wait and the longest picker wait both end on a wave', () => {
  const h = waveHold(100, 3, 10, 4, 20); // page time 100 s, match time 3 s
  assert.equal(h.minAt, 107);
  assert.equal(h.maxAt, 127, 'picker held: the first wave at least 20 s on (match 30 s)');
  assert.equal(stepRespawnHold(h, 106.9).spawn, false);
  assert.equal(stepRespawnHold(h, 107).spawn, true);
  const held = holdRespawn(h);
  assert.equal(stepRespawnHold(held, 120).spawn, false);
  assert.equal(stepRespawnHold(held, 127).spawn, true);
});

test('a player and a bot who die together come back on the same wave', () => {
  const at = 52.4, page = 900;
  const bot = waveDelay(at, 10, 4), player = waveHold(page, at, 10, 4, 20).minAt - page;
  assert.ok(Math.abs(bot - player) < 1e-9);
});

test('the configured waves: every wait is 3-10 s, whenever the death falls', async () => {
  const { CTF } = await import('../src/config_ctf.js');
  assert.equal(CTF.wave, 7); assert.equal(CTF.waveMin, 3);
  let lo = Infinity, hi = -Infinity;
  for (let ms = 0; ms <= 60000; ms += 50) {
    const w = waveDelay(ms / 1000, CTF.wave, CTF.waveMin);
    lo = Math.min(lo, w); hi = Math.max(hi, w);
    assert.ok(Math.abs(((ms / 1000 + w) / CTF.wave) - Math.round((ms / 1000 + w) / CTF.wave)) < 1e-9, 'lands on a wave');
  }
  assert.ok(lo >= CTF.waveMin - 1e-9 && hi <= CTF.wave + CTF.waveMin + 1e-9, `${lo}..${hi}`);
  assert.ok(hi <= 10 + 1e-9);
});
