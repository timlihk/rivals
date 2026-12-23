import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import * as THREE from 'three';
import { CONTACT } from '../src/config_contacts.js';
import { ContactWorld, ticks, resetContact, contactTick } from '../src/loose_contact.js';

const ASSET = /\.(glb|hdr|bin|jpe?g|png|webp)$/, BINARY = /\.(glb|hdr|bin)$/;
registerHooks({
  resolve: (spec, ctx, next) => (ASSET.test(spec) ? { url: 'stub:' + spec, shortCircuit: true } : next(spec, ctx)),
  load: (url, ctx, next) => (url.startsWith('stub:')
    ? { format: 'module', source: BINARY.test(url) ? 'export default new Uint8Array(0);' : 'export default ' + JSON.stringify(''), shortCircuit: true }
    : next(url, ctx)),
});
const noop = () => {};
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k.startsWith('create') ? () => ({ addColorStop: noop }) : noop)), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };

const warn = console.warn;
console.warn = () => {};
const { FX } = await import('../src/fx.js');
console.warn = warn;

const floor = {minX:-10,minY:-2,minZ:-10,maxX:10,maxY:0,maxZ:10,surface:'concrete'};
const ledge = {...floor, minX:-2,maxX:0,minY:0,maxY:1.5};
function drop(world, x, y, vx=0) {
  const b = {p:{x,y,z:0}, v:{x:vx,y:0,z:0}};
  resetContact(b);
  return { b, step(dt) {
    for (let i=ticks(b,dt); i>0; i--) contactTick(b,world,b.p,b.v,0.02,CONTACT.case);
  } };
}

test('a launch off an edge hits the lower floor at every render cadence', () => {
  const world = new ContactWorld([floor,ledge]);
  const clients = [30,60,120].map(hz => {
    const sim=drop(world,-0.02,1.65,2);
    for (let i=0;i<2*hz;i++) sim.step(1/hz);
    return sim.b;
  });
  assert.deepEqual(clients[0],clients[1]);
  assert.deepEqual(clients[0],clients[2]);
  assert.equal(clients[0].support, floor);
  assert.equal(clients[0].still,true);
  assert.ok(clients[0].p.x>0);
});

test('a resting piece sleeps without collision searches and wakes on removal', () => {
  const world = new ContactWorld([floor,ledge]), sim=drop(world,-1,2);
  for (let i=0;i<150;i++) sim.step(CONTACT.step);
  assert.equal(sim.b.support,ledge);
  const near = world.near;
  world.near=()=>assert.fail('ran a broad phase on a sleeping piece');
  const at={...sim.b.p};
  sim.step(0.1);
  assert.deepEqual(sim.b.p,at);
  world.near=near;
  world.solids.pop();
  for (let i=0;i<120;i++) sim.step(CONTACT.step);
  assert.equal(sim.b.support,floor);
});

test('fast lateral flight cannot cross a thin wall and a tangential departure clears it', () => {
  const wall={...floor,minX:0,maxX:0.01,maxY:3};
  const world=new ContactWorld([wall]), sim=drop(world,-1,1,110);
  sim.step(CONTACT.step);
  assert.ok(sim.b.p.x<0 && sim.b.v.x<0);
  assert.equal(sim.b.contact,wall);
  const away=drop(world,-0.019,1,-3);
  away.step(CONTACT.step);
  assert.ok(away.b.v.x<0 && away.b.p.x<-0.02);
});

test('soft contact dissipates more energy and unsupported bodies fall below sea level', () => {
  function rebound(surface) {
    const sim=drop(new ContactWorld([{...floor,surface}]),0,1);
    for (let i=0;i<60;i++) { sim.step(CONTACT.step); if (sim.b.contact) return sim.b.v.y; }
    assert.fail('missing contact');
  }
  assert.ok(rebound('metal')>rebound('dirt')*2);
  const sim=drop(new ContactWorld(),0,1);
  for (let i=0;i<60;i++) sim.step(CONTACT.step);
  assert.ok(sim.b.p.y < -3);
  assert.equal(ticks(sim.b,30),CONTACT.catchUp);
});

function makeLcg(seed = 1337) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

