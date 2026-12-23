// The drone's gun: the pure belt / cadence / bloom (src/special_drone_gun.js), the reducer wiring (shots, recoil,
// the dive on its own input), the rounds as real bullets of the shared ballistics (src/specials_play_gun.js),
// the bot rules and the network checks for the 'dronegun' weapon id.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { DRONE, DRONE_GUN, DRONE_GUN_ID, AI_SPECIALS } from '../src/config_specials.js';
import { WEAPONS } from '../src/config.js';
import { freshGun, copyGun, gunStep } from '../src/special_drone_gun.js';
import { createDrone, droneStep } from '../src/special_drone.js';
import { coneDir, fireDroneRound, sendsDroneFire } from '../src/specials_play_gun.js';
import { aimGap } from '../src/specials_hud.js';
import { finisher } from '../src/bot_drone.js';
import { cleanMsg, maxDamage } from '../src/net_validate.js';
import { Ballistics } from '../src/ballistics.js';
import { Physics } from '../src/physics.js';
import { Roster } from '../src/combatants.js';
import { falloff } from '../src/ballistics_math.js';
import { idealTtk } from '../tools/service-balance.mjs';

const DT = 1 / 60;
const armed = () => ({ ...freshGun(), armed: true });

function hold(gun, secs, dt, trigger = true, ready = true) {
  let g = gun, shots = 0;
  for (let t = 0; t < secs - 1e-9; t += dt) { const r = gunStep(g, trigger, ready, dt); g = r.gun; shots += r.shots.length; }
  return { gun: g, shots };
}

test('gun: the launch press never fires; the trigger has to come up once', () => {
  const held = hold(freshGun(), 0.5, DT);
  assert.equal(held.shots, 0);
  const up = gunStep(freshGun(), false, true, DT).gun;
  assert.equal(up.armed, true);
  assert.ok(hold(up, 0.5, DT).shots > 0);
});

test('gun: the cadence is the interval at any step rate, and a step never writes its input', () => {
  const g = armed(), before = JSON.stringify(g);
  const expect = Math.ceil(1 / DRONE_GUN.interval);
  for (const hz of [144, 60, 15]) {
    const n = hold(g, 1, 1 / hz).shots;
    assert.ok(Math.abs(n - expect) <= 1, hz + ' Hz: ' + n + ' rounds in 1 s, expected about ' + expect);
  }
  assert.equal(JSON.stringify(g), before);
});

test('gun: the belt is DRONE_GUN.mag rounds with no reload', () => {
  const r = hold(armed(), DRONE_GUN.mag * DRONE_GUN.interval + 3, DT);
  assert.equal(r.shots, DRONE_GUN.mag);
  assert.equal(r.gun.ammo, 0);
  assert.equal(hold(r.gun, 1, DT).shots, 0);
});

test('gun: spread blooms with sustained fire up to the cap and settles with the trigger up', () => {
  let g = armed(), first = null, last = null;
  for (let i = 0; i < 120; i++) {
    const r = gunStep(g, true, true, DT); g = r.gun;
    for (const s of r.shots) { if (first === null) first = s.spread; last = s.spread; }
  }
  assert.equal(first, DRONE_GUN.spread);
  assert.ok(last > first && last <= DRONE_GUN.spread + DRONE_GUN.bloomMax + 1e-9);
  const rested = hold(g, DRONE_GUN.bloomMax / DRONE_GUN.bloomRecover + 0.1, DT, false).gun;
  assert.equal(rested.bloom, 0);
});

test('gun: not ready (deploying, diving) holds fire; copyGun cleans a bad state', () => {
  assert.equal(hold(armed(), 1, DT, true, false).shots, 0);
  const c = copyGun({ ammo: 999, cd: -1, bloom: 99, armed: 'yes', n: -3 });
  assert.deepEqual(c, { ammo: DRONE_GUN.mag, cd: 0, bloom: DRONE_GUN.bloomMax, armed: false, n: 0 });
  assert.deepEqual(copyGun(null), freshGun());
});

// ---------------------------------------------------------------------------------- the reducer
const pilot = { x: 0, y: 0, z: 0 }, eye = { x: 0, y: 1.6, z: 0 };
function flying() {
  let s = droneStep(createDrone(), { deploy: true, pilot, eye, floorY: 0, lookYaw: 0, lookPitch: 0 }, DT);
  for (let i = 0; i < 40; i++) s = droneStep(s, { pilot, floorY: 0, lookYaw: 0, lookPitch: 0 }, DT);
  assert.equal(s.phase, 'flying');
  return s;
}

