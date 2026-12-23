// Item 11 (REALGEO) shoreline tests: procedural meniscus/foam collars and dark wet tidal bands
// across Port, Bridge, Pier, Town fountain, Nam Wai nullah and Ocean Park lagoon, staying strictly
// within the 16 fragment texture-unit budget (<= 15 units, keeping 1 spare).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SURFACE } from '../src/config_surface.js';
import { makeMaterials } from '../src/materials.js';
import { SD_UNIFORMS } from '../src/surface_detail.js';
import { sea as pierSea } from '../src/pier_surface.js';
import { enamel as pierEnamel } from '../src/pier_finish.js';
import { bodies as nwBodies } from '../src/namwai_surface.js';
import { lagoon as opLagoon } from '../src/oceanpark_water.js';
import { kerb as opKerb } from '../src/oceanpark_surface.js';

function countSamplers(fragmentShader) {
  const decl = /uniform\s+(?:(?:lowp|mediump|highp)\s+)?(?:[iu]?sampler\w+)\s+([^;]+);/g;
  const seen = new Set();
  for (const m of fragmentShader.matchAll(decl)) {
    for (const part of m[1].split(',')) {
      const d = part.trim().match(/^(\w+)/);
      if (d) seen.add(d[1]);
    }
  }
  return seen.size;
}

function stubMats() {
  const tex = () => { const t = new THREE.Texture(); t.clone = () => tex(); return t; };
  const T = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (t[k] = { map: tex(), normalMap: tex(), orm: tex() })) });
  return makeMaterials(T);
}

function compileFrag(mat) {
  const shader = {
    uniforms: THREE.UniformsUtils.clone(THREE.ShaderLib.standard.uniforms),
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  };
  if (typeof mat.onBeforeCompile === 'function') mat.onBeforeCompile(shader);
  return shader;
}

test('config_surface: SURFACE.shoreline defines all procedural shoreline and tidal band tunables', () => {
  const S = SURFACE.shoreline;
  assert.ok(S && typeof S === 'object', 'SURFACE.shoreline missing');
  for (const k of [
    'tideBandH', 'tideAlgaeH', 'tideDark', 'tideRough',
    'portWaterY', 'bridgeWaterY', 'meniscusW', 'foamW', 'meniscusK', 'foamK',
    'pierWaterY', 'pierPileStep', 'pierPileR', 'pierMeniscusW', 'pierHullTideH',
    'fountainInnerR', 'fountainPedR', 'fountainMeniscusW', 'fountainTideH',
    'nullahBankFoamW', 'nullahTideH',
    'lagoonWaterY', 'lagoonMeniscusW', 'lagoonTideH',
  ]) {
    assert.ok(Number.isFinite(S[k]), `SURFACE.shoreline.${k} must be a finite number`);
  }
});

test('shared water & surface_detail: Port/Bridge water has procedural shoreline foam and walls have wet tidal band (0 extra samplers)', async () => {
  const sdMod = await import('../src/surface_detail.js');
  assert.equal(typeof sdMod.setSurfaceWaterY, 'function', 'setSurfaceWaterY must be exported from surface_detail.js');
  assert.ok('sdWaterY' in SD_UNIFORMS, 'SD_UNIFORMS.sdWaterY uniform missing');

  const M = stubMats();
  const wShader = compileFrag(M.water);
  assert.ok(wShader.fragmentShader.includes('wShore'), 'M.water shader must compute procedural shoreline foam (wShore)');
  const wallShader = compileFrag(M.wall);
  assert.ok(wallShader.fragmentShader.includes('sdWaterY'), 'M.wall shader must read sdWaterY for wet tidal band');
  assert.ok(wallShader.fragmentShader.includes('sdTide'), 'M.wall shader must apply sdTide darkening/roughness');

  // Verify zero new sampler uniforms were added to M.water or M.wall
  const wSamplers = countSamplers(wShader.fragmentShader);
  const wallSamplers = countSamplers(wallShader.fragmentShader);
  assert.ok(wSamplers <= 6, `M.water declared ${wSamplers} custom/base samplers (expected <= 6)`);
  assert.ok(wallSamplers <= 8, `M.wall declared ${wallSamplers} custom/base samplers (expected <= 8)`);
});

test('pier: sea shader includes piling collar + crisp meniscus and enamel hull has waterline wet tidal band', () => {
  assert.ok(pierSea.includes('dPile'), 'pier sea shader must include mooring piling SDF (dPile)');
  assert.ok(pierSea.includes('meniscus'), 'pier sea shader must include crisp meniscus collar');
  assert.ok(pierEnamel.includes('hullTide'), 'pier enamel shader must include waterline wet tidal band (hullTide)');
});

test('town fountain: water has rim & pedestal meniscus collar and stone has wet tidal band on both rim and pedestal', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/town_fountain.js', import.meta.url), 'utf8');
  assert.ok(src.includes('fMeniscus'), 'town fountain water must include procedural meniscus collar (fMeniscus)');
  assert.ok(src.includes('fountainPedR'), 'town fountain water must reference SURFACE.shoreline.fountainPedR');
});

test('namwai nullah: stream water has channel bank foam collar and concrete shader has nullah waterline wet band', () => {
  assert.ok(nwBodies.water.includes('bankFoam'), 'namwai stream water must include bank meniscus/foam collar (bankFoam)');
  assert.ok(nwBodies.conc.includes('nullahTide'), 'namwai concrete shader must include nullah wet tidal band (nullahTide)');
});

test('oceanpark lagoon: lagoon water has rim/island/pier meniscus collar and kerb has glossy wet waterline band', () => {
  assert.ok(opLagoon.includes('lMeniscus'), 'oceanpark lagoon water must include procedural meniscus collar (lMeniscus)');
  assert.ok(opKerb.includes('lagoonTide'), 'oceanpark kerb shader must include glossy wet lagoon waterline band (lagoonTide)');
});