test('100 dropped casings settle smoothly without snapping, keep horizontal axis, emit no extra random or uploads', () => {
  const solids = [{ minX: -20, minY: -2, minZ: -20, maxX: 20, maxY: 0, maxZ: 20, surface: 'concrete' }];
  const phys = { solids, groundY: () => 0, boxFree: () => true, los: () => true, raycast: () => false };
  const scene = new THREE.Scene();
  const fx = new FX(scene, {}, {}, phys, { qualityLevel: 'ultra', scene, physics: phys });
  const casings = fx.casings;
  casings.setQuality('ultra'); // cap = 96

  const rnd = makeLcg(42);
  let audioEvents = 0;
  fx.on('casing', () => { audioEvents++; });

  const prevQ = new THREE.Quaternion(), nowQ = new THREE.Quaternion();
  const m = new THREE.Matrix4(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), ax = new THREE.Vector3();
  let maxTransitionSnap = 0;

  for (let trial = 0; trial < 100; trial++) {
    casings.clear();
    const k = casings.eject('rifle', new THREE.Vector3(0, 0.35 + rnd() * 0.2, 0), new THREE.Vector3((rnd() - 0.5) * 1.2, 0.2 + rnd() * 0.6, (rnd() - 0.5) * 1.2));
    k.rx = (rnd() - 0.5) * 2.2;
    k.ry = rnd() * Math.PI * 2;
    k.rz = (rnd() - 0.5) * 2.2;
    k.wx = (rnd() - 0.5) * 18;
    k.wy = (rnd() - 0.5) * 8;
    k.wz = (rnd() - 0.5) * 18;

    const origRandom = Math.random;
    Math.random = () => { throw new Error('Math.random called during casing settling'); };
    try {
      casings.update(0);
      casings.brass.getMatrixAt(0, m);
      m.decompose(pos, prevQ, scl);
      let wasStill = false, stillAt = -1, preAxis = null;

      for (let f = 1; f <= 180; f++) {
        casings.update(1 / 60);
        casings.brass.getMatrixAt(0, m);
        m.decompose(pos, nowQ, scl);
        if (k.still && !wasStill) {
          wasStill = true;
          stillAt = f;
          const snap = prevQ.angleTo(nowQ);
          if (snap > maxTransitionSnap) maxTransitionSnap = snap;
          preAxis = new THREE.Vector3(0, 1, 0).applyQuaternion(prevQ);
          preAxis.y = 0;
        }
        prevQ.copy(nowQ);
        if (wasStill && f - stillAt >= 10) break; // 167 ms > 110 ms
      }
      assert.ok(wasStill, `trial ${trial} became still`);
      assert.equal(k.settleActive, false, `trial ${trial} finished settling within 167 ms`);
      ax.set(0, 1, 0).applyQuaternion(nowQ);
      assert.ok(Math.abs(ax.y) < 1e-3, `trial ${trial} casing lies horizontal (|y|=${Math.abs(ax.y)})`);
      if (preAxis && preAxis.lengthSq() > 0.05) {
        preAxis.normalize();
        ax.y = 0; ax.normalize();
        assert.ok(preAxis.dot(ax) > 0.95, `trial ${trial} kept horizontal direction (dot=${preAxis.dot(ax)})`);
      }
    } finally {
      Math.random = origRandom;
    }
  }
  assert.ok(maxTransitionSnap < 0.05, `no instant snap on transition into still (max ${maxTransitionSnap} rad)`);
  assert.ok(audioEvents > 0, 'impact audio events still fire');

  // Zero continuing uploads when stationary (before rest fade at 5 s)
  let writes = 0;
  const origWrite = casings._write.bind(casings);
  casings._write = () => { writes++; origWrite(); };
  for (let f = 0; f < 20; f++) casings.update(1 / 60);
  casings._write = origWrite;
  assert.equal(writes, 0, 'stationary settled casings perform zero instance uploads');
});

