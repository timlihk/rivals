import { breakableFinish } from './destruct_registry.js';
import { reflectSurface } from './surface_reflection.js';
import { scatterSurface } from './pier_air.js';
import { field } from './pier_surface.js';
import { BRICK, joineryHistory, pavingHistory, pavingTop, pavingNormal, limewashHistory, limewashDecl, stoneHistory, stoneNormal, timberHistory, brickHistory, plasterHistory, lampDecl, lampGlow, sunPatch, pavingDecl, townU, syncTownU, TOWN_LAMP_U } from './town_history.js';
import { pavingPlate } from './town_paving.js';
import { renderDecl } from './town_render.js';
import { settleU } from './town_settle.js';
import { tintOf } from './town_tint.js';
import { glassHook } from './town_glass.js';
import { pavingWet, pavingGlint, sunGlint, glintDecl } from './town_wet.js';
import { wetGround } from './wet_ground.js';
import { wetSurfaceHook, wetSurfaceU } from './wet_surfaces.js';
import { setWetClass } from './weather_surface.js';
import { paintDamageGLSL } from './paint_damage.js';
import { PAVING } from './town_paving.js';
import { bindSurfaces } from './peak_real_state.js';
import { scanKeys, townRealDecl, townRealMap, townRealNormal, townRealBarkNormal, townRealHole, HOLE_ANCHOR } from './town_real_glsl.js';
// Procedural material plates. Colour, micro-relief and wear come from the same
// periodic height field, so a polished crown and its mortar shadow stay registered.
import * as THREE from 'three';
import { withAO } from './materials.js';

const clamp = (x) => Math.max(0, Math.min(1, x));
const blend = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const fract = (x) => x - Math.floor(x);
const hash = (x, y) => {
  let i = Math.imul(x + 371, 1597334677) ^ Math.imul(y + 923, 3812015801);
  i = Math.imul(i ^ (i >>> 16), 2246822519);
  return ((i ^ (i >>> 13)) >>> 0) / 4294967296;
};

const side = 256,
  random = new Float32Array(side * side);
for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) random[j * side + i] = hash(i, j);
function noise(u, v, n, m = n) {
  const x = u * n,
    y = v * m,
    ix = Math.floor(x),
    iy = Math.floor(y);
  const fx = x - ix,
    fy = y - iy,
    s = fx * fx * (3 - 2 * fx),
    t = fy * fy * (3 - 2 * fy);
  const a = ((ix % n) + n) % n & 255,
    b = (((ix + 1) % n) + n) % n & 255;
  const c = (((iy % m) + m) % m & 255) * side,
    d = ((((iy + 1) % m) + m) % m & 255) * side;
  return blend(blend(random[a + c], random[b + c], s), blend(random[a + d], random[b + d], s), t);
}

