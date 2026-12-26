// REALFX Item 3: material-accurate breakable debris & rubble + glossy/translucent sun-sparkling glass shards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import * as THREE from 'three';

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
const { DxVisuals, resolveDebrisMaterial } = await import('../src/destruct_fx.js');
const { DESTRUCT } = await import('../src/config_world.js');
const { CONTACT } = await import('../src/config_contacts.js');
console.warn = warn;

const floor = { minX: -30, minY: -2, minZ: -30, maxX: 30, maxY: 0, maxZ: 30, surface: 'concrete' };
const PHYS = { solids: [floor], groundY: () => 0, boxFree: () => true, los: () => true, raycast: () => false };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function mkEnv(q = 'high') {
  const scene = new THREE.Scene();
  const game = {
    scene,
    M: {},
    qualityLevel: q,
    physics: PHYS,
    lighting: { sunDir: V(0.5, 0.7, -0.5).normalize(), sun: { intensity: 4 } },
    weather: { base: { sunI: 4 } },
  };
  const fx = new FX(scene, {}, {}, PHYS, game);
  game.fx = fx;
  const dx = new DxVisuals(game);
  dx.onMap(4, 12);
  return { fx, dx, game, scene };
}

test('resolveDebrisMaterial maps prop looks and fallback surfaces to wood/metal/concrete/ceramic/plastic/glass', () => {
  assert.equal(typeof resolveDebrisMaterial, 'function', 'resolveDebrisMaterial is exported');
  assert.equal(resolveDebrisMaterial(DESTRUCT.heavy.props.vending.look, 'metal'), 'metal');
  assert.equal(resolveDebrisMaterial(DESTRUCT.heavy.props.booth.look, 'metal'), 'metal');
  assert.equal(resolveDebrisMaterial(DESTRUCT.heavy.props.planter.look, 'stone'), 'concrete');
  assert.equal(resolveDebrisMaterial(DESTRUCT.heavy.props.barrierWater.look, 'plastic'), 'plastic');
  assert.equal(resolveDebrisMaterial(DESTRUCT.pot.look, null), 'ceramic');
  assert.equal(resolveDebrisMaterial(DESTRUCT.crockery.look, null), 'ceramic');
  assert.equal(resolveDebrisMaterial(DESTRUCT.cone.look, null), 'plastic');
  assert.equal(resolveDebrisMaterial(DESTRUCT.bin.look, 'metal'), 'metal');
  assert.equal(resolveDebrisMaterial(DESTRUCT.heavy.props.bench.look, 'wood'), 'wood');
  // Fallback purely from prop collider surface when look is omitted
  assert.equal(resolveDebrisMaterial(null, 'metal'), 'metal');
  assert.equal(resolveDebrisMaterial(null, 'steel'), 'metal');
  assert.equal(resolveDebrisMaterial(null, 'concrete'), 'concrete');
  assert.equal(resolveDebrisMaterial(null, 'stone'), 'concrete');
  assert.equal(resolveDebrisMaterial(null, 'ceramic'), 'ceramic');
  assert.equal(resolveDebrisMaterial(null, 'plastic'), 'plastic');
  assert.equal(resolveDebrisMaterial(null, 'wood'), 'wood');
});

