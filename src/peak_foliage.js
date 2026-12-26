// Subtropical Victoria Peak vegetation:
// - Close-up overhanging banyans, garden trees & planter shrubs via namwai_flora (alphaToCoverage + wind sway).
// - Dense hillside woodland (350-450+ trees) via two instanced leaf-card prototypes using the Peak's own
//   leaf atlas (2 draw calls total, castShadow = false, alphaToCoverage where tier supports MSAA).
//   The woodland is lit per corner, not per pixel: each card corner takes its normal and its depth from the
//   crown's centre, the sun, the sky and the shadow map are read in the vertex shader, and the fragment
//   shader is one texture fetch. A crown then shades as one volume (light side, dark side, glowing far side)
//   at a fraction of the per-pixel cost of a standard material, which is what pays for the fuller cards.
import { impostorMap, impostorPlanes } from './tree_impostor.js';
import * as THREE from 'three';
import { WIND_U } from './weather_wind.js';
import { createFlora } from './namwai_flora.js';
import { nwMat } from './namwai_mats.js';
import { LEAF_EDGE, leafEdgeShader } from './leaf_edge.js';
import { realGlsl } from './peak_materials.js';
import { bindSurfaces } from './peak_real_state.js';
import { SURFACES } from './peak_real_config.js';
import { WX_UNIFORMS } from './weather_surface.js';
import { treeQueue } from './tree_models.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------ the woodland's leaf atlas
// Painted in code once per page (512 x 512, colour + cut-out), four 256 px tiles: two dense crown sprays,
// one ragged spray for the outside of a crown, and an opaque tile the trunks read their colour from.
// Tiles are [u0, v0, u1, v1] in texture space (the canvas rows run top-down, texture rows bottom-up).
export const ATLAS = Object.freeze({
  size: 512,
  crown: [[0, 0.5, 0.5, 1], [0.5, 0.5, 1, 1]],
  edge: [0, 0, 0.5, 0.5],
  solid: [0.75, 0.25],
});
// Leaf green of the three painted layers (under, middle, top) and the share of leaves in each.
const LEAF_LAYERS = Object.freeze([
  { share: 0.36, tone: 0.42, rgb: [50, 72, 34] },
  { share: 0.38, tone: 0.72, rgb: [54, 76, 34] },
  { share: 0.26, tone: 1.05, rgb: [60, 82, 36] },
]);
const OLD_LEAF = [126, 112, 52];
const rgb = (c) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;

// One lens-shaped leaf from (x0, y0) to (x1, y1); w is its belly as a share of its length.
function lens(c, x0, y0, x1, y1, w) {
  const dx = x1 - x0, dy = y1 - y0, mx = x0 + dx * 0.45, my = y0 + dy * 0.45;
  c.beginPath();
  c.moveTo(x0, y0);
  c.quadraticCurveTo(mx - dy * w, my + dx * w, x1, y1);
  c.quadraticCurveTo(mx + dy * w, my - dx * w, x0, y0);
  c.fill();
}

// A spray of small leaves round `tufts` twig tips, painted under-layer first so a card carries its own
// depth. The cut-out gets the same leaves a little fatter, so a crown keeps its fullness once the texture
// is minified. centre: the first tuft sits in the middle of the tile (a full spray, not a ragged ring).
function spray(colour, cut, r, ox, oy, tufts, per, len, reach, centre) {
  for (let t = 0; t < tufts; t++) {
    const a = (t / Math.max(1, tufts - 1)) * 6.283 + r() * 0.9, d = t === 0 && centre ? 0 : reach * (0.6 + 0.4 * r());
    const tx = ox + 128 + Math.cos(a) * d, ty = oy + 128 + Math.sin(a) * d;
    for (const layer of LEAF_LAYERS) {
      for (let i = 0, n = Math.round(per * layer.share); i < n; i++) {
        const la = r() * 6.283, ld = Math.sqrt(r()) * (t === 0 && centre ? 62 : 44);
        const x = tx + Math.cos(la) * ld, y = ty + Math.sin(la) * ld, ang = la + (r() - 0.5) * 1.6;
        const L = len * (0.7 + 0.6 * r()), x1 = x + Math.cos(ang) * L, y1 = y + Math.sin(ang) * L;
        if (Math.min(x, x1) < ox + 4 || Math.max(x, x1) > ox + 252 || Math.min(y, y1) < oy + 4 || Math.max(y, y1) > oy + 252) continue;
        const k = layer.tone * (0.84 + 0.32 * r()), warm = (r() - 0.4) * 0.3;
        colour.fillStyle = r() < 0.04 ? rgb(OLD_LEAF) : rgb([layer.rgb[0] * k * (1 + warm), layer.rgb[1] * k, layer.rgb[2] * k * (1 - warm)]);
        lens(colour, x, y, x1, y1, 0.34);
        cut.fillStyle = '#fff';
        lens(cut, x - (x1 - x) * 0.08, y - (y1 - y) * 0.08, x1 + (x1 - x) * 0.08, y1 + (y1 - y) * 0.08, 0.44);
      }
    }
  }
}