test('100 dropped debris props settle smoothly onto their nearest stable face without snapping', () => {
  const solids = [{ minX: -20, minY: -2, minZ: -20, maxX: 20, maxY: 0, maxZ: 20, surface: 'concrete' }];
  const phys = { solids, groundY: () => 0, boxFree: () => true, los: () => true, raycast: () => false };
  const scene = new THREE.Scene();
  const fx = new FX(scene, {}, {}, phys, { qualityLevel: 'ultra', scene, physics: phys });
  const rnd = makeLcg(99);
  const m = new THREE.Matrix4(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
  const prevQ = new THREE.Quaternion(), nowQ = new THREE.Quaternion();
  const sizes = [
    new THREE.Vector3(0.08, 0.006, 0.05), // flat glass shard
    new THREE.Vector3(0.55, 0.03, 0.08),  // long plank
    new THREE.Vector3(0.06, 0.055, 0.06), // near-cubic chunk
  ];
  let maxTransitionSnap = 0;

  for (let trial = 0; trial < 100; trial++) {
    fx.reset();
    const sz = sizes[trial % 3], chip = trial % 3 === 0;
    fx.addDebris(new THREE.Vector3(0, 0.4 + rnd() * 0.2, 0), new THREE.Vector3((rnd() - 0.5) * 1.5, 0.3, (rnd() - 0.5) * 1.5), sz, new THREE.Color(1, 1, 1), 4, 0, rnd, chip);
    const d = fx.debris[0];
    const mesh = chip ? fx.chipMesh : fx.debMesh;

    const origRandom = Math.random;
    Math.random = () => { throw new Error('Math.random called during debris settling'); };
    try {
      fx.update(0);
      mesh.getMatrixAt(0, m);
      m.decompose(pos, prevQ, scl);
      let wasStill = false, stillAt = -1;
      for (let f = 1; f <= 180; f++) {
        fx.update(1 / 60);
        mesh.getMatrixAt(0, m);
        m.decompose(pos, nowQ, scl);
        if (d.still && !wasStill) {
          wasStill = true;
          stillAt = f;
          const snap = prevQ.angleTo(nowQ);
          if (snap > maxTransitionSnap) maxTransitionSnap = snap;
        }
        prevQ.copy(nowQ);
        if (wasStill && f - stillAt >= 10) break;
      }
      assert.ok(wasStill, `debris trial ${trial} became still`);
      assert.equal(d.settleActive, false, `debris trial ${trial} finished settling`);
      const ux = Math.abs(new THREE.Vector3(1, 0, 0).applyQuaternion(nowQ).y);
      const uy = Math.abs(new THREE.Vector3(0, 1, 0).applyQuaternion(nowQ).y);
      const uz = Math.abs(new THREE.Vector3(0, 0, 1).applyQuaternion(nowQ).y);
      if (trial % 3 < 2) {
        assert.ok(uy > 0.999, `flat/plank trial ${trial} settled on broad Y face (uy=${uy})`);
      } else {
        assert.ok(Math.max(ux, uy, uz) > 0.999, `cube trial ${trial} settled on a face`);
      }
    } finally {
      Math.random = origRandom;
    }
  }
  assert.ok(maxTransitionSnap < 0.05, `no instant snap on debris transition into still (max ${maxTransitionSnap} rad)`);
});

test('settled casing wakes cleanly when its supporting solid is removed', () => {
  const supFloor = { minX: -10, minY: -2, minZ: -10, maxX: 10, maxY: 0, maxZ: 10, surface: 'concrete' };
  const supLedge = { minX: -2, minY: 0, minZ: -2, maxX: 2, maxY: 1.5, maxZ: 2, surface: 'wood' };
  const solids = [supFloor, supLedge];
  const phys = { solids, groundY: () => 0, boxFree: () => true, los: () => true, raycast: () => false };
  const fx = new FX(new THREE.Scene(), {}, {}, phys, { qualityLevel: 'high', scene: new THREE.Scene(), physics: phys });
  const k = fx.casings.eject('rifle', new THREE.Vector3(0, 1.8, 0), new THREE.Vector3(0, 0, 0));
  for (let i = 0; i < 180; i++) fx.casings.update(1 / 60);
  assert.equal(k.still, true);
  assert.equal(k.settleActive, false);
  assert.equal(k.support, supLedge);

  solids.pop();
  for (let i = 0; i < 180; i++) fx.casings.update(1 / 60);
  assert.equal(k.support, supFloor);
  assert.equal(k.still, true);
  assert.equal(k.settleActive, false);
});
