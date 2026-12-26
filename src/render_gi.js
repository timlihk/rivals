// Baked indirect light for the loaded map: builds occupancy + surface-albedo voxels, runs the
// multi-bounce GPU bake (gi_bake.js), caches per-map results, uploads the 4-slice volume texture for
// the material hook (gi_shader.js) and every frame feeds the hook the current sun, adapts exposure to
// sky visibility and lights the view model at the camera.
//   game.gi.bake(game)       after a map (and its rain-cover map) is built
//   game.gi.frame(game, dt)  once per rendered frame, after the weather, before the post chain
import * as THREE from 'three';
import { RENDER, QUALITY } from './config_render.js';
import { fibonacciSphere, basisWeights, probeGrid, sampleVolume, exposureLift, adapt } from './gi_math.js';
import { voxelGrid, voxelizeColliders, addCoverSlab, addGround } from './gi_voxels.js';
import { buildAlbedoVolume } from './gi_albedo.js';
import { bakeVolume } from './gi_bake.js';
import { GI_UNIFORMS, hookTree } from './gi_shader.js';
import { ViewmodelLight } from './viewmodel_light.js';
import { isBoundaryWall } from './weather_cover.js';
import { MOMENT, momentFor, DAY, dayFor } from './local_exposure.js';

const _v = new THREE.Vector3(), _d = new THREE.Vector3();
const SOFT_OFF = /[?&]soft=0(&|$)/.test(globalThis.location?.search || ''); // measurement switch
const REHOOK = 1.5; // s between checks for newly added materials (the soldier, swapped props)
const BAKE_CACHE_MAX = 5;

// The four read-back volumes side by side along x: row (j, k) = A | B | C | D.
const volumeTexture = (out, g) => {
  const rowB = g.nx * 4, rows = g.ny * g.nz, slices = out.length;
  const data = new Uint8Array(rowB * slices * rows);
  for (let r = 0; r < rows; r++) for (let s = 0; s < slices; s++) data.set(out[s].subarray(r * rowB, (r + 1) * rowB), (r * slices + s) * rowB);
  const t = new THREE.Data3DTexture(data, g.nx * slices, g.ny, g.nz);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
};

// Highest surface worth probing: collider tops and the rain-cover heights inside the play area.
function topOf(game) {
  const b = game.map.bounds;
  let top = 6;
  for (const c of game.physics.solids) {
    if (isBoundaryWall(c) || c.maxX < b.minX || c.minX > b.maxX || c.maxZ < b.minZ || c.minZ > b.maxZ) continue;
    top = Math.max(top, c.maxY);
  }
  const cv = game.weather && game.weather.grid;
  if (cv) for (const h of cv.h) top = Math.max(top, Math.min(h, 30));
  return top + 1.5;
}

// Colour of light that has bounced off the surroundings, relative to the sky light it replaces: the
// ground's albedo under sun + sky, divided by the sky's own colour (each normalised to unit luminance).
function interreflectionTint(ground, skyE, sunC) {
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const sky = skyE || [1, 1, 1], sc = [sunC.r, sunC.g, sunC.b];
  const lit = ground.map((a, i) => a * (sc[i] / lum(sc) + sky[i] / lum(sky)));
  const t = lit.map((v, i) => (v / lum(lit)) / (sky[i] / lum(sky)));
  return new THREE.Color(...t.map((v) => Math.min(1.8, Math.max(0.5, v))));
}

function readGiParam() {
  if (typeof location === 'undefined') return null;
  try { return new URLSearchParams(location.search).get('gi'); } catch { return null; }
}

