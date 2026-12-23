// Colour families for Hong Kong Central's tinted and painted finishes: every colour of the same source
// finish shares one vertex-coloured material, so the map draws them as one mesh per pass instead of one per
// colour. The geometry keeps its tint per vertex; the shader applies it before the map/rust mix (the order
// the uniform colour had), so the image is unchanged.
import * as THREE from 'three';

const STATES = new WeakMap(); // material library M -> { bases: Map(key -> base), sources: WeakMap(onBeforeCompile -> src) }
const INFO = new WeakMap();   // colour variant material -> { color:[r,g,b], M, key }

function shapeKey(m, src) {
  const u = m.userData || {};
  return [src ? src.uuid : '', m.map?.uuid || '', m.normalMap?.uuid || '', m.roughness, m.metalness, m.side, m.transparent, m.opacity,
    !!u.hkExtra, !!u.hkHigh, !!u.noMirror, !!u.noShadow, !!u.noAOMesh, u.hkCut || 0].join('|');
}

function colorGeometry(geo, rgb) {
  const n = geo.attributes.position.count, a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { a[i * 4] = rgb[0]; a[i * 4 + 1] = rgb[1]; a[i * 4 + 2] = rgb[2]; a[i * 4 + 3] = 1; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 4));
  return geo;
}

function makeBase(variant) {
  const base = variant.clone();
  base.color.setRGB(1, 1, 1);
  base.vertexColors = true;
  base.onBeforeCompile = variant.onBeforeCompile;
  base.customProgramCacheKey = variant.customProgramCacheKey;
  base.userData = { ...variant.userData };
  const obc = variant.onBeforeCompile;
  base.onBeforeCompile = function (shader, renderer) {
    obc.call(this, shader, renderer);
    let fs = shader.fragmentShader;
    if (fs.includes('#include <color_fragment>') && fs.includes('#include <map_fragment>')) {
      fs = fs.replace('#include <color_fragment>', '').replace('#include <map_fragment>', '#include <color_fragment>\n#include <map_fragment>');
      shader.fragmentShader = fs;
    }
  };
  return base;
}

function stateOf(M) {
  let s = STATES.get(M);
  if (!s) { s = { bases: new Map(), sources: new WeakMap() }; STATES.set(M, s); }
  return s;
}
function baseFor(mat) {
  const info = INFO.get(mat); if (!info) return null;
  const key = shapeKey(mat, info.src);
  const bases = stateOf(info.M).bases;
  let base = bases.get(key);
  if (!base) { base = makeBase(mat); bases.set(key, base); }
  return base;
}

function registerSources(M, state) {
  let o = M;
  while (o && o !== Object.prototype) {
    for (const k of Object.getOwnPropertyNames(o)) {
      let v; try { v = M[k]; } catch { continue; }
      if (v && v.isMaterial && typeof v.onBeforeCompile === 'function' && v.userData && v.userData.aoKey) state.sources.set(v.onBeforeCompile, v);
    }
    o = Object.getPrototypeOf(o);
  }
}

// Registers every colour M.paint returns; safe to call more than once per library.
export function batchCentralPaint(M) {
  if (!M || M.hkCentral !== true || typeof M.paint !== 'function' || M.paint.__batching) return M;
  const orig = M.paint, state = stateOf(M);
  registerSources(M, state);
  const paint = function (r, g, b, o) {
    const m = orig.call(M, r, g, b, o);
    INFO.set(m, { color: [m.color.r, m.color.g, m.color.b], M, src: null });
    return m;
  };
  paint.__batching = true;
  M.paint = paint;
  return M;
}

// Returns the shared base for a tinted variant, or null when the material is not a tint clone.
function tintBaseFor(mat, M) {
  const u = mat && mat.userData;
  if (!u || u.aoKey || !u.aoHooked || !mat.onBeforeCompile) return null;
  const src = stateOf(M).sources.get(mat.onBeforeCompile);
  if (!src) return null;
  const key = shapeKey(mat, src);
  const bases = stateOf(M).bases;
  let base = bases.get(key);
  if (!base) {
    INFO.set(mat, { color: [mat.color.r, mat.color.g, mat.color.b], M, src });
    base = makeBase(mat); bases.set(key, base);
  } else if (!INFO.has(mat)) INFO.set(mat, { color: [mat.color.r, mat.color.g, mat.color.b], M, src });
  return base;
}

// Routes painted and tinted geometry added to `b` into the shared vertex-coloured base of its finish.
export function batchCentralBuilder(b, M) {
  if (!b || b.__centralPaintBatch) return b;
  const add = b.add;
  b.add = function (mat, geo) {
    let base = baseFor(mat);
    if (!base && M) base = tintBaseFor(mat, M);
    if (!base) return add.call(this, mat, geo);
    const rgb = INFO.get(mat).color;
    return add.call(this, base, colorGeometry(geo, rgb));
  };
  b.__centralPaintBatch = true;
  return b;
}
