// The drone sorties (src/config_drone_sortie.js): the rule that picks them, the reducer with the sortie tune, and
// that the classic tune is the old drone. Runtime (alerts, wreck, splash, bots): test/drone_sortie_play.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DRONE, DRONE_GUN, DRONE_GUN_ID } from '../src/config_specials.js';
import { DRONE_TUNES, DRONE_DEFAULT, DRONE_BOOST_KEY, DRONE_COMFORT } from '../src/config_drone_sortie.js';
import { cleanDroneId, droneCapMul, droneTune, gunDmgMul, topSpeed, wireDrone, withDrone } from '../src/drone_rules.js';
import { createDrone, droneStep } from '../src/special_drone.js';
import { boostStep, freshBoost } from '../src/special_drone_boost.js';
import { freshGun, gunStep } from '../src/special_drone_gun.js';
import { dropRefusal, maxDropSpeed } from '../src/special_drone_bomb.js';
import { setMatchRules } from '../src/rules.js';
import { normRules } from '../src/tdm_rules.js';
import { cleanRules } from '../src/net_validate_lobby.js';
import { cleanMsg, maxDamage } from '../src/net_validate.js';
import { applySet, newLobby } from '../src/lobby_state.js';
import { cleanOpts } from '../src/menu_net.js';
import { readSettings } from '../src/settings_load.js';
import { validateBindings } from '../src/keybind_table.js';
import { GRENADE } from '../src/config.js';

const bindingsFrom = (binds) => validateBindings(JSON.stringify({ v: 1, binds }));
const S = DRONE_TUNES.sortie, C = DRONE_TUNES.classic, DT = 1 / 60;

// ------------------------------------------------------------------------------------------------ the rule
test('rule: the sortie is the default; unknown, missing and hostile values are the default', () => {
  assert.equal(DRONE_DEFAULT, 'sortie');
  for (const v of [undefined, null, 'x', 3, {}, '__proto__', 'constructor']) assert.equal(cleanDroneId(v), 'sortie');
  assert.equal(droneTune(null), S);
  assert.equal(droneTune({ droneId: 'classic' }), C);
});

test('rule: only classic travels, so a default match adds no field and an older record plays the default', () => {
  assert.deepEqual(wireDrone({}), {});
  assert.deepEqual(wireDrone({ drone: 'sortie' }), {});
  assert.deepEqual(wireDrone({ drone: 'classic' }), { drone: 'classic' });
  assert.equal('drone' in normRules({}), false);
  assert.equal(normRules({ drone: 'classic' }).drone, 'classic');
  assert.equal('drone' in cleanRules({ kills: 30, mins: 10 }), false);
  assert.equal(cleanRules({ kills: 30, mins: 10, drone: 'classic' }).drone, 'classic');
  assert.equal('drone' in cleanRules({ kills: 30, mins: 10, drone: 'evil' }), false);
});

test('rule: the lobby setter, both ways, leaves the other rules alone', () => {
  const l = newLobby({ map: 'town', drone: 'classic' });
  assert.equal(l.rules.drone, 'classic');
  const back = applySet(l, 'drone', 'sortie');
  assert.equal('drone' in back.rules, false);
  assert.equal(back.rules.kills, l.rules.kills);
  assert.equal(applySet(back, 'drone', 'classic').rules.drone, 'classic');
  assert.equal(withDrone({ kills: 1 }, 'sortie'), null);
  assert.equal(withDrone({ kills: 1 }, 'bogus'), null);
  assert.equal(applySet(applySet(back, 'drone', 'classic'), 'rp', 'realistic').rules.drone, 'classic', 'survives a preset change');
});

