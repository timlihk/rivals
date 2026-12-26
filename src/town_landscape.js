// The market's trees are grown from branch forks and folded leaf blades.
// All leaves on one tree share a buffer. Distant cypresses use a ragged crown.
import * as THREE from 'three';
import { cylGeo, rodGeo, place } from './geo.js';
import { makeRng } from './textures.js';
import { ridgeHeight, horizonTown, DUST_ROAD } from './town_horizon.js';
import { wearField } from './surface_weathering.js';
import { withAO } from './materials.js';
import { TOWN_SUN, TOWN_SUN_GLSL } from './town_sun.js';
import { townU, syncTownU, detailOf } from './town_history.js';
import { WX_UNIFORMS } from './weather_surface.js';
import { treeClump, columnLeaves, TOWN_LEAF } from './town_trees.js';

const SUN_XZ = (([x, , z]) => { const l = Math.hypot(x, z); return [x / l, z / l]; })(TOWN_SUN.dir);

const stash = new WeakMap();
function garden(M) {
  if (stash.has(M)) return stash.get(M);
  const leaf = withAO(
    new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.87 }),
    'town-foliage', shader => {
      Object.assign(shader.uniforms, townU);
      // Sprays and gaps: a fine grain that runs up the tree, dark between the sprays and pale at their tips;
      // waxy leaves that glint; thin leaves that glow when the low sun is behind them.
      shader.fragmentShader=shader.fragmentShader.replace('void main() {',`
uniform vec2 townWet;
float tfH(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float tfN(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(tfH(i),tfH(i+vec2(1,0)),f.x),mix(tfH(i+vec2(0,1)),tfH(i+vec2(1,1)),f.x),f.y); }
float tfThin=0.;
void main() {`).replace('#include <color_fragment>',`#include <color_fragment>
  {
    vec3 w=vWPosAO; float u=w.x*.8+w.z*.6, v=w.z*.8-w.x*.6;
    float spray=tfN(vec2(u*14.,w.y*2.6+v*3.))*.6+tfN(vec2(v*17.,w.y*3.4-u*2.))*.4;
    float fineG=tfN(vec2(u*55.,w.y*21.+v*40.));
    float gap=smoothstep(.5,.24,spray);
    diffuseColor.rgb*=mix(1.,.42,gap)*(.82+.4*fineG)*(1.+.5*smoothstep(.62,.85,spray))*(1.-.22*wxWet);
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.25,1.16,.6),.5*smoothstep(.7,.95,spray*.6+fineG*.5));
    tfThin=1.-.7*gap;
  }`).replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(.5+.3*tfN(vWPosAO.xz*31.+vWPosAO.y*17.),.22,wxWet*.7);')
        .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
  {
    vec3 tV=normalize(cameraPosition-vWPosAO), tS=${TOWN_SUN_GLSL};
    float back=pow(max(dot(-tV,tS),0.),3.)*tfThin;
    totalEmissiveRadiance+=diffuseColor.rgb*townWet.y*(.105+vec3(1.5,1.25,.35)*back*.55);
  }`);
    }
  );
  leaf.name = 'town/foliage';
  const materials = {
    leaf,
    cypress: cypressLeaf(),
    bark: M.surface('timber', 0x7a6c5b),
    earth: M.surface('plaster', 0x665342),
    pale: M.surface('plaster', 0xdcbe91),
    pots: M.surface('plaster', 0xba8166),
  };
  stash.set(M, materials);
  return materials;
}
export function citrus(b, M, x, z, base, size, seed) {
  const A = garden(M),
    rnd = makeRng(seed),
    origin = new THREE.Vector3(x, base, z),
    // an orange tree (broad, dark leaves; the ones that carry fruit) or an olive (small, greyer leaves)
    kind = seed % 2 === 0 ? 'broad' : 'shrub',
    tone = seed % 2 === 0 ? 0.92 : 1.08,
    centre = [x, base + 1.45 * size, z];
  function branch(o, to, baseRadius, tipRadius) {
    const vec = to.clone().sub(o),
      g = cylGeo(tipRadius * size, baseRadius * size, vec.length() + (baseRadius + tipRadius) * size * 0.75, baseRadius > 0.04 ? 8 : baseRadius > 0.01 ? 5 : 3, baseRadius < 0.04);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vec.normalize()));
    g.translate((o.x + to.x) / 2, (o.y + to.y) / 2, (o.z + to.z) / 2);
    b.add(A.bark, g);
  }
  const bend = origin.clone().add(new THREE.Vector3(-0.051 * size, 0.47 * size, 0.035 * size));
  const fork = origin.clone().add(new THREE.Vector3(0.027 * size, 0.82 * size, -0.03 * size));
  branch(origin, bend, 0.087, 0.071);
  branch(bend, fork, 0.072, 0.061);
  for (let j = 0; j < 8; j++) {
    const angle = j * 2.4 + rnd() * 0.5,
      r = (0.27 + rnd() * 0.57) * size;
    const start = bend.clone().lerp(fork, j / 7);
    const joint = start.clone().add(new THREE.Vector3(Math.cos(angle) * r, (0.27 + rnd() * 0.48) * size, Math.sin(angle) * r));
    branch(start, joint, 0.048, 0.026);
    for (let k = 0; k < 8; k++) {
      const dir = angle + (rnd() - 0.5) * 2.66,
        dist = (0.18 + rnd() * 0.49) * size;
      const tip = joint
        .clone()
        .add(new THREE.Vector3(Math.cos(dir) * dist, (0.17 + rnd() * 0.57) * size, Math.sin(dir) * dist));
      branch(joint, tip, 0.021, 0.007);
      for (let twig = 0; twig < 5; twig++) {
        const f = rnd() * 6.283,
          rad = (0.19 + rnd() * 0.33) * size,
          lift = (rnd() - 0.35) * 0.35 * size;
        if(twig%2===0) {
          const end=tip.clone().add(new THREE.Vector3(Math.cos(f)*rad,lift,Math.sin(f)*rad));
          branch(tip,end,.007,.0025);
        }
      }
      const heart = Math.min(1, Math.hypot(tip.x - fork.x, (tip.y - fork.y - 0.75 * size) * 1.3, tip.z - fork.z) / (1.15 * size));
      treeClump(b, kind, tip.x, tip.y + 0.08 * size, tip.z, size, centre, tone * (TOWN_LEAF.tree.heart + (1 - TOWN_LEAF.tree.heart) * heart * heart) * (0.9 + 0.25 * rnd()), rnd);
      if (k % 2 === 0 && seed % 2 === 0)
        b.add(
          M.paint(0.76, 0.48, 0.14),
          place(new THREE.SphereGeometry(0.05 * size, 6, 4), tip.x, tip.y - 0.045 * size, tip.z)
        );
    }
  }
}
export function orchardPlanter(b, M, x, z, seed) {
  const A = garden(M);
  b.box(M.stone, x, 0.35, z, 1.2, 0.7, 1.2, { surface: 'stone', c: 0.04 });
  b.add(A.earth, place(cylGeo(0.52, 0.52, 0.06, 32), x, 0.713, z));
  for (const side of [-1, 1]) {
    b.box(A.pale, x + side * 0.55, 0.718, z, 0.13, 0.095, 1.2, { collide: false });
    b.box(A.pale, x, 0.718, z + side * 0.55, 0.99, 0.095, 0.13, { collide: false });
  }
  citrus(b, M, x, z, 0.73, seed % 3 === 0 ? 1.54 : 1.17, seed);
}
// The cypress's own leaf program: the garden leaf's sprays and gaps read in the tree's cylindrical
// coordinates (angle, height in metres), so the grain runs up the column and closes at the tip.
function cypressLeaf() {
  const mat = withAO(
    new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }),
    'town-cypress',
    (shader) => {
      Object.assign(shader.uniforms, townU);
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCyp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCyp=uv;');
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', `
uniform vec2 townWet;
varying vec2 vCyp;
float cyH(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float cyN(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(cyH(i),cyH(i+vec2(1,0)),f.x),mix(cyH(i+vec2(0,1)),cyH(i+vec2(1,1)),f.x),f.y); }
float cyThin=0.;
void main() {`).replace('#include <color_fragment>', `#include <color_fragment>
  {
    float ca=vCyp.x*6.2832; vec2 q=vec2(cos(ca),sin(ca))*2.6;
    float spray=cyN(q+vec2(0.,vCyp.y*1.1))*.6+cyN(q*2.3+vec2(4.7,vCyp.y*3.1))*.4;
    float fineG=cyN(q*7.+vec2(1.3,vCyp.y*6.));
    float gap=smoothstep(.5,.24,spray);
    diffuseColor.rgb*=mix(1.,.36,gap)*(.78+.44*fineG)*(1.+.5*smoothstep(.62,.85,spray))*(1.-.22*wxWet);
    cyThin=1.-.7*gap;
  }`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(.64+.3*cyN(vWPosAO.xz*31.+vWPosAO.y*17.),.22,wxWet*.7);')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  {
    vec3 tV=normalize(cameraPosition-vWPosAO), tS=${TOWN_SUN_GLSL};
    float back=pow(max(dot(-tV,tS),0.),3.)*cyThin;
    totalEmissiveRadiance+=diffuseColor.rgb*townWet.y*(.085+vec3(1.5,1.25,.35)*back*.4);
  }`);
    }
  );
  mat.name = 'town/cypress';
  return mat;
}
// What one cypress used to draw from the shared sequence of hills() for its crown (2 per core vertex of an
// 11 x 11 grid, 4 per tip of 70): the trees after it stand where those draws leave the sequence.
const CROWN_DRAWS = 2 * 11 * 11 + 4 * 70;
// A cypress: one dense column of upswept sprays. The core is a fluted surface of revolution with the normals
// of that surface (no per-vertex jitter, so it shades as a mass and not as facets); shingled sprays, each
// lying against the column and leaning out a little, rough its outline, and a tuft closes the tip.
function cypress(b, M, x, z, h, rnd, far = false) {
  const A = garden(M),
    r = h * (0.066 + rnd() * 0.036),
    lean = (rnd() - 0.5) * r * 0.8;
  // The crown's jitter comes from a generator of its own, seeded by the tree's place; the shared sequence is
  // advanced by what the crown used to take from it, so that a change to the crown moves no other tree.
  for (let i = 0; i < CROWN_DRAWS; i++) rnd();
  const crnd = makeRng(Math.round(x * 100) * 31 + Math.round(z * 100) * 17 + Math.round(h * 100)),
    flutes = 3 + Math.floor(crnd() * 3),
    phase = crnd() * 6.283;
  b.add(A.bark, place(cylGeo(r * 0.09, r * 0.18, h * 0.16, 7), x, h * 0.08, z));
  // the column's profile: full low down, rounded off at the foot, drawn out to the tip
  const shape = (t) => Math.pow(Math.sin(Math.PI * (0.1 + 0.9 * t)), 0.68) * (1.17 - t * 0.4) * (t < 0.12 ? Math.sqrt(Math.max(0, 1 - (1 - t / 0.12) ** 2)) : 1),
    lobe = (t, a) => 1 + 0.1 * Math.cos(a * flutes + phase + t * 2.2) + 0.05 * Math.cos(a * (flutes + 2) - phase * 1.7 - t * 3.1),
    radius = (t, a) => shape(t) * r * lobe(t, a),
    n = far ? 11 : 12,
    coreTone = far ? 1 : TOWN_LEAF.column.core, // under the near trees' leaf cards the column is their shaded inside
    rows = far ? 10 : 12,
    p = [],
    nor = [],
    colors = [],
    uv = [],
    idx = [];
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= n; i++) {
      const t = j / rows,
        a = (i / n) * Math.PI * 2,
        rr = radius(t, a),
        slope = (radius(Math.min(1, t + 0.03), a) - radius(Math.max(0, t - 0.03), a)) / (0.06 * h * 0.92),
        len = Math.hypot(1, slope);
      p.push(x + lean * t * t + Math.cos(a) * rr, h * (0.08 + 0.92 * t), z + Math.sin(a) * rr);
      nor.push(Math.cos(a) / len, -slope / len, Math.sin(a) / len);
      const shade = (0.66 + 0.34 * t) * (0.88 + 0.2 * Math.cos(a * flutes + phase + t * 2.2));
      colors.push(0.05 * shade * coreTone, 0.082 * shade * coreTone, 0.041 * shade * coreTone);
      uv.push(i / n, h * (0.08 + 0.92 * t));
      if (j < rows && i < n) {
        const k = j * (n + 1) + i,
          next = k + 1;
        idx.push(k, k + n + 1, next, next, k + n + 1, next + n + 1);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(idx);
  // The far crown rides in the garden leaf's batch, as it always did; the full one has a program of its own.
  const leafMat = far ? A.leaf : A.cypress;
  b.add(leafMat, g);
  // One spray: a folded blade that starts on the column, runs up it and leans out by `out` (metres out per
  // metre of rise), with the height and angle of its root in the leaf program's coordinates.
  const sp = [],
    sc = [],
    su = [],
    si = [];
  const spray = (t, a, out, l, w, tint) => {
    const rr = radius(t, a) * (0.84 + crnd() * 0.1),
      px = x + lean * t * t + Math.cos(a) * rr,
      py = h * (0.08 + 0.92 * t),
      pz = z + Math.sin(a) * rr,
      dx = Math.cos(a),
      dz = Math.sin(a),
      // the blade is turned about its own length, so that some show their face at the column's outline
      turn = (crnd() - 0.5) * 1.5,
      wx = (-dz * Math.cos(turn) + dx * Math.sin(turn)) * w,
      wz = (dx * Math.cos(turn) + dz * Math.sin(turn)) * w,
      wy = Math.sin(turn) * w * 0.35,
      mx = px + dx * l * out * 0.4,
      my = py + l * 0.4,
      mz = pz + dz * l * out * 0.4,
      k = sp.length / 3;
    sp.push(px, py, pz, mx + wx, my + wy, mz + wz, mx, my + w * 0.35, mz, mx - wx, my - wy, mz - wz, px + dx * l * out, py + l, pz + dz * l * out);
    for (const s of [0.62, 0.98, 1.14, 0.8, 1.05]) sc.push(0.052 * tint * s, 0.084 * tint * s, 0.039 * tint * s);
    for (const y of [py, my, my, my, py + l]) su.push(a / 6.2832, y);
    si.push(k, k + 1, k + 2, k + 2, k + 1, k + 4, k + 2, k + 4, k + 3, k, k + 2, k + 3);
  };
  // the foliage is leaf cards on the column (src/town_trees.js); the far trees keep a few folded blades under them
  const C = TOWN_LEAF.column;
  columnLeaves(b, (t, a) => { const rr = radius(t, a) * 0.92; return [x + lean * t * t + Math.cos(a) * rr, h * (0.08 + 0.92 * t), z + Math.sin(a) * rr]; },
    (t) => [x + lean * t * t, h * (0.08 + 0.92 * t), z], r, Math.min(C.most, Math.round(h * (far ? C.far : C.near))), crnd);
  for (let i = 0; i < (far ? 20 : 0); i++) {
    const t = 0.05 + Math.pow(crnd(), 0.8) * 0.86,
      a = (i * 2.399963 + crnd() * 0.5) % 6.283;
    const len = Math.min(0.75 + crnd() * 0.55 + 0.2 * r, (1 - t) * h * 0.78);
    spray(t, a, 0.07 + crnd() * 0.12, len, 0.26 + crnd() * 0.14, 0.8 + crnd() * 0.55);
  }
  for (let i = 0; i < (far ? 6 : 0); i++) spray(0.9 + crnd() * 0.06, crnd() * 6.283, 0.05 + crnd() * 0.1, 0.45 + crnd() * 0.3, 0.2 + crnd() * 0.1, 0.9 + crnd() * 0.5);
  const s = new THREE.BufferGeometry();
  s.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  s.setAttribute('uv', new THREE.Float32BufferAttribute(su, 2));
  s.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
  s.setIndex(si);
  s.computeVertexNormals();
  b.add(leafMat, s);
}
const LANE_CLEAR = 5.2; // m from a lane's centre line to the nearest cypress trunk
const HILL_SECTORS = 224;
const APRON = Object.freeze({ inner: 52, rings: 3, sectors: 96, drop: 0.07 }); // m below the paving at its inner edge // enough for the ridge line's finest ripple at this distance
const apronHeight = (t) => -APRON.drop - (3 - APRON.drop) * t ** 5;
// Low field walls beside each lane where it leaves town, and one across the fields either side: what the eye
// meets first past the last house (desktop tiers). Drawn only: they stand outside the map's bounds.
const FIELD_WALL = Object.freeze({ off: 4.6, from: 57.5, to: 93, piece: 4.4, h: [0.75, 1.05], t: 0.5, gap: 0.22, cross: [66, 81] });
function fieldWalls(b, M, height) {
  const W = FIELD_WALL, rnd = makeRng(9127), mat = M.stone, NO = { collide: false };
  const ground = (x, z) => height((Math.hypot(x, z) - APRON.inner) / (100.5 - APRON.inner));
  const piece = (x, z, alongZ) => {
    if (rnd() < W.gap) return; // fallen, or a field gate
    const h = W.h[0] + rnd() * (W.h[1] - W.h[0]), y = ground(x, z), l = W.piece + 0.06;
    b.box(mat, x, y + h / 2 - 0.15, z, alongZ ? W.t : l, h + 0.3, alongZ ? l : W.t, NO);
  };
  for (const sz of [-1, 1]) for (const sx of [-1, 1]) for (const side of [-1, 1]) {
    const x = sx * DUST_ROAD.lane + side * W.off;
    for (let z = W.from; z < W.to; z += W.piece) piece(x, sz * (z + W.piece / 2), true);
    const z = sz * W.cross[(sx * side > 0) ? 0 : 1];
    for (let k = 0; k < 5; k++) piece(x + side * (W.t / 2 + W.piece * (k + 0.5)), z, false);
  }
}
export function hills(b, M) {
  const rnd = makeRng(7031),
    rich = detailOf(globalThis.__game?.qualityLevel) > 0.9;
  for (const s of [-1, 1]) {
    for (let k = 0; k < 28; k++) {
      const x = (k - 14) * 6.4 + rnd() * 3,
        z = s * (57 + rnd() * 14);
      // not in a lane's dust road where it leaves town (x = +-25): such a tree stands on the verge beside it
      const lane = Math.abs(Math.abs(x) - DUST_ROAD.lane);
      cypress(b, M, lane < LANE_CLEAR ? Math.sign(x) * (DUST_ROAD.lane + (Math.abs(x) < DUST_ROAD.lane ? -LANE_CLEAR : LANE_CLEAR)) : x, z, 8 + rnd() * 13, rnd, true);
    }
    // The row behind each spawn fence stands 8 to 14 m from the spawn points: it gets the full crown on the
    // desktop tiers, the far one on the tablet (src/town_history.js detailOf).
    for (let k = 0; k < 11; k++) cypress(b, M, s * (67 + rnd() * 6), -48 + k * 9 + rnd() * 2, 6 + rnd() * 11, rnd, !rich);
  }
  const mat = Object.hasOwn(M, 'terrain') ? M.terrain
    : (M.terrain = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false }));
  mat.name = 'town/hills';
  mat.userData.noAOMesh = mat.userData.noShadow = true;
  mat.userData.beforeDraw = syncTownU;
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, townU, WX_UNIFORMS);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 hillside;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nhillside=position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 townWet; uniform vec3 townFog; uniform float wxWet;\nvarying vec3 hillside;\n' + wearField)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 p = hillside.xz;
        // Fields follow the contour. Distorted parcel edges carry hedges, bare earth and a farm lane.
        vec2 plots = mat2(.84,.54,-.54,.84)*p/vec2(34.,49.) + vec2(pn(p*.014),pn(p*.017+6.))*.61;
        vec2 edge = .5-abs(fract(plots)-.5);
        float parcel = ph(floor(plots)), turf = pf(p*.097);
        float verge = 1.-smoothstep(.012,.060,min(edge.x,edge.y));
        vec3 field = mix(vec3(.107,.149,.079),vec3(.270,.222,.133),smoothstep(.24,.79,parcel));
        float altitude = hillside.y*.42+pn(p*.026)*1.5;
        float ledge = (1.-smoothstep(.018,.14,abs(fract(altitude)-.5))) * smoothstep(.37,.67,parcel);
        field = mix(field,vec3(.39,.317,.218),ledge*.73);
        float lane = abs(plots.y+.38*sin(plots.x*1.4)-.21*sin(plots.x*2.6));
        field = mix(field,vec3(.06,.088,.041),verge*.66);
        field = mix(field,vec3(.295,.267,.207),.70*(1.-smoothstep(.008,.024,lane)));
        { // seen from the lanes' ends the first fields are 20 to 80 m off: furrows in the tilled plots (each ploughed
          // its own way), rough grass in the others, a dry-stone wall where two plots meet; all faded out by distance
          float tilled=smoothstep(.24,.79,parcel), fPx=max(length(dFdx(p)),length(dFdy(p)));
          float fRow=(parcel>.6?plots.x*34.:plots.y*49.)/.85;
          float fur=sin(fRow*6.2832)*(1.-smoothstep(.12,.4,fPx/.85));
          float rough=(pn(p*1.9)-.5)*(1.-smoothstep(.15,.6,fPx))+(pn(p*8.3+4.)-.5)*.7*(1.-smoothstep(.04,.15,fPx));
          field*=1.+.3*fur*tilled+rough*mix(.6,.35,tilled);
          field=mix(field,field*vec3(.78,.9,.6),(1.-tilled)*smoothstep(.55,.8,pn(p*.6+9.))*.5);
          float wallD=min(edge.x*34.,edge.y*49.); // metres to the plot's edge
          float wall=(1.-smoothstep(.35,.6,wallD))*smoothstep(.3,.5,ph(floor(plots)+3.))*(1.-smoothstep(.3,1.2,fPx));
          field=mix(field,vec3(.36,.33,.27)*(.75+.5*pn(p*6.)),wall*.8);
        }
        vec3 slope = normalize(cross(dFdx(hillside),dFdy(hillside)));
        float sun = max(0.,dot(slope*sign(slope.y),${TOWN_SUN_GLSL}));
        field *= (.55+.85*sun*townWet.y)*(.67+.64*turf)*(1.-.28*wxWet);
        // Late haze in clear weather; overcast rain mist into townFog when sun is hidden.
        float dist = length(p);
        float haze = .2+.64*smoothstep(100.,500.,dist);
        float glow = pow(max(0.,dot(normalize(p),vec2(${SUN_XZ[0].toFixed(3)},${SUN_XZ[1].toFixed(3)}))),3.)*townWet.y;
        vec3 clearHaze = mix(vec3(.60,.63,.64),vec3(.93,.76,.55),glow);
        vec3 airCol = mix(townFog,clearHaze,townWet.y);
        float hazeAmt = clamp(haze+.12*glow+(1.-townWet.y)*(.18+.28*smoothstep(95.,360.,dist)),0.,.96);
        diffuseColor.rgb = mix(field*mix(vec3(1.),vec3(1.08,.98,.86),townWet.y),airCol,hazeAmt);`);
  };
  function slope(inner, outer, rings, height, sectors = HILL_SECTORS) {
    const geo = new THREE.PlaneGeometry(1, 1, sectors, rings);
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let i=0; i<pos.count; i++) {
      const a = uv.getX(i)*Math.PI*2, t = uv.getY(i), r = inner+(outer-inner)*t;
      pos.setXYZ(i, r*Math.sin(a), height(a,r,t), r*Math.cos(a));
    }
    b.add(mat, geo);
  }
  // The apron between the town's paving and the foot of the hills (the paving ends 56 m out, the first slope
  // starts at 100 m): the same fields come up to the last houses. It lay open before, and the horizon's haze
  // showed under the hills as a pale band at every lane end.
  slope(APRON.inner, 100.5, APRON.rings, (a, r, t) => apronHeight(t), APRON.sectors);
  slope(100, 370, 36, ridgeHeight);
  if (rich) fieldWalls(b, M, apronHeight);
  // The second chain recedes behind the first. Its gullies continue down the slope into the gap.
  slope(352, 552, 14, (a,r,t) => -13 + t*(82+19*Math.sin(a*5+.4)+12*Math.cos(a*9)+8*Math.cos(a*21+.8)
    +3*Math.sin(a*53-t*4)) + Math.sin(t*7+a*11)*7*t);
  horizonTown(b, M);
}
