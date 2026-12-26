// The sorties in the running game: the splash, the wreck record, the warnings, the buzz, the bots and the touch
// button. The rule, the reducer and the numbers: test/drone_sortie.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { DRONE } from '../src/config_specials.js';
import { DRONE_TUNES } from '../src/config_drone_sortie.js';
import { Specials } from '../src/specials_play.js';
import { bodyDist, diveMeets, droneEvents, splash } from '../src/specials_play_drone.js';
import { bearing, markedMe, pickAlert, rotorPitch, sortieGain, sortieHum, stepAlerts } from '../src/drone_alerts.js';
import { droneHitFeedback, readDown } from '../src/drone_down.js';
import { cleanDown } from '../src/specials_logic.js';
import { cleanMsg } from '../src/net_validate.js';
import { finisher, struck } from '../src/bot_drone.js';
import { nearbyHazard } from '../src/bot_escape.js';
import { createDrone } from '../src/special_drone.js';

const S = DRONE_TUNES.sortie;
const soldier = (x, z, over = {}) => ({ alive: true, hp: 100, life: 1, yaw: 0, eyeY: () => 1.6, body: { x, y: 0, z, h: 1.7, r: .3 }, ...over });

// me = 1 (blue), a bot 2 (red) of this page, a remote 3 (red), a remote mate 4 (blue)
function world(droneId = 'sortie', over = {}) {
  const log = { hits: [], tones: [], noise: [], sent: [], hud: [], kill: 0, tick: 0, debris: 0, sparks: 0 };
  const ents = { 1: soldier(0, 0), 2: soldier(0, -10), 3: soldier(20, 0, { remote: true, id: 3 }), 4: soldier(5, 5, { remote: true, id: 4 }) };
  ents[2].id = 2;
  const team = { 1: 0, 2: 1, 3: 1, 4: 0 };
  const list = [1, 2, 3, 4].map((id) => ({ id, team: team[id], kind: id === 1 ? 'local' : id === 2 ? 'bot' : 'remote', ent: ents[id] }));
  const g = {
    droneId, state: 'live', time: 10, myId: 1, player: ents[1], settings: {},
    roster: { list, get: (id) => list[id - 1], hostile: (a, b) => team[a] !== team[b], isMine: (id) => id < 3 },
    physics: { los: () => true, raycast: () => false }, arsenal: { current: 'drone' },
    hit: (...a) => log.hits.push(a), noise: (...a) => log.noise.push(a), distTo: (x, z) => Math.hypot(x, z), panTo: () => .4,
    audio: { tone: (o) => log.tones.push(o), noise() {}, kill: () => log.kill++, hit: () => log.tick++, loop: () => ({ set: (...a) => { log.hum = a; } }) },
    fx: { energyHit: () => log.sparks++, addDebris: () => log.debris++, explosion() {} },
    hud: { hitmarker: (k) => log.hud.push(k), num: (p, n) => log.hud.push(n) }, net: { send: (m) => log.sent.push(m) }, ...over,
  };
  return { g, sp: Object.assign(new Specials(g), { _floor: () => 0 }), log, ents };
}
const airborne = (sp, ent, at, phase = 'flying') => {
  const s = sp.slot(ent);
  s.drone = { ...s.drone, phase, present: true, pos: { ...at }, vel: { x: 0, y: 0, z: 0 } };
  return s;
};

test('dive: it goes off at a hostile body on its path, never at a mate, and classic never does', () => {
  const { sp } = world();
  const d = { phase: 'diving', pos: { x: 0, y: 1.2, z: -9 }, vel: { x: 0, y: 0, z: -18 } };
  assert.equal(diveMeets(sp, 1, d, 1 / 15, S.drone.diveProx), true);
  assert.equal(diveMeets(sp, 1, { ...d, phase: 'flying' }, 1 / 15, S.drone.diveProx), false);
  assert.equal(diveMeets(sp, 1, { ...d, pos: { x: 5, y: 1.2, z: 6 } }, 1 / 60, S.drone.diveProx), false, 'a mate stands there');
  assert.equal(diveMeets(sp, 1, d, 1 / 15, DRONE.diveProx), false);
});

