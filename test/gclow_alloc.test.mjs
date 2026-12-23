// Per-frame allocation cuts: HUD writes skip an unchanged value, and a state encode can reuse its object
// without the game's own state message aliasing the one the test keeps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { putText, putHtml } from '../src/hud.js';
import { fillState, fillBotStates } from '../src/net_states.js';
import { percentile, FrameClock } from '../src/net_interp.js';
import { Roster } from '../src/combatants.js';

function el() { return { textContent: '', innerHTML: '' }; }
const stateMsg = (g) => fillState(g, {});
const botStates = (g) => fillBotStates(g, []);

test('putText and putHtml write only when the value changes', () => {
  const t = el(), h = el();
  assert.equal(putText(t, '12'), true);
  assert.equal(t.textContent, '12');
  t.textContent = 'touched';
  assert.equal(putText(t, '12'), false);
  assert.equal(t.textContent, 'touched');
  assert.equal(putText(t, '13'), true);
  assert.equal(t.textContent, '13');
  assert.equal(putHtml(h, '<b>1</b>'), true);
  h.innerHTML = 'touched';
  assert.equal(putHtml(h, '<b>1</b>'), false);
  assert.equal(h.innerHTML, 'touched');
  assert.equal(putText(null, 'x'), false);
});

function game(o = {}) {
  const R = new Roster();
  R.reset(1);
  return {
    mode: o.mode || 'tdm', round: 4, time: 50, roster: R,
    player: {
      body: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, onGround: true },
      yaw: 0, pitch: 0, hp: o.hp ?? 100, alive: true, life: 3,
      crouching: false, sliding: false, protectedUntil: 0,
    },
    arsenal: { current: 'ar', spin: { spin: 0 }, flameT: 0, arcT: 0, ads: 0 },
    gadgets: { lock: { locking: false, locked: false } },
    netSync: { pingField: () => undefined },
  };
}

test('stateMsg returns a fresh object, and fillState reuses the one it is given', () => {
  const g = game();
  const a = stateMsg(g), b = stateMsg(g);
  assert.notEqual(a, b);
  a.x = 12345;
  assert.notEqual(b.x, 12345);
  const buf = {};
  buf.stale = 1;
  assert.equal(fillState(g, buf), buf);
  assert.ok(!('stale' in buf));
  assert.deepEqual(buf, stateMsg(g));
  g.player.hp = 50;
  fillState(g, buf);
  assert.equal(buf.hp, 50);
  g.player.hp = 100;
  fillState(g, buf);
  assert.ok(!('hp' in buf), 'a field back at its default is removed from the reused object');
});

test('fillBotStates reuses records and matches botStates', () => {
  const g = game();
  g.roster.add({
    id: 100, kind: 'bot', owner: 1, team: 0,
    ent: {
      body: { x: 1, y: 0, z: 2, vx: 0, vy: 0, vz: 0, onGround: true },
      yaw: 0, pitch: 0, hp: 100, alive: true, life: 1, current: 'ar',
      spin: { spin: 0 }, flameT: 0, arcT: 0, lock: null, gun: { tracking: false, settleT: 0 },
      crouching: false, sliding: false, protectedUntil: 0,
    },
  });
  const buf = [], spare = [];
  const first = fillBotStates(g, buf, spare);
  const rec = first[0];
  fillBotStates(g, buf, spare);
  assert.equal(buf[0], rec);
  assert.deepEqual(buf, botStates(g));
  const fresh = botStates(g);
  buf[0].x = 999;
  assert.equal(fresh[0].x, 1);
});

test('percentile does not reorder its input', () => {
  const a = [3, 1, 2];
  assert.equal(percentile(a, 0), 1);
  assert.deepEqual(a, [3, 1, 2]);
  const clock = new FrameClock();
  clock.tick(0); clock.tick(20); clock.tick(36);
  assert.ok(clock.dt >= 16 && clock.dt <= 20);
});
