// Item 5a: physical blast impulse on living players/bots, cones, casings, debris, smoke, and camera shake.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { blast } from '../src/blast.js';
import { BLAST } from '../src/config_combat.js';
import { EFFECTS } from '../src/config.js';
import { Physics } from '../src/physics.js';
import { Roster } from '../src/combatants.js';
import { LooseCones } from '../src/loose_cones.js';
import { ContactWorld, resetContact } from '../src/loose_contact.js';
import { Casings } from '../src/fx_casings.js';
import { Particles } from '../src/fx_particles.js';
import { TILE } from '../src/fx_atlas.js';
import { FX } from '../src/fx.js';

const box = (minX, maxX, minY, maxY, minZ, maxZ, surface = 'concrete') => ({ minX, maxX, minY, maxY, minZ, maxZ, surface });
const FLOOR = box(-30, 30, -1, 0, -30, 30);

function makeActor(x, z = 0, y = 0) {
  return {
    alive: true, hp: 100, shake: 0, yaw: 0, hurtSlow: 0, concussion: 0, passStress: 0,
    body: { x, y, z, vx: 0, vy: 0, vz: 0, r: 0.34, h: 1.8, onGround: true },
    chest(out) { return out.set(this.body.x, this.body.y + 1.2, this.body.z); },
  };
}

function makeGame(boxes, actors, ownerId = 1, myId = 1) {
  const roster = new Roster();
  roster.reset(myId);
  for (const a of actors) roster.add(a);
  const me = roster.get(myId)?.ent || actors[0].ent;
  const physics = new Physics(boxes);
  const contacts = new ContactWorld(boxes);
  const particles = new Particles(null, 64, null);
  const fx = {
    physics, contacts, particles, water: null, debris: [],
    explosion() {}, blastFloor: () => null, sourceWind: () => 1,
    flash() {}, spawn() {}, addDebris() {}, scorchFloor() {}, decal() {}, sparks() {},
    S: { glow: 0, smoke: 1 }, D: { scorch: 0 },
    blastDebris(pos, r, sc) { FX.prototype.blastDebris.call(this, pos, r, sc); },
  };
  return {
    state: 'live', time: 5, roster, player: me, physics, fx,
    map: { bounds: { minX: -25, maxX: 25, minZ: -25, maxZ: 25 } },
    get myId() { return roster.localId; },
    audio: { explosion() {}, special() {} },
    distTo: (x, z) => Math.hypot(x - me.body.x, z - me.body.z),
    panTo: () => 0,
    hit() {},
  };
}

test('5a: blast knocks owned living player and bot radially, scaled by distance, LOS and blast size, with no vertical launch', () => {
  const me = makeActor(-2.5, 0);
  const nearBot = makeActor(2, 0);
  const farBot = makeActor(4, 0);
  const remoteBot = makeActor(2, 1); // owned by peer 2, must NOT be pushed locally
  const game = makeGame([FLOOR], [
    { id: 1, team: 0, kind: 'local', owner: 1, ent: me },
    { id: 100, team: 1, kind: 'bot', owner: 1, ent: nearBot },
    { id: 101, team: 1, kind: 'bot', owner: 1, ent: farBot },
    { id: 2, team: 1, kind: 'remote', owner: 2, ent: remoteBot },
  ]);
  blast(game, new THREE.Vector3(0, 0.2, 0), { radius: 6, dmg: 100, owner: 1, weapon: 'gl', selfMul: 0.5, big: false });
  assert.ok(nearBot.body.vx > 1.0, `nearBot pushed +x: ${nearBot.body.vx}`);
  assert.ok(farBot.body.vx > 0 && farBot.body.vx < nearBot.body.vx, `farBot (${farBot.body.vx}) < nearBot (${nearBot.body.vx})`);
  assert.equal(nearBot.body.vy, 0, 'no vertical launch');
  assert.ok(me.body.vx < -0.5, `local player staggered -x: ${me.body.vx}`);
  assert.equal(me.body.vy, 0, 'no vertical launch for player');
  assert.equal(remoteBot.body.vx, 0, 'remote puppet is owned by peer, not pushed here');
  assert.ok(Math.hypot(nearBot.body.vx, nearBot.body.vz) <= BLAST.actorMaxTotalSpeed);

  // Big rocket pushes harder than small blast at same distance
  const botSmall = makeActor(2, 0);
  const botBig = makeActor(2, 0);
  const g1 = makeGame([FLOOR], [{ id: 1, team: 0, kind: 'local', owner: 1, ent: makeActor(-20, 0) }, { id: 100, team: 1, kind: 'bot', owner: 1, ent: botSmall }]);
  const g2 = makeGame([FLOOR], [{ id: 1, team: 0, kind: 'local', owner: 1, ent: makeActor(-20, 0) }, { id: 100, team: 1, kind: 'bot', owner: 1, ent: botBig }]);
  blast(g1, new THREE.Vector3(0, 0.2, 0), { radius: 5, dmg: 105, owner: 1, weapon: 'gl', selfMul: 0.5, big: false });
  blast(g2, new THREE.Vector3(0, 0.2, 0), { radius: 5, dmg: 125, owner: 1, weapon: 'bazooka', selfMul: 0.5, big: true });
  assert.ok(botBig.body.vx > botSmall.body.vx, `big (${botBig.body.vx}) > small (${botSmall.body.vx})`);
});

