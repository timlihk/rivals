// Iron Bridge office fronts: one material for the whole skyline. The window grid, mullions, spandrel panels,
// blinds, the few panes with the lights on and the rain streaks under the sills are computed per pixel from the
// box's metre UVs (boxGeo gives planar UVs in metres). The per-block seed rides in the UV offset
// (u = local metres + seed * FACADE.seedSpan), which keeps the skyline in one draw call; the bay width, the kind
// of front and the wall colour come from that seed (SEEDS below), so a builder can snap a block to its bay grid.
// boxGeo takes the u of the +-x faces from the z offset and mirrors u on the -x and -z faces, so the offset is
// passed for both axes and the shader reads |u|: every side face then yields the same seed and its own signed
// local metres. |u| is the offset plus those metres, which may be negative, so the seed is the nearest whole
// span (blocks stay under half a span wide).
// The modelled fronts of the desktop tiers (src/bridge_fronts.js) draw their piers, sills, balconies, awnings and
// plant with this same material: v carries a mode (v = metres + mode * FACADE.modeSpan), see MODE.
import * as THREE from 'three';
import { withAO } from './materials.js';
import { BRIDGE_SUN_DIR } from './config_bridge_geo.js';

export const FACADE = Object.freeze({
  base: 4.4, floor: 3.4, seedSpan: 512, modeSpan: 1024, bays: Object.freeze([1.6, 2.0, 2.4, 3.0]),
  sill: 0.95, head: 2.6, mullion: 0.07, groundSill: 0.6, groundHead: 0.9, litAbove: 0.965, blindAbove: 0.7,
  soot: 0.38, paneTilt: 0.07, // soot runs, pane tilt (rad)
  // Three kinds of front: 0 punched windows in a rendered wall, 1 ribbon windows between tiled spandrels
  // with a pier every fourth bay, 2 a curtain wall with dark spandrel glass. Per kind: sill, head (m above the
  // floor), mullion (share of the bay), how far the glass sits behind the face (m).
  kinds: Object.freeze([[0.95, 2.6, 0.07, 0.36], [1.05, 2.45, 0.022, 0.26], [0.5, 3.12, 0.03, 0.1]]),
  lowHead: 0.5, // a punched front with `low` set has its window heads this much lower
  // wall colours (linear): render grey, warm stone, pale tile, brown brick, dark panel
  shells: Object.freeze([[0.30, 0.29, 0.275], [0.36, 0.31, 0.245], [0.44, 0.44, 0.42], [0.22, 0.15, 0.115], [0.16, 0.17, 0.18]]),
  shade: 0.34, // what is left of a sunlit face's colour inside the shadow its own reveals cast
  glass: Object.freeze([0.2, 0.25, 0.27]), // reflectance of the glazing (a coated office pane mirrors about a quarter of the sky)
});

// What a seed stands for: kind of front, wall colour (index into shells), low window heads, balconies, share of
// windows with an air conditioner under the sill. Seed 0 is unused; the bay is FACADE.bays[(seed - 1) % 4].
export const SEEDS = Object.freeze([
  null,
  { kind: 0, shell: 3, low: 0, balcony: 1, ac: 0.14 },  // brick flats over shops
  { kind: 2, shell: 4, low: 0, balcony: 0, ac: 0 },     // dark curtain-wall tower
  { kind: 1, shell: 2, low: 0, balcony: 0, ac: 0.1 },   // tiled office with ribbon windows
  { kind: 1, shell: 1, low: 0, balcony: 0, ac: 0 },     // stone office with ribbon windows
  { kind: 0, shell: 0, low: 0, balcony: 0, ac: 0.16 },  // rendered slab block
  { kind: 0, shell: 1, low: 0, balcony: 1, ac: 0.2 },   // stone-coloured flats
  { kind: 2, shell: 4, low: 0, balcony: 0, ac: 0 },
  { kind: 1, shell: 0, low: 0, balcony: 0, ac: 0 },
  { kind: 0, shell: 3, low: 1, balcony: 0, ac: 0.2 },
]);
// Modes of a modelled piece: 0 the front itself (windows), 1 plain wall of the block's colour, 2 awning cloth,
// 3 dark metal (fins, rails), 4 pale concrete (sills, slabs, canopies), 5 sheet-metal plant with louvres.
export const MODE = Object.freeze({ front: 0, wall: 1, awning: 2, metal: 3, concrete: 4, plant: 5 });