test('rule: the match takes it from the start message, the guest menu shows it, the setting is cleaned', () => {
  const g = {};
  setMatchRules(g, { rp: 'standard', drone: 'classic' });
  assert.equal(droneTune(g), C);
  setMatchRules(g, { rp: 'standard' });
  assert.equal(droneTune(g), S);
  const start = cleanMsg({ t: 'start', id: 1, map: 'town', wx: 'clear', ws: 1, drone: 'classic', ts: 1 });
  assert.equal(start.drone, 'classic');
  assert.deepEqual(cleanOpts({ drone: 'classic' }), { drone: 'classic' });
  assert.deepEqual(cleanOpts({ drone: 'zzz' }), {});
  assert.equal(readSettings({}, '{"drone":"classic"}').drone, 'classic');
  assert.equal(readSettings({}, '{"drone":17}').drone, 'sortie');
});

// ------------------------------------------------------------------------------------------------ classic
test('classic is the old drone: it reads DRONE and DRONE_GUN themselves and has nothing new', () => {
  assert.equal(C.drone, DRONE);
  assert.equal(C.gun, DRONE_GUN);
  for (const k of ['boost', 'low', 'sound', 'warn', 'bot']) assert.equal(C[k], null, k);
  assert.equal(gunDmgMul(C), 1);
  assert.equal(topSpeed(C), DRONE.maxSpeed);
  assert.deepEqual([DRONE.batteryMax, DRONE.perMatch, DRONE_GUN.mag, DRONE_GUN.dmg, DRONE.diveDmg], [300, 10, 200, 34, 45]);
});

// ------------------------------------------------------------------------------------------------ the numbers
test('sortie: the price of a flight, and one burst for a soldier', () => {
  assert.equal(S.drone.batteryMax, 300);
  assert.equal(S.gun.mag, 200);
  assert.equal(S.drone.perMatch, 4);
  const hits = Math.ceil(100 / S.gun.dmg), bursts = Math.ceil(hits / S.gun.burst);
  const ttk = (hits - bursts) * S.gun.interval + (bursts - 1) * S.gun.burstGap;
  assert.equal(S.gun.dmg, 42);
  assert.ok(bursts === 1 && ttk < 0.3, 'perfect aim needs ' + ttk.toFixed(2) + ' s for a soldier');
  assert.ok(Math.ceil(DRONE.hp / S.gun.dmg) <= 2 * S.gun.burst, 'two bursts bring a drone down');
  assert.ok(S.drone.diveDmg < 100 && S.drone.diveDmgSpent < S.drone.diveDmg / 2);
  assert.ok(S.drone.rearmCooldown > S.drone.recallCooldown);
});

test('the receiver caps follow the match: a sortie round and dive, and classic unchanged', () => {
  const cap = (g, w) => maxDamage(w, false) * droneCapMul(g, w);
  const s = { droneId: 'sortie' }, c = { droneId: 'classic' };
  assert.ok(cap(s, DRONE_GUN_ID) >= S.gun.dmg * DRONE_GUN.head);
  assert.ok(cap(s, 'drone') >= S.drone.diveDmg && cap(c, 'drone') >= DRONE.diveDmg);
  for (const w of [DRONE_GUN_ID, 'drone', 'ar']) assert.equal(droneCapMul(c, w), 1);
  assert.equal(droneCapMul(s, 'ar'), 1);
});

// ------------------------------------------------------------------------------------------------ the gun
test('gun: one pull is one burst of three, held it goes on with a pause, and the belt is 200', () => {
  const G = S.gun;
  let g = gunStep(freshGun(G), false, true, DT, G).gun, n = 0;
  let r = gunStep(g, true, true, DT, G); g = r.gun; n += r.shots.length;
  for (let i = 0; i < 60; i++) { r = gunStep(g, false, true, DT, G); g = r.gun; n += r.shots.length; }
  assert.equal(n, 3, 'the trigger came up after one frame and the burst still finished');
  const at = [];
  for (let i = 0; i < 6000; i++) { r = gunStep(g, true, true, DT, G); g = r.gun; for (const s of r.shots) at.push([i * DT, s.n]); }
  assert.equal(at.length, G.mag - 3);
  assert.equal(g.ammo, 0);
  assert.ok(at[3][0] - at[2][0] > G.burstGap - 2 * DT, 'a pause between bursts');
  assert.ok(at[1][0] - at[0][0] < G.interval + 2 * DT, 'fast inside a burst');
  const off = gunStep(gunStep(freshGun(G), false, true, DT, G).gun, true, false, DT, G);
  assert.equal(off.shots.length, 0, 'not while deploying or diving');
});

