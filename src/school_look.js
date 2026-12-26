// Materials of the Hillside School map. Outdoor surfaces come from the shared world-space library of
// src/namwai_mats.js with this map's own bodies (src/school_surface.js); the blocks' walls and windows are
// Central's cladding program (src/hk_cladding.js: openings with depth and rooms behind the glass) under
// this map's sun and sky; a few plain finishes remain for furniture. No image is downloaded for any of it.
import * as THREE from 'three';
import { withAO } from './materials.js';
import { centralMaterial } from './hk_cladding.js';
import { nwMat, nwTile, nwFar, nwRoof, NW_U } from './namwai_mats.js';
import './school_surface.js';
import { SC_SUN, SC_FRAME } from './school_fx.js';
import { SC_BACK, SC_HALL } from './school_config.js';
import { setWetClass } from './weather_surface.js';
import { patchCladding } from './school_glass.js';
import { scLit, scCanopyHook, scTier, SC_FX_U, scFlicker } from './school_light.js';
import { SC_COURT_MARKS_GLSL } from './school_court.js';
import { scHi, scSplit, scTierCopies } from './school_tier.js';
import { scReal } from './school_real.js';

const cache = new WeakMap();
const sc = (kind, rgb, p, o) => { const m = scReal(scLit(nwMat(kind, rgb, p, o)), kind); m.userData.scP = p; return m; }; // this map's own bodies call the lamp functions; scanned detail where the body samples one (src/school_real.js)
const pave = (rgb, w, d, wet = 1, seed = 0.3) => sc('scpave', rgb, [w, d, wet, seed]);
const wall = (rgb, seed = 0.4) => sc('scconc', rgb, [1, 0, 1, seed]);
// Indoors the ceiling panels are not light sources, so each indoor finish gives back a share of its own colour
// as warm lamp light (LAMP): rooms read as lit from the doors and stay a different temperature from the shade outside.
const LAMP = 0.3, lamp = (rgb) => ({ emissive: new THREE.Color().setRGB(rgb[0], rgb[1] * 0.93, rgb[2] * 0.8, THREE.SRGBColorSpace), emissiveIntensity: LAMP });
const prop = (rgb, kind = 0, rough = 0.5, metal = 0, seed = 0.3) => sc('scprop', rgb, [kind, 0, 1, seed], { std: { roughness: rough, metalness: metal } });
const glassy = (m) => { m.userData.glass = true; return m; }; // breakable glass (src/destruct_glass.js)
const room = (rgb, seed = 0.2) => sc('scroom', rgb, [0.12, 0, 1, seed], { std: lamp(rgb) });
// the court: on the high and ultra tiers its surface also draws the markings (src/school_court.js)
const court = (...a) => scReal(scLit(nwMat(...a), 0, '#define SC_COURT_MARKS\n' + SC_COURT_MARKS_GLSL), 'sccourt');

