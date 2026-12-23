// A flag carrier and the spy drone: no launch, an airborne drone is grounded with a HUD reason,
// a carrier's drone pose and drone hits are refused on every page, a remote whose drone is up cannot take a flag.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { carrierFrame, droneBarred } from '../src/ctf_carrier.js';
import { ctfInputs } from '../src/ctf_host.js';
import { readState } from '../src/specials_play_net.js';
import { CTF_TEXT } from '../src/ctf_text.js';
import { DRONE_BOMB_ID } from '../src/config_dronebomb.js';

const roster = (list) => ({ list, get: (id) => list.find((c) => c.id === id) || null });

test('droneBarred: drone rounds, dives and the drone grenade from a carrier are refused, nothing else', () => {
  const R = roster([{ id: 1, ent: { ctfCarrier: true } }, { id: 2, ent: { ctfCarrier: false } }]);
  assert.equal(droneBarred(R, { w: 'drone', s: 1 }), true);
  assert.equal(droneBarred(R, { w: DRONE_BOMB_ID, s: 1 }), true);
  assert.equal(droneBarred(R, { w: 'carbine', s: 1 }), false, 'a carrier still shoots its gun');
  assert.equal(droneBarred(R, { w: 'drone', s: 2 }), false);
  assert.equal(droneBarred(R, { w: DRONE_BOMB_ID, s: 9 }), false, 'unknown shooter: left to the other checks');
  assert.equal(droneBarred(R, null), false);
});

test('ctfInputs: a remote whose drone is up on this page cannot take a flag', () => {
  const ent = (x) => ({ alive: true, remote: true, body: { x, y: 0, z: 0 } });
  const list = [{ id: 5, team: 0, seen: true, ent: ent(1) }, { id: 6, team: 1, seen: true, ent: ent(2) }];
  const game = { time: 10, roster: roster(list), specials: { remoteFlying: (id) => id === 6 } };
  const out = ctfInputs(game, []);
  assert.deepEqual(out.map((p) => [p.id, p.can]), [[5, true], [6, false]]);
  const noSpecials = ctfInputs({ ...game, specials: null }, []);
  assert.equal(noSpecials[1].can, true);
});

test('carrierFrame: a drone grounded by the flag gets one toast with the reason', () => {
  const toasts = [], slot = { flagRecall: true };
  const player = { ctfCarrier: true };
  const game = {
    player, hud: { toast: (s) => toasts.push(s) },
    arsenal: { current: 'carbine', pending: null, slots: ['carbine'], select() {} },
    specials: { slots: new Map([[7, slot]]), _id: () => 7, claims: (id) => id === 'drone' },
  };
  carrierFrame(game);
  carrierFrame(game);
  assert.deepEqual(toasts, [CTF_TEXT.en.ctfDroneHome]);
  assert.equal(slot.flagRecall, false);
});

test('carrierFrame: a carrier on the drone is put back on a gun with the gadget toast', () => {
  const toasts = [], picked = [];
  const game = {
    player: { ctfCarrier: true }, hud: { toast: (s) => toasts.push(s) },
    arsenal: { current: 'drone', pending: null, slots: ['carbine', 'drone'], select: (id) => picked.push(id) },
    specials: { slots: new Map(), _id: () => 1, claims: (id) => id === 'drone' },
  };
  assert.equal(carrierFrame(game), true);
  assert.deepEqual(picked, ['carbine']);
  assert.deepEqual(toasts, [CTF_TEXT.en.ctfNoSpecial]);
});

test("readState: a carrier's drone pose is dropped, so it is neither drawn nor credited", () => {
  const sp = { remote: new Map(), g: { time: 1, roster: roster([]), map: null }, _pop() {}, _keepPose() {}, _point: () => ({}), _v: new THREE.Vector3(), _floor: () => 0 };
  const d = { x: 0, y: 0, z: 0, sd: { pos: { x: 0, y: 3, z: 0 }, marks: [], phase: 'flying' } };
  readState(sp, { id: 4, ctfCarrier: true }, d);
  assert.equal(sp.remote.get(4).sd, null);
});

test('carrierFrame: every new try at a gadget is told once', () => {
  const toasts = [], a = { current: 'drone', pending: null, slots: ['carbine'], select(id) { a.pending = id; } };
  const game = { player: { ctfCarrier: true }, hud: { toast: (s) => toasts.push(s) }, arsenal: a,
    specials: { slots: new Map(), _id: () => 1, claims: (id) => id === 'drone' } };
  carrierFrame(game); carrierFrame(game);
  a.current = 'carbine'; a.pending = null; carrierFrame(game); // back on the gun
  a.current = 'drone'; carrierFrame(game); // tries again
  assert.equal(toasts.length, 2);
});