test('drone: the trigger shoots along the look line, pushes the drone back, and never dives', () => {
  let s = flying();
  const v0 = s.vel.z;
  s = droneStep(s, { trigger: true, pilot, floorY: 0, lookYaw: 0, lookPitch: 0 }, DT);
  const shot = s.events.find((e) => e.type === 'shot');
  assert.ok(shot, 'a round left');
  assert.equal(s.phase, 'flying');
  assert.ok(Math.abs(shot.dz + 1) < 1e-9 && Math.abs(shot.dx) < 1e-9, 'aimed at -z (yaw 0)');
  assert.ok(Math.abs(shot.mz - (shot.z - DRONE_GUN.muzzleFwd)) < 1e-9 && shot.my < shot.y, 'muzzle ahead and below');
  assert.ok(s.vel.z > v0, 'recoil pushes it back (+z)');
  assert.equal(s.hud.ammo, DRONE_GUN.mag - 1);
  for (let i = 0; i < 120; i++) s = droneStep(s, { trigger: true, pilot, floorY: 0, lookYaw: 0, lookPitch: 0 }, DT);
  assert.equal(s.phase, 'flying', 'two seconds of fire and still flying');
  s = droneStep(s, { dive: true, pilot, floorY: 0, lookYaw: 0, lookPitch: 0 }, DT);
  assert.equal(s.phase, 'diving');
  s = droneStep(s, { trigger: true, pilot, floorY: 0, lookYaw: 0, lookPitch: 0 }, DT);
  assert.ok(!s.events.some((e) => e.type === 'shot'), 'no rounds during the dive');
});

test('drone: a new flight brings a full belt; the deploy press does not fire', () => {
  let s = flying();
  for (let i = 0; i < 60; i++) s = droneStep(s, { trigger: true, pilot, floorY: 0, lookYaw: 0, lookPitch: 0 }, DT);
  assert.ok(s.gun.ammo < DRONE_GUN.mag);
  s = droneStep(s, { recall: true, pilot, floorY: 0 }, DT);
  for (let i = 0; i < 200; i++) s = droneStep(s, { pilot, floorY: 0 }, DT);
  s = droneStep(s, { deploy: true, trigger: true, pilot, eye, floorY: 0, lookYaw: 0, lookPitch: 0 }, DT);
  assert.equal(s.gun.ammo, DRONE_GUN.mag);
  for (let i = 0; i < 40; i++) s = droneStep(s, { trigger: true, pilot, floorY: 0, lookYaw: 0, lookPitch: 0 }, DT);
  assert.equal(s.gun.ammo, DRONE_GUN.mag, 'the held launch press never fired');
});

// ---------------------------------------------------------------------------------- helpers
test('coneDir: unit vectors inside the cone; aimGap opens with the spread', () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const dir = { x: 0.6, y: 0.48, z: -0.64 }, out = {};
  const spread = 3 * Math.PI / 180;
  for (let i = 0; i < 500; i++) {
    coneDir(dir, spread, rnd, out);
    assert.ok(Math.abs(Math.hypot(out.x, out.y, out.z) - 1) < 1e-9);
    assert.ok(Math.acos(out.x * dir.x + out.y * dir.y + out.z * dir.z) <= spread + 1e-6);
  }
  coneDir({ x: 0, y: 1, z: 0 }, spread, rnd, out); // straight up: no NaN
  assert.ok(Number.isFinite(out.x + out.y + out.z));
  assert.ok(aimGap(4, 75, 900) > aimGap(1, 75, 900));
  assert.equal(aimGap(1, 0, 900), 6);
});

test('the weapon entry: the time to kill matches the comment and the docs (3 body or 2 head hits up close, more far)', () => {
  const w = WEAPONS[DRONE_GUN_ID], gap = DRONE_GUN.interval;
  const hits = (t, n) => assert.ok(Math.abs(t - (n - 1) * gap) < 1e-9, `${n} hits, got ${t} s`);
  hits(idealTtk(w, 10), 3);
  hits(idealTtk(w, 40), 4);
  hits(idealTtk(w, 10, w.head), 2);
  hits(idealTtk(w, 40, w.head), 3);
});

test('the weapon entry: the kill feed name, the specials category, the full belt', () => {
  const w = WEAPONS[DRONE_GUN_ID];
  assert.equal(w.name, 'DRONE GUN');
  assert.equal(w.cat, 'specials');
  assert.equal(w.mag, DRONE_GUN.mag);
});

test('net: a drone-gun hit and fire message pass the cleaner; the cap refuses more than one round can do', () => {
  const hit = cleanMsg({ t: 'hit', v: 1, s: 2, l: 3, dmg: DRONE_GUN.dmg * DRONE_GUN.head, w: DRONE_GUN_ID, head: true, x: 0, z: 0, ts: 1 });
  assert.ok(hit && hit.w === DRONE_GUN_ID);
  assert.ok(maxDamage(DRONE_GUN_ID) >= DRONE_GUN.dmg * DRONE_GUN.head);
  assert.ok(maxDamage(DRONE_GUN_ID) < DRONE_GUN.dmg * DRONE_GUN.head * 1.05);
  assert.ok(cleanMsg({ t: 'fire', w: DRONE_GUN_ID, m: [1, 2, 3], e: [[1, 2, -197]], s: 2, ts: 1 }));
});