test('rubble uses one instanced mesh with per-instance material attributes, never dropping brown wood for metal/concrete/ceramic/plastic', () => {
  const { dx } = mkEnv('high');
  assert.equal(dx.group.children.length, 6, 'destruct group keeps 6 instanced meshes (cracks, two kinds of pane remnant, glass blades and dice, rubble)');
  assert.equal(dx.rubble.material.color.getHex(), 0xffffff, 'rubble base material is neutral white, not brown wood');
  const matAttr = dx.rubble.geometry.getAttribute('aRubbleMat');
  assert.ok(matAttr && matAttr.itemSize === 4, 'rubble geometry carries per-instance aRubbleMat (roughness, metalness, grainMix, glint)');

  const box = { minX: -0.5, minY: 0, minZ: -0.4, maxX: 0.5, maxY: 1.8, maxZ: 0.4 };
  const readMat = (idx) => [matAttr.getX(idx), matAttr.getY(idx), matAttr.getZ(idx), matAttr.getW(idx)];

  // Metal vending machine
  const n0 = dx.rubble.count;
  dx.breakProp(box, 101, V(0, 0, 1), false, DESTRUCT.heavy.props.vending.look, 'metal');
  assert.ok(dx.rubble.count > n0, 'vending drops rubble');
  const [mRough, mMetal, mGrain] = readMat(n0);
  assert.ok(mMetal >= 0.5, `metal rubble metalness=${mMetal} >= 0.5`);
  assert.ok(mRough <= 0.5, `metal rubble roughness=${mRough} <= 0.5`);
  assert.equal(mGrain, 0, 'metal rubble does not show wood grain');

  // Concrete planter
  const n1 = dx.rubble.count;
  dx.breakProp(box, 102, V(0, 0, 1), false, DESTRUCT.heavy.props.planter.look, 'stone');
  assert.ok(dx.rubble.count > n1, 'planter drops rubble');
  const [cRough, cMetal, cGrain] = readMat(n1);
  assert.equal(cMetal, 0, 'concrete rubble is non-metallic');
  assert.ok(cRough >= 0.85, `concrete rubble roughness=${cRough} >= 0.85`);
  assert.equal(cGrain, 0, 'concrete rubble does not show wood grain');

  // Ceramic pot
  const n2 = dx.rubble.count;
  dx.breakProp(box, 103, V(0, 0, 1), false, DESTRUCT.pot.look, null);
  assert.ok(dx.rubble.count > n2, 'ceramic pot drops rubble');
  const [kRough, , kGrain] = readMat(n2);
  assert.ok(kRough <= 0.35, `ceramic rubble is glossy (roughness=${kRough})`);
  assert.equal(kGrain, 0, 'ceramic rubble does not show wood grain');

  // Plastic water barrier
  const n3 = dx.rubble.count;
  dx.breakProp(box, 104, V(0, 0, 1), false, DESTRUCT.heavy.props.barrierWater.look, 'plastic');
  assert.ok(dx.rubble.count > n3, 'plastic barrier drops rubble');
  const [pRough, pMetal, pGrain] = readMat(n3);
  assert.equal(pMetal, 0, 'plastic rubble is non-metallic');
  assert.ok(pRough >= 0.3 && pRough <= 0.55, `plastic rubble semi-gloss roughness=${pRough}`);
  assert.equal(pGrain, 0, 'plastic rubble does not show wood grain');

  // Wood crate still keeps wood grain
  const n4 = dx.rubble.count;
  dx.breakProp(box, 105, V(0, 0, 1), false, null, 'wood');
  assert.ok(dx.rubble.count > n4, 'wood crate drops rubble');
  const [wRough, wMetal, wGrain] = readMat(n4);
  assert.equal(wMetal, 0);
  assert.ok(wRough >= 0.78);
  assert.equal(wGrain, 1, 'wood rubble keeps wood grain');
});

