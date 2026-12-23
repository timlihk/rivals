// QBU-203 bolt-action service rifle: catalogue, balance against
// its neighbours in both rule presets, the pack manifest and the turn-bolt view model.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { WEAPONS, BOT_KITS, AI_RANGE } from '../src/config.js';
import { SERVICE_BASE, SERVICE_BOLT, SERVICE_GLINT, SERVICE_SURFACE, SERVICE_FRAMING } from '../src/config_service.js';
import { ROUNDS } from '../src/config_ballistics.js';
import { REAL_DAMAGE, REAL_FLIGHT, REAL_PEN } from '../src/config_rules.js';
import { HANDLING } from '../src/config_handling.js';
import { CASINGS, GUNS } from '../src/config_gunfeel.js';
import { GUNS_AUDIO, GUN_CLASS } from '../src/config_audio.js';
import { cleanMsg, maxDamage } from '../src/net_validate.js';
import { realDamage } from '../src/ballistics_real.js';
import { falloff } from '../src/ballistics_math.js';
import { idealTtk } from '../tools/service-balance.mjs';

const Q = WEAPONS.qbu203, M82 = WEAPONS.m82, LB = WEAPONS.sniper;
const manifest = JSON.parse(fs.readFileSync(new URL('../assets/weapons_real/qbu203.json', import.meta.url)));
const hitsToKill = (dmg) => Math.ceil(100 / dmg - 1e-9);

test('the QBU-203 is a bolt-action service rifle on the LONGBOW mechanics', () => {
  assert.equal(SERVICE_BASE.qbu203, 'sniper');
  assert.equal(Q.cat, 'service');
  assert.equal(Q.country, 'China');
  assert.equal(Q.mag, 5);
  assert.equal(Q.auto, false);
  assert.equal(Q.scope, true);
  assert.equal(Q.boltAction, true);
  assert.ok(CASINGS.types[Q.boltCasing], 'bolt casing type');
  assert.equal(GUNS.qbu203.casing, null, 'the case leaves in the bolt cycle, not on the shot');
  assert.equal(ROUNDS.qbu203.calibre, '7.62');
  assert.ok(REAL_FLIGHT.calibres['7.62'] && REAL_PEN.budget['7.62'] > 0);
  assert.equal(GUN_CLASS.qbu203, 'heavy');
  assert.equal(GUNS_AUDIO.qbu203.sample, GUNS_AUDIO.sniper.sample);
  assert.ok(BOT_KITS.long.includes('qbu203'));
  assert.ok(AI_RANGE.qbu203 > 30);
  assert.ok(SERVICE_GLINT.includes('qbu203'));
});

test('against the M82 neither rifle is strictly better (standard preset)', () => {
  // M82: faster two-body-hit kill and twice the magazine
  assert.ok(idealTtk(M82, 60) < idealTtk(Q, 60));
  assert.ok(M82.mag > Q.mag);
  // QBU-203: two limb hits instead of three, faster round, quicker aim, steadier, lighter
  assert.ok(idealTtk(Q, 60, Q.limb) < idealTtk(M82, 60, M82.limb));
  assert.equal(hitsToKill(Q.dmg * Q.limb), 2);
  assert.equal(hitsToKill(M82.dmg * M82.limb), 3);
  assert.ok(Q.muzzleVel > M82.muzzleVel);
  assert.ok(Q.adsMul < 1 && !M82.adsMul);
  assert.ok(Q.sway < M82.sway && Q.recoil.up < M82.recoil.up && Q.moveMul > M82.moveMul);
  assert.ok(HANDLING.raise.qbu203 < HANDLING.raise.m82);
  assert.ok(Q.reload < M82.reload && Q.reloadEmpty < M82.reloadEmpty);
});

test('against the LONGBOW it gives up the one-shot body kill for a faster cycle', () => {
  assert.equal(hitsToKill(LB.dmg), 1);
  assert.equal(hitsToKill(Q.dmg), 2);
  assert.equal(hitsToKill(Q.dmg * Q.head), 1);
  assert.ok(Q.interval < LB.interval);
  assert.ok(Q.interval > M82.interval, 'a bolt cycle is slower than the semi-automatic M82');
});

test('realistic preset: one body hit inside the arenas, two past ~320 m, never the M82\'s penetration', () => {
  const d = realDamage(Q);
  assert.deepEqual(d, REAL_DAMAGE.qbu203);
  assert.equal(hitsToKill(d.dmg * falloff(d, 250)), 1);
  assert.equal(hitsToKill(d.dmg * falloff(d, 340)), 2);
  assert.equal(hitsToKill(d.dmg * d.limb), 2);
  assert.ok(REAL_PEN.budget[ROUNDS.qbu203.calibre] < REAL_PEN.budget[ROUNDS.m82.calibre]);
});

test('the new id travels in fire and hit messages with a damage cap', () => {
  assert.equal(cleanMsg({ t: 'fire', w: 'qbu203', m: [0, 0, 0], e: [[1, 1, 1]], s: 1, ts: 1 }).w, 'qbu203');
  assert.ok(maxDamage('qbu203', false) >= Q.dmg * Q.head);
  assert.equal(cleanMsg({ t: 'fire', w: 'qbu88', m: [0, 0, 0], e: [[1, 1, 1]], s: 1, ts: 1 }), null);
});

test('the pack manifest is 1.2 m long with a bolt, a magazine and the knob anchor', () => {
  assert.equal(manifest.length, 1.2);
  for (const p of ['body', 'bolt', 'mag', 'trigger']) assert.ok(manifest.parts[p], p);
  for (const a of ['muzzle', 'ocular', 'sightFront', 'grip', 'support', 'magWell', 'boltKnob']) assert.equal(manifest.anchors[a].length, 3, a);
  assert.ok(manifest.lod.tris <= 2000);
  assert.ok(manifest.full.bytes < 450 * 1024);
});