function atlasCanvases() {
  const n = ATLAS.size, mk = () => { const c = document.createElement('canvas'); c.width = c.height = n; return c.getContext('2d'); };
  const colour = mk(), cut = mk();
  if (!colour || !colour.getImageData) return null;
  // transparent texels keep a leaf green, so the mipmaps do not fringe dark
  colour.fillStyle = rgb([34, 50, 24]); colour.fillRect(0, 0, n, n);
  cut.fillStyle = '#000'; cut.fillRect(0, 0, n, n);
  // small leaves (about 1/28 of a card): a card is a spray of foliage, not a handful of giant leaves
  spray(colour, cut, rng(11), 0, 0, 9, 190, 7, 60, true);
  spray(colour, cut, rng(23), 256, 0, 9, 190, 7, 60, true);
  spray(colour, cut, rng(37), 0, 256, 8, 90, 8, 74, false);
  colour.fillStyle = rgb([92, 78, 60]); colour.fillRect(256, 256, 256, 256);
  cut.fillStyle = '#fff'; cut.fillRect(256, 256, 256, 256);
  return [colour.getImageData(0, 0, n, n), cut.getImageData(0, 0, n, n)];
}

let atlas = null;
export function leafAtlas() {
  if (atlas) return atlas;
  const n = ATLAS.size, data = new Uint8Array(n * n * 4), src = atlasCanvases();
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const k = (y * n + x) * 4, s = ((n - 1 - y) * n + x) * 4;
    if (src && src[0]?.data) { data[k] = src[0].data[s]; data[k + 1] = src[0].data[s + 1]; data[k + 2] = src[0].data[s + 2]; data[k + 3] = src[1].data[s]; }
    else { data[k] = 50; data[k + 1] = 88; data[k + 2] = 34; data[k + 3] = 255; }
  }
  atlas = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  atlas.name = 'Peak leaf atlas';
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.minFilter = THREE.LinearMipmapLinearFilter; atlas.magFilter = THREE.LinearFilter;
  atlas.generateMipmaps = true; atlas.anisotropy = 4;
  atlas.needsUpdate = true;
  return atlas;
}

