// Destructibles.update (src/destruct.js) is the one per-frame step fx.update calls: it must drive both the
// building damage marks (their batched sends to the other players) and the cars' wreck smoke. Two branches
// once each added an update(dt) to the class; the later one silently replaced the first and marks never sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Destructibles } from '../src/destruct.js';

test('Destructibles has one update(dt), stepping marks and cars once each', () => {
  const src = readFileSync(new URL('../src/destruct.js', import.meta.url), 'utf8');
  assert.equal((src.match(/^\s{2}update\s*\(/gm) || []).length, 1, 'a second update(dt) would replace the first');
  const calls = [];
  const fake = { game: { fx: 'fx' }, marks: { update: (dt) => calls.push(['marks', dt]) }, cars: { update: (dt, fx) => calls.push(['cars', dt, fx]) } };
  Destructibles.prototype.update.call(fake, 0.25);
  assert.deepEqual(calls, [['marks', 0.25], ['cars', 0.25, 'fx']]);
});

test('the game loop steps destruct only through fx.update (no double step)', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const fx = readFileSync(new URL('../src/fx.js', import.meta.url), 'utf8');
  assert.equal((main.match(/destruct\?*\.update\?*\.?\(/g) || []).length, 0);
  assert.equal((fx.match(/destruct\?\.update\?\.\(dt\)/g) || []).length, 1);
});
