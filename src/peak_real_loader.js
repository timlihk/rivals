// Scanned-surface loader (every map in src/real_maps.js): turns a map's optional '<prefix>-<tier>-<group>'
// packs into GPU textures.
//   - the codec pack is fetched (hash-verified) when the first group arrives
//   - each texture is transcoded in the worker and uploaded on its own frame, so a pack never stalls a frame
//     with more than one upload
//   - a surface switches over only when all three of its maps are on the GPU, then fades in over FADE_S
//   - a photographed sky or scanned leaf set goes through the map's hooks (src/real_hooks.js) when that map is
//     on show, and again after every rebuild of it
//   - leaving the map (or a texture tier change) puts every surface back on the procedural look and frees the
//     GPU copies
// Any failure (no compressed format, codec timeout, missing file) leaves the procedural look in place.
// Stats: game.realScan (also game.peakReal, the pilot's name): { map, tier, surfaces, sky, leaves, failed, ms }.
import * as THREE from 'three';
import { FADE_S, UPLOAD_GATE } from './peak_real_config.js';
import { realMap, mapSurfaceKeys, REAL_SURFACE_KEYS } from './real_maps.js';
import { realHooks } from './real_hooks.js';
import { parseRealPack } from './peak_real_packs.js';
import { openRealCodec } from './peak_real_codec.js';
import { setSurfaceMaps, clearSurface, surfaceReady, stepFades } from './peak_real_state.js';

const CHANNELS = Object.freeze({ col: THREE.SRGBColorSpace, nor: THREE.NoColorSpace, orh: THREE.NoColorSpace });
const nextFrame = () => new Promise((resolve) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => resolve()) : setTimeout(resolve, 16)));

function levelsOf(tex) {
  const { width, height } = tex.image;
  return 1 + Math.floor(Math.log2(Math.max(width, height)));
}

// One transcoded texture, checked (a real compressed format with its whole mip chain) and set up for sampling.
function prepare(tex, renderer, colorSpace, sky, clamp = sky) {
  if (!tex?.isCompressedTexture || tex.format === THREE.RGBAFormat || tex.mipmaps.length !== levelsOf(tex) ||
      Math.max(tex.image.width, tex.image.height) > renderer.capabilities.maxTextureSize) {
    tex?.dispose();
    throw new Error('unsupported KTX2 output');
  }
  Object.assign(tex, { generateMipmaps: false, flipY: false, colorSpace, wrapS: clamp && !sky ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping,
    wrapT: clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping,
    anisotropy: Math.min(sky ? 8 : 4, renderer.capabilities.getMaxAnisotropy()) });
  tex.needsUpdate = true;
  return tex;
}

// Frame clock for the upload gate: the duration of the last frame and frames since the last upload.
export function createUploadGate(live, gate = UPLOAD_GATE) {
  let last = 0, dt = 0, since = gate.every;
  return {
    tick(now) { dt = last ? now - last : 0; last = now; since++; },
    open() { return !live() || (since >= gate.every && dt > 0 && dt <= gate.frameMs); },
    took() { since = 0; },
  };
}

async function upload(renderer, tex, gate) {
  do { await nextFrame(); } while (gate && !gate.open());
  gate?.took();
  const gl = renderer.getContext();
  for (let i = 0; i < 8 && gl.getError() !== gl.NO_ERROR; i++);
  renderer.initTexture(tex);
  if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) {
    tex.dispose();
    throw new Error('GPU upload failed');
  }
  return tex;
}