test('splash: the grenade makes it strong, never a kill alone, and a wall stops it', () => {
  const { sp, g, log, ents } = world();
  splash(sp, 1, { x: 0.4, y: 1.2, z: -10, dmg: S.drone.diveDmg });
  assert.equal(log.hits.length, 1);
  assert.ok(log.hits[0][1] > 60 && log.hits[0][1] < 100, 'dealt ' + log.hits[0][1]);
  assert.ok(bodyDist(ents[2].body, { x: 0.4, y: 1.2, z: -10 }) < 0.41);
  g.physics.los = () => false;
  splash(sp, 1, { x: 0.4, y: 1.2, z: -10, dmg: S.drone.diveDmg });
  assert.equal(log.hits.length, 1);
});

test('shot down by the local player: sparks, bits, the kill marker and DRONE DOWN; the record rides on the state', () => {
  const { sp, g, log, ents } = world();
  const s = airborne(sp, ents[2], { x: 0, y: 6, z: -8 });
  sp.hurtDrone(2, 30, 'ar', 1);
  assert.equal(s.droneHitBy, 1);
  droneEvents(sp, [{ type: 'destroyed', reason: 'shot' }], 2);
  assert.deepEqual(s.down, [0, 6, -8, 1]);
  assert.ok(log.sparks === 1 && log.debris > 3 && log.kill === 1);
  assert.deepEqual(log.hud, ['kill']);
  assert.equal(stepAlerts(sp, g.player).key, 'dronesDown');
  const out = {};
  sp.netFields(ents[2], out);
  assert.deepEqual(out.sx, s.down);
  g.time += S.warn.downHold + 0.01;
  const later = {};
  sp.netFields(ents[2], later);
  assert.equal('sx' in later, false, 'only for a moment');
});

test('a remote drone shot down is shown once, near its last pose only, and credited to its shooter', () => {
  const { sp, log } = world();
  const rec = { sd: { pos: { x: 20, y: 5, z: 0 } } };
  readDown(sp, 3, rec, [20, 5, 0, 1]);
  readDown(sp, 3, rec, [20, 5, 0, 1]);
  assert.ok(log.sparks === 1 && log.kill === 1);
  readDown(sp, 3, { sd: { pos: { x: 90, y: 5, z: 0 } } }, [20, 5, 0, 1]);
  assert.equal(log.sparks, 1, 'too far from the drone');
  readDown(sp, 3, { sd: rec.sd }, [20, 5, 0, 4]);
  assert.ok(log.sparks === 2 && log.kill === 1, 'a mate shot it: seen, not credited');
});

test('the wire: sx is checked, a bad one is dropped and the state stays', () => {
  const st = (sx) => cleanMsg({ t: 'st', x: 0, y: 0, z: 0, yaw: 0, w: 'ar', l: 1, ts: 1, sx });
  assert.deepEqual(st([1, 2, 3, 4]).sx, [1, 2, 3, 4]);
  for (const bad of [[1, 2, 3], [1, 2, 3, 1.5], [1, 2, 3, -1], [1e9, 2, 3, 1], 'x', [1, 2, NaN, 1]]) {
    const m = st(bad);
    assert.ok(m && !Array.isArray(m.sx), JSON.stringify(bad));
    assert.ok(!Array.isArray(cleanDown(bad)));
  }
});

test('classic says nothing new: no record, no wreck, no marker, no warning, no launch noise', () => {
  const { sp, g, log, ents } = world('classic');
  const s = airborne(sp, ents[2], { x: 0, y: 6, z: -8 }, 'diving');
  s.droneHitBy = 1;
  droneEvents(sp, [{ type: 'deploy' }, { type: 'destroyed', reason: 'shot' }], 2);
  droneHitFeedback(g, null, 14);
  assert.equal(s.down, undefined);
  assert.deepEqual([log.sparks, log.kill, log.tick, log.noise.length, log.hud.length], [0, 0, 0, 0, 0]);
  assert.equal(stepAlerts(sp, g.player), null);
});