test('bots: the dive is a finisher (weak target or an empty belt)', () => {
  const R = new Map([[5, { ent: { hp: 100 } }], [6, { ent: { hp: AI_SPECIALS.droneFinishHp } }]]);
  const g = { droneId: 'classic', roster: { get: (id) => R.get(id) } };
  assert.equal(finisher(g, 5, { gun: { ammo: 20 } }), false);
  assert.equal(finisher(g, 6, { gun: { ammo: 20 } }), true);
  assert.equal(finisher(g, 5, { gun: { ammo: 0 } }), true);
  assert.equal(AI_SPECIALS.droneFinishHp, DRONE.diveDmg);
});

// ---------------------------------------------------------------------------------- real bullets
const box = (minX, minY, minZ, maxX, maxY, maxZ, surface) => ({ minX, minY, minZ, maxX, maxY, maxZ, surface, bulletPass: false });

function range(cover, mp = null) {
  const hits = [], sent = [], target = { x: 0, y: 3, z: -30 };
  const game = {
    droneId: 'classic', state: 'live', mp, physics: new Physics(cover ? [cover] : []),
    fx: { impact() {}, sparks() {}, tracer() {}, shot() {} },
    audio: { whiz() {}, gunshot() {} }, noise() {},
    arsenal: { hits: 0, heads: 0, dealt: 0 },
    roster: new Roster(), net: { send: (m) => sent.push(m) },
    get myId() { return this.roster.localId; },
    hit(victim, dmg, zone, point, weapon, source) { hits.push({ victim, dmg, zone, weapon, source }); },
  };
  const bot = { alive: true, raycast(ox, oy, oz, dx, dy, dz, maxT) {
    const t = (target.z + 0.3 - oz) / dz;
    if (!(t > 0) || t > maxT) return null;
    const x = ox + dx * t, y = oy + dy * t;
    if (Math.abs(x - target.x) > 0.6 || Math.abs(y - target.y) > 0.9) return null;
    return { t, zone: 'body', point: new THREE.Vector3(x, y, target.z + 0.3) };
  } };
  game.roster.add({ id: 1, kind: 'local', owner: 1, team: 0, ent: { alive: true, raycast: () => null } });
  game.roster.add({ id: 100, kind: 'bot', owner: 1, team: 1, ent: bot });
  game.ballistics = new Ballistics(game);
  return { game, hits, sent, sp: { g: game } };
}

const round = { x: 0, y: 3, z: 0, mx: 0, my: 2.91, mz: -0.27, dx: 0, dy: 0, dz: -1, spread: 0, n: 0 };

function fly(game, secs = 0.5) { for (let i = 0; i < secs * 60; i++) game.ballistics.update(1 / 60); }

test('a drone-gun round is a real bullet: hits at 30 m with falloff, named dronegun, owned by the pilot', () => {
  const { game, hits, sent, sp } = range(null);
  fireDroneRound(sp, 1, round);
  fly(game);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].victim, 100);
  assert.equal(hits[0].weapon, DRONE_GUN_ID);
  assert.equal(hits[0].source, 1);
  const want = DRONE_GUN.dmg * falloff(WEAPONS[DRONE_GUN_ID], 29.7);
  assert.ok(Math.abs(hits[0].dmg - want) < 0.2, hits[0].dmg + ' vs ' + want);
  assert.equal(sent.length, 0, 'offline: nothing sent');
});

test('a drone-gun round stops at concrete like any bullet; online the owner sends one fire message', () => {
  const blocked = range(box(-1, 0, -10.5, 1, 6, -9.5, 'concrete'));
  fireDroneRound(blocked.sp, 1, round);
  fly(blocked.game);
  assert.equal(blocked.hits.length, 0);
  const online = range(null, { role: 'host' });
  fireDroneRound(online.sp, 1, round);
  assert.equal(online.sent.length, 1);
  assert.equal(online.sent[0].t, 'fire');
  assert.equal(online.sent[0].w, DRONE_GUN_ID);
  assert.equal(online.sent[0].s, 1);
  assert.ok(cleanMsg({ ...online.sent[0], ts: 1 }), 'the sent message passes the cleaner');
  assert.equal(sendsDroneFire(online.game, 100), true, 'the host sends for its own bots');
  assert.equal(sendsDroneFire(online.game, 7), false, 'nobody else');
});