// The ashlar bond (metres): `rows` courses, stones `size/cols` long. Every course is shifted by its own amount
// (`shift`, in stones) and every stone has its two ends drawn in (`inset`, a fraction of a stone), so that no
// two joints line up and the lengths vary. The plate and the joints the shader draws over it (src/town_history.js
// `stoneHistory`) are laid on this one grid, which is why the plate's courses do not wander (`warp`).
export const ASHLAR = { n: 512, size: 3.8, cols: 6, rows: 12 };
ASHLAR.shift = Array.from({ length: ASHLAR.rows }, (_, row) => hash(row, 19) * 0.48);
ASHLAR.inset = Array.from({ length: ASHLAR.rows * ASHLAR.cols }, (_, i) => (hash(i % ASHLAR.cols, Math.floor(i / ASHLAR.cols)) - 0.5) * 0.44);
// warp: how far the courses wander; ragged: chipping of the arrises; mortar: joint tone against the face;
// vary: tone spread from one stone to the next; crown: how far back from the joint the face is still rising;
// mortarOfStone: the mortar takes the tone of the stone beside it, so no joint is lighter than its neighbours.
const RECIPES = {
  ashlar: { ...ASHLAR, base: [178, 166, 145], joint: 0.035, bump: 0.006, warp: 0, ragged: 0.42, mortar: 0.8, vary: 0.12, crown: 0.05, mortarOfStone: true },
  brick: { n: 512, size: BRICK.size, cols: BRICK.cols, rows: BRICK.rows, base: [164, 111, 81], joint: 0.072, bump: 0.006, warp: 0, ragged: 0.55, mortar: 0.72, vary: 0.22 },
  plaster: { n: 512, size: 5.2, base: [222, 212, 190], bump: 0.0038 },
  timber: { n: 512, size: 2.4, base: [147, 116, 82], bump: 0.0035 },
  joinery: { n: 512, size: 2.4, base: [211, 215, 204], bump: 0.0025 },
  tiles: { n: 512, size: 2.8, base: [159, 96, 69], bump: 0.042 },
};
function sample(key, o, u, v, i, j, out) {
  const fine = hash(i, j) - 0.5,
    grain = noise(u, v, 211) - 0.5;
  const chip = noise(u, v, 83) - 0.5,
    middle = noise(u, v, 24) - 0.5;
  const cloud = noise(u, v, 5) * 0.53 + noise(u, v, 12) * 0.29 + noise(u, v, 37) * 0.18 - 0.5;
  let level = 1,
    height = 0,
    warm = 0,
    rough = 0.9;
  if (o.rows) {
    const yy = v * o.rows + (middle * 0.09 + chip * 0.055) * o.warp + grain * 0.019 * o.ragged,
      row = Math.floor(yy);
    const id = (row + o.rows) % o.rows,
      xx = u * o.cols + id * 0.5 + (o.shift ? o.shift[id] : hash(id, 19) * 0.48) + (middle * 0.18 + chip * 0.068) * o.warp;
    const col = Math.floor(xx),
      rx = fract(xx),
      ry = fract(yy);
    const k = (col + o.cols) % o.cols;
    const inset = (c) => (o.inset ? o.inset[id * o.cols + c] : (hash(c, id) - 0.5) * 0.44),
      left = inset(k),
      right = inset((k + 1) % o.cols);
    let a = rx - left,
      b = 1 - rx + right,
      face = k;
    if (a < 0) {
      face = (k + o.cols - 1) % o.cols;
      b = -a;
      a = 1 - b;
    } else if (b < 0) {
      face = (k + 1) % o.cols;
      a = -b;
      b = 1 - a;
    }
    const shade = hash(face + 41, id + 17),
      edgeX = (Math.min(a, b) * o.rows) / o.cols,
      edgeY = Math.min(ry, 1 - ry);
    const radius = key === 'setts' ? 0.16 : 0.08;
    const edge = radius - Math.hypot(Math.max(0, radius - edgeX), Math.max(0, radius - edgeY));
    const distance = Math.min(edge, edgeX, edgeY) + (chip * 0.043 + fine * 0.014) * o.ragged;
    const faceMix = smooth(o.joint * 0.32, o.joint * 1.35, distance);
    const crown = smooth(0.015, o.crown ?? (key === 'setts' ? 0.24 : 0.12), distance);
    const veins = Math.max(0, 0.045 - Math.abs(middle * 0.55 + grain * 0.11 + cloud)) / 0.045;
    const tone = 1 - o.vary / 2 + shade * o.vary + cloud * 0.3 + middle * 0.15 + veins * 0.047;
    level = blend(o.mortar * (o.mortarOfStone ? tone : 1), tone, faceMix) + grain * 0.1 + fine * 0.068;
    warm = (hash(face + 7, id + 3) - 0.5) * 0.3 * o.vary + cloud * 0.11;
    height = (crown * 0.72 + faceMix * 0.2 + middle * 0.16 + chip * 0.1 + fine * 0.018) * o.bump;
    rough = blend(0.97, 0.49 + shade * 0.21 + middle * 0.18, crown);
  } else if (key === 'tiles') {
    const row = Math.floor(v * 8),
      phase = fract(u * 13 + 0.03 * Math.sin(v * 6.283) + middle * 0.035);
    const run = fract(v * 8 + chip * 0.026),
      ridge = Math.pow(0.5 + 0.5 * Math.cos(phase * Math.PI * 2), 1.8);
    const tile = hash(Math.floor(u * 13), row);
    level = (0.8 + 0.29 * tile + 0.18 * ridge + cloud * 0.33 + fine * 0.09) * (0.75 + 0.25 * smooth(0, 0.075, run));
    height = (ridge + 0.25 * run) * o.bump;
    warm = (tile - 0.48) * 0.17;
    rough = 0.83;
  } else if (key === 'timber' || key === 'joinery') {
    const bend = noise(u, v, 6, 3) * 0.024 + noise(u, v, 28, 4) * 0.007;
    const grainLong = noise(u + bend, v, 169, 4),
      split = fract(u * 12 + bend * 0.75);
    const plank = Math.floor(u * 12),
      knotU = fract(u * 12) - 0.25 - hash(plank, 331) * 0.5,
      knotV = fract(v + hash(plank, 721)) - 0.5;
    const knots = Math.exp(-12 * knotU * knotU - 2300 * knotV * knotV),
      rings = Math.sin(38 * Math.sqrt(knotU * knotU + 28 * knotV * knotV));
    const endDistance = Math.abs(fract(v + hash(plank, 47)) - 0.5);
    const seam = smooth(0.002, 0.024, Math.min(split, 1 - split)) * smooth(0.0006, 0.0025, endDistance);
    level = (0.81 + grainLong * 0.22 + noise(u + bend, v, 46, 3) * 0.2 + cloud * 0.21 + fine * 0.06) * (0.55 + 0.45 * seam);
    level *= 1 + knots * (0.18 * rings - 0.23);
    if (key === 'joinery') level = 0.7 + 0.3 * level;
    height = (grainLong * 0.32 + seam) * o.bump;
    rough = 0.78;
    warm = cloud * 0.18;
  } else {
    const sand = noise(u, v, 132),
      patch = smooth(0.02, 0.1, cloud + middle * 0.18);
    level = 0.93 + patch * 0.055 + cloud * 0.32 + grain * 0.08 + fine * 0.07 - smooth(0.73, 0.87, sand) * 0.05;
    height = (chip * 0.44 + middle * 0.65 + sand * 0.49 + fine * 0.16 + patch * 0.4) * o.bump;
    warm = cloud * 0.08;
  }
  for (let c = 0; c < 3; c++) out[c] = o.base[c] * (level + warm * (c === 0 ? 1 : c === 2 ? -1 : 0));
  out[3] = rough * 255;
  out[4] = height;
}
const plates = new Map();
function plate(key) {
  if (key === 'setts' || key === 'flags') { const { map, normalMap } = pavingPlate(key); return { map, normalMap }; }
  if (plates.has(key)) return plates.get(key);
  const o = RECIPES[key],
    n = o.n,
    h = new Float32Array(n * n),
    col = new Uint8ClampedArray(n * n * 4),
    nor = new Uint8Array(n * n * 2),
    p = new Float32Array(5);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const id = y * n + x;
      sample(key, o, x / n, y / n, x, y, p);
      col[id * 4] = p[0];
      col[id * 4 + 1] = p[1];
      col[id * 4 + 2] = p[2];
      col[id * 4 + 3] = p[3];
      h[id] = p[4];
    }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const id = (y * n + x) * 2,
        dx = ((h[y * n + ((x + n - 1) % n)] - h[y * n + ((x + 1) % n)]) * n) / (2 * o.size);
      const dy = ((h[((y + n - 1) % n) * n + x] - h[((y + 1) % n) * n + x]) * n) / (2 * o.size),
        len = Math.hypot(dx, dy, 1);
      nor[id] = 128 + (127 * dx) / len;
      nor[id + 1] = 128 + (127 * dy) / len;
    }
  function texture(bytes, srgb) {
    const t = new THREE.DataTexture(bytes, n, n, srgb ? THREE.RGBAFormat : THREE.RGFormat);
    t.name = 'Old Town ' + key;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.setScalar(1 / o.size);
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  }
  const result = { map: texture(new Uint8Array(col.buffer), true), normalMap: texture(nor, false) };
  plates.set(key, result);
  return result;
}

