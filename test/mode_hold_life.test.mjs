// Hold bot respawns wait for the wave. The local player and every non-Hold death keep the team timer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HoldPart } from '../src/mode_hold.js';
import { HOLD } from '../src/config_hold.js';
import { TEAM } from '../src/config_team.js';
import { holdWaveAt } from '../src/hold_wave.js';

function stub(mode, kind) {
  const c = { id: kind === 'local' ? 1 : 100, kind, team: 0, ent: { alive: false, life: 3 }, name: 'ACE' };
  const sent = [], later = [];
  const g = Object.create(HoldPart.prototype);
  Object.assign(g, {
    mode, state: 'live', mp: { role: 'host' }, time: 10,
    tdm: { id: 7, names: new Map(), dead: null, stats: { shots: 0, hits: 0, heads: 0, dealt: 0 } },
    net: { send(m) { sent.push(m); } },
    roster: { get: (id) => (id === c.id ? c : null), local: kind === 'local' ? c : null, list: [c] },
    later: (t, fn) => { later.push({ t, fn }); },
    arsenal: { root: { visible: true }, shots: 0, hits: 0, heads: 0, dealt: 0, setLoadout() {}, reset() {} },
    hud: { setScope() {} },
    hudTeam: { respawn() {} },
    spectate: { begin() {}, end() {}, update() {}, target: 0, active: false },
    settings: { primary: 'ar' },
  });
  g._statReport = () => {};
  g._tdmKillEvent = (k) => { g.kill = k; };
  g._tdmDied = (k, late) => { g.died = { k, late }; };
  g._tdmBotRespawn = () => { g.respawned = true; };
  return { g, c, sent, later };
}

test('a Hold bot waits for the next wave boundary, at least the team minimum away', () => {
  const { g, c, sent, later } = stub('hold', 'bot');
  g.onOwnedDeath(c, { by: 9, weapon: 'ar', head: true });
  assert.equal(HOLD.wave, 8);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].t, 'kill');
  assert.equal(sent[0].v, 100);
  assert.equal(sent[0].head, true);
  assert.equal(later.length, 1);
  const delay = holdWaveAt(g.time, HOLD.wave, TEAM.respawn) - g.time;
  assert.equal(later[0].t, delay);
  assert.ok(later[0].t >= TEAM.respawn);
  later[0].fn();
  assert.equal(g.respawned, true);
});

test('the local Hold player keeps the individual timer, and a team deathmatch bot does not use the wave', () => {
  const local = stub('hold', 'local');
  local.g.onOwnedDeath(local.c, { by: 9, weapon: 'ar' });
  assert.equal(local.later.length, 0);
  assert.equal(local.g.died.late, false);
  assert.equal(local.sent[0].t, 'kill');

  const tdm = stub('tdm', 'bot');
  tdm.g.onOwnedDeath(tdm.c, { by: 1, weapon: 'gun' });
  assert.equal(tdm.later.length, 1);
  assert.equal(tdm.later[0].t, TEAM.respawn);
});