// ------------------------------------------------------------------ the woodland prototype
// Card half sizes in metres at unit scale ([least, spread]): face cards lie on the crown, sprigs stand out of
// it. deep / under: light left in the heart of a crown and on its underside (a crown shades itself: without
// this every leaf of the wood is in full sun and sky and the hillside glows).
export const CARD = Object.freeze({ face: [1.45, 0.5], sprig: [0.95, 0.3], deep: 0.16, under: 0.42 });
// cards: leaf cards per lobe; grow: card size (the far LOD has fewer, larger cards)
function buildWoodlandProto(seed, cards = 7, grow = 1) {
  const r = rng(seed);
  const pos = [], nor = [], uv = [], col = [], wind = [], card = [], idx = [];
  // plane: the card's own facing (the shader fades a card seen edge-on); leaf: 0 on the bark, 1 on a leaf card
  const pushV = (p, n, u, v, c, w, plane, leaf) => {
    pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]); uv.push(u, v); col.push(c, c, c); wind.push(w);
    card.push(plane[0], plane[1], plane[2], leaf);
    return pos.length / 3 - 1;
  };
  const quad = (a, b, c, d) => idx.push(a, b, c, a, c, d);

  // Tapering trunk (6 sides, solid brown region in atlas; the light LOD has a 3-sided single segment)
  const lite = cards < 7, H = 3.6 + 1.0 * r(), sides = lite ? 3 : 6, segs = lite ? 1 : 3;
  const rings = [];
  for (let k = 0; k <= segs; k++) {
    const t = k / segs, y = -1.2 + (H + 1.2) * t, rad = 0.34 - 0.16 * t;
    const ring = [];
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2, nx = Math.cos(a), nz = Math.sin(a);
      ring.push(pushV([nx * rad, y, nz * rad], [nx, 0.1, nz], ATLAS.solid[0], ATLAS.solid[1], 0.42 + 0.15 * t, 0.04 * t, [0, 1, 0], 0));
    }
    rings.push(ring);
  }
  for (let k = 0; k < segs; k++) for (let j = 0; j < sides; j++) quad(rings[k][j], rings[k][j + 1], rings[k + 1][j + 1], rings[k + 1][j]);

  // Multi-lobe subtropical broadleaved canopy of intersecting leaf-cluster cards
  const lobes = [[0, H + 1.6, 0, 2.3, 1.5]];
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + r() * 0.6, rad = 1.6 + 0.7 * r();
    lobes.push([Math.cos(a) * rad, H + 0.2 + 1.3 * r(), Math.sin(a) * rad, 1.85 + 0.4 * r(), 1.25 + 0.3 * r()]);
  }
  const mid = [0, H + 1.1, 0];
  // every third card is a sprig standing on the outside of the crown: its plane holds the way out, so it is
  // seen face-on from the side and breaks the outline with leaves. The others lie along the surface.
  const side = (out, v) => { const c = cross(out, v); return Math.hypot(c[0], c[1], c[2]) > 0.25 ? norm(c) : norm(cross(out, Math.abs(out[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])); };
  for (const [lx, ly, lz, rx, ry] of lobes) {
    for (let i = 0; i < cards; i++) {
      const sprig = i % 3 === 2;
      const u = r() * 1.85 - 0.85, th = r() * 6.283, cy = Math.min(1, Math.max(sprig ? -0.1 : -0.85, u));
      const sr = Math.sqrt(Math.max(0, 1 - cy * cy)), dep = sprig ? 0.9 + 0.18 * r() : 0.5 + 0.5 * Math.sqrt(r());
      const c = [lx + Math.cos(th) * sr * rx * dep, ly + cy * ry * dep, lz + Math.sin(th) * sr * rx * dep];
      const face = sprig ? side(norm([c[0] - mid[0], c[1] - mid[1], c[2] - mid[2]]), [r() - 0.5, r() - 0.5, r() - 0.5])
        : norm([Math.cos(th) * sr + (r() - 0.5) * 0.7, cy + 0.3 + (r() - 0.5) * 0.6, Math.sin(th) * sr + (r() - 0.5) * 0.7]);
      // the card's own frame: a0 level, b0 the way up the card, so the texture's top stays up (its clumps are
      // painted lit from above: tools/peakreal/foliage.mjs); the roll only tips it a little
      let a0 = norm(cross([0, 1, 0], face)), b0 = cross(face, a0);
      if (Math.abs(face[1]) > 0.9) { a0 = [1, 0, 0]; b0 = norm(cross(face, a0)); }
      if (b0[1] < 0) { a0 = a0.map((v) => -v); b0 = b0.map((v) => -v); }
      const roll = (r() - 0.5) * 0.9, cs = Math.cos(roll), sn = Math.sin(roll), half = (sprig ? CARD.sprig[0] + CARD.sprig[1] * r() : CARD.face[0] + CARD.face[1] * r()) * grow;
      const ax = [a0[0] * cs + b0[0] * sn, a0[1] * cs + b0[1] * sn, a0[2] * cs + b0[2] * sn];
      const bx = [b0[0] * cs - a0[0] * sn, b0[1] * cs - a0[1] * sn, b0[2] * cs - a0[2] * sn];
      const tone = 0.92 + 0.16 * r(), [u0, v0, u1, v1] = sprig ? ATLAS.edge : ATLAS.crown[i % 2], flip = r() < 0.5;
      const ids = [];
      for (const [px, py] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = [c[0] + (ax[0] * px + bx[0] * py) * half, c[1] + (ax[1] * px + bx[1] * py) * half, c[2] + (ax[2] * px + bx[2] * py) * half];
        // every corner shades as part of the crown it sits on: its own normal from the crown's centre and
        // its own depth in it, so a card is a piece of a lit volume and not a flat plane
        const d = [p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]];
        const q = Math.hypot(d[0] / 4.3, d[1] / 2.6, d[2] / 4.3);
        const sh = tone * (CARD.deep + (1 - CARD.deep) * smooth(0.3, 1, q)) * (CARD.under + (1 - CARD.under) * smooth(-1.8, 1.0, d[1]));
        ids.push(pushV(p, norm([d[0], d[1] * 1.15 + 0.6, d[2]]), (px < 0) !== flip ? u0 : u1, py < 0 ? v0 : v1, sh, 0.14 + 0.18 * dep, face, 1));
      }
      quad(ids[0], ids[1], ids[2], ids[3]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aWind', new THREE.Float32BufferAttribute(wind, 1));
  g.setAttribute('aCard', new THREE.Float32BufferAttribute(card, 4));
  g.setIndex(idx);
  return g;
}

// ------------------------------------------------------------------ the woodland material
// Light model of the vertex shader. The sun is read from the scene's own light, the sky from the same
// environment map the rest of the world uses (per corner, at its most blurred level) and the shadow map
// per corner too, so the woodland follows the weather and the time of day at no per-pixel cost.
export const WOODLAND_LIGHT = Object.freeze({
  wrap: 0.22,     // leaves scatter: the lit side reaches this far round the crown past the terminator
  sky: 0.62,      // share of the environment's ambient light a crown receives (its neighbours hide the rest)
  through: 0.09,  // sunlight that came through the leaf on the side turned from the sun
  glow: 0.16,     // extra of it when the camera looks into the sun through the crown
  night: 0.3,     // share of the light left at night (the weather's night keeps the sky image bright for the lamps' sake)
  nightTint: [0.62, 0.72, 0.8], // and its colour: green is the first thing the eye loses in the dark
  glowTint: [0.92, 1.08, 0.48],
  albedo: [0.5, 0.64, 0.58], // the crowns' share of the light: evergreen woodland is dark, and the warm sun must not turn it olive
  edge: 0.35,      // a card seen more edge-on than this (|cos| to the eye) is cut out whole: no slivers
});

const WOODLAND_VS = `
#include <common>
#include <lights_pars_begin>
#include <fog_pars_vertex>
#include <shadowmap_pars_vertex>
#include <packing>
#include <cube_uv_reflection_fragment>
uniform vec4 wxWind;
uniform float pkFill;
uniform vec3 pkNightFill;
uniform sampler2D envMap;
attribute float aWind;
attribute vec4 aCard;
varying vec2 vPkUv;
varying vec3 vPkLit;
varying vec3 vPkGlow;
varying float vPkEdge;
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
uniform sampler2D directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];
#endif
void main() {
  vec3 transformed = position;
  mat4 pkM = modelMatrix;
  vec2 ip = vec2(0.);
  #ifdef USE_INSTANCING
  pkM = modelMatrix * instanceMatrix;
  ip = instanceMatrix[3].xz;
  #endif
  { float ph = dot(ip, vec2(.37, .23)), w = aWind;
    transformed.xz += wxWind.xy * (w * wxWind.z * (.4 + .6 * sin(wxWind.w * 1.5 + ph))); }
  vec4 worldPosition = pkM * vec4(transformed, 1.);
  vec3 worldNormal = normalize(mat3(pkM) * normal);
  vec4 mvPosition = viewMatrix * worldPosition;
  gl_Position = projectionMatrix * mvPosition;
  vPkUv = uv;
  #include <fog_vertex>
  vec3 tint = color * mix(vec3(1.), PK_ALBEDO, aCard.w);
  #ifdef USE_INSTANCING_COLOR
  tint *= mix(vec3(1.), instanceColor, aCard.w);
  #endif
  vec3 V = normalize(cameraPosition - worldPosition.xyz);
  vPkEdge = mix(1., abs(dot(normalize(mat3(pkM) * aCard.xyz), V)), aCard.w);
  vec3 lit = vec3(0.), glow = vec3(0.);
  #if NUM_DIR_LIGHTS > 0
  {
    vec3 L = inverseTransformDirection(directionalLights[0].direction, viewMatrix);
    float ndl = dot(worldNormal, L), sh = 1.;
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    if (receiveShadow) {
      vec4 sc = directionalShadowMatrix[0] * (worldPosition + vec4(worldNormal * directionalLightShadows[0].shadowNormalBias, 0.));
      vec3 c = sc.xyz / sc.w;
      c.z += directionalLightShadows[0].shadowBias;
      if (c.x >= 0. && c.x <= 1. && c.y >= 0. && c.y <= 1. && c.z <= 1.) {
        sh = mix(1., step(c.z, unpackRGBAToDepth(texture2D(directionalShadowMap[0], c.xy))), directionalLightShadows[0].shadowIntensity);
      }
    }
    #endif
    vec3 sun = directionalLights[0].color * (sh * RECIPROCAL_PI);
    float front = clamp((ndl + PK_WRAP) / (1. + PK_WRAP), 0., 1.);
    float through = clamp(-ndl, 0., 1.) * (PK_THROUGH + PK_GLOW * pow(clamp(dot(V, -L), 0., 1.), 3.));
    lit = sun * front;
    glow = sun * through * PK_GLOW_TINT * aCard.w;
  }
  #endif
  #ifdef ENVMAP_TYPE_CUBE_UV
  lit += textureCubeUV(envMap, worldNormal, 1.).rgb * (pkFill * PK_SKY);
  #else
  lit += vec3(0.5 * PK_SKY) * pkFill;
  #endif
  // night (the weather's night fill colour is non-zero only then): dimmer and nearly colourless
  float pkNight = clamp(pkNightFill.r * 4., 0., 1.);
  vec3 nightK = mix(vec3(1.), PK_NIGHT_TINT * PK_NIGHT, pkNight);
  tint = mix(tint, vec3(dot(tint, vec3(.3, .59, .11))), pkNight * .6);
  vPkLit = tint * lit * nightK;
  vPkGlow = tint * glow * nightK;
}`;

const WOODLAND_FS = `
uniform sampler2D pkMap;
uniform float alphaTest;
varying vec2 vPkUv;
varying vec3 vPkLit;
varying vec3 vPkGlow;
varying float vPkEdge;
#include <common>
#include <fog_pars_fragment>
void main() {
  vec4 diffuseColor = texture2D(pkMap, vPkUv
#ifdef TAA_LOD_BIAS
  , TAA_LOD_BIAS
#endif
  );
  if (vPkEdge < PK_EDGE_CUT) discard;
  ${LEAF_EDGE}
  gl_FragColor = vec4(diffuseColor.rgb * vPkLit + vPkGlow, diffuseColor.a);
  #ifdef TAA_CUTOUT_TAG
  gl_FragColor.a = TAA_CUTOUT_TAG; // src/taa_materials.js
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

let woodlandMat = null;
// Lit by the sun, the sky and the image light only: the baked volume (withAO) ends at the play edge and its
// clamped border texels would black out every tree on the slopes beyond it.
function getWoodlandMaterial() {
  if (woodlandMat) return woodlandMat;
  const L = WOODLAND_LIGHT;
  const m = new THREE.ShaderMaterial({
    name: 'Peak Woodland',
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      wxWind: WIND_U.wxWind,
      pkFill: { value: 1 },
      pkNightFill: WX_UNIFORMS.wxFillCol,
      pkMap: { value: leafAtlas() },
      alphaTest: { value: 0.36 },
      envMap: { value: null },
    },
    defines: {
      PK_WRAP: L.wrap.toFixed(3), PK_SKY: L.sky.toFixed(3), PK_THROUGH: L.through.toFixed(3), PK_GLOW: L.glow.toFixed(3),
      PK_GLOW_TINT: `vec3(${L.glowTint.map((v) => v.toFixed(3)).join(',')})`,
      PK_ALBEDO: `vec3(${L.albedo.map((v) => v.toFixed(3)).join(',')})`,
      PK_EDGE_CUT: L.edge.toFixed(3), PK_NIGHT: L.night.toFixed(3),
      PK_NIGHT_TINT: `vec3(${L.nightTint.map((v) => v.toFixed(3)).join(',')})`,
    },
    vertexShader: WOODLAND_VS,
    fragmentShader: WOODLAND_FS,
    lights: true,
    fog: true,
    vertexColors: true,
    alphaTest: 0.36,
    alphaToCoverage: true,
    side: THREE.DoubleSide,
  });
  m.userData.noShadow = true;
  m.userData.noAOMesh = true;
  m.userData.taaBias = true; // samples pkMap itself: src/taa_materials.js sets TAA_LOD_BIAS / TAA_CUTOUT_TAG
  woodlandMat = m;
  return m;
}

const PROTOS = {};
// The desktop tiers carry a few more cards per crown; the tablet and lower tiers keep the lighter prototype
// (the same split as pierFullDetail in src/pier_tiers.js). Decided when the map is built, like the other
// build-time tier choices.
const richTier = (level) => level === 'high' || level === 'ultra';
// Woodland chunks: each instanced mesh lists its core trees first and its extra trees last, so a tier that
// leaves the extras out only lowers mesh.count (src/peak_fx.js frame). Filled by flush(): [mesh, core, all].
export const PEAK_EXTRA_WOODS = [];
// Instanced woodland in chunks (prototype x sector of the map) so the frustum culls whole sectors.
// The woodland as photographs of a scanned tree (src/tree_impostor.js), when its strip is loaded: the same
// instances, light and wind, three crossed planes a tree in place of the leaf-card crowns.
export const WOODLAND_SCAN = Object.freeze({ height: 9.4, base: -0.5, tone: 1.08, sway: 0.1 });
let scanProto = null, scanMat = null;
function woodlandScanProto() {
  if (scanProto) return scanProto;
  const S = WOODLAND_SCAN, p = impostorPlanes(S.height, S.base), g = new THREE.BufferGeometry(), n = p.lift.length;
  const f32 = (a, k) => new THREE.BufferAttribute(Float32Array.from(a), k);
  g.setAttribute('position', f32(p.position, 3)); g.setAttribute('normal', f32(p.normal, 3)); g.setAttribute('uv', f32(p.uv, 2));
  g.setAttribute('color', f32(new Array(n * 3).fill(S.tone), 3));
  g.setAttribute('aWind', f32(p.lift.map((t) => S.sway * t * t), 1));
  g.setAttribute('aCard', f32(p.lift.flatMap((_, i) => [p.plane[i * 3], p.plane[i * 3 + 1], p.plane[i * 3 + 2], 1]), 4));
  g.setIndex(p.index);
  return (scanProto = g);
}
function woodlandScanMaterial(map) {
  if (scanMat) { scanMat.uniforms.pkMap.value = map; return scanMat; }
  const base = getWoodlandMaterial(), m = base.clone();
  m.uniforms.wxWind = base.uniforms.wxWind; m.uniforms.pkNightFill = base.uniforms.pkNightFill;
  m.uniforms.pkMap = { value: map };
  m.defines = { ...base.defines, PK_ALBEDO: 'vec3(1.,1.,1.)' };
  m.name = 'Peak Woodland (scan)';
  m.userData.taaBias = true;
  return (scanMat = m);
}

export class PeakWoodland {
  constructor() { this.items = new Map(); PEAK_EXTRA_WOODS.length = 0; }
  // far: the light LOD prototype (trees well away from the play area)
  add(x, y, z, scale = 1, rotY = 0, tintRgb = [0.85, 0.96, 0.82], extra = false, far = false, tall = 1) {
    const k = Math.abs(Math.round(x * 7 + z * 13)) % 2;
    const sector = Math.atan2(z, x) / (Math.PI / 4);
    // one chunk per eighth (a quarter far out) and prototype; the two prototypes alternate across the chunk
    const key = Math.floor((sector + 4) / (far ? 2 : 1)) + ':' + (far ? 1 : 0);
    if (!this.items.has(key)) this.items.set(key, { far, list: [] });
    this.items.get(key).list.push({ x, y, z, s: scale, ry: rotY, c: tintRgb, k, extra, tall });
  }
  get count() { let n = 0; for (const v of this.items.values()) n += v.list.length; return n; }
  flush(b) {
    const scan = impostorMap(), mat = scan ? woodlandScanMaterial(scan) : getWoodlandMaterial(), rich = richTier(globalThis.__game?.qualityLevel);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    let total = 0;
    for (const { far, list: all } of this.items.values()) {
      const list = [...all.filter((t) => !t.extra), ...all.filter((t) => t.extra)];
      const core = list.length - all.filter((t) => t.extra).length;
      const pk = (far ? 2 : 0) + (rich ? 10 : 0);
      PROTOS[pk] ||= far ? buildWoodlandProto(19, 3, 1.55) : rich ? buildWoodlandProto(19, 10) : buildWoodlandProto(19, 7, 1.1);
      const mesh = new THREE.InstancedMesh(scan ? woodlandScanProto() : PROTOS[pk], mat, list.length);
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        pos.set(it.x, it.y, it.z);
        q.setFromAxisAngle(up, it.ry + it.k * 2.1);
        scl.set(it.s, it.s * it.tall, it.s);
        mesh.setMatrixAt(i, m4.compose(pos, q, scl));
        mesh.setColorAt(i, col.setRGB(it.c[0], it.c[1], it.c[2]));
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      mesh.frustumCulled = true;
      mesh.matrixAutoUpdate = false;
      mesh.userData.noAO = true;
      // the sky image and its strength follow the weather: read them from the scene as the chunk is drawn
      mesh.onBeforeRender = (renderer, scene) => {
        const env = scene.environment;
        if (env && mat.envMap !== env) { mat.envMap = env; mat.uniforms.envMap.value = env; }
        mat.uniforms.pkFill.value = scene.environmentIntensity;
      };
      if (core < list.length) PEAK_EXTRA_WOODS.push([mesh, core, list.length]);
      b.group.add(mesh);
      total += list.length;
    }
    return total;
  }
}

// The Peak's own copy of a shared leaf material (the Nam Wai original is left alone): more varied greens
// with light coming through the leaf, the antialiased cut of leaf_edge.js, and next to no mirror of the sky
// (a flat card seen at a grazing angle turned into a white patch).
export const PEAK_LEAF = Object.freeze({
  gain: [1.0, 1.0, 1.0],       // the leaf textures carry their own colour (tools/peakreal/foliage.mjs)
  through: [0.07, 0.09, 0.03], // light that came through the leaf, as a share of its own colour
  spec: 0.1,                   // share of the leaf's specular left: a hint of sheen and nothing more
  shade: 1.5,                  // sky light on a crown leaf in the shade, as a multiple of what the environment gives
  nightFill: 0.35,             // share of the sky's light a crown keeps at night (it glowed green against the dark hill)
  night: 0.9,                  // share of the through-light gone at night (no sun behind the leaf; the weather's night fill)
});
const vec3 = (a) => `vec3(${a.map((v) => v.toFixed(3)).join(',')})`;
const peakLeaves = new Map();
function peakLeaf(src) {
  if (peakLeaves.has(src)) return peakLeaves.get(src);
  const m = src.clone();
  m.userData = { ...src.userData };
  // the tree leaf only: shrubs and grass stand in the same shade and already read
  const crown = src.name.endsWith('broad');
  const base = src.onBeforeCompile, key = src.customProgramCacheKey ? src.customProgramCacheKey() : '';
  m.customProgramCacheKey = () => key + '|pk-leaf';
  m.onBeforeCompile = (s, r) => {
    if (base) base(s, r);
    leafEdgeShader(s);
    s.uniforms.pkNightFill = WX_UNIFORMS.wxFillCol; // the weather's night fill colour: non-zero only at night
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 pkNightFill;').replace('#include <map_fragment>', `#include <map_fragment>
      { float l=dot(diffuseColor.rgb,vec3(.3,.59,.11));
        vec3 c=mix(vec3(l),diffuseColor.rgb,.9)*${vec3(PEAK_LEAF.gain)};
        float v=fract(sin(dot(floor(vWPosAO.xz*.35),vec2(12.99,78.23)))*43758.5);
        diffuseColor.rgb=c*mix(vec3(.84,.9,.88),vec3(1.1,1.04,.86),v); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n  totalEmissiveRadiance+=diffuseColor.rgb*${vec3(PEAK_LEAF.through)}*(1.-${PEAK_LEAF.night.toFixed(3)}*clamp(pkNightFill.r*4.,0.,1.));`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n  reflectedLight.directSpecular*=${PEAK_LEAF.spec.toFixed(3)}; reflectedLight.indirectSpecular*=${PEAK_LEAF.spec.toFixed(3)}; { float nk=clamp(pkNightFill.r*4.,0.,1.); reflectedLight.indirectDiffuse*=mix(1.,${PEAK_LEAF.nightFill.toFixed(3)},nk); }${crown ? `\n  reflectedLight.indirectDiffuse*=${PEAK_LEAF.shade.toFixed(3)};` : ''}`);
  };
  peakLeaves.set(src, m);
  return m;
}

