import test from 'node:test';
import assert from 'node:assert/strict';
import { Handling } from '../src/soldier_handling.js';
import { HANDLING } from '../src/soldier_config.js';

// frames of a soldier firing every `gap` frames at `fps`; returns the kick in each frame a round leaves and the peak
function burst(fps, gap, shots) {
  const h = new Handling(), dt = 1 / fps, atShot = [];
  let peak = 0;
  for (let i = 0; i < 30; i++) h.update(dt, 0, 'rifle');
  for (let i = 0; i < gap * shots; i++) {
    const shot = i % gap === 0;
    if (shot) h.fired(false);
    h.update(dt, 0, 'rifle');
    if (shot) atShot.push(h.kick);
    peak = Math.max(peak, h.kick);
  }
  return { atShot, peak, h };
}

test('recoil: the barrel is on the aim line in the frame a round leaves, then kicks', () => {
  for (const fps of [60, 30]) {
    const one = burst(fps, 60, 2);
    assert.deepEqual(one.atShot, [0, 0], `single shots at ${fps} fps`);
    assert.ok(one.peak > 0.5, `a single shot kicks (${one.peak.toFixed(2)})`);
  }
});

test('recoil: in automatic fire the kick is over before the next round and smaller than a single shot', () => {
  for (const [fps, gap] of [[60, 6], [60, 3], [30, 3]]) {
    const b = burst(fps, gap, 8);
    // the second round of the first burst after a draw is the only one that can meet a raised barrel
    assert.equal(b.atShot[0], 0);
    for (const k of b.atShot.slice(2)) assert.equal(k, 0, `${fps} fps, every ${gap} frames`);
    assert.ok(b.peak > 0.15 && b.peak <= 1, `still kicks (${b.peak.toFixed(2)})`);
  }
  const b = burst(60, 6, 8);
  assert.ok(b.h.amp < 0.8, `burst kick is scaled down (${b.h.amp.toFixed(2)})`);
  b.h.draw();
  assert.equal(b.h.amp, 1, 'a new weapon starts with the full kick');
  assert.equal(b.h.cycle, HANDLING.recoil.settle);
});