export function createGI(renderer) {
  const cfg = RENDER.gi;
  const giParam = readGiParam();
  const legacySingle = giParam === 'single';
  const urlMode = giParam === '0' || giParam === 'off' ? 0 : giParam === '1' ? 1 : giParam === '2' ? 2 : null;
  const dirs = fibonacciSphere(cfg.rays);
  const W = basisWeights(dirs, cfg.downWeight);
  // L0 visibility ratio of a probe on open ground (upper half open, lower half blocked by the floor)
  const openRatio = 0.5 / (W.w0 * W.wMax);
  const _tint = new THREE.Color(), _one = new THREE.Color(1, 1, 1), _ahead = new THREE.Vector3();
  const viewLight = new ViewmodelLight();
  const bakeCache = new Map();
  const gi = {
    grid: null, dataA: null, tex: null, ms: 0, mode: 0, ev: 0, rehook: 0, ok: false,
    timings: null,
    debug: { mode: urlMode, adapt: true }, // tests / screenshots / ?gi=: force the GI mode, freeze eye adaptation
    clearCache() { bakeCache.clear(); },
    bake(game) {
      const t0 = performance.now();
      const mapCfg = { ...RENDER.gi, ...(game.map.gi || {}) };
      if (legacySingle) Object.assign(mapCfg, { bounces: 1, blockedVis: 0.3, wallFloor: 0.3, localOcc: 0, skyBounceK: 0, downWeight: 0.35, albedo: 0.85 });
      const g = probeGrid(game.map.bounds, topOf(game), mapCfg);
      const L = game.lighting, gr = L.ground || [0.3, 0.3, 0.3];
      const bounces = Math.max(1, Math.min(3, mapCfg.bounces ?? 3));
      const cacheKey = [
        game.mapKey || '', L.sunDir.x.toFixed(2), L.sunDir.y.toFixed(2), L.sunDir.z.toFixed(2),
        bounces, g.nx, g.ny, g.nz, mapCfg.voxel, legacySingle ? 's' : 'm',
      ].join('|');

      let out = null, vg = null, tint = null;
      let voxelsMs = 0, albedoMs = 0, gpuMs = 0, uploadMs = 0, cached = false;
      const hit = bakeCache.get(cacheKey);
      if (hit) {
        bakeCache.delete(cacheKey);
        bakeCache.set(cacheKey, hit);
        out = hit.out; vg = hit.vg; tint = hit.tint;
        cached = true;
      } else {
        const tv0 = performance.now();
        vg = voxelGrid(g, mapCfg.voxel);
        voxelizeColliders(vg, game.physics.solids);
        addCoverSlab(vg, game.weather && game.weather.grid);
        addGround(vg, 0);
        voxelsMs = performance.now() - tv0;

        const ta0 = performance.now();
        const voxRgba = legacySingle ? null : buildAlbedoVolume(vg, game.world, gr, mapCfg.albedoChroma ?? 1.2);
        albedoMs = performance.now() - ta0;

        const tg0 = performance.now();
        const bakeCfg = { ...mapCfg, blockedVis: 0, bounces };
        const uniformAlb = gr.map((a) => a * mapCfg.albedo);
        out = bakeVolume(renderer, { pgrid: g, vgrid: vg, voxRgba, dirs, sunDir: L.sunDir, albedo: uniformAlb, cfg: bakeCfg });
        gpuMs = performance.now() - tg0;
        tint = interreflectionTint(gr, L.skyE, L.sun.color);
        if (out) {
          if (bakeCache.size >= BAKE_CACHE_MAX) bakeCache.delete(bakeCache.keys().next().value);
          bakeCache.set(cacheKey, { out, vg, tint });
        }
      }

      gi.vg = vg;
      gi.tint = tint || interreflectionTint(gr, L.skyE, L.sun.color);
      if (gi.tex) gi.tex.dispose();
      gi.tex = null;
      gi.ok = !!out;
      if (out) {
        const tu0 = performance.now();
        gi.tex = volumeTexture(out, g);
        uploadMs = performance.now() - tu0;
        const cellScale = Math.min(1.25, Math.max(0.8, g.cell));
        GI_UNIFORMS.giVol.value = gi.tex;
        GI_UNIFORMS.giEdge.value = 0.5 / g.nx;
        GI_UNIFORMS.giMin.value.set(g.x0, g.y0, g.z0);
        GI_UNIFORMS.giSize.value.set(1 / (g.nx * g.cell), 1 / (g.ny * g.cellY), 1 / (g.nz * g.cell));
        GI_UNIFORMS.giW.value.x = W.w0; GI_UNIFORMS.giW.value.y = W.w1[1];
        GI_UNIFORMS.giW.value.z = mapCfg.normalOffset * cellScale;
        GI_UNIFORMS.giParams.value.set(
          mapCfg.viewOffset * cellScale,
          legacySingle ? 0 : (mapCfg.localOcc ?? 0.42),
          legacySingle ? 0 : (mapCfg.skyBounceK ?? 0.95),
          0
        );
        gi.grid = g; gi.dataA = out[0]; gi.data = out;
      } else {
        gi.grid = null; gi.dataA = null;
      }
      viewLight.reset(game);
      hookTree(game.scene);
      gi.rehook = REHOOK;
      gi.ms = performance.now() - t0;
      gi.timings = {
        voxelsMs: +voxelsMs.toFixed(2), albedoMs: +albedoMs.toFixed(2),
        gpuMs: +gpuMs.toFixed(2), uploadMs: +uploadMs.toFixed(2),
        totalMs: +gi.ms.toFixed(2), cached,
        probes: g.nx * g.ny * g.nz, voxels: vg.nx * vg.ny * vg.nz,
      };
    },
    // Isotropic sky visibility at a world point, 1 = as open as flat ground under the sky.
    visAt(x, y, z) {
      if (!gi.dataA) return 1;
      return Math.min(1, sampleVolume(gi.grid, gi.dataA, x, y, z, 0) / (W.w0 * openRatio));
    },
    frame(game, dt) {
      const U = GI_UNIFORMS, L = game.lighting, sun = L.sun;
      gi.rehook -= dt;
      if (gi.rehook <= 0) { gi.rehook = REHOOK; hookTree(game.scene); }
      const q = QUALITY[game.qualityLevel] || QUALITY.high;
      gi.mode = gi.ok ? (gi.debug.mode ?? q.gi) : 0;
      U.giMode.value = gi.mode;
      U.giSun.value.copy(sun.color).multiplyScalar(sun.intensity * cfg.bounceK);
      U.giSunDir.value.copy(L.sunDir);
      const base = game.weather && game.weather.base ? game.weather.base.sunI : sun.intensity;
      const sunFrac = Math.min(1, sun.intensity / Math.max(base, 1e-3));
      U.giFogSun.value.copy(sun.color).multiplyScalar(RENDER.fog.sunK * sunFrac);
      const ux = game.post && game.post.ultra;
      if (ux) { // light shafts only under a real sun; depth of field follows the aim
        ux.sunFrac = sunFrac;
        ux.dof = !!game.settings.dof;
        game.post.setTaa?.(game.settings.taa); // the `taa` setting (src/post.js; ultra reads it from there)
        ux.inMatch = game._inMatch() && !game.paused;
        ux.ads = game.arsenal && ux.inMatch ? game.arsenal.ads || 0 : 0;
      }
      // deep-interior ambient residual: ground-coloured in sun, neutral grey under cloud
      _tint.copy(_one).lerp(gi.tint || _one, Math.min(1, sun.intensity / Math.max(base, 1e-3)));
      const floorK = legacySingle ? 0.3 : (cfg.wallFloor ?? 0.04);
      U.giAmb.value.copy(_tint).multiplyScalar(floorK);
      // large maps: the sun's shadow box follows the camera; past its edge the baked sun visibility shades
      const f = L.follow;
      if (f && f.on) {
        const c = game.camera.position;
        if (f.ahead) { game.camera.getWorldDirection(_ahead); L.followAt(c.x + _ahead.x * f.ahead, c.z + _ahead.z * f.ahead); }
        else L.followAt(c.x, c.z);
        U.giShadow.value.set(f.cx, f.cz, f.half * RENDER.shadow.fadeFrom, f.half * 0.97);
      } else U.giShadow.value.w = 0;
      U.giShadowK.value = sun.shadow.intensity;
      MOMENT.value = momentFor(game.state, game.timeScale);
      DAY.value = dayFor(sunFrac); // the display passes' shade reference holds under the map's own sun only
      { // soft sun shadows: the penumbra in texels per unit of shadow depth, for the map and box in force
        const S = RENDER.shadow.soft, sc = sun.shadow.camera, texel = (sc.right - sc.left) / sun.shadow.mapSize.x, range = sc.far - sc.near;
        U.giPen.value.set(q.softSun && !SOFT_OFF && texel > 0 ? range * S.angle / texel : 0, S.max, S.search, S.slope * texel / range);
      }
      gi._adapt(game, dt);
    },
    // Eye adaptation and the weapon's sky light from the volume around the eye and along the view.
    _adapt(game, dt) {
      const ec = RENDER.exposure, cam = game.camera;
      const inMatch = game._inMatch();
      let vis = 1, eyeVis = 1;
      if (gi.dataA && inMatch) {
        const e = cam.position;
        cam.getWorldDirection(_d);
        eyeVis = gi.visAt(e.x, e.y, e.z);
        let s = eyeVis * 0.4;
        for (const a of ec.ahead) { _v.copy(_d).multiplyScalar(a).add(e); s += gi.visAt(_v.x, _v.y, _v.z) * (0.6 / ec.ahead.length); }
        vis = s;
      }
      GI_UNIFORMS.giFog.value.w = eyeVis;
      gi.ev = gi.debug.adapt && !game.post?.metering ? adapt(gi.ev, exposureLift(vis, ec) * (game.weather?.p?.adaptK ?? 1), ec.up, ec.down, Math.min(dt, 0.1)) : 0;
      const r = game.renderer, wx = game.weather;
      const base = wx && wx.base ? wx.expBase : r.toneMappingExposure;
      r.toneMappingExposure = Math.max(r.toneMappingExposure, base * Math.pow(2, gi.ev));
      if (inMatch) viewLight.frame(game, gi, GI_UNIFORMS, cfg, eyeVis, dt);
      else viewLight.fresh = true;
    },
  };
  return gi;
}
