// Legacy movement profile golden regression suite (Review section 4.3). Standard played this profile until
// 2026-12-13; it now plays the natural profile, so these goldens run with the legacy profile selected.
// Pins real Player.update() + Player.applyCamera() + moveBot() across walking, reversals,
// diagonal movement, touch sprint threshold oscillation, ADS, jumps/drops at 30/60/120 Hz,
// air strafe, stairs, corner collision, vault, slide, low doorway crouch, auto-lean, and bots.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { MOVE_SCENARIOS } from './helpers/move_trace.mjs';
import { useLegacyStandardProfile } from './helpers/standard_profile.mjs';

// Pins the legacy movement profile (Standard played it until 2026-12-13); Realistic is unaffected.
useLegacyStandardProfile();

const golden = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('./fixtures/move_standard_golden.json.gz', import.meta.url))));

const major = (v) => String(v).split('.')[0];
const EXACT = major(golden.node) === major(process.versions.node);
const REL = 1e-9;

const close = (a, b) => {
  if (typeof a === 'number' && typeof b === 'number') return a === b || Math.abs(a - b) <= REL * Math.max(Math.abs(a), Math.abs(b));
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => close(x, b[i]));
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k, i) => k === kb[i] && close(a[k], b[k]));
  }
  return a === b;
};
const same = EXACT ? (a, b) => JSON.stringify(a) === JSON.stringify(b) : close;

const firstDiff = (a, b) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (!same(a[i], b[i])) return { i, golden: a[i], actual: b[i] };
  return null;
};

for (const name of Object.keys(MOVE_SCENARIOS)) {
  test(`move golden ${name}: legacy movement profile (Standard preset) stays bit-exact`, () => {
    const expected = golden.scenarios[name];
    assert.ok(expected, 'missing golden scenario ' + name);
    const actual = MOVE_SCENARIOS[name]('standard');
    const rowDiff = firstDiff(expected.rows, actual.rows);
    assert.equal(rowDiff, null, `${name} row diff: ${JSON.stringify(rowDiff)}`);
    const noiseDiff = firstDiff(expected.noise, actual.noise);
    assert.equal(noiseDiff, null, `${name} noise diff: ${JSON.stringify(noiseDiff)}`);
  });
}
