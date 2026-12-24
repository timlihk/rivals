// QA round 2: a co-op pair that had been apart (one left the run and came back) kept the lone player's buddy bot
// for the rest of the run, because a retiring bot only went when it fell. It now goes at the next wave clear.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CoopPart } from '../src/mode_coop.js';
import { createCoop, startWave } from '../src/coop_rules.js';
import { COOP } from '../src/config_coop.js';

const fake = (retiring) => {
  const blue = COOP.redTeam ? 0 : 1, gone = [];
  const g = {
    time: 12, gone,
    coop: { st: startWave(createCoop(), { n: 1, kind: 'mixed', queue: [1, 2, 3, 4] }), log: [], dirty: false },
    roster: { list: [
      { id: 1, team: blue, kind: 'local', ent: { alive: true, hp: 60 } },
      { id: 3, team: blue, kind: 'remote', ent: { alive: true, hp: 60 } },
      { id: 105, team: blue, kind: 'bot', ent: { alive: true, hp: 40 } },
      { id: 101, team: COOP.redTeam, kind: 'bot', ent: { alive: false, hp: 0 } },
    ] },
    _coopRaiseBots() {},
    _tdmRetiring: (id) => retiring.includes(id),
    _tdmRetire(id) { gone.push(id); g.roster.list = g.roster.list.filter((c) => c.id !== id); },
  };
  return g;
};

test('a wave clear retires the buddy whose place a returning friend has taken, and nobody else', () => {
  const g = fake([105]);
  CoopPart.prototype._coopClear.call(g);
  assert.deepEqual(g.gone, [105]);
  assert.deepEqual(g.roster.list.map((c) => c.id), [1, 3, 101]);
});

test('a lone player keeps the buddy at a wave clear, healed', () => {
  const g = fake([]);
  CoopPart.prototype._coopClear.call(g);
  assert.deepEqual(g.gone, []);
  assert.ok(g.roster.list.find((c) => c.id === 105).ent.hp > 40);
});