export function createRealLoader(game, loadPack) {
  const renderer = game.renderer;
  const stats = { map: null, tier: null, surfaces: [], sky: false, leaves: false, failed: [], transcodeMs: 0, uploadMs: 0 };
  game.realScan = game.peakReal = stats;
  // map and tier whose scans are loaded (or loading): a pack of another map or tier first releases them
  let codec = null, map = null, tier = null, photo = null, fading = false;
  // the gate closes only while a match is being played; loading and the countdown upload freely
  const gate = createUploadGate(() => game.state === 'playing');
  const clock = (now) => { gate.tick(now); if (typeof requestAnimationFrame === 'function') requestAnimationFrame(clock); };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(clock);
  const fail = (what, error) => { if (stats.failed.length < 32) stats.failed.push(what + ': ' + String(error?.message || error)); };
  const current = (m, t) => map === m && tier === t;

  const fade = () => {
    if (fading) return;
    fading = true;
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      const moving = stepFades(Math.min(0.1, (now - last) / 1000), FADE_S);
      last = now;
      if (moving) requestAnimationFrame(tick); else fading = false;
    };
    requestAnimationFrame(tick);
  };

  let leafMaps = null;
  const releaseAll = () => {
    for (const key of REAL_SURFACE_KEYS) for (const tex of clearSurface(key)) tex.dispose();
    if (leafMaps) { realHooks(map).leaves?.(null); Object.values(leafMaps).forEach((t) => t.dispose()); leafMaps = null; }
    photo?.dispose();
    photo = null;
    map = tier = null;
    Object.assign(stats, { map: null, tier: null, surfaces: [], sky: false, leaves: false });
  };

  async function texture(reader, file, colorSpace, sky, clamp = sky) {
    const buffer = reader?.getArrayBuffer(file);
    if (!buffer) throw new Error('missing ' + file);
    const t0 = performance.now();
    const tex = prepare(await (await codec).transcode(buffer), renderer, colorSpace, sky, clamp);
    const t1 = performance.now();
    await upload(renderer, tex, gate);
    stats.transcodeMs += t1 - t0; stats.uploadMs += performance.now() - t1;
    return tex;
  }

  async function surface(reader, pack, key) {
    if (surfaceReady(key)) return;
    const dir = realMap(pack.map).dir, maps = {};
    try {
      for (const ch of Object.keys(CHANNELS)) maps[ch] = await texture(reader, `${dir}/${pack.tier}/${key}_${ch}.ktx2`, CHANNELS[ch], false);
    } catch (error) {
      Object.values(maps).forEach((t) => t.dispose());
      throw error;
    }
    if (!current(pack.map, pack.tier)) { Object.values(maps).forEach((t) => t.dispose()); return; }
    setSurfaceMaps(key, maps);
    stats.surfaces = [...stats.surfaces, key];
    fade();
  }

  // the scanned leaf textures: all of them in, then swapped in one go (a crown never mixes the two sets)
  async function leaves(reader, pack) {
    const entry = realMap(pack.map), hook = realHooks(pack.map).leaves;
    if (leafMaps || !hook || !entry.leaves.length) return;
    const maps = {};
    try {
      for (const k of entry.leaves) maps[k] = await texture(reader, `${entry.dir}/${pack.tier}/leaves_${k}.ktx2`, THREE.SRGBColorSpace, false, true);
    } catch (error) {
      Object.values(maps).forEach((t) => t.dispose());
      throw error;
    }
    if (!current(pack.map, pack.tier)) { Object.values(maps).forEach((t) => t.dispose()); return; }
    leafMaps = maps;
    hook(maps);
    stats.leaves = true;
  }

  const showSky = async () => {
    const hook = realHooks(map).sky;
    if (!photo || !hook || game.mapKey !== map) return;
    do { await nextFrame(); } while (!gate.open());
    gate.took();
    try { if (await hook(game, photo)) stats.sky = true; } catch (error) { fail('sky', error); }
  };

  async function sky(reader, pack) {
    if (photo || !realHooks(pack.map).sky) return;
    const tex = await texture(reader, `${realMap(pack.map).dir}/${pack.tier}/sky.ktx2`, THREE.SRGBColorSpace, true);
    if (!current(pack.map, pack.tier)) { tex.dispose(); return; }
    photo = tex;
    await showSky();
  }

  async function consume(name, reader) {
    const pack = parseRealPack(name);
    if (!pack) return;
    if (map && !current(pack.map, pack.tier)) releaseAll();
    map = stats.map = pack.map;
    tier = stats.tier = pack.tier;
    codec ||= openRealCodec(renderer, loadPack);
    try { await codec; } catch (error) { fail('codec', error); return; }
    const keys = mapSurfaceKeys(pack.map);
    for (const key of realMap(pack.map).groups[pack.group]) {
      try {
        if (key === 'sky') await sky(reader, pack);
        else if (key === 'leaves') await leaves(reader, pack);
        else if (keys.includes(key)) await surface(reader, pack, key);
      } catch (error) { fail(key, error); }
    }
  }

  // After every arena build: leaving the map frees everything; a rebuilt map gets its photo and leaves back.
  function onMap() {
    if (!map) return;
    if (game.mapKey !== map) releaseAll();
    else { showSky(); if (leafMaps) realHooks(map).leaves?.(leafMaps); }
  }

  return { consume, onMap, releaseAll };
}

// Installed by src/asset_pack_boot.js next to the pack session.
export function attachRealPacks(game, loadPack) {
  const loader = createRealLoader(game, loadPack);
  game.onRealPack = loader.consume;
  const previous = game.onAssetMapChanged;
  game.onAssetMapChanged = () => { previous?.(); loader.onMap(); };
  return loader;
}