export function scMaterials(M) {
  if (cache.has(M)) return cache.get(M);
  const srgb = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
  // (the grain is a smooth noise: the hash it was, constant over 55 mm cells, read as pixels on every fascia and kick plate)
  const steel = (r, g, b, rough = 0.45, metal = 0.6) => scLit(withAO(new THREE.MeshStandardMaterial({ color: srgb(r, g, b), roughness: rough, metalness: metal }), 'simple', (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n{vec2 scQ=vec2(vWPosAO.x+vWPosAO.z,vWPosAO.y)*vec2(9.,31.),scI=floor(scQ),scF=fract(scQ);scF=scF*scF*(3.-2.*scF);vec4 scH=fract(sin(vec4(dot(scI,vec2(12.9,78.2)),dot(scI+vec2(1.,0.),vec2(12.9,78.2)),dot(scI+vec2(0.,1.),vec2(12.9,78.2)),dot(scI+vec2(1.),vec2(12.9,78.2))))*43758.5);float g=mix(mix(scH.x,scH.y,scF.x),mix(scH.z,scH.w,scF.x),scF.y);diffuseColor.rgb*=.93+.12*g;roughnessFactor=clamp(roughnessFactor+.12*(g-.5),.15,.9);}');
  }), LAMP);
  const glow = (r, g, b, k) => withAO(new THREE.MeshStandardMaterial({ color: srgb(r, g, b), roughness: 0.4, emissive: srgb(r, g, b), emissiveIntensity: k }), 'simple');
  const P = {
    facade: cladding(M),
    deck: pave([0.56, 0.55, 0.52], 1.2, 1.2),            // lower pool deck, the teaching level
    paveCourt: pave([0.50, 0.50, 0.48], 3, 3, 1, 0.7),   // court terrace: cast bays
    paveTop: pave([0.50, 0.44, 0.38], 0.2, 0.1, 0.8, 0.5), // top terrace: small clay pavers
    road: pave([0.33, 0.33, 0.335], 40, 40, 0.6, 0.9), // worn asphalt (0.17 was near-black in shade: it read as a navy bed)
    retain: wall([0.60, 0.59, 0.55]),
    paleWall: wall([0.90, 0.89, 0.85], 0.7),            // light precast panels behind the long sightlines
    vend: prop([0.84, 0.85, 0.82], 18, 0.35, 0.25, 0.6),   // vending cabinets: glossy white enamel
    stair: sc('scconc', [0.56, 0.55, 0.52], [0, 0, 0.6, 0.2]),
    kerb: sc('scconc', [0.68, 0.67, 0.63], [0, 0, 0.8, 0.7]),               // copings, planters, kerbs
    render: sc('scconc', [0.82, 0.80, 0.75], [0, 0, 0.65, 0.4]), // painted render outdoors, weathered without crack scribbles
    plaster: room([0.84, 0.83, 0.78]),
    plasterCool: room([0.83, 0.85, 0.80], 0.5),   // off-white with a breath of green (0.80, 0.85, 0.83 still read as a blue room in round 4's frames)
    plasterWarm: room([0.88, 0.80, 0.66], 0.8),
    vinyl: prop([0.50, 0.56, 0.55], 2),                 // corridor and classroom floors
    vinylWarm: prop([0.60, 0.52, 0.44], 2, 0.5, 0, 0.7),
    timberFloor: sc('scfloor', [0.62, 0.47, 0.31], [0, 0, 1, 0.3], { std: lamp([0.62, 0.47, 0.31]) }),           // sports hall and library floors
    ceiling: scCanopyHook(nwMat('scsoffit', [0.78, 0.79, 0.78], [1, 0, 1, 0.6], { userData: { giHooked: true } })),           // canopies, soffits, porch slabs
    ceilIn: prop([0.86, 0.86, 0.84], 7, 0.9),   // room ceilings: suspended tile grid (profiled deck over the halls)
    fit: prop([0.5, 0.5, 0.5], -1),             // panel fittings, each told apart by its texture coordinates (src/school_fit.js)
    poolDeck: sc('scpavein', [0.66, 0.68, 0.66], [0.3, 0.3, 0.5, 0.7], { std: lamp([0.66, 0.68, 0.66]) }), // pool surround: small non-slip tile, wet
    soffit0: scCanopyHook(nwMat('scsoffit', [0.78, 0.79, 0.78], [0, 0, 1, 0.6], { userData: { giHooked: true } })),         // small canopies: their one downlight lights the ground, not the slab
    hallFloor: sc('scpavein', [0.62, 0.60, 0.55], [0.6, 0.6, 0, 0.4], { std: lamp([0.62, 0.60, 0.55]) }),
    core: sc('scconc', [0.60, 0.60, 0.58], [1, 0, 0.2, 0.3], { std: lamp([0.6, 0.6, 0.58]) }), // the lift core: fair-faced concrete indoors
    panel: prop([0.56, 0.44, 0.31], 3),            // timber acoustic panels
    steelIn: steel(0.80, 0.81, 0.80, 0.48, 0.30),   // painted roof steel of the halls
    light: glow(0.98, 0.97, 0.92, 1.4),
    court: court('sccourt', [0.13, 0.30, 0.42], [0, 0, 0.9, 0.2]),   // terrace court acrylic
    courtOut: court('sccourt', [0.16, 0.33, 0.24], [0, 0, 0.9, 0.6]),
    courtLine: nwMat('sccline', [0.86, 0.86, 0.80], [0, 0, 1, 0.1]),
    line: nwMat('scline', [0.86, 0.86, 0.80], [0, 0, 1, 0.1]),
    life: nwMat('scline', [1, 1, 1], [0, 1, 1, 0], { userData: { noShadow: true } }),   // flag, leaves, gulls, drips (src/school_life.js)
    glass: Object.assign(scLit(withAO(new THREE.MeshStandardMaterial({
      color: srgb(0.56, 0.72, 0.74), roughness: 0.06, metalness: 0.14,
      transparent: true, opacity: 0.34, depthWrite: false,
    }), 'simple'), 0.15), { userData: { noShadow: true, glass: true } }), // breakable (src/destruct_glass.js)
    steel: M.steel,
    rail: steel(0.50, 0.52, 0.54, 0.38, 0.78),
    timber: prop([0.50, 0.37, 0.24], 1),
    chairA: prop([0.78, 0.40, 0.17], 0, 0.5, 0, 0.2),
    chairB: prop([0.19, 0.38, 0.54], 0, 0.5, 0, 0.5),
    locker: prop([0.34, 0.47, 0.55], 0, 0.45, 0.3, 0.8),
    metalDark: steel(0.20, 0.21, 0.22, 0.48, 0.60),
    mat: prop([0.16, 0.27, 0.46], 0, 0.8, 0, 0.9),
    tactile: prop([0.78, 0.60, 0.13], 0, 0.7, 0, 0.5),   // yellow tactile warning paving at the stairs (high tier only: src/school_geo_trim.js)
    poolTile: nwTile([0.50, 0.74, 0.82], 0.15, 0.15),
    water: sc('scpool', [0.1, 0.1, 0.1], [0, 0.45, 0.6, 0], { std: { roughness: 0.08 }, userData: { noShadow: true, waterSurface: true, noAOMesh: true } }),
    soil: nwMat('ground'),
    grass: nwMat('ground'),
    shutter: prop([0.64, 0.66, 0.68], 17, 0.40, 0.50, 0.4),
    bus: prop([0.87, 0.85, 0.78], 18, 0.24, 0.16, 0.1),
    busTrim: prop([0.15, 0.34, 0.28], 18, 0.28, 0.14, 0.4),
    tyre: M.rubber,
    hill: sc('schill', [1, 1, 1], [SC_BACK.seaY, 0, 1, 0], { std: { vertexColors: true }, userData: nwFar(SC_BACK.seaY).userData }),
    hillRoof: nwRoof([0.50, 0.33, 0.26]),
    hedge: sc('schedge', [1, 1, 1], [0, 0, 1, 0.4]),
    hedgePale: sc('schedge', [1, 1, 1], [1, 0, 1, 0.7]),   // in blossom: the hedges that stand behind the walkway's long sightline
    mulch: sc('scmulch', [1, 1, 1], [0, 0, 1, 0.2]),
    planter: sc('scconc', [0.68, 0.67, 0.63], [0, 1, 0.8, 0.7]),
    bark: sc('scbark', [0.36, 0.31, 0.26], [0, 0, 1, 0.3]),
    roof: nwRoof([0.46, 0.46, 0.44]),
    leaf: prop([0.27, 0.36, 0.43], 0, 0.45, 0.2, 0.35),   // painted door leaves, folded back against the wall
    pane: glassy(prop([0.07, 0.11, 0.15], 16, 0.07, 0.2, 0.3)), // dark glazing (doors, vehicles, rooflights): breakable
    plant: prop([0.62, 0.64, 0.63], 0, 0.5, 0.5, 0.6),             // roof plant, cabinets, condensers
    grate: nwMat('scgrate', [0.2, 0.2, 0.2], [0, 0, 1, 0], { std: { metalness: 0.6 }, userData: { noShadow: true } }),
    net: nwMat('scnet', [0.1, 0.12, 0.1], [0, 0, 1, 0], { std: { side: THREE.DoubleSide, transparent: true, depthWrite: false }, userData: { noShadow: true } }),
    sea: nwMat('scsea', [0.1, 0.1, 0.1], [0, 1, 0, 0], { std: { roughness: 0.08 }, userData: { noShadow: true, waterSurface: true, noAOMesh: true } }),
  };
  for (const k of ['deck', 'paveCourt', 'paveTop', 'road', 'court', 'courtOut', 'poolDeck', 'hallFloor']) setWetClass(P[k], 0, 0);
  // Finishes for the detail that only the high and ultra tiers draw, and split(): two copies of a finish, one
  // per tier group, for the props whose body differs between them (src/school_tier.js).
  P.hi = {
    kerb: scHi(P.kerb), leaf: scHi(P.leaf), metalDark: scHi(P.metalDark), rail: scHi(P.rail), light: scHi(P.light),
    roof: scHi(P.roof), shutter: scHi(P.shutter), plant: scHi(P.plant),
    louvre: scHi(prop([0.33, 0.37, 0.38], 17, 0.55, 0.2, 0.6)),   // slatted vent panel in dark paint
    hallWall: scHi(sc('scconc', SC_HALL.colour, [0, 0, 0.65, 0.4])),       // the halls' render, for their pilasters
    hallPlinth: scHi(sc('scconc', [0.44, 0.45, 0.44], [0, 0, 0.8, 0.6])),  // their plinth course: a darker band
  };
  P.split = scSplit;
  cache.set(M, P);
  return P;
}