// Large-scale wash and capillary damp are world-aligned across wall sections.
// The dry finishes have tangent-space unit normals. Store X/Y in RG8 and recover
// the positive Z after trilinear filtering instead of uploading two redundant bytes.
const normalChunk = THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;',
  'mapN.z=sqrt(max(0.,1.-dot(mapN.xy,mapN.xy))); mapN.xy *= normalScale;');
// The paving plates are read through tUv (course direction, patches, relief: src/town_history.js `pavingTop`).
const pavedMap = THREE.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )', 'textureGrad(map,tUv,tDx,tDy)');
const pavedNormal = normalChunk.replace('texture2D( normalMap, vNormalMapUv )', 'textureGrad(normalMap,tUv,tDx,tDy)')
  .replace('mapN.z=', 'tH=mapN.z*.5+.5; if(tSwap>.5)mapN.xy=mapN.yx; mapN.xy*=1.-.3*tTrack; mapN.z=');
const SOAK = '.24';
// The scanned surface hooks (src/town_real_glsl.js): metres the plate covers, the plate read with the scan faded in
// over it, and the normal read with the scan's relief.
const plateSize = (key) => (PAVING[key] || RECIPES[key === 'limewash' ? 'plaster' : key]).size;
const scannedMap = (key, chunk) => chunk.replace('diffuseColor *= sampledDiffuseColor;', townRealMap(key, plateSize(key)) + '\n\tdiffuseColor *= sampledDiffuseColor;');
const scannedNormal = (key, chunk) => chunk.replace(/(vec3 mapN = [^;]*;)/, '$1' + townRealNormal(key)) + (key === 'timber' ? townRealBarkNormal : '');
const finish = (key) => (shader) => {
  const wall = key === 'limewash', paving = key === 'setts' || key === 'flags';
  bindSurfaces(shader, scanKeys(key));
  if (paving) {
    reflectSurface(shader, false, 'wxPuddleWet', true);
    Object.assign(shader.uniforms, settleU, townU);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + pavingDecl + wetGround)
      .replace('#include <lights_physical_fragment>', pavingWet).replace('#include <lights_fragment_end>', pavingGlint);
  }
  shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',paving ? scannedNormal(key, pavedNormal) + pavingNormal : scannedNormal(key, normalChunk) + (key === 'ashlar' ? stoneNormal : ''));
  scatterSurface(shader);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n'+field);
  if (!paving) {
    Object.assign(shader.uniforms, townU);
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', glintDecl + (!wall ? '\nuniform float townDetail;' : '') + (key === 'ashlar' ? renderDecl : '') + '\nvoid main() {').replace('#include <lights_fragment_end>', sunGlint);
  }
  if (key !== 'tiles') {
    Object.assign(shader.uniforms, TOWN_LAMP_U);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', lampDecl + (wall ? limewashDecl : '') + '\nvoid main() {')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>' + lampGlow)
      .replace('#include <lights_fragment_end>', sunPatch);
  }
  // the relief walk reads the scan's height once it is in (trPavH, src/town_real_glsl.js)
  if (paving) shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'void main() {' + pavingTop(pavingPlate(key).depth)
    .replace(/textureGrad\(normalMap,([^,]+),tDx,tDy\)\.b/g, 'trPavH($1,tDx,tDy)'));
  else {
    wetSurfaceHook(shader, { open: '0.' }); // rain on walls, sills and roofs; nothing in clear weather
    // rain soaks plaster and stone through, not only where it runs: the whole face goes a tone darker
    if (key !== 'joinery' && key !== 'tiles' && shader.fragmentShader.includes('wxOpenV')) shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_physical_fragment>', `diffuseColor.rgb*=1.-${SOAK}*wxWet;\n#include <lights_physical_fragment>`);
  }
  if (key === 'joinery' || wall) shader.fragmentShader = shader.fragmentShader.replace('void main() {', paintDamageGLSL + '\nvoid main() {');
  shader.fragmentShader = shader.fragmentShader.replace('void main() {', townRealDecl(key, plateSize(key)) + '\nvoid main() {');
  // Limewash mixes fixed colours in its wall history, so a family colour must be applied before that:
  // put the colour multiply ahead of the map/history block (variants without vertex colours are unaffected).
  const tintFirst = key === 'limewash';
  if (tintFirst) shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= sampledDiffuseColor.a' + (paving ? '*tGloss;' : ';'))
    .replace(
      '#include <map_fragment>',
      `${tintFirst ? '#include <color_fragment>\n' : ''}${scannedMap(key, paving ? pavedMap : THREE.ShaderChunk.map_fragment)}
    vec2 coatUV = vec2(vWPosAO.x+vWPosAO.z,vWPosAO.y);
    float coat = pn(${wall ? 'coatUV' : 'vWPosAO.xz'}*.26)*.63+wxNoise(${wall ? 'coatUV' : 'vWPosAO.xz'}*.99)*.37;
    diffuseColor.rgb *= .76+.37*coat;
    ${wall ? limewashHistory.replace(HOLE_ANCHOR, townRealHole + HOLE_ANCHOR) : paving ? pavingHistory : key === 'ashlar' ? stoneHistory(RECIPES.ashlar) : key === 'timber' ? timberHistory : key === 'brick' ? brickHistory : key === 'joinery' ? joineryHistory : key === 'plaster' ? plasterHistory : ''}`
    );
};
const cache = new WeakMap();
export function townMaterials(base) {
  if (cache.has(base)) return cache.get(base);
  const M = Object.create(base),
    mats = new Map();
  // Families whose colours ride in one batch (src/town_tint.js). White timber is the breakable crate finish.
  const FAMILY = { plaster: 1, limewash: 1, timber: 1, joinery: 1, brick: 1, setts: 1 }, bases = new Map();
  function make(key, color, vertexColors = false) {
    const m = withAO(
      new THREE.MeshStandardMaterial({ ...plate(key === 'limewash' ? 'plaster' : key), color, roughness: 1, vertexColors }),
      'town-' + key + (vertexColors ? '-v' : ''),
      finish(key)
    );
    m.name = 'town/' + key;
    if (key === 'setts' || key === 'flags') setWetClass(m, 1, 0); // the baked level decides where water stands
    return m;
  }
  function surface(key, color = 0xffffff) {
    const id = key + color;
    if (mats.has(id)) return mats.get(id);
    const m = make(key, color);
    // What a round throws up when it strikes this finish (src/impact_material.js). `b.box` copies the tag from the
    // material it is called with onto the collider, and that is always the variant, never the shared colour batch.
    if (key === 'brick') m.userData.impactFinish = 'brick';
    if (key === 'plaster' || key === 'limewash') m.userData.impactFinish = 'plaster';
    if (FAMILY[key] && !(key === 'timber' && color === 0xffffff)) {
      if (!bases.has(key)) bases.set(key, make(key, 0xffffff, true));
      if (key === 'setts') bases.get(key).userData.beforeDraw = syncTownU;
      tintOf(bases.get(key), m);
    }
    mats.set(id, m);
    return m;
  }
  // A one-off finish: plate `key` and its history, then `extra(shader)` (anchors: src/town_fountain.js).
  function custom(key, color, name, extra) {
    const m = withAO(new THREE.MeshStandardMaterial({ ...plate(key), color, roughness: 1 }), 'town-' + name, (shader) => { finish(key)(shader); extra(shader); });
    m.name = 'town/' + name;
    return m;
  }
  const plainBases = new Map();
  function plain(name, col, options = {}) {
    const mat = withAO(new THREE.MeshStandardMaterial({ color: col, roughness: 0.8, ...options }), 'town-plain');
    mat.name = 'town/' + name;
    return mat;
  }
  // A plain finish whose colours share a batch: `family` names the batch, the options must match within it.
  function shade(family, name, col, options = {}) {
    if (!plainBases.has(family)) {
      const base = withAO(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, ...options, vertexColors: true }), 'town-plain-v', (shader) => {
        Object.assign(shader.uniforms, townU);
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float townDetail;')
          .replace('#include <color_fragment>', `#include <color_fragment>
          if(townDetail>.9){
            float tcN=wxNoise(vWPosAO.xz*6.1+vWPosAO.y*3.7), tcFoot=1.-smoothstep(0.,.32,vWPosAO.y);
            if(metalness>.3){
              diffuseColor.rgb*=.86+.26*tcN;
              diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.18,.78,.48),.22*smoothstep(.45,.8,tcN)*tcFoot);
            } else diffuseColor.rgb*=.92+.16*tcN;
            diffuseColor.rgb*=1.-.18*(1.-smoothstep(0.,.22,vWPosAO.y));
          }else diffuseColor.rgb*=1.-.16*(1.-clamp(vWPosAO.y*4.5,0.,1.));`)
          .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          if(townDetail>.9){
            float tpN=wxNoise(vWPosAO.xz*7.3+vWPosAO.y*4.1);
            if(metalness>.3){
              float tpFoot=1.-smoothstep(0.,.55,vWPosAO.y);
              roughnessFactor=mix(clamp(roughnessFactor+(.5-tpN)*.26+tpFoot*.18,.22,.88),.14,wxWet*.65);
            } else roughnessFactor=mix(clamp(roughnessFactor+(.5-tpN)*.12,.15,.95),.16,wxWet*.6);
          }`);
      });
      base.name = 'town/' + family;
      plainBases.set(family, base);
    }
    return tintOf(plainBases.get(family), plain(name, col, options));
  }
  Object.assign(M, {
    surface,
    plain,
    stone: surface('ashlar'),
    wall: surface('plaster', 0xb5afa3),
    plaster: surface('limewash'),
    asphalt: surface('setts', 0xe4e1d9),
    floor: surface('flags'),
    cobble: surface('setts'),
    wood: breakableFinish(surface('timber')),
    planks: surface('timber', 0xe7dac6),
    roof: surface('tiles'),
    brick: surface('brick'),
    sand: surface('plaster', 0xb4a88c),
    whiteRoad: surface('plaster', 0xf6ead2),
    whitewash: surface('limewash', 0xf6f0e2),
    iron: shade('iron', 'iron', 0x333b34, { metalness: 0.48, roughness: 0.56 }),
    bronze: shade('iron', 'bronze', 0x796451, { metalness: 0.48, roughness: 0.56 }),
    shade,
    custom,
    lampLit: plain('lamp glass', 0xffe9c4, { emissive: 0xffb866, emissiveIntensity: 3.2, roughness: 0.35 }),
    dressed: surface('plaster', 0xe2d7be),
    darkWood: surface('timber', 0x90735f),
  });
  M.sash = withAO(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, metalness: 0 }), 'town-sash', glassHook);
  M.sash.userData.breakablePane = true;
  M.sash.name = 'town/casement glass';
  const paintCache = new Map();
  M.paint = (r, g, b) => {
    const color = new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace).getHex();
    if (!paintCache.has(color)) paintCache.set(color, shade('paint', 'paint', color));
    return paintCache.get(color);
  };
  // Steel fittings and tile ends ride in their neighbours' batches; bronze is a colour of the iron batch.
  M.steel = M.iron;
  M.tileEdge = M.roof;
  cache.set(base, M);
  return M;
}