test('the view model keeps a turn-bolt with the right hand on the knob', async () => {
  const { serviceView } = await import('../src/weapon_service_model.js');
  const scene = new THREE.Group();
  for (const name of ['body', 'bolt', 'mag', 'trigger', 'selector']) scene.add(Object.assign(new THREE.Group(), { name }));
  const pose12 = [0, 0, 0, 0.2, -0.3, 0.42, 0, -0.6, 0.8, 0.6, 0.5, 0.6];
  const sibling = { hands: { r: pose12, l: pose12 }, hipRot: [0, 0, 0], follow: { r: { part: 'bolt', pose: pose12 }, l: { part: 'mag', pose: pose12 } } };
  const w = serviceView({ manifest, scene }, sibling, {});
  const cfg = SERVICE_BOLT.qbu203;
  assert.ok(w.parts.bolt && !w.parts.carrier, 'bolt is not a straight carrier');
  assert.deepEqual(w.parts.bolt.position.toArray(), cfg.pivot);
  assert.deepEqual(w.parts.bolt.children[0].position.toArray().map((v) => v + 0), cfg.pivot.map((v) => -v + 0));
  assert.equal(w.boltTravel, cfg.travel);
  assert.equal(w.follow.r.part, 'bolt');
  assert.deepEqual(w.follow.r.pose.slice(0, 3), manifest.anchors.boltKnob.map((v, i) => v - cfg.pivot[i]));
  assert.ok(w.glintAt instanceof THREE.Vector3);
});

test('the bolt cycle runs for the QBU-203 and keeps the LONGBOW default case', async () => {
  const { sniperCycle } = await import('../src/weapon_timelines.js');
  const started = [];
  const ars = { game: { audio: { special: () => {} } }, _startTl: (name, dur, ev) => started.push({ name, dur, ev }) };
  sniperCycle(ars, { addRecoil: () => {}, shake: 0 }, {}, Q.boltCasing);
  assert.equal(started[0].name, 'bolt');
  assert.equal(started[0].ev.length, 3);
  assert.ok(started[0].dur < Q.interval, 'the cycle ends before the next shot is allowed');
  const src = fs.readFileSync(new URL('../src/weapons.js', import.meta.url), 'utf8');
  assert.match(src, /d\.id === 'sniper' \|\| d\.boltAction\) sniperCycle\(this, player, m, d\.boltCasing\)/);
});

// glTF material names in a .glb (JSON chunk)
function glbMaterials(file) {
  const b = fs.readFileSync(new URL(file, import.meta.url)), len = b.readUInt32LE(12);
  return JSON.parse(b.subarray(20, 20 + len).toString('utf8')).materials.map((m) => m.name);
}

test('every surface class in both QBU-203 meshes has a first-person material', () => {
  for (const f of ['../assets/weapons_real/qbu203.glb', '../assets/weapons_real/qbu203_lod.glb']) {
    const names = glbMaterials(f);
    assert.ok(names.length >= 5, f);
    for (const n of names) assert.ok(Object.hasOwn(SERVICE_SURFACE, n), `${f}: ${n}`);
  }
  assert.ok(!glbMaterials('../assets/weapons_real/m82.glb').some((n) => Object.hasOwn(SERVICE_SURFACE, n)), 'atlas guns keep their atlas');
});

test('surface classes become procedural gun materials with the baked AO as gun data', async () => {
  const { serviceView } = await import('../src/weapon_service_model.js');
  const scene = new THREE.Group(), body = new THREE.Group();
  body.name = 'body';
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(9), 3));
  geo.setAttribute('_ao', new THREE.BufferAttribute(new Float32Array([0.25, 0.5, 1]), 1));
  const mk = (name) => new THREE.Mesh(geo, Object.assign(new THREE.MeshStandardMaterial(), { name }));
  body.add(mk('park'), mk('lens'));
  scene.add(body);
  const pose12 = [0, 0, 0, 0.2, -0.3, 0.42, 0, -0.6, 0.8, 0.6, 0.5, 0.6];
  const M = { anod: { userData: { gun: { uDetail: { value: null }, uSmudge: { value: null } } } }, scopeLens: new THREE.MeshPhysicalMaterial() };
  const w = serviceView({ manifest: { ...manifest, parts: { body: manifest.parts.body } }, scene }, { hands: { r: pose12, l: pose12 }, hipRot: [0, 0, 0] }, M);
  const meshes = [];
  w.group.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const park = meshes.find((o) => o.material !== M.scopeLens), lens = meshes.find((o) => o.material === M.scopeLens);
  assert.ok(lens, 'lens on the scope glass');
  assert.ok(park.material.isMeshPhysicalMaterial && park.material.userData.gun, 'park on a gunHook material');
  assert.equal(park.material.metalness, SERVICE_SURFACE.park.metal);
  assert.deepEqual([...park.geometry.attributes.gd.array].filter((_, i) => i % 3 === 2), [0.25, 0.5, 1]);
  assert.equal(park.geometry.attributes.puv.count, 3);
  // the hip carry: grip-derived pose, the common depth, then the QBU-203's own shift and yaw
  const hold = SERVICE_FRAMING.hold.qbu203;
  const want = manifest.suggest.hip.map((v, i) => v + (i === 2 ? SERVICE_FRAMING.hipDepth : 0) + hold.shift[i]);
  w.hip.forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 1e-9));
  assert.deepEqual(w.hipRot, [hold.pitch, hold.yaw, 0]);
  assert.ok(hold.pitch < 0, 'muzzle dipped at the hip');
});