// Merge the map's opaque procedural surface batches into one material per body: a per-vertex index selects
// the source finish from uniform arrays (colour, surface parameters nwP, roughness, metalness, emissive), so
// furniture, doors, paving, concrete, paint and soffits cost one draw call per pass instead of one per finish.
// The vertex `color` carries the same colour for the GI albedo voxeliser and the planar mirror. Tier-copy
// materials (src/school_tier.js) keep their own meshes because their visibility is switched per tier.
const PACK_KINDS = new Set(['scprop', 'scconc', 'scpave', 'scpavein', 'scroom', 'schedge', 'scfloor']);
const packedMats = new Map();
function scPacked(kind, flags, wetK, list) {
  const key = kind + '|' + flags + '|' + wetK;
  if (packedMats.has(key)) return packedMats.get(key);
  const m = scReal(scLit(nwMat(kind + 'm', [1, 1, 1], [0, 0, 1, 0], { std: { roughness: 1, metalness: 0 } })), kind + 'm');
  m.vertexColors = true;
  m.userData.mirrorTones = true;
  const wk = wetK.split(',').map(Number);
  if (wk[0] !== 1 || wk[1] !== 1) setWetClass(m, wk[0], wk[1]);
  if (flags.includes('ns')) m.userData.noShadow = true;
  if (flags.includes('na')) m.userData.noAO = true;
  if (flags.includes('nm')) m.userData.noAOMesh = true;
  if (flags.includes('gh')) m.userData.giHooked = true;
  const N = list.length;
  const cols = list.map((x) => new THREE.Vector3(x.color.r, x.color.g, x.color.b));
  const nwps = list.map((x) => new THREE.Vector4(...x.userData.scP));
  const roughs = list.map((x) => x.roughness);
  const metals = list.map((x) => x.metalness);
  const emits = list.map((x) => new THREE.Vector3(x.emissive.r * x.emissiveIntensity, x.emissive.g * x.emissiveIntensity, x.emissive.b * x.emissiveIntensity));
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (s) => {
    base(s);
    Object.assign(s.uniforms, {
      uCol: { value: cols }, uNwP: { value: nwps }, uRough: { value: roughs }, uMetal: { value: metals }, uEmit: { value: emits },
    });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aMat;\nvarying float vMat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = aMat;');
    const decl = `uniform vec3 uCol[${N}]; uniform vec4 uNwP[${N}]; uniform float uRough[${N}]; uniform float uMetal[${N}]; uniform vec3 uEmit[${N}]; varying float vMat;`;
    s.fragmentShader = s.fragmentShader
      .replace('#include <color_fragment>', '')
      .replace('uniform vec4 nwSiteXf,nwP;', 'uniform vec4 nwSiteXf;')
      .replace(/\bnwP\b/g, 'uNwP[pIdx]')
      .replace('#include <common>', '#include <common>\n' + decl)
      .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = uEmit[int(vMat + 0.5)];')
      .replace('#include <map_fragment>', '#include <map_fragment>\nint pIdx=int(vMat + 0.5); float vRough=uRough[pIdx]; float vMetal=uMetal[pIdx]; diffuseColor.rgb *= uCol[pIdx];')
      .replace('float nwRough=roughness', 'float nwRough=vRough')
      .replace('metalnessFactor = metalness;', 'metalnessFactor = vMetal;');
  };
  packedMats.set(key, m);
  return m;
}
const attr = (n, data) => new THREE.Float32BufferAttribute(data, n);
const filled = (n, size, value) => { const a = new Float32Array(n * size); for (let i = 0; i < size; i++) a[i] = value[i]; for (let i = size; i < a.length; i += size) for (let k = 0; k < size; k++) a[i + k] = value[k]; return attr(size, a); };
export function packSchoolProps(b) {
  packedMats.clear();
  const tier = scTierCopies(), skip = new Set([...tier.hi, ...tier.lo]);
  const entries = [...b.batches.entries()], groups = new Map(), owner = new Map();
  for (const [mat, geos] of entries) {
    const p = mat.userData.scP, kind = mat.name && mat.name.startsWith('Nam Wai ') ? mat.name.slice(8) : null;
    if (!p || !PACK_KINDS.has(kind) || skip.has(mat) || mat.transparent || mat.alphaTest || mat.map || mat.normalMap ||
        mat.side !== THREE.FrontSide || mat.userData.beforeDraw || Array.isArray(mat) || mat.metalness !== 0) continue;
    const u = mat.userData, flags = (u.noShadow ? 'ns' : '') + (u.noAO ? 'na' : '') + (u.noAOMesh ? 'nm' : '') + (u.giHooked ? 'gh' : '');
    const k = u.wxK ? u.wxK.value.toArray().map((v) => v.toFixed(2)).join(',') : '1,1,0';
    const gk = kind + '|' + flags + '|' + k;
    let g = groups.get(gk);
    if (!g) groups.set(gk, g = { kind, flags, wetK: k, mats: [], slices: [] });
    g.mats.push(mat);
    g.slices.push({ geos, col: [mat.color.r, mat.color.g, mat.color.b] });
    owner.set(mat, g);
  }
  for (const [g, idx] of [...groups.values()].map((g) => [g, g.mats.length])) if (idx < 2) for (const m of g.mats) owner.delete(m);
  const geomOf = new Map();
  for (const g of groups.values()) {
    if (g.mats.length < 2) continue;
    const m = scPacked(g.kind, g.flags, g.wetK, g.mats), all = [];
    for (let i = 0; i < g.mats.length; i++) {
      for (const geo of g.slices[i].geos) {
        const n = geo.attributes.position.count;
        geo.setAttribute('color', filled(n, 3, g.slices[i].col));
        geo.setAttribute('aMat', filled(n, 1, [i]));
        all.push(geo);
      }
    }
    geomOf.set(g, { m, all });
  }
  const out = new Map();
  for (const [mat, geos] of entries) {
    const g = owner.get(mat);
    if (!g) { out.set(mat, geos); continue; }
    const rec = geomOf.get(g);
    if (!rec) { out.set(mat, geos); continue; }
    if (!out.has(rec.m)) out.set(rec.m, rec.all);
  }
  b.batches = out;
}