// ------------------------------------------------------------------------------------------------ flight
const base = { tune: S, lookYaw: 0, lookPitch: 0, eye: { x: 0, y: 1.6, z: 0 }, pilot: { x: 0, y: 0, z: 0 }, rangeLimit: false };
function fly(state, input, secs) {
  let s = state; const events = [];
  for (let t = 0; t < secs - 1e-9; t += DT) { s = droneStep(s, { ...base, ...input }, DT); events.push(...s.events); }
  return { s, events };
}
const up = () => fly(droneStep(createDrone(S), { ...base, deploy: true }, DT), {}, 0.6).s;
const flat = (s) => Math.hypot(s.vel.x, s.vel.z);

test('flight: 5 minutes of battery with two warnings, then it is lost', () => {
  let s = up(), low1 = 0, low2 = 0, t = 0, end = null;
  while (!end && t < 320) {
    s = droneStep(s, base, DT); t += DT;
    if (s.hud.low === 1 && !low1) low1 = s.battery;
    if (s.hud.low === 2 && !low2) low2 = s.battery;
    end = s.events.find((e) => e.type === 'battery');
  }
  assert.ok(t > 298 && t < 300.1, 'flew ' + t.toFixed(1) + ' s');
  assert.ok(Math.abs(low1 - S.low.at) < 0.1 && Math.abs(low2 - S.low.critical) < 0.1);
  assert.equal(s.cooldown, S.drone.batteryCooldown);
});

test('boost: a dash forward without the stick, faster than cruising, one at a time, then a cooldown', () => {
  const cruise = flat(fly(up(), { stickY: 1 }, 3).s);
  assert.ok(cruise > 9 && cruise <= S.drone.maxSpeed, 'cruise ' + cruise.toFixed(1));
  let s = droneStep(up(), { ...base, boost: true }, DT);
  assert.ok(s.events.some((e) => e.type === 'boost') && s.hud.boosting);
  s = fly(s, {}, S.boost.time - 0.05).s;
  assert.ok(flat(s) > cruise * 1.35 && flat(s) <= S.boost.speed + 1e-6, 'boosted ' + flat(s).toFixed(1));
  assert.ok(s.vel.z < 0, 'with no stick it dashes where the camera looks');
  assert.equal(droneStep(s, { ...base, boost: true }, DT).events.length, 0, 'no second dash inside the first');
  const after = fly(s, { stickY: 1 }, 0.1).s;
  assert.ok(flat(after) > S.drone.maxSpeed, 'it eases back, no jolt');
  const wait = fly(after, { boost: true }, S.boost.cooldown - 0.4);
  assert.equal(wait.events.filter((e) => e.type === 'boost').length, 0, 'cooling down');
  assert.equal(fly(wait.s, { boost: true }, 0.6).events.filter((e) => e.type === 'boost').length, 1);
});

test('boost: classic has none, and boostStep never writes its argument', () => {
  const s = droneStep(createDrone(), { ...base, tune: undefined, deploy: true }, DT);
  const f = fly(s, { tune: C }, 0.6).s;
  assert.equal(droneStep(f, { ...base, tune: C, boost: true }, DT).events.length, 0);
  const b = Object.freeze(freshBoost());
  assert.ok(boostStep(b, true, true, DT, S.boost).on);
  assert.deepEqual(b, freshBoost());
});

