// Kill-streak bookkeeping (src/streaks_rules.js): what counts, the two tiers, death, spending, the host switch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { STREAK, STREAK_DEFAULTS } from '../src/config_streaks.js';
import {
  newStreaks, onKill, consume, counts, rowOf, dropRow, nextUse, streaksOn, ksField, withStreaks, isRewardWeapon, tierOf,
} from '../src/streaks_rules.js';

const kill = (s, k, v = 200, w = 'ar') => onKill(s, { v, s: k, w, vTeam: 1, sTeam: 0 });
function kills(n, id = 1) {
  let s = newStreaks(); const earned = [];
  for (let i = 0; i < n; i++) { const r = kill(s, id, 200 + i); s = r.state; earned.push(...r.earned); }
  return { s, earned };
}

test('an enemy kill with a gun counts; team kills, suicides and reward kills do not', () => {
  assert.equal(counts({ v: 2, s: 1, w: 'ar', vTeam: 1, sTeam: 0 }), true);
  assert.equal(counts({ v: 2, s: 1, w: 'dronegun', vTeam: 1, sTeam: 0 }), true);
  assert.equal(counts({ v: 2, s: 1, w: 'ar', vTeam: 0, sTeam: 0 }), false);
  assert.equal(counts({ v: 1, s: 1, w: 'grenade', vTeam: 0, sTeam: 0 }), false);
  assert.equal(counts({ v: 2, s: 0, w: 'fall', vTeam: 1, sTeam: 0 }), false);
  assert.equal(counts({ v: 2, s: 1, w: 'airstrike', vTeam: 1, sTeam: 0 }), false);
  assert.equal(counts({ v: 2, s: 1, w: 'sentry', vTeam: 1, sTeam: 0 }), false);
  assert.equal(counts({ v: 2, s: 1, w: 'ar', vTeam: -1, sTeam: 0 }), false);
  assert.ok(isRewardWeapon('airstrike') && isRewardWeapon('sentry') && !isRewardWeapon('ar'));
});

test('three in a row earns the small reward, five the sentry, each once', () => {
  const { s, earned } = kills(6);
  assert.deepEqual(earned, [{ id: 1, tier: STREAK.tier3 }, { id: 1, tier: STREAK.tier5 }]);
  assert.deepEqual(rowOf(s, 1), { n: 6, t3: true, t5: true });
  assert.equal(nextUse(rowOf(s, 1)), 'sentry');
});

test('two kills earn nothing; a death resets the count but keeps an earned reward', () => {
  let { s, earned } = kills(2);
  assert.equal(earned.length, 0);
  ({ s } = kills(3));
  s = onKill(s, { v: 1, s: 300, w: 'ar', vTeam: 0, sTeam: 1 }).state;
  assert.deepEqual(rowOf(s, 1), { n: 0, t3: true, t5: false });
  assert.equal(rowOf(s, 300).n, 1);
});

test('a reward kill neither raises nor resets the caller, but resets the victim', () => {
  let { s } = kills(2);
  s = onKill(s, { v: 2, s: 1, w: 'sentry', vTeam: 1, sTeam: 0 }).state;
  assert.equal(rowOf(s, 1).n, 2);
  assert.equal(rowOf(s, 2).n, 0);
});

test('spending: strike and crate use the small reward, sentry the big one; nothing held is refused', () => {
  const { s } = kills(5);
  const a = consume(s, 1, 'strike');
  assert.deepEqual(rowOf(a, 1), { n: 5, t3: false, t5: true });
  assert.equal(consume(a, 1, 'crate'), null);
  assert.deepEqual(rowOf(consume(a, 1, 'sentry'), 1), { n: 5, t3: false, t5: false });
  assert.equal(consume(s, 99, 'strike'), null);
  assert.equal(consume(s, 1, 'nuke'), null);
  assert.equal(tierOf('crate'), 't3');
  assert.equal(nextUse(rowOf(a, 1)), 'sentry');
  assert.equal(nextUse(rowOf(consume(a, 1, 'sentry'), 1)), null);
});

test('state is never mutated, a bad victim is a no-op, a leaver loses the row', () => {
  const s0 = newStreaks();
  const frozen = JSON.stringify(s0);
  kill(s0, 1);
  assert.equal(JSON.stringify(s0), frozen);
  assert.equal(onKill(s0, { v: 0, s: 1 }).state, s0);
  const { s } = kills(1);
  assert.equal(dropRow(s, 1).rows[1], undefined);
  assert.equal(dropRow(s, 5), s);
});

test('the count stops at the wire limit', () => {
  let s = newStreaks();
  for (let i = 0; i < STREAK.maxCount + 5; i++) s = kill(s, 1, 500 + i).state;
  assert.equal(rowOf(s, 1).n, STREAK.maxCount);
});

test('host switch: preset default, override only when it differs', () => {
  assert.equal(streaksOn({}), STREAK_DEFAULTS.standard);
  assert.equal(streaksOn({ rp: 'realistic' }), STREAK_DEFAULTS.realistic);
  assert.equal(streaksOn({ rp: 'realistic', ks: true }), true);
  assert.equal(streaksOn({ ks: false }), false);
  assert.equal(streaksOn(null), true);
  assert.deepEqual(ksField({ ks: true }), {});
  assert.deepEqual(ksField({ ks: false }), { ks: false });
  assert.deepEqual(ksField({ rp: 'realistic', ks: true }), { ks: true });
  assert.deepEqual(ksField({ ks: 'yes' }), {});
  assert.deepEqual(withStreaks({ kills: 8, ks: false }, true), { kills: 8 });
  assert.deepEqual(withStreaks({ kills: 8, rp: 'realistic' }, true), { kills: 8, rp: 'realistic', ks: true });
});
