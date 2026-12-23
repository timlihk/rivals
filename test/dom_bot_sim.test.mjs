// A whole Hold match headless: eight bots on Old Town and Hong Kong Central, four minutes of simulated time, on
// the real colliders and nav grid (test/helpers/hold_sim.mjs -> test/helpers/bot_sim.mjs). It checks the three
// things the wiring job promises about bots: points change hands, the rules produce a winner, and no bot stands
// about outside a fight. It also reports the kill rate against Team Deathmatch on the same map and seed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { playMatch } from './helpers/hold_sim.mjs';
import { PHASE } from '../src/dom_rules.js';

const MAPS = ['town']; // Old Town (hkcentral & oceanpark run in parallel in test/dom_bot_sim_large.test.mjs)
const SECONDS = 240;
const IDLE_MAX = 10;   // s the spec allows a bot to stand about outside combat

const per3 = (kills, seconds) => Math.round((kills / seconds) * 180 * 10) / 10;

for (const key of MAPS) {
  test(`${key}: 8 bots play a Hold match to a verdict in ${SECONDS} s`, async (t) => {
    const r = playMatch(key, { mode: 'hold', seconds: SECONDS });
    assert.equal(r.bots, 8);
    t.diagnostic(`${key} hold: kills ${r.kills.join('/')} (${per3(r.kills[0] + r.kills[1], SECONDS)} per 3 min), `
      + `owners ${r.owners.join(',')} score ${r.score.join('/')} in ${(r.us / 1e6).toFixed(0)} s, ${r.changes} owner changes, `
      + `${r.captures} captures, ${r.flips} neutralises, longest idle ${r.idle.toFixed(1)} s`);
    assert.ok(r.captures >= 1, `a point was captured (${r.captures})`);
    assert.ok(r.changes >= 1, `points changed hands (${r.changes} owner changes)`);
    assert.ok(r.score[0] + r.score[1] > 0, `the score came from the rules: ${r.score.join('/')}`);
    assert.equal(r.phase, PHASE.over, 'the match ended by the rules verdict');
    assert.ok(r.win === 0 || r.win === 1, `a winner: ${r.win}`);
    assert.ok(r.idle <= IDLE_MAX, `no bot idled longer than ${IDLE_MAX} s: ${JSON.stringify(r.idleEach)}`);
  });

  test(`${key}: Team Deathmatch on the same map and seed, for the kill rate comparison`, async (t) => {
    const r = playMatch(key, { mode: 'tdm', seconds: SECONDS });
    t.diagnostic(`${key} tdm: kills ${r.kills.join('/')} (${per3(r.kills[0] + r.kills[1], SECONDS)} per 3 min), `
      + `longest idle ${r.idle.toFixed(1)} s`);
    assert.equal(r.bots, 8);
    assert.ok(r.idle <= IDLE_MAX, `no bot idled longer than ${IDLE_MAX} s: ${JSON.stringify(r.idleEach)}`);
    // Team Deathmatch has no rules state to end it: the arm only exists for the comparison
    assert.equal(r.phase, -1);
  });
}

test('the simulation is deterministic: the same map and seed replay the same match', () => {
  const a = playMatch('town', { mode: 'hold', seconds: 90 });
  const b = playMatch('town', { mode: 'hold', seconds: 90 });
  assert.deepEqual(b.score, a.score);
  assert.deepEqual(b.kills, a.kills);
  assert.deepEqual(b.owners, a.owners);
  assert.equal(b.us, a.us);
  assert.equal(b.changes, a.changes);
});
