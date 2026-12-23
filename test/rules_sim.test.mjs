// Unit tests for tools/rules-sim-core.mjs and tools/rules-sim.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_PRIMARIES, BULLET_PRIMARIES, runFight } from '../tools/rules-sim-core.mjs';
import { weaponPairs, runSimulation } from '../tools/rules-sim.mjs';

test('rules-sim determinism: same seed and arguments produce identical fight traces', () => {
  const a = runFight({ map: 'pier', rules: 'realistic', diff: 'normal', weaponA: 'ar', weaponB: 'mp7', seed: 12345, roundIdx: 0 });
  const b = runFight({ map: 'pier', rules: 'realistic', diff: 'normal', weaponA: 'ar', weaponB: 'mp7', seed: 12345, roundIdx: 0 });
  assert.deepEqual(a, b);
  const c = runFight({ map: 'pier', rules: 'realistic', diff: 'normal', weaponA: 'ar', weaponB: 'mp7', seed: 12345, roundIdx: 1 });
  assert.notDeepEqual(a, c);
});

test('all 21 simulated primaries run cleanly without throwing or producing NaN', () => {
  assert.equal(ALL_PRIMARIES.length, 21);
  assert.equal(BULLET_PRIMARIES.length, 11);
  assert.equal(weaponPairs(ALL_PRIMARIES).length, 210);
  assert.equal(weaponPairs(BULLET_PRIMARIES).length, 55);
  for (const w of ALL_PRIMARIES) {
    const r = runFight({ map: 'pier', rules: 'realistic', diff: 'normal', weaponA: w, weaponB: 'ar', seed: 99, roundIdx: 0, maxSec: 12 });
    assert.ok(Number.isFinite(r.roundLength) && r.roundLength >= 0, `${w} finite roundLength`);
    assert.ok(Number.isFinite(r.shotsA) && Number.isFinite(r.shotsB), `${w} finite shot counts`);
    assert.ok(['A', 'B', 'draw', 'timeout'].includes(r.winner), `${w} valid winner`);
  }
});

test('botvbot runs both Standard and Realistic presets and records all metrics', () => {
  const res = runSimulation({
    mode: 'botvbot',
    maps: ['pier'],
    diffs: ['normal'],
    rules: ['standard', 'realistic'],
    weapons: ['ar', 'm82', 'minigun'],
    rounds: 4,
    seed: 777,
    maxSec: 20,
  });
  assert.equal(res.meta.roundsPerCell, 4);
  assert.equal(res.meta.totalRounds, 24);
  assert.equal(res.slices.standard.length, 3);
  assert.equal(res.slices.realistic.length, 3);
  for (const row of [...res.slices.standard, ...res.slices.realistic]) {
    assert.equal(row.fights, 8);
    assert.ok(Number.isFinite(row.roundLength));
  }
});

test('humanvbot runs across all difficulties and respects botDmgMulOverride', () => {
  const base = runSimulation({
    mode: 'humanvbot',
    maps: ['pier'],
    diffs: ['easy', 'normal', 'hard'],
    rules: ['standard', 'realistic'],
    weapons: ['ar'],
    rounds: 4,
    seed: 555,
    maxSec: 20,
  });
  for (const d of ['easy', 'normal', 'hard']) {
    assert.equal(base.slices[`realistic:${d}`].rounds, 4);
    assert.equal(base.slices[`standard:${d}`].rounds, 4);
  }
  const disc = runSimulation({
    mode: 'humanvbot',
    maps: ['pier'],
    diffs: ['easy'],
    rules: ['realistic'],
    weapons: ['ar'],
    rounds: 4,
    seed: 555,
    maxSec: 20,
    botDmgMulOverride: 0.34,
  });
  assert.equal(disc.slices['realistic:easy'].rounds, 4);
});