test('glass shards use glossy, low-roughness, slightly translucent, sun-sparkling material with longer life and pooled cap', () => {
  const { fx, dx } = mkEnv('high');
  assert.ok(DESTRUCT.glassLife[0] >= 2.5, `glassLife base ${DESTRUCT.glassLife[0]} >= 2.5 s`);
  assert.ok(fx.shardMesh && fx.shardMesh.isInstancedMesh, 'fx.shardMesh instanced mesh exists');
  assert.equal(fx.shardMesh.count, 0, '0 glass shards drawn at rest');
  const sm = fx.shardMesh.material;
  assert.ok(sm.roughness <= 0.12, `glass shard roughness=${sm.roughness} <= 0.12`);
  assert.equal(sm.transparent, true, 'glass shard material is slightly translucent');
  assert.ok(sm.opacity >= 0.3 && sm.opacity <= 0.85, `glass shard opacity=${sm.opacity} in [0.3, 0.85]`);

  dx.shards(V(0, 1.5, 0), 'z', 1.2, 1.4, V(0, 0, 1), 777);
  fx.update(1 / 60);
  assert.ok(fx.shardMesh.count > 0, 'shattered pane populates shardMesh');
  assert.equal(fx.chipMesh.count, 0, 'glass shards do not fall back to matte chipMesh');
  assert.equal(fx.debris.length + fx.debPool.length, fx.maxDebris, 'glass shards share the existing debris pool');

  // Survive past 2.0 s
  for (let i = 0; i < 120; i++) fx.update(1 / 60);
  assert.ok(fx.shardMesh.count > 0, 'glass shards still alive after 2.0 s');

  // Reset returns all shards to pool
  fx.reset();
  assert.equal(fx.shardMesh.count, 0);
  assert.equal(fx.debris.length, 0);
  assert.equal(fx.debPool.length, fx.maxDebris);
});

test('glass debris has distinct higher bounce and lower friction than concrete debris in contactTick', () => {
  assert.ok(CONTACT.debrisMaterials?.glass, 'CONTACT.debrisMaterials.glass exists');
  assert.ok(CONTACT.debrisMaterials?.concrete, 'CONTACT.debrisMaterials.concrete exists');
  assert.ok(CONTACT.debrisMaterials.glass.bounce > CONTACT.debrisMaterials.concrete.bounce);
  assert.ok(CONTACT.debrisMaterials.glass.slide > CONTACT.debrisMaterials.concrete.slide);

  const run = (mat) => {
    const { fx } = mkEnv('high');
    fx.addDebris(V(0, 1.2, 0), V(3.0, 0, 0), V(0.06, 0.01, 0.06), new THREE.Color(1, 1, 1), 5, 0, () => 0.5, true, mat);
    let maxBounceY = 0, bounced = false;
    for (let f = 0; f < 180; f++) {
      fx.update(1 / 60);
      const d = fx.debris[0];
      if (!d) break;
      if (d.v.y > 0.2) bounced = true;
      if (bounced && d.p.y > maxBounceY) maxBounceY = d.p.y;
    }
    return { maxBounceY, finalX: fx.debris[0]?.p.x ?? 0 };
  };
  const g = run('glass'), c = run('concrete');
  assert.ok(g.maxBounceY > c.maxBounceY + 0.08, `glass bounced higher (${g.maxBounceY.toFixed(3)} vs ${c.maxBounceY.toFixed(3)})`);
  assert.ok(g.finalX > c.finalX + 0.3, `glass skittered farther (${g.finalX.toFixed(3)} vs ${c.finalX.toFixed(3)})`);
});

test('replicated material-accurate break is deterministic (zero Math.random)', () => {
  const run = () => {
    const { dx, fx } = mkEnv('high');
    const rnd = Math.random;
    Math.random = () => { throw new Error('Math.random in replicated break'); };
    try {
      dx.breakProp({ minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 1.8, maxZ: 0.8 }, 4242, V(1, 0, 0), false, DESTRUCT.heavy.props.vending.look, 'metal');
      dx.shards(V(2, 1.5, 0), 'z', 1, 1.2, V(0, 0, 1), 4243);
    } finally { Math.random = rnd; }
    return {
      rubbleMat: Array.from(dx.rubble.geometry.getAttribute('aRubbleMat').array.slice(0, dx.rubble.count * 4)),
      rubbleCol: Array.from(dx.rubble.instanceColor.array.slice(0, dx.rubble.count * 3)),
      debrisMats: fx.debris.map((d) => d.material),
    };
  };
  const A = run(), B = run();
  assert.deepEqual(A, B);
  assert.ok(A.debrisMats.includes('metal') && A.debrisMats.includes('glass'));
});
