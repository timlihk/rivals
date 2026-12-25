import test from 'node:test';
import assert from 'node:assert/strict';
import { approachMode } from '../src/bot_eval.js';
import { AI, AI_RANGE, DIFFICULTY } from '../src/config.js';

test('a level with advance 0 never closes in or climbs', () => {
  const D = { ...DIFFICULTY.easy, advance: 0 };
  for (const roll of [0, 0.5, 0.99]) {
    assert.equal(approachMode(95, 0, AI_RANGE.sniper, D, roll), null);
    assert.equal(approachMode(15, 6, AI_RANGE.tesla, D, roll), null);
  }
});

test('ROOKIE closes in and climbs too, less readily than the others', () => {
  const D = DIFFICULTY.easy;
  assert.ok(D.advance > 0 && D.advance < DIFFICULTY.normal.advance);
  assert.equal(approachMode(40, 0, AI_RANGE.ar, D, 0), 'far', 'a carbine at 40 m walks into its range');
  assert.equal(approachMode(25, 4, AI_RANGE.ar, D, 0), 'climb', 'a player on a terrace 4 m up is climbed to');
  assert.equal(approachMode(40, 0, AI_RANGE.ar, D, 0.99), null, 'not on every decision');
  assert.equal(approachMode(14, 0, AI_RANGE.ar, D, 0), null, 'inside its range it stays');
});

test('VETERAN / ELITE close in beyond the weapon range, not inside it', () => {
  for (const D of [DIFFICULTY.normal, DIFFICULTY.hard]) {
    assert.equal(approachMode(95, 0, AI_RANGE.sniper, D, 0), 'far', 'a sniper at 95 m');
    assert.equal(approachMode(25, 0, AI_RANGE.tesla, D, 0), 'far', 'lightning gun reaches 20 m');
    assert.equal(approachMode(AI_RANGE.ar, 0, AI_RANGE.ar, D, 0), null);
  }
  // VETERAN only sometimes, ELITE every time
  assert.equal(approachMode(95, 0, AI_RANGE.sniper, DIFFICULTY.normal, 0.9), null);
  assert.equal(approachMode(95, 0, AI_RANGE.sniper, DIFFICULTY.hard, 0.99), 'far');
});

test('climbs to an opponent above it with a close / mid-range weapon', () => {
  const D = DIFFICULTY.hard;
  assert.equal(approachMode(12, AI.climbDy + 1, AI_RANGE.ar, D, 0), 'climb', 'a raised ledge');
  assert.equal(approachMode(12, AI.climbDy - 1, AI_RANGE.ar, D, 0), null, 'a step up is not a climb');
  assert.equal(approachMode(30, AI.climbDy + 4, AI_RANGE.sniper, D, 0), null, 'a sniper shoots up from where it is');
});

test('gunshots carry further on the large maps than the 45-69 m of the small ones', () => {
  for (const D of Object.values(DIFFICULTY)) assert.ok(60 * AI.largeHearing * D.hearing >= 90, D.label);
});

test('far out of range and not under fire, reloading does not send it into cover', async () => {
  const { chooseGoal } = await import('../src/bot_eval.js');
  const ctx = { visible: true, spotted: true, memValid: true, memSeen: true, memAge: 0, memConf: 1, memReached: false, sinceSeen: 0, sinceVisible: 0,
    sinceHurt: 99, hpFrac: 1, reloading: true, ammoFrac: 0, suppression: 0, inCover: false, huntLeft: 0, retreated: false, far: false };
  assert.equal(chooseGoal(ctx, DIFFICULTY.hard, 'engage'), 'cover');
  assert.equal(chooseGoal({ ...ctx, far: true }, DIFFICULTY.hard, 'engage'), 'engage');
  assert.equal(chooseGoal({ ...ctx, far: true, sinceHurt: 1 }, DIFFICULTY.hard, 'engage'), 'cover', 'shot at: still takes cover');
});