test('warnings: the most urgent line wins; Realistic keeps only the pilot\'s own instruments', () => {
  const at = { dist: 12, x: 1, z: 1 };
  const f = { markers: true, piloting: false, low: 0, left: 20, note: null, dive: null, near: null, body: false, marked: false };
  assert.equal(pickAlert(f), null);
  assert.equal(pickAlert({ ...f, near: at, marked: true }).key, 'dronesMarked');
  assert.equal(pickAlert({ ...f, near: at, dive: at, marked: true }).key, 'dronesDive');
  assert.deepEqual(pickAlert({ ...f, near: at }), { key: 'dronesNear', tone: 'amber', n: 12, at });
  assert.equal(pickAlert({ ...f, near: at, markers: false }), null);
  const p = { ...f, piloting: true, markers: false };
  assert.equal(pickAlert({ ...p, body: true, low: 2 }).key, 'dronesBodyHit');
  assert.equal(pickAlert({ ...p, low: 2, left: 3.2 }).n, 4);
  assert.equal(pickAlert({ ...p, low: 1 }).key, 'dronesLow');
  // the two lines that say RECALL carry the key to press; on touch there is none to name
  assert.equal(pickAlert({ ...p, low: 2, recallKey: 'RIGHT-CLICK' }).hint, 'RIGHT-CLICK');
  assert.equal(pickAlert({ ...p, body: true, recallKey: 'X' }).hint, 'X');
  assert.equal(pickAlert({ ...p, low: 2 }).hint, '');
  assert.equal(pickAlert({ ...p, low: 1, recallKey: 'X' }).hint, undefined);
  assert.equal(pickAlert({ ...p, markers: true, near: at }).at, null, 'no arrow while looking through the drone');
});

test('warnings in play: the body hit while piloting, marked by a drone, battery beeps once each', () => {
  const { sp, g, log, ents } = world();
  const s = airborne(sp, ents[1], { x: 3, y: 5, z: 3 });
  s.drone = { ...s.drone, battery: 10.5 };
  stepAlerts(sp, ents[1]);
  ents[1].hp = 70; s.drone = { ...s.drone, battery: 9.9 };
  assert.equal(stepAlerts(sp, ents[1]).key, 'dronesBodyHit');
  stepAlerts(sp, ents[1]);
  assert.equal(log.tones.length, 1);
  sp.remote.set(3, { sd: { marks: [{ id: 1, life: DRONE.markLife - 1 }] } });
  assert.equal(markedMe(sp, S.warn), true);
  sp.remote.set(3, { sd: { marks: [{ id: 1, life: DRONE.markLife - 4 }] } });
  assert.equal(markedMe(sp, S.warn), false, 'an old mark no longer warns');
  g.state = 'over';
  assert.equal(stepAlerts(sp, ents[1]), null);
});

test('bearing: 0 ahead, a quarter turn to the right', () => {
  const p = soldier(0, 0);
  assert.ok(Math.abs(bearing(p, { x: 0, z: -5 })) < 1e-9);
  assert.ok(Math.abs(bearing(p, { x: 5, z: 0 }) - Math.PI / 2) < 1e-9);
});