// The Peak's own bark (Nam Wai keeps the shared one): the shared bark's shading, then the scanned bark
// (src/peak_real_*.js, triplanar on the world position so the limbs need no UVs) once its pack is in,
// brought to the shared bark's own brightness at each point so the trunks are no lighter or darker.
const peakBarks = new Map();
// The trunk bark exactly as the flora batches it (src/namwai_flora.js), for roots and fallen branches drawn
// outside the flora (src/peak_geo_*.js): they join the trunks' batch instead of adding one.
export const peakTrunkBark = () => peakBark(nwMat('bark', [0.33, 0.30, 0.27], [0, 0, 1, 0.3]));
function peakBark(src) {
  if (peakBarks.has(src)) return peakBarks.get(src);
  const m = src.clone();
  m.userData = { ...src.userData };
  const base = src.onBeforeCompile, key = src.customProgramCacheKey ? src.customProgramCacheKey() : '';
  m.customProgramCacheKey = () => key + '|pk-bark';
  m.onBeforeCompile = (s, r) => {
    if (base) base(s, r);
    bindSurfaces(s, ['bark']);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + realGlsl({ real: ['bark'], tri: ['bark'] }))
      .replace('#include <lights_physical_fragment>', `
  if(pkbark_on>0.){
    vec3 bp=vWPosAO, bV=normalize(cameraPosition-bp), bN=normalize((vec4(normal,0.)*viewMatrix).xyz);
    pkRS bs=pkbarkTri(bp,bN,dFdx(bp),dFdy(bp),bV);
    float l0=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722)), l1=${SURFACES.bark.mean.reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0).toFixed(5)};
    diffuseColor.rgb=mix(diffuseColor.rgb,bs.col*(l0/l1)*mix(1.,bs.ao,.7),pkbark_on);
    roughnessFactor=mix(roughnessFactor,bs.rough,pkbark_on);
    normal=normalize(mix(normal,(viewMatrix*vec4(bs.nrm,0.)).xyz,pkbark_on));
  }
#include <lights_physical_fragment>`);
  };
  peakBarks.set(src, m);
  return m;
}