// Central's cladding with this map's sun and sky plate. rooms: 0 leaves the panes flat (low tier).
const U = { hkSun: { value: SC_SUN }, hkPlate: { value: null }, hkRooms: { value: 1 } };
function cladding(M) {
  const src = centralMaterial(M), m = src.clone();
  m.onBeforeCompile = (s) => {
    src.onBeforeCompile(s); Object.assign(s.uniforms, U);
    s.fragmentShader = patchCladding(s.fragmentShader).fs;
  };
  m.customProgramCacheKey = () => 'school-cladding-2-' + src.customProgramCacheKey(); // the kit constant (src/hk_cladding.js)
  m.name = 'School cladding';
  SC_FRAME.push((game, fx) => {
    SC_FX_U.scFx.value.set(fx.lamps ? 1 : 0, fx.canopy ? 1 : 0, fx.sunIn ? 1 : 0, scFlicker(NW_U.nwTime.value));
    const wp = game.weather?.p, sunK = Math.max(0, Math.min(1, wp?.sun ?? 1));
    const sunDirect = Math.max(0, (sunK - 0.14) / 0.86), ovc = Math.max(0, Math.min(1, (1 - sunK) / 0.88));
    const expComp = 1 / Math.max(1, (wp?.exposure ?? 1) * (1 + (game.weather?.shelter || 0) * (wp?.indoor?.exp ?? 0)));
    SC_FX_U.scWx.value.set(sunDirect, ovc, fx.sunIn > 1 ? 1 : 0, expComp);
    scTier(game.scene, fx.sunIn > 1);
    U.hkPlate.value = game.lighting.sky.material.uniforms.plate?.value || null;
    U.hkRooms.value = fx.rooms;
  });
  return m;
}
