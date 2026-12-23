// Blast ownership (src/blast.js) on the combatant roster: who takes damage from whose explosive.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { blast } from '../src/blast.js';
import { Roster } from '../src/combatants.js';

// a combatant standing with its chest at (x, 1.2, 0)
const body = (x) => ({
  alive: true, body: { x, y: 0, z: 0 }, shake: 0,
  chest(out) { return out.set(this.body.x, 1.2, this.body.z); },
});

function arena(teamsOn) {
  const hits = [];
  const roster = new Roster();
  roster.reset(1);
  const me = body(0), mate = body(1), foe = body(-1), ai = Object.assign(body(2), { diff: { dmgMul: 0.5 } });
  roster.add({ id: 1, team: teamsOn ? 0 : -1, kind: 'local', owner: 1, ent: me });
  roster.add({ id: 2, team: teamsOn ? 0 : -1, kind: 'remote', owner: 2, ent: mate });
  roster.add({ id: 3, team: teamsOn ? 1 : -1, kind: 'remote', owner: 3, ent: foe });
  roster.add({ id: 100, team: teamsOn ? 1 : -1, kind: 'bot', owner: 1, ent: ai });
  const game = {
    state: 'live', roster, player: me,
    get myId() { return roster.localId; },
    fx: { explosion() {} },
    audio: { explosion() {}, special() {} },
    physics: { los: () => true },
    distTo: (x, z) => Math.hypot(x - me.body.x, z - me.body.z),
    panTo: () => 0,
    hit(v, dmg, zone, point, w, s) { hits.push({ v, dmg, s, w }); },
  };
  return { game, hits };
}

const AT = new THREE.Vector3(0, 0.95, 0); // blast centre: oy = 1.2, level with every chest
const O = (owner, extra) => Object.assign({ radius: 10, dmg: 100, owner, weapon: 'grenade', selfMul: 0.5, big: false }, extra);
const byVictim = (hits) => Object.fromEntries(hits.map((h) => [h.v, h.dmg]));

test('own blast, teams with friendly fire off: enemies hit, the teammate is not, self takes selfMul', () => {
  const { game, hits } = arena(true);
  blast(game, AT, O(1));
  const d = byVictim(hits);
  assert.deepEqual(Object.keys(d).map(Number).sort((a, b) => a - b), [1, 3, 100]);
  assert.ok(Math.abs(d[1] - 100 * 1 * 0.5) < 1e-9, `self ${d[1]}`);
  assert.ok(Math.abs(d[3] - 100 * 0.9) < 1e-9, `enemy at 1 m ${d[3]}`);
  assert.ok(Math.abs(d[100] - 100 * 0.8) < 1e-9, `bot at 2 m ${d[100]}`);
  assert.equal(hits[0].v, 1, 'the local player first (a self-kill ends the round before the others are hit)');
  assert.ok(hits.every((h) => h.s === 1 && h.w === 'grenade'));
});

test('friendly fire on: the teammate is hit too', () => {
  const { game, hits } = arena(true);
  game.roster.ff = true;
  blast(game, AT, O(1));
  assert.ok(Math.abs(byVictim(hits)[2] - 90) < 1e-9);
});

test('duel (no teams): the AI\'s blast hurts the player scaled by its difficulty, never the AI itself', () => {
  const { game, hits } = arena(false);
  blast(game, AT, O(100));
  const d = byVictim(hits);
  assert.equal(d[100], undefined, 'no self-damage for the AI');
  assert.ok(Math.abs(d[1] - 100 * 1 * 0.5) < 1e-9, `player ${d[1]}`);
  assert.ok(hits.every((h) => h.s === 100));
});

test('another player\'s blast is visual only here; nothing outside the radius or behind state', () => {
  let { game, hits } = arena(true);
  blast(game, AT, O(3));
  assert.equal(hits.length, 0, 'their client decides the damage');
  ({ game, hits } = arena(true));
  blast(game, AT, O(1, { radius: 1.5 }));
  assert.deepEqual(Object.keys(byVictim(hits)).map(Number).sort((a, b) => a - b), [1, 3]);
  ({ game, hits } = arena(true));
  game.state = 'roundEnd';
  blast(game, AT, O(1));
  assert.equal(hits.length, 0);
});

test('the dead are skipped and solid cover blocks by default (legacyCover restores 0.15 leak)', () => {
  const { game, hits } = arena(true);
  game.roster.get(3).ent.alive = false;
  game.physics.los = () => false;
  blast(game, AT, O(1));
  const d = byVictim(hits);
  assert.equal(d[3], undefined);
  assert.equal(d[100], undefined, 'solid cover blocks blast by default');
  blast(game, AT, O(1, { legacyCover: true }));
  const dLeg = byVictim(hits);
  assert.ok(Math.abs(dLeg[100] - 100 * 0.8 * 0.15) < 1e-9, `legacy cover ${dLeg[100]}`);
});