// Swaps the Peak's leaf textures for the scanned ones ({ wood, broad, shrub }), or back to the painted ones
// (null). Same layouts, so the cards, wind and instancing are unchanged.
export function setPeakLeafMaps(maps) {
  if (woodlandMat) {
    const u = woodlandMat.uniforms.pkMap;
    u.userData ||= { painted: u.value };
    u.value = maps?.wood || u.userData.painted;
  }
  for (const [src, m] of peakLeaves) {
    const kind = src.name.endsWith('broad') ? 'broad' : src.name.endsWith('shrub') ? 'shrub' : null;
    if (!kind) continue;
    m.userData.paintedMap ||= m.map;
    m.map = maps?.[kind] || m.userData.paintedMap;
  }
}

// The trees a player stands under (the plaza and terrace planters, the terrace corners) are scanned model trees on
// the high and ultra tiers when their pack is in (src/tree_models.js): budget in triangles, the height a planter
// tree of scale 1 stands to and how far its crown may reach. Past the budget, on the lighter tiers and on the
// single-file page they are the trees built from leaf cards, as before.
export const PEAK_NEAR_TREES = Object.freeze({ budget: 120000, height: 8.0, reach: 4.1 });

// A planter's clipped planting: layers of sprays, grid step and clump radius in metres, cards asked for per clump.
export const PEAK_HEDGE = Object.freeze({ layers: 3, step: 0.23, r: 0.2, n: 4 });