export const seedTraits = (seed) => {
  const t = SEEDS[seed];
  if (!t) throw new Error('unknown office seed ' + seed);
  const [sill, head0, mullion, deep] = FACADE.kinds[t.kind];
  return { ...t, bay: FACADE.bays[(seed - 1) % FACADE.bays.length], sill, head: head0 - (t.kind === 0 && t.low ? FACADE.lowHead : 0), mullion, deep };
};

const FACADE_VS = (vs) => vs
  .replace('#include <common>', '#include <common>\nvarying vec2 vFacUv;\nvarying vec3 vFacN;')
  .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFacUv = uv;\nvFacN = normal;');
const FACADE_FS_DECL = [
  'varying vec2 vFacUv;',
  'varying vec3 vFacN;',
  'float facHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
  'float facStreak(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(facHash(vec2(i, 7.0)), facHash(vec2(i + 1.0, 7.0)), f); }',
].join('\n');
const fx = (v, n = 3) => (+v).toFixed(n);
const v3 = (c) => 'vec3(' + c.map((v) => fx(v)).join(', ') + ')';
const pick = (name, type, list, index) => `${type} ${name} = ` + list.slice(0, -1).reduceRight((rest, v, i) => `${index} < ${i + 0.5} ? ${v} : (${rest})`, list.at(-1)) + ';';
const table = (name, values) => `const float ${name}[${values.length}] = float[${values.length}](${values.map((v) => fx(v, 2)).join(', ')});`;

