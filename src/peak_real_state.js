// Scanned-surface uniform state shared by every material (any map in src/real_maps.js) that can show a scan. One uniform object per map
// and per fade, shared by reference: a material built before the pack arrived sees its textures the
// moment they are set, and a world rebuilt later starts on them. Until a surface is ready its samplers
// hold a 1 x 1 placeholder and its fade is 0, so the shaders skip every scan fetch.
import * as THREE from 'three';
import { REAL_SURFACES, REAL_SURFACE_KEYS, surfaceMean } from './real_maps.js';
import { realUniformNames } from './peak_real_glsl.js';

let blank = null;
function placeholder() {
  if (blank) return blank;
  blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, THREE.RGBAFormat);
  blank.name = 'Scan placeholder';
  blank.needsUpdate = true;
  return blank;
}

const lin = (key) => new THREE.Vector3(...(surfaceMean(key) || [0.25, 0.25, 0.25]));
const uniforms = new Map();

// The uniform objects of one surface: { pkK_c, pkK_n, pkK_o, pkK_on, pkK_m }.
export function surfaceUniforms(key) {
  if (!Object.hasOwn(REAL_SURFACES, key)) throw new Error('unknown scanned surface ' + key);
  if (!uniforms.has(key)) {
    const [c, n, o, on, m] = realUniformNames(key);
    uniforms.set(key, Object.freeze({
      [c]: { value: placeholder() }, [n]: { value: placeholder() }, [o]: { value: placeholder() },
      [on]: { value: 0 }, [m]: { value: lin(key) },
    }));
  }
  return uniforms.get(key);
}

// Assigns the uniforms of the listed surfaces onto a compiled shader's uniform table.
export function bindSurfaces(shader, keys) {
  for (const key of keys) Object.assign(shader.uniforms, surfaceUniforms(key));
}

// Readiness of each surface (all three maps on the GPU) and its fade target.
const ready = new Map();
export const surfaceReady = (key) => ready.get(key) === true;

export function setSurfaceMaps(key, maps) {
  const [c, n, o] = realUniformNames(key), u = surfaceUniforms(key);
  u[c].value = maps.col; u[n].value = maps.nor; u[o].value = maps.orh;
  ready.set(key, true);
}

// Back to the procedural look: fade 0, placeholders bound, GPU maps released by the caller.
export function clearSurface(key) {
  const [c, n, o, on] = realUniformNames(key), u = surfaceUniforms(key);
  const maps = [u[c].value, u[n].value, u[o].value].filter((t) => t !== placeholder());
  u[c].value = u[n].value = u[o].value = placeholder();
  u[on].value = 0;
  ready.delete(key);
  return maps;
}

// Steps each ready surface's fade toward 1 (dt in seconds, span = FADE_S). Returns true while any moves.
export function stepFades(dt, span) {
  let moving = false;
  for (const key of REAL_SURFACE_KEYS) {
    if (!ready.get(key)) continue;
    const on = surfaceUniforms(key)['pk' + key + '_on'];
    if (on.value < 1) { on.value = Math.min(1, on.value + dt / span); moving = true; }
  }
  return moving;
}

export const fadeOf = (key) => surfaceUniforms(key)['pk' + key + '_on'].value;