test('5a: solid wall blocks actor knockback, and ledge/map-edge clamps knock so nobody is thrown off', () => {
  const wall = box(0.8, 1.4, 0, 3, -5, 5);
  const sheltered = makeActor(2.2, 0);
  const gWall = makeGame([FLOOR, wall], [
    { id: 1, team: 0, kind: 'local', owner: 1, ent: makeActor(-20, 0) },
    { id: 100, team: 1, kind: 'bot', owner: 1, ent: sheltered },
  ]);
  blast(gWall, new THREE.Vector3(0, 0.5, 0), { radius: 6, dmg: 125, owner: 1, weapon: 'bazooka', selfMul: 0.5, big: true });
  assert.equal(sheltered.body.vx, 0, 'wall blocks knockback');

  // Ledge check: floor ends at x = 2.4; actor stands at x = 2.0 -> knock in +x must be heavily clamped
  const narrowDeck = box(-10, 2.4, -1, 0, -10, 10);
  const edgeActor = makeActor(2.0, 0);
  const openActor = makeActor(2.0, 0);
  const gEdge = makeGame([narrowDeck], [{ id: 1, team: 0, kind: 'local', owner: 1, ent: makeActor(-9, 0) }, { id: 100, team: 1, kind: 'bot', owner: 1, ent: edgeActor }]);
  const gOpen = makeGame([FLOOR], [{ id: 1, team: 0, kind: 'local', owner: 1, ent: makeActor(-9, 0) }, { id: 100, team: 1, kind: 'bot', owner: 1, ent: openActor }]);
  blast(gEdge, new THREE.Vector3(0, 0.2, 0), { radius: 6, dmg: 125, owner: 1, weapon: 'bazooka', selfMul: 0.5, big: true });
  blast(gOpen, new THREE.Vector3(0, 0.2, 0), { radius: 6, dmg: 125, owner: 1, weapon: 'bazooka', selfMul: 0.5, big: true });
  assert.ok(edgeActor.body.vx < openActor.body.vx * 0.5, `ledge actor (${edgeActor.body.vx}) clamped vs open (${openActor.body.vx})`);
});

test('5a: frag also shakes local camera, attenuated behind solid cover', () => {
  const meOpen = makeActor(4, 0);
  const meCover = makeActor(4, 0);
  const gOpen = makeGame([FLOOR], [{ id: 1, team: 0, kind: 'local', owner: 1, ent: meOpen }]);
  const gCover = makeGame([FLOOR, box(1.5, 2.5, 0, 3, -5, 5)], [{ id: 1, team: 0, kind: 'local', owner: 1, ent: meCover }]);
  blast(gOpen, new THREE.Vector3(0, 0.2, 0), { radius: 7.5, dmg: 115, owner: 2, weapon: 'grenade', selfMul: 0.6, frag: true, big: false });
  blast(gCover, new THREE.Vector3(0, 0.2, 0), { radius: 7.5, dmg: 115, owner: 2, weapon: 'grenade', selfMul: 0.6, frag: true, big: false });
  assert.ok(meOpen.shake > 0.5 && meOpen.shake <= EFFECTS.shakeMax, `frag camera shake open: ${meOpen.shake}`);
  assert.ok(meCover.shake > 0 && meCover.shake < meOpen.shake * 0.6, `cover attenuates shake: ${meCover.shake} vs ${meOpen.shake}`);
});

test('5a: blast throws resting shell casings, debris, loose cones, and pushes nearby smoke outward', () => {
  const phys = new Physics([FLOOR]);
  // 1. Casings
  const group = new THREE.Group();
  const casings = new Casings(group, { contacts: new ContactWorld([FLOOR]), emitCasing() {} });
  const k = casings.eject('rifle', new THREE.Vector3(1.5, 0.01, 0), new THREE.Vector3(0, 0, 0));
  k.still = true; k.vx = k.vy = k.vz = 0;
  casings.blast(new THREE.Vector3(0, 0.2, 0), 5, 1, phys);
  assert.equal(k.still, false, 'resting casing woken');
  assert.ok(k.vx > 1 && k.vy > 0.5, `casing thrown: vx=${k.vx}, vy=${k.vy}`);

  // 2. Resting debris
  const deb = { p: new THREE.Vector3(1.5, 0.1, 0), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), s: new THREE.Vector3(0.1, 0.05, 0.1), still: true, settledPose: false, life: 2 };
  resetContact(deb);
  const fxStub = { physics: phys, debris: [deb] };
  FX.prototype.blastDebris.call(fxStub, new THREE.Vector3(0, 0.2, 0), 5, 1);
  assert.equal(deb.still, false, 'resting debris woken');
  assert.ok(deb.v.x > 1 && deb.v.y > 0.5, `debris thrown: vx=${deb.v.x}, vy=${deb.v.y}`);

  // 3. Smoke particles pushed outward (ripples untouched)
  const parts = new Particles(null, 32, null);
  const smoke = parts.spawn({ pos: new THREE.Vector3(2, 1, 0), vel: new THREE.Vector3(0, 0.2, 0), life: 3, size0: 1, color: { r: 0.5, g: 0.5, b: 0.5 }, tile: TILE.smoke });
  const ripple = parts.spawn({ pos: new THREE.Vector3(2, 0.02, 0), vel: new THREE.Vector3(0, 0, 0), life: 1, size0: 0.2, color: { r: 1, g: 1, b: 1 }, tile: TILE.ripple });
  parts.blast(new THREE.Vector3(0, 0.5, 0), 5, 1, phys);
  assert.ok(smoke.vx > 0.5, `smoke pushed outward: vx=${smoke.vx}`);
  assert.equal(ripple.vx, 0, 'water ripple not blown sideways');

  // 4. Loose cones scale with blast radius
  const cones = new LooseCones([[5.0, 0]]); // beyond old fixed 4 m blastRadius, inside 7.5 m frag
  cones.blast(new THREE.Vector3(0, 0.2, 0), phys, 7.5, 1);
  assert.equal(cones.bodies[0].active, true, 'cone at 5 m pushed by 7.5 m blast');
  assert.ok(cones.bodies[0].v.x > 0);
});