// sun: the map's sun direction (world), for the shadow each window's reveal casts on its own glass
function facadeCompile(shader, sun) {
  const F = FACADE, n = F.kinds.length, traits = SEEDS.map((t) => t || SEEDS[1]);
  const kind = (i) => F.kinds.map((k) => fx(k[i]));
  shader.vertexShader = FACADE_VS(shader.vertexShader);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + FACADE_FS_DECL)
    .replace('#include <map_fragment>', [
      '#include <map_fragment>',
      'float fSeed = floor(abs(vFacUv.x) / ' + fx(F.seedSpan, 1) + ' + 0.5);',
      'float fMode = floor(vFacUv.y / ' + fx(F.modeSpan, 1) + ' + 0.5), fOpen = 1.0 - step(0.5, fMode);',
      'vec2 fu = vec2(abs(vFacUv.x) - fSeed * ' + fx(F.seedSpan, 1) + ', vFacUv.y - fMode * ' + fx(F.modeSpan, 1) + ');',
      table('fBays', F.bays), table('fKinds', traits.map((t) => t.kind)), table('fPals', traits.map((t) => t.shell)), table('fLows', traits.map((t) => t.low)),
      'int fSi = int(clamp(fSeed, 1.0, ' + fx(SEEDS.length - 1, 1) + '));',
      'float fBay = fBays[int(mod(fSeed - 1.0, ' + fx(F.bays.length, 1) + '))];',
      'float fTone = facHash(vec2(fSeed, 5.3));',
      'float fKind = fKinds[fSi];',
      pick('fSill', 'float', kind(0), 'fKind'), pick('fHead0', 'float', kind(1), 'fKind'), pick('fMk', 'float', kind(2), 'fKind'), pick('fDeep', 'float', kind(3), 'fKind'),
      'float fRoof = step(0.5, abs(vFacN.y)) * fOpen;',
      'float fUp = fu.y - ' + fx(F.base, 2) + ';',
      'float fFi = floor(fUp / ' + fx(F.floor, 2) + '), fFy = fUp - fFi * ' + fx(F.floor, 2) + ';',
      'float fBi = floor(fu.x / fBay), fBu = fu.x - fBi * fBay;',
      'float fAA = max(fwidth(fu.x), fwidth(fu.y)) * 1.2 + 1e-4;',
      'float fWall = (1.0 - fRoof);',
      'float fWin = step(0.0, fUp) * fWall;',
      'float fHead = fHead0 - ' + fx(F.lowHead, 2) + ' * fLows[fSi] * (1.0 - step(0.5, fKind));',
      'float fMx = fMk * fBay;',
      // a ribbon front has a solid pier every fourth bay
      'float fPier = step(0.5, fKind) * step(fKind, 1.5) * step(mod(fBi, 4.0), 0.5);',
      'float fWx = smoothstep(fMx, fMx + fAA, fBu) * (1.0 - smoothstep(fBay - fMx - fAA, fBay - fMx, fBu)) * (1.0 - fPier);',
      'float fWy = smoothstep(fSill, fSill + fAA, fFy) * (1.0 - smoothstep(fHead - fAA, fHead, fFy));',
      'float fPane = fWx * fWy * fWin * fOpen;',
      'float fMull = fWy * fWin * (1.0 - fWx) * (1.0 - fPier) * fOpen;',
      'float fGx = smoothstep(2.3 * fMx, 2.3 * fMx + fAA, fBu) * (1.0 - smoothstep(fBay - 2.3 * fMx - fAA, fBay - 2.3 * fMx, fBu));',
      'float fGy = smoothstep(' + fx(F.groundSill, 2) + ', ' + fx(F.groundSill, 2) + ' + fAA, fu.y) * (1.0 - smoothstep(' + fx(F.base - F.groundHead, 2) + ' - fAA, ' + fx(F.base - F.groundHead, 2) + ', fu.y));',
      'float fShop = fGx * fGy * (1.0 - fWin) * fWall * fOpen;',
      'float fGlass = max(fPane, fShop);',
      'float fH = facHash(vec2(fBi + fSeed * 17.0, fFi + fSeed * 3.0));',
      'float fH2 = facHash(vec2(fBi * 1.31 + fSeed, fFi * 2.17 + 5.0));',
      'float fBlindY = mix(fSill + 0.5, fHead - 0.15, fH2 * fH2);',
      'float fBlind = fPane * step(' + fx(F.blindAbove, 2) + ', fH2) * smoothstep(fBlindY, fBlindY + 0.05, fFy);',
      'float fLit = fGlass * step(' + fx(F.litAbove) + ', fH) * (1.0 - fBlind);',
      'float fPal = fPals[fSi];',
      pick('fShell', 'vec3', F.shells.map(v3), 'fPal'),
      // a curtain wall's spandrels are back-painted glass: darker and bluer than any wall
      'fShell = mix(fShell, vec3(0.05, 0.065, 0.08) + 0.03 * fTone, step(1.5, fKind) * fWin * fOpen);',
      // tiled spandrels (ribbon fronts) and cast panels (punched fronts): a joint grid, each unit its own shade
      'vec2 fUnit = fKind < 0.5 ? vec2(fBay, ' + fx(F.floor, 2) + ') : vec2(0.6, 0.3);',
      'vec2 fJ = abs(fract(fu / fUnit) - 0.5) * fUnit;',
      'float fJoint = (1.0 - smoothstep(0.012, 0.012 + fAA, min(fJ.x, fJ.y))) * (1.0 - smoothstep(0.02, 0.1, fAA)) * step(fKind, 1.5);',
      'fShell *= mix(0.9, 1.07, facHash(floor(fu / fUnit) + fSeed * 11.0));',
      'fShell *= 1.0 - 0.3 * fJoint;',
      'fShell *= 1.0 - 0.18 * facStreak(fu.x * 2.3 + fSeed) * (1.0 - fWy) * fWin;',
      'fShell *= 1.0 - 0.3 * smoothstep(fHead - 0.3, fHead, fFy) * (1.0 - fWy) * fWin;',
      // the ground floor: a darker plinth, and over each shopfront a fascia in the tenant's own faded colour
      'fShell *= mix(0.7, 1.0, fWin);',
      'float fFascia = (1.0 - fWin) * fWall * step(' + fx(F.base - F.groundHead + 0.08, 2) + ', fu.y) * step(fu.y, ' + fx(F.base - 0.2, 2) + ');',
      'float fTen = facHash(vec2(floor(fBi / 3.0) + fSeed * 5.0, 2.0));',
      'vec3 fTenCol = 0.18 + 0.16 * cos(6.2832 * (fTen + vec3(0.0, 0.33, 0.67)));',
      'fShell = mix(fShell, mix(vec3(0.05, 0.055, 0.06), fTenCol, step(0.45, fTen) * 0.6), fFascia);',
      'vec3 fCol = mix(fShell, mix(vec3(0.40, 0.41, 0.42), vec3(0.10, 0.10, 0.105), step(0.5, fKind)), fMull);',
      'fCol = mix(fCol, vec3(0.09, 0.09, 0.09), fRoof);',
      // glass: a mirror for the sky (it is drawn as a metal, so this is its reflectance), each pane its own shade,
      // a little darker toward the ceiling of the room behind; a shopfront shows more of its room than of the sky
      'vec3 fGlassCol = ' + v3(F.glass) + ' * mix(0.75, 1.2, fH) * mix(1.1, 0.8, clamp((fFy - fSill) / max(fHead - fSill, 0.1), 0.0, 1.0));',
      'fGlassCol = mix(fGlassCol, vec3(0.06, 0.058, 0.054) * (0.6 + 0.8 * fTen), fShop * 0.7);',
      // depth: the glass sits back in its reveal. On a sunlit face the head and the jamb on the sun's side throw
      // a true shadow over it (the sun is low, so the jamb's is the long one); on the others the reveal is only shaded.
      'vec3 fSun = normalize(' + v3(sun) + '), fNw = normalize(vec3(vFacN.x, 0.0, vFacN.z) + 1e-5);',
      'float fSn = dot(fSun, fNw), fSt = abs(fNw.x) > 0.5 ? fSun.z : fSun.x, fFace = smoothstep(0.03, 0.12, fSn);',
      'float fJamb = fSt > 0.0 ? fBay - fMx - fBu : fBu - fMx;',
      'float fReach = fDeep / max(fSn, 0.06);',
      'float fCast = max(1.0 - smoothstep(fReach * abs(fSt) - fAA, fReach * abs(fSt) + fAA, fJamb), 1.0 - smoothstep(fReach * fSun.y - fAA, fReach * fSun.y + fAA, fHead - fFy));',
      'float fSoft = max(1.0 - smoothstep(0.0, fDeep, fHead - fFy), 1.0 - smoothstep(0.0, fDeep * 0.7, min(fBu - fMx, fBay - fMx - fBu)));',
      'float fRev = fPane * mix(fSoft * 0.7, fCast, fFace);',
      // wear: soot under the parapet and each sill, washed pale where rain runs, darker toward the street
      'float fRun = facStreak(fu.x * 0.9 + fSeed * 3.1) * facStreak(fu.x * 4.7 + fSeed);',
      'float fSoot = (1.0 - fWy) * fWin * smoothstep(0.25, 0.8, fRun) * (0.35 + 0.65 * smoothstep(fSill, 0.0, fFy));',
      'fCol *= 1.0 - ' + fx(F.soot, 2) + ' * fSoot;',
      'float fGrime = mix(0.8, 1.04, smoothstep(0.0, 14.0, fu.y)) * mix(0.93, 1.05, facStreak(fu.x * 0.13 + fu.y * 0.07 + fSeed * 5.0));',
      'fCol *= fGrime;',
      'diffuseColor.rgb = mix(fCol, fGlassCol, fGlass);',
      'diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.16, 0.16, 0.155), vec3(0.27, 0.26, 0.24), fH), fBlind * 0.85);',
      'diffuseColor.rgb *= 1.0 - ' + fx(1 - F.shade, 2) + ' * fRev;',
      // modelled pieces that are not wall: awning cloth in the tenant's colour with pale stripes, dark metal,
      // pale concrete with rain streaks, sheet-metal plant with louvres on its upright faces
      'float fStreaks = mix(0.82, 1.05, facStreak(fu.x * 3.1 + fSeed)) * fGrime;',
      'if (fMode > 1.5) {',
      '  if (fMode < 2.5) diffuseColor.rgb = mix(fTenCol * 1.5 + 0.04, vec3(0.42, 0.4, 0.36), step(0.5, fract(fu.x / 0.42)) * 0.8) * fStreaks;',
      '  else if (fMode < 3.5) diffuseColor.rgb = vec3(0.07, 0.075, 0.08);',
      '  else if (fMode < 4.5) diffuseColor.rgb = vec3(0.33, 0.32, 0.30) * fStreaks;',
      '  else diffuseColor.rgb = vec3(0.25, 0.26, 0.26) * mix(1.0, 0.45, step(0.55, fract(fu.y / 0.09)) * (1.0 - step(0.5, abs(vFacN.y)))) * fStreaks;',
      '}',
    ].join('\n'))
    .replace('#include <roughnessmap_fragment>', [
      '#include <roughnessmap_fragment>',
      'roughnessFactor = mix(mix(mix(0.86, 0.3, step(1.5, fKind) * fWin * fOpen), 0.45, fMull), 0.06, fGlass);',
      'roughnessFactor = mix(roughnessFactor, 0.75, fBlind);',
      'roughnessFactor = mix(roughnessFactor, 0.9, fRev);',
      'if (fMode > 1.5) roughnessFactor = fMode > 2.5 && fMode < 3.5 ? 0.45 : fMode > 4.5 ? 0.55 : 0.9;',
    ].join('\n'))
    .replace('#include <metalnessmap_fragment>', [
      '#include <metalnessmap_fragment>',
      'metalnessFactor = mix(mix(0.0, 0.55, fMull), 0.92, fGlass) * (1.0 - fBlind) * (1.0 - fRev);',
      'if (fMode > 1.5) metalnessFactor = fMode > 2.5 && fMode < 3.5 ? 0.6 : fMode > 4.5 ? 0.35 : 0.0;',
    ].join('\n'))
    // no two panes of a real curtain wall lie in one plane: each tilts a little, so the sky breaks up across them
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + vec3(fH - 0.5, fH2 - 0.5, 0.0) * (' + fx(F.paneTilt) + ' * fGlass * (1.0 - fBlind)));')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.70, 0.40) * (fLit * 0.4);');
}
let facade = null;
export function facadeMaterial() {
  if (!facade) facade = withAO(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0 }), 'bridge-facade', (shader) => facadeCompile(shader, BRIDGE_SUN_DIR));
  return facade;
}

// A block's bay, its footprint snapped to the bay grid and its body height (centred, so the grid meets the
// edges), with what its seed stands for.
export function officeFrame(x, z, w, h, d, seed = 1) {
  const F = FACADE, traits = seedTraits(seed), bay = traits.bay, cells = (v) => Math.max(2, Math.round(v / (2 * bay))) * 2 * bay;
  const n = Math.max(2, Math.round((h - F.base) / F.floor));
  return { seed, bay, cells, bw: cells(w), bd: cells(d), bodyH: F.base + n * F.floor, floors: n, traits };
}
