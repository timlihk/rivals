import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';

import {Roster} from '../src/combatants.js';
import {DRONE, GRAPPLE} from '../src/config_specials.js';
import {createSpecialsDraw} from '../src/specials_draw.js';
import {allowedMark, cleanBeam, SKIP} from '../src/specials_logic.js';
import {Specials} from '../src/specials_play.js';

test('mark apply skips a teammate with friendly fire on, a dead enemy and a distant fresh mark', () => {
  const roster = new Roster();
  const origin = {x: 0, y: 2, z: 0};
  for (const [id, team] of [[1, 0], [2, 0], [3, 1]]) roster.add({id, team, ent: {alive: true, body: {...origin}}});
  roster.ff = true;
  const mark = {...origin, life: DRONE.markLife, id: 2};
  assert.equal(allowedMark(roster, 1, mark, origin), false);
  mark.id = 3;
  assert.equal(allowedMark(roster, 1, mark, origin), true);
  assert.equal(allowedMark(roster, 1, {...mark, x: 100}, origin), false);
  roster.get(3).ent.body.x = 60;
  assert.equal(allowedMark(roster, 1, mark, origin), false);
  roster.get(3).ent.body.x = 0;
  roster.get(3).ent.alive = false;
  assert.equal(allowedMark(roster, 1, mark, origin), false);
});

test('only finite, bounded three-coordinate tips can reach the renderer', () => {
  for (const invalid of [null, [0, 0], [0, Infinity, 0], [0, NaN, 0], [0, 0, 1001], {x: 0, y: 0, z: 0}])
    assert.equal(cleanBeam(invalid), SKIP);
  assert.deepEqual(cleanBeam([0, -2, 3]), [0, -2, 3]);
});

test('tablet draws all three effects, bows a slack rope and straightens it under load', () => {
  const scene = new T.Scene(), draw = createSpecialsDraw(scene);
  const rope = {on: true, taut: false, len: 10, a: {x: 0, y: 1, z: 0}, b: {x: 0, y: 1, z: -10}};
  const view = {
    ropes: [rope],
    beams: [{...rope, phase: 1}],
    drones: [{on: true, team: 1, x: 1, y: 2, z: 0, yaw: 0, pitch: 0, roll: 0}]
  };
  const stats = draw.sync(view, 1 / 60, true);
  assert.deepEqual(stats, {ropes: 1, beams: 1, drones: 1, segments: 12});
  const positions = scene.children[0].geometry.attributes.position;
  assert.ok(positions.getY(12) < .6);
  rope.taut = true;
  draw.sync(view, 1 / 60, true);
  assert.ok(Math.abs(positions.getY(12) - 1) < .03);
  for (const items of Object.values(view)) items[0].on = false;
  draw.sync(view, 1 / 60, true);
  assert.ok(scene.children.every(mesh => !mesh.visible));
});

test('a distant enemy hook crosses multiple flight frames and damages once on arrival', () => {
  const roster = new Roster(), player = {
    life: 1,
    alive: true,
    body: {x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0},
    eyePos: v => v.set(0, 1, 0),
    aimDir: v => v.set(0, 0, -1)
  };
  const victim = {
    id: 2,
    life: 1,
    alive: true,
    body: {x: 0, y: 0, z: -11, h: 2},
    raycast: () => ({t: 11, point: new T.Vector3(0, 1, -11)})
  };
  roster.add({id: 1, team: 0, ent: player});
  roster.add({id: 2, team: 1, ent: victim});
  const hits = [], game = {
    roster,
    myId: 1,
    player,
    state: 'live',
    physics: {raycast: () => false},
    arsenal: {current: 'grapple', muzzleWorld: v => v.set(.25, .9, -.6)},
    hit: (...args) => hits.push(args)
  };
  const specials = new Specials(game), input = {btnPressed: [true], hit: () => false};
  specials.pull(player, input, 1 / 60);
  assert.equal(specials.slot(player).grapple.phase, 'flying');
  assert.equal(specials.slot(player).grapple.rope.start.x, .25);
  input.btnPressed[0] = false;
  for (let i = 0; i < 13; i++) specials.pull(player, input, 1 / 60);
  assert.equal(hits.length, 1);
  assert.equal(hits[0][0], 2);
  assert.ok(victim.body.z > -11);
});

test('rotor voice gets quieter as a remote quad moves out of earshot', () => {
  const levels = [];
  const player = { body: { x: 0, y: 0, z: 0 }, eyeY: () => 1.6 };
  const game = { droneId: 'classic', player, myId: 1, panTo: () => .3, audio: { loop: () => ({ set: (gain) => levels.push(gain) }) } };
  const sp = new Specials(game);
  const drone = sp._drones[0];
  Object.assign(drone, { on: true, y: 1.6 });
  for (const distance of [5, 30, 50, DRONE.humRange + 5]) {
    drone.z = distance;
    sp._hum(player);
  }
  // heard past the old 45 m link range (DRONE.humRange), silent past its own audible range
  assert.ok(levels[0] > levels[1] && levels[1] > levels[2] && levels[2] > 0);
  assert.equal(levels[3], 0);
});

test('hitting the aircraft does not mark, yank or shrink the pilot', () => {
  const point = {x: 0, y: 1, z: -6};
  const player = {eyePos: v => v.set(0, 1, 0), aimDir: v => v.set(0, 0, -1)};
  const roster = {
    rayHit: () => ({c: {id: 2}, zone: 'drone', t: 6, point}),
    hostile: () => true
  };
  const sp = new Specials({
    myId: 1, player, roster, time: 1, physics: {raycast: () => false},
    arsenal: {muzzleWorld: v => v.set(0, 1, 0)}
  });
  assert.equal(sp._markTarget({x: 0, y: 1, z: 0}, 0, 0, 1), null);
  assert.equal(sp._hookHit(player), null);
  sp._beamFrom(player, 1, 0);
  assert.equal(sp._beam.size, 0);
  assert.deepEqual(sp.slot(player).beamTip.toArray(), [0, 1, -6]);
});

test('the retracting rope finishes at the current rendered muzzle after the player moves', () => {
  const muzzle = new T.Vector3(3, 2, -1), player = {life: 1};
  const game = {myId: 1, player, arsenal: {current: 'grapple', muzzleWorld: v => v.copy(muzzle)}};
  const sp = new Specials(game);
  sp._painted = true;
  sp._fpRope = 0;
  sp.draw = {refreshStrand() {}};
  const slot = sp.slot(player);
  slot.grapple = {...slot.grapple, phase: 'released', anchor: {x: 3, y: 2, z: -9}, t: GRAPPLE.retractTime / 2};
  sp.alignMuzzle();
  const rope = sp._ropes[0];
  assert.deepEqual(rope.a, {x: 3, y: 2, z: -1});
  assert.deepEqual(rope.b, {x: 3, y: 2, z: -5});
  assert.equal(rope.len, 4);
});