export function makePeakFlora(seed = 53) {
  const F = createFlora({ fine: true }), near = treeQueue(PEAK_NEAR_TREES.budget);
  let s = seed >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  return {
    F,
    add(kind, x, y, z, scale = 1, turn = 0) {
      if (kind === 'near') {
        if (near.want('upright', x, y - 0.05, z, PEAK_NEAR_TREES.height * scale, turn, PEAK_NEAR_TREES.reach * scale)) return;
        kind = 'broad';
      }
      if (kind === 'broad') {
        const h = 2.2 + 1.2 * scale + rnd() * 0.4, R = 2.9 * scale + rnd() * 0.4;
        F.tree('broad', x, y, z, Math.abs(turn) + 1, h, R, 0.23 * scale);
        // a second layer of small cards fills the crown so the big cards do not read as polygons
        F.puff('broad', x, y + h + R * 0.22, z, R * 0.82, R * 0.5, R * 0.82, Math.round(7 + 5 * scale), rnd, { card: 0.3, tone: 0.78, wind: 0.8 });
      } else if (kind === 'shrub') {
        F.shrub(x, y - 0.08, z, 0.85 * scale, rnd, 0.92);
      } else if (kind === 'tuft') {
        F.grass(x, y, z, 0.55 * scale, 0.7 * scale, rnd, 0.9 + 0.2 * rnd(), 0);
      } else if (kind === 'creeper') {
        // a flat mat of creeper against a wall face (thin in z so it does not hang into the walk)
        F.puff('broad', x, y - 0.35 * scale, z, 0.8 * scale, 0.55 * scale, 0.2, 5, rnd, { tone: 0.6 + 0.25 * rnd(), wind: 0.3, card: 0.42 });
      } else if (kind === 'drape') {
        // creeper hanging over a rock lip: a tall, thin curtain of leaf cards (y is the lip)
        const ry = 0.9 + 0.7 * scale * (0.7 + 0.6 * rnd());
        F.puff('broad', x, y - ry * 0.75, z, 1.1 + 0.4 * rnd(), ry, 1.1 + 0.4 * rnd(), 7, rnd, { tone: 0.62 + 0.25 * rnd(), wind: 0.4, card: 0.48 });
      } else {
        const h = 3.0 + 2.4 * scale * rnd(), R = 2.6 + 1.8 * scale;
        F.trunks(0.40).put(0, 1, h + 2.0, 1, 0, x, y + h / 2 - 1.0, z);
        F.puff('broad', x, y + h + R * 0.15, z, R, R * 0.65, R, 10, rnd, { tone: 0.72 + 0.24 * rnd(), wind: 0.65, card: 0.56 });
      }
    },
    // A planter's shrubs as one low clipped mass (x0..x1, z0..z1, from y0 up to y1): layers of small sprays of the
    // shrub leaves, the lower ones darker, shaded from the middle of the bed. (One loose shrub of half-metre leaf
    // cards stood here, at eye level a metre from the walk: the cards showed as cards.)
    hedge(x0, x1, z0, z1, y0, y1) {
      const C = [(x0 + x1) / 2, y0 - 0.3, (z0 + z1) / 2], H = PEAK_HEDGE, j = (k) => (rnd() - 0.5) * k;
      for (let l = 0; l < H.layers; l++) {
        const t = (l + 0.6) / H.layers, y = y0 + (y1 - y0) * t;
        for (let x = x0; x <= x1 + 1e-3; x += H.step) for (let z = z0; z <= z1 + 1e-3; z += H.step) {
          F.puff('shrub', x + j(H.step), y + j(0.1), z + j(H.step), H.r, H.r * 0.7, H.r, H.n, rnd, { centre: C, card: 0.8, wind: 0.45, tone: (0.5 + 0.5 * t) * (0.85 + 0.25 * rnd()) });
        }
      }
    },
    flush(b) {
      near.flush(b);
      F.flush({ add: (mat, geo) => b.add(mat.alphaTest > 0 ? peakLeaf(mat) : / bark$/.test(mat.name) ? peakBark(mat) : mat, geo) });
    },
  };
}
