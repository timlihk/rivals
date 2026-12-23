// Photographed skies of the maps (src/photo_sky.js) and the scanned leaves of the shared vegetation (src/flora_scan.js).
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { mapSun, PHOTO_SKY, PHOTO_SKY_MAPS } from '../src/photo_sky_config.js';
import { photoUniforms, photoSkyDome } from '../src/photo_sky.js';
import { REAL_SKY_META } from '../src/real_sky_meta.js';
import { REAL_MAPS } from '../src/real_maps.js';
import { skyModule } from '../tools/real-skies.mjs';
import { warpElevation } from '../tools/real/sky_warp.mjs';
import { SPRAY, sprayCard, trackLeaf, setFloraLeaves, leafUniforms } from '../src/flora_scan.js';
import { rng } from '../src/namwai_geo.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const skies = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/real_skies.json'), 'utf8'));

test('photo sky: the sun baked into each photograph is the sun of the map', async () => {
  const { DAYLIGHT } = await import('../src/pier_sky.js');
  const suns = {
    pier: DAYLIGHT.pier.dir, town: DAYLIGHT.town.dir,
    port: (await import('../src/port_sky.js')).PORT_SUN, bridge: (await import('../src/bridge_sky.js')).BRIDGE_SUN,
    school: (await import('../src/school_fx.js')).SC_SUN, namwai: (await import('../src/namwai_sky.js')).NW_SUN,
    oceanpark: (await import('../src/oceanpark_sky.js')).PARK_SUN, hkcentral: (await import('../src/hk_sky.js')).CENTRAL_SUN,
  };
  assert.deepEqual(Object.keys(suns).sort(), [...PHOTO_SKY_MAPS].sort());
  for (const [map, dir] of Object.entries(suns)) {
    assert.ok(dir.dot(new THREE.Vector3(...mapSun(map))) > 0.99999, map + ' config sun');
    assert.ok(dir.dot(new THREE.Vector3(...REAL_SKY_META[map].sunDir).normalize()) > 0.9999, map + ' baked sun');
  }
});

test('photo sky: every map has its picture in both tiers within its download budget, and the module is current', () => {
  for (const map of PHOTO_SKY_MAPS) {
    const size = (tier) => fs.statSync(path.join(ROOT, 'assets', REAL_MAPS[map].dir, tier, 'sky.ktx2')).size;
    assert.ok(size('full') < 3.2e6, map + ' full'); assert.ok(size('tablet') < 0.9e6, map + ' tablet');
    assert.ok(PHOTO_SKY[map].gain > 0 && PHOTO_SKY[map].blend > 0, map);
    assert.equal(skies.sources[skies.skies[map].id].licence, 'CC0 1.0', map);
  }
  assert.equal(skyModule(skies.skies), fs.readFileSync(path.join(ROOT, 'src/real_sky_meta.js'), 'utf8'));
});

test('photo sky: the elevation stretch keeps horizon and zenith, meets the sun and never folds', () => {
  for (const s of Object.values(skies.skies)) {
    const at = (e) => warpElevation(e, s.mapSunEl, s.photoSunEl);
    assert.equal(at(-3), -3); assert.equal(at(0), 0); assert.equal(at(90), 90);
    assert.ok(Math.abs(at(s.mapSunEl) - s.photoSunEl) < 1e-6);
    for (let e = 0; e < 90; e += 0.5) assert.ok(at(e + 0.5) > at(e), `${s.id} at ${e}`);
  }
});

test('photo sky: the dome reads the photograph and keeps the weather veil of the generated one', () => {
  const u = photoUniforms('pier', new THREE.Texture(), new THREE.Vector3(...mapSun('pier')), [0.5, 0.6, 0.7]);
  const m = photoSkyDome(u, 'void main(){}', null, 64);
  assert.match(m.fragmentShader, /min\(photoGrad\(d\)/);
  assert.equal(m.uniforms.psPhoto, u.psPhoto);
  assert.ok(u.psK.value.y > 0);
});

test('flora: a spray stands on its twig, points out of the crown and has the length asked for', () => {
  const rnd = rng(4), d = [1, 0, 0]; let out = 0;
  for (let i = 0; i < 200; i++) {
    const P = sprayCard(rnd, [5, 5, 5], d, 0.6), mid = (a, b) => a.map((v, k) => (v + b[k]) / 2);
    const foot = mid(P[0], P[1]), tip = mid(P[2], P[3]);
    assert.ok(Math.abs(Math.hypot(...tip.map((v, k) => v - foot[k])) - 0.6) < 1e-9);
    assert.ok(mid(foot, tip).every((v) => Math.abs(v - 5) < 1e-9));
    out += tip[0] - foot[0];
  }
  assert.ok(out / 200 > 0.35, 'most of its length points outward');
  assert.ok(SPRAY.share ** 2 * SPRAY.count < 0.85, 'less leaf area to draw than the cards it replaced');
});

test('flora: a scanned set goes onto the material and its clones, and comes off again without a trace', () => {
  const painted = new THREE.Texture(), lu = leafUniforms(), neutral = lu.nwLeafN.value;
  const m = trackLeaf(new THREE.MeshStandardMaterial({ map: painted, alphaTest: 0.4, roughness: 0.82 }), 'test', 'broad', lu), c = m.clone();
  const maps = { broad: Object.assign(new THREE.Texture(), { image: { width: 512, height: 512 } }), broadn: new THREE.Texture() };
  setFloraLeaves('test', maps);
  for (const x of [m, c]) { assert.equal(x.map, maps.broad); assert.ok(x.alphaTest < 0.4); }
  assert.equal(lu.nwLeafN.value, maps.broadn); assert.ok(lu.nwLeafK.value.x > 0); assert.equal(lu.nwLeafK.value.y, 512);
  setFloraLeaves('test', null);
  for (const x of [m, c]) { assert.equal(x.map, painted); assert.equal(x.alphaTest, 0.4); assert.equal(x.roughness, 0.82); }
  assert.equal(lu.nwLeafN.value, neutral); assert.equal(lu.nwLeafK.value.x, 0);
});