test('buzz: louder and further than classic, softer for a mate and behind a wall, higher in a dive', () => {
  assert.ok(sortieGain(0, S.sound) > .5 && sortieGain(75, S.sound) > 0 && sortieGain(90, S.sound) === 0);
  assert.ok(rotorPitch(0, true, 0, S.sound, 18) > rotorPitch(18, false, 0, S.sound, 18));
  const { sp, g, log } = world();
  const loud = (id, los = true, phase = 'flying') => {
    g.time += 1; g.physics.los = () => los;
    Object.assign(sp._drones[0], { on: true, id, x: 0, y: 1.6, z: -15, phase, vel: { x: 0, y: 0, z: 0 } });
    sortieHum(sp, g.player, S);
    return { gain: log.hum[0] * log.hum[2], pitch: log.hum[0], pan: log.hum[1] };
  };
  const foe = loud(3);
  assert.ok(foe.gain > loud(4).gain * 2 && foe.gain > loud(3, false).gain * 1.5);
  assert.ok(loud(3, true, 'diving').pitch > foe.pitch);
  assert.equal(foe.pan, .4);
});

test('bots: finish with the dive by what it can do, go home after the strike, and run from a dive', () => {
  const g = { roster: { get: () => ({ ent: { hp: 50 } }) } };
  assert.equal(finisher(g, 1, { bomb: { left: 1 }, gun: { ammo: 0 } }), true);
  assert.equal(finisher(g, 1, { bomb: { left: 0 }, gun: { ammo: 0 } }), false, 'an empty belt is no reason to crash it');
  assert.equal(struck({ gun: { ammo: 0 }, lookId: 3 }, 1, S.bot), true);
  assert.equal(struck({ gun: { ammo: 6 }, lookId: 3 }, 1, S.bot), false);
  assert.equal(struck({ gun: { ammo: 6 }, lookId: 0 }, -Infinity, S.bot), false, 'nothing dropped yet');
  const w = world();
  airborne(w.sp, w.ents[1], { x: 0, y: 4, z: -8 }, 'diving');
  assert.ok(w.sp.divingNear(2, w.ents[2].body, S.bot.diveDodge));
  assert.equal(w.sp.divingNear(4, w.ents[4].body, S.bot.diveDodge), null, 'a mate\'s drone is no danger');
  const map = { bounds: { minX: -50, maxX: 50, minZ: -50, maxZ: 50 } };
  Object.assign(w.g, { map, specials: w.sp, physics: { ...w.g.physics, boxFree: (x, y) => y > -0.1 } });
  const bot = { id: 2, game: w.g, body: w.ents[2].body, brain: {}, senses: { focus: {}, visible: false } };
  assert.equal(nearbyHazard(bot), true);
  assert.ok(bot.escapeZ < bot.body.z, 'away from the drone');
});

test('bots: a new flight and a death at the controls use the match\'s drone', () => {
  const { sp, ents } = world();
  assert.equal(sp.slot(ents[2]).drone.battery, S.drone.batteryMax);
  assert.equal(sp.stock.left(2), S.drone.perMatch);
  const c = world('classic');
  assert.equal(c.sp.stock.left(2), DRONE.perMatch);
  assert.equal(c.sp.slot(c.ents[2]).drone.battery, createDrone().battery);
});

test('pilot camera: bank and speed zoom follow the Camera movement setting; classic is not scaled', () => {
  const view = (droneId, settings) => {
    const { sp, ents } = world(droneId), s = airborne(sp, ents[1], { x: 0, y: 5, z: 0 });
    s.drone = { ...s.drone, cam: { x: 0, y: 5, z: 0, yaw: 0, pitch: 0, roll: .2, fov: 10 } };
    const cam = new THREE.PerspectiveCamera(80);
    sp.applyCamera(cam, { fov: 80, ...settings });
    return [+cam.rotation.z.toFixed(3), +cam.fov.toFixed(2)];
  };
  assert.deepEqual(view('sortie', { cameraMotion: 'full' }), [.2, 90]);
  const [roll, fov] = view('sortie', { cameraMotion: 'natural' });
  assert.ok(roll > 0 && roll < .2 && fov > 80 && fov < 90);
  assert.deepEqual(view('sortie', { reducedMotion: true }), [0, 80]);
  assert.deepEqual(view('classic', { cameraMotion: 'natural' }), [.2, 90]);
});