test('camera: it banks into a strafe and into a turn, level flight is level, reduced motion shows none', () => {
  assert.ok(fly(up(), { stickX: 1 }, 1).s.cam.roll < -0.1, 'right strafe: right side down');
  let s = up();
  for (let i = 0; i < 30; i++) s = droneStep(s, { ...base, lookYaw: s.yaw + 0.05 }, DT); // turning left
  assert.ok(s.cam.roll > 0.03, 'left turn: left side down');
  assert.ok(Math.abs(fly(s, { lookYaw: s.yaw }, 2).s.cam.roll) < 0.01);
  assert.deepEqual(DRONE_COMFORT.reduced, { roll: 0, fov: 0 });
});

test('strike: recall is quick with the strike unspent, slow after it', () => {
  const s = up();
  assert.equal(droneStep(s, { ...base, recall: true }, DT).cooldown, S.drone.recallCooldown);
  const dropped = droneStep(s, { ...base, drop: true }, DT);
  assert.equal(dropped.bomb.left, 0);
  assert.equal(droneStep(dropped, { ...base, recall: true }, DT).cooldown, S.drone.rearmCooldown);
  const empty = { ...s, gun: { ...s.gun, ammo: 0 } };
  assert.equal(droneStep(empty, { ...base, recall: true }, DT).cooldown, S.drone.rearmCooldown);
});

test('dive: the grenade aboard makes it the big strike, and it goes off at a body', () => {
  const go = (s) => droneStep(droneStep(s, { ...base, dive: true }, DT), { ...base, prox: true }, DT).events.find((e) => e.type === 'attack');
  assert.equal(go(up()).dmg, S.drone.diveDmg);
  assert.equal(go(droneStep(up(), { ...base, drop: true }, DT)).dmg, S.drone.diveDmgSpent);
});

test('network: a drop from a boosted drone is taken in a sortie and refused in classic', () => {
  const o = { phase: 'flying', age: 0, pose: { x: 0, y: 5, z: 0 }, flight: 1, lastFlight: 0, sinceLast: Infinity,
    msg: { p: [0, 5, 0], v: [0, -1.5, -topSpeed(S)], fuse: GRENADE.fuse } };
  assert.equal(dropRefusal({ ...o, maxSpeed: topSpeed(S) }), '');
  assert.equal(dropRefusal({ ...o, maxSpeed: topSpeed(C) }), 'speed');
  assert.equal(dropRefusal(o), 'speed');
  assert.ok(maxDropSpeed(18) > maxDropSpeed(11));
});

test('keys: boost is a rebindable drone action on Shift, and older saved bindings stay without conflicts', () => {
  const b = bindingsFrom({ droneDive: 'ShiftLeft' }); // saved before the boost existed
  assert.notEqual(b.droneBoost, b.droneDive);
  assert.ok(Object.values(b).every(Boolean));
  assert.equal(bindingsFrom({}).droneBoost, DRONE_BOOST_KEY);
  assert.equal(bindingsFrom({}).sprint, DRONE_BOOST_KEY, 'sprint on foot keeps the key');
});

test('the warning line shows its arrow only when there is a direction', async () => {
  const { createDroneAlertHud } = await import('../src/drone_alert_hud.js');
  const el = () => ({ dataset: {}, style: {}, attrs: new Set(), append() {}, appendChild: (c) => c, setAttribute() {},
    toggleAttribute(k, on) { if (on) this.attrs.add(k); else this.attrs.delete(k); } });
  const arrow = el(), doc = { head: el(), body: el(), createElement: el, createElementNS: () => arrow };
  const hud = createDroneAlertHud(doc);
  hud.sync({ key: 'x', n: 5, tone: 'red' }, null);
  assert.equal(arrow.attrs.has('hidden'), true);
  hud.sync({ key: 'x', n: 5, tone: 'red' }, 0);
  assert.equal(arrow.attrs.has('hidden'), false);
  hud.sync({ key: 'x', n: 5, tone: 'red' }, null);
  assert.equal(arrow.attrs.has('hidden'), true);
});
