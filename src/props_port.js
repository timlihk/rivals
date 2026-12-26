// Container-port set pieces: an enterable cargo shed with mezzanines, quay edges with bollards and
// fenders, a moored container ship (visual), and container stacks. Point-symmetric callers pass m = 1
// for one half and m = -1 for the other.
import * as THREE from 'three';
import { boxGeo, cylGeo, place, rodGeo } from './geo.js';
import { withAO } from './materials.js';
import { SD_UNIFORMS, setSurfaceDetail } from './surface_detail.js';
import { CONT, catwalk, stairs, crate, pallet, barrel } from './world.js';
import { variedContainer, withVariety } from './port_containers.js';
import { CONT_COLORS } from './props_container.js';
import { bollard } from './prefabs.js';
import { wallRun, slab } from './prefabs_large.js';
import { addDripEdge } from './props_wind_fabric.js';
import { registerSmoke, registryOf } from './destruct_registry.js';
import { SURFACE } from './config_surface.js';
import { shipCargoDetail } from './port_ship_cargo.js';

export const flipDir = (dir, m) => (m > 0 ? dir : (dir[0] === '+' ? '-' : '+') + dir[1]);

// n containers stacked at (x, z). colors cycles per level; levels from `near` up skip the door hardware
// (about half a box's triangles), which nobody sees closely above head height.
export function stack(b, M, x, z, axis, len, n, colors, seed = 1, near = 1) {
  for (let k = 0; k < n; k++) {
    variedContainer(b, M, x + (k % 2) * 0.04, z - (k % 2) * 0.03, { len, axis, color: colors[k % colors.length], y: k * CONT.H, seed: seed + k, far: k >= near });
  }
}

// Visual-only stack of n boxes as one corrugated block (for scenery 25 m+ from anyone): 12 triangles
// instead of ~2000 per box. y0 lifts it (ship decks).
export function cargoBlock(b, M, x, z, axis, len, n, color, y0 = 0) {
  const c = CONT_COLORS[color] || CONT_COLORS.grey, h = n * CONT.H - 0.02;
  withVariety(Math.round(x * 41 + z * 97 + y0 * 11), false,
    () => b.box(M.corr(c[0], c[1], c[2]), x, y0 + h / 2, z, axis === 'x' ? len : CONT.W, h, axis === 'x' ? CONT.W : len, { collide: false }));
}

// ------------------------------------------------------------------ cargo shed
// w along x, d along z, eaves at h. Doors in all four walls, a mezzanine with stairs in two opposite
// corners (point-symmetric), a solid roof so grenades and rockets stop on it.
export const SHED = { w: 28, d: 16, h: 7.5, t: 0.22, mez: 3.2 };
export function cargoShed(b, M, cx, cz) {
  const { w, d, h, t } = SHED, L = SURFACE.lightSeal, x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  const skin = M.corr(0.52, 0.55, 0.58), frame = M.paint(0.18, 0.3, 0.44);
  const big = [{ c: cx - 7, w: 5, y: 0, h: 4.6 }, { c: cx + 7, w: 5, y: 0, h: 4.6 }];
  const o = { surface: 'metal', frame, skirt: L.skirt };
  wallRun(b, skin, 'x', z0 + t / 2, x0, x1, 0, h, t, big, o);
  wallRun(b, skin, 'x', z1 - t / 2, x0, x1, 0, h, t, big, o);
  for (const x of [x0 + t / 2, x1 - t / 2]) wallRun(b, skin, 'z', x, z0 + t, z1 - t, 0, h, t, [{ c: cz, w: 4, y: 0, h: 4 }], o);
  for (let x = x0 + 3.5; x < x1 - 1; x += 7) for (const z of [z0 - 0.08, z1 + 0.08]) {
    if (Math.abs(x - cx + 7) < 3 || Math.abs(x - cx - 7) < 3) continue;
    b.box(frame, x, h / 2, z, 0.3, h, 0.16, { collide: false });
  }
  shedRoof(b, M, cx, cz, x0, x1, z0, z1, h, frame);
  for (const m of [1, -1]) mezzanine(b, M, cx, cz, m);
}

function shedRoof(b, M, cx, cz, x0, x1, z0, z1, h, frame) {
  b.collider(x0, h, z0, x1, h + 0.3, z1, { surface: 'metal' });
  const L = SURFACE.lightSeal, roof = M.corr(0.36, 0.38, 0.4), skin = M.corr(0.52, 0.55, 0.58);
  const rise = 1.4, half = (z1 - z0) / 2 + 0.4, run = Math.hypot(half, rise), ang = Math.atan2(rise, half);
  for (const s of [-1, 1]) {
    const g = boxGeo(x1 - x0 + 0.6, 0.12, run, 0.01);
    g.translate(0, 0, s * run / 2); g.rotateX(s * ang); g.translate(cx, h + rise + 0.06, cz);
    b.add(roof, g);
    // Visual-only eave closure beam bridging the wall top (h) straight up into the pitched roof underside.
    b.box(skin, cx, h + L.shedEaveH / 2 - L.shedGableOver, s > 0 ? z1 - SHED.t / 2 : z0 + SHED.t / 2, x1 - x0 - 2 * L.inset, L.shedEaveH, SHED.t + 0.04, { collide: false });
    addDripEdge(b, cx, h, cz + s * half, x1 - x0);
  }
  // Solid ridge cap closing the 28 m roof apex slit where the two pitched slabs part.
  b.box(roof, cx, h + rise + 0.04, cz, x1 - x0 + 0.62, L.shedRidgeH, L.shedRidgeW, { collide: false });
  // Gable ends close the triangle under the roof with overlap into the walls and pitched roof.
  const tri = new THREE.Shape();
  tri.moveTo(z0 - cz, -L.shedGableOver); tri.lineTo(z1 - cz, -L.shedGableOver);
  tri.lineTo(z1 - cz, 0.08); tri.lineTo(0, rise + L.shedGableOver); tri.lineTo(z0 - cz, 0.08); tri.closePath();
  for (const x of [x0, x1]) {
    const g = new THREE.ExtrudeGeometry(tri, { depth: 0.22, bevelEnabled: false });
    g.rotateY(Math.PI / 2); g.translate(x - 0.11, h, cz);
    b.add(skin, g);
  }
  for (let x = x0 + 3.5; x < x1; x += 7) b.box(frame, x, h - 0.3, cz, 0.3, 0.5, z1 - z0 - 0.5, { collide: false }); // roof trusses
}

// Mezzanine along one long wall plus its stairs; m = -1 is the point-mirrored copy.
function mezzanine(b, M, cx, cz, m) {
  const { w, d, t, mez } = SHED, depth = 4;
  const xa = cx - m * (w / 2 - t), xb = cx, za = cz + m * (d / 2 - t), zb = za - m * depth;
  const lx = Math.min(xa, xb), hx = Math.max(xa, xb), lz = Math.min(za, zb), hz = Math.max(za, zb);
  slab(b, M.tread, lx, mez - 0.18, lz, hx, mez, hz, { surface: 'metal' });
  for (let x = lx + 2; x < hx - 0.5; x += 4.5) {
    b.box(M.steel, x, (mez - 0.18) / 2, zb, 0.2, mez - 0.18, 0.2, { surface: 'metal' });
    b.box(M.steel, x, mez - 0.3, (za + zb) / 2, 0.16, 0.24, depth, { collide: false });
  }
  // rail on the open long edge, and on the end except where the stairs arrive
  const ez = zb, rail = (x0r, z0r, x1r, z1r) => {
    const alongX = Math.abs(x1r - x0r) > Math.abs(z1r - z0r), len = Math.abs(alongX ? x1r - x0r : z1r - z0r);
    const mx = (x0r + x1r) / 2, mz = (z0r + z1r) / 2;
    for (const [yy, th] of [[1.05, 0.05], [0.55, 0.04]]) b.box(M.rail, mx, mez + yy, mz, alongX ? len : th, th, alongX ? th : len, { collide: false });
    for (let a = 0; a <= len; a += 1.4) b.box(M.rail, alongX ? Math.min(x0r, x1r) + a : mx, mez + 0.52, alongX ? mz : Math.min(z0r, z1r) + a, 0.04, 1.05, 0.04, { collide: false });
    b.collider(alongX ? Math.min(x0r, x1r) : mx - 0.04, mez, alongX ? mz - 0.04 : Math.min(z0r, z1r), alongX ? Math.max(x0r, x1r) : mx + 0.04, mez + 1.1, alongX ? mz + 0.04 : Math.max(z0r, z1r), { bulletPass: true, surface: 'metal' });
  };
  rail(lx, ez, hx, ez);
  const sz = (za + zb) / 2, stairW = 1.4;
  rail(xb, ez, xb, sz - m * (stairW / 2 + 0.1));
  rail(xb, sz + m * (stairW / 2 + 0.1), xb, za);
  stairs(b, M, xb + m * 4.48, sz, 0, mez, flipDir('-x', m), { width: stairW });
  // goods on the mezzanine and under it
  crate(b, M, xa + m * 1.2, za - m * 1.0, 1.2, { y: mez });
  crate(b, M, xa + m * 1.3, za - m * 2.3, 1.0, { y: mez, ry: 0.2 });
  for (let i = 0; i < 3; i++) pallet(b, M, xa + m * 4.5, za - m * 1.2, mez + i * 0.145, i * 0.1);
  barrel(b, M, xa + m * 0.9, za - m * 3.1, 'blue');
  barrel(b, M, xa + m * 1.6, za - m * 3.3, 'red');
}

// ------------------------------------------------------------------ quay edge (visual + mooring kit)
// Quay face along x at z (the water lies on the side `s` = +1 / -1), from x0 to x1.
export function quayEdge(b, M, x0, x1, z, s) {
  const len = x1 - x0, cx = (x0 + x1) / 2;
  b.box(M.wall, cx, -2.2, z + s * 0.4, len, 4.6, 0.8, { collide: false, c: 0.04 }); // face
  b.box(M.wall, cx, 0.12, z - s * 0.25, len, 0.24, 0.5, { collide: false, c: 0.03 }); // capping beam
  b.collider(x0, 0, z - s * 0.5, x1, 0.24, z, { surface: 'concrete' });
  for (let x = x0 + 4; x < x1 - 2; x += 8) {
    bollard(b, M, x, z - s * 0.9);
    if (liteTier()) b.box(M.rubber, x + 4, -0.5, z + s * 0.92, 1.4, 1.5, 0.4, { collide: false, c: 0.08 }); // fender
    else cylinderFender(b, M, x + 4, z, s);
  }
}

// Desktop tiers: a cylindrical rubber fender slung on two chains from the capping beam.
function cylinderFender(b, M, x, z, s) {
  const r = 0.42, zf = z + s * (0.8 + r), yf = -0.75, g = cylGeo(r, r, 1.8, 14);
  g.rotateZ(Math.PI / 2);
  b.add(M.rubber, place(g, x, yf, zf));
  for (const dx of [-0.7, 0.7]) b.add(M.steel, rodGeo(x + dx, 0.08, z + s * 0.8, x + dx, yf + r * 0.6, zf, 0.025, 4));
}

// ------------------------------------------------------------------ moored container ship (visual)
export function ship(b, M, x, z, len, s, colors) {
  const beam = 24, hull = M.hullPaint ? M.hullPaint(0.16, 0.2, 0.26) : M.paint(0.16, 0.2, 0.26), white = M.paint(0.85, 0.86, 0.84);
  const red = M.hullPaint ? M.hullPaint(0.46, 0.12, 0.08) : M.paint(0.46, 0.12, 0.08); // boot-topping, stained at the waterline
  const zc = z + s * beam / 2;
  b.box(red, x, -3.2, zc, len, 4, beam, { collide: false, c: 0.3 });
  b.box(hull, x, 2.0, zc, len, 8, beam, { collide: false, c: 0.3 });
  const bow = new THREE.CylinderGeometry(beam / 2, beam / 2, 11, 24, 1, false, 0, Math.PI);
  bow.rotateY(-Math.PI / 2); bow.scale(1.6, 1, 1); bow.translate(x + len / 2, 0.7, zc);
  b.add(hull, bow);
  b.box(white, x - len / 2 + 9, 12.85, zc, 12.4, 14.7, beam - 3.6, { collide: false, c: 0.2 }); // accommodation block
  b.box(M.glass, x - len / 2 + 15.05, 17.5, zc, 0.1, 1.4, beam - 6, { collide: false });
  b.add(red, place(cylGeo(1.6, 1.8, 6, 16), x - len / 2 + 5, 22, zc));
  registerSmoke(b, x - len / 2 + 5, 25.2, zc); // the funnel smokes (src/weather_atmos.js)
  // deck cargo: one corrugated block per bay and row (it is 25 m+ away from anyone)
  let k = 0;
  for (let bx = x - len / 2 + 22; bx < x + len / 2 - 12; bx += 12.6) {
    for (let r = -3; r <= 3; r++) {
      const n = shipTiers(k, r);
      cargoBlock(b, M, bx, zc + r * 2.6, 'x', CONT.L40, n, colors[(k * 3 + r + 9) % colors.length], 5.7);
    }
    k++;
  }
  if (!liteTier()) { shipDressing(b, M, x, z, len, s, hull, white); shipCargoDetail(b, M, x, zc, len, s); }
}

// Tiers of deck cargo in bay k, row r (-3..3 across the beam).
export const shipTiers = (k, r) => 2 + ((k * 5 + r * 3 + 7) % 3) - (Math.abs(r) === 3 ? 1 : 0);

// ------------------------------------------------------------------ look detail (desktop tiers only)
// The tablet and low tiers build the plain set pieces they always had: every triangle added for the look
// pass is skipped there, so those tiers render exactly what they rendered before.
export const liteTier = () => { const q = globalThis.__game?.qualityLevel; return q === 'tablet' || q === 'low'; };

// ------------------------------------------------------------------ quay lane surface
// The two asphalt lanes between the yard and the quays are the map's main routes and were one black sheet.
// This is M.asphalt with its own shader hook (tone drift, polished wheel tracks, repair patches with a
// sealed edge, cracks, a dirty edge), so no other map's asphalt changes. The noise texture and the
// quality switch are the shared surface-detail uniforms (src/surface_detail.js).
const LANE = { centre: 34, half: 6, track: 2.5, gauge: 0.85, cell: [11, 4], patch: 0.78, lift: 3.0 };
const LANE_ALBEDO = [
  'float plTrack = 0.0, plPatch = 0.0, plCrack = 0.0;',
  'if (plQ > 0.5) {',
  '  vec2 plP = vWPosAO.xz;',
  '  float plZ = abs(plP.y) - ' + LANE.centre.toFixed(1) + ';',
  '  vec3 plN1 = texture2D(plNoise, plP * 0.021 + 0.13).rgb;',
  '  vec3 plN2 = texture2D(plNoise, plP * 0.083 + 0.57).rgb;',
  '  vec3 plN3 = texture2D(plNoise, plP * 0.37 + 0.31).rgb;',
  // two lanes of traffic, each a pair of polished bands that wander a little
  '  float plW = (plN2.r - 0.5) * 0.7;',
  '  float plA = abs(abs(plZ + plW) - ' + LANE.track.toFixed(2) + ') - ' + LANE.gauge.toFixed(2) + ';',
  '  plTrack = exp(-plA * plA / 0.09) * smoothstep(0.2, 0.7, plN3.g * 0.6 + plN2.g * 0.4);',
  // repair patches: a few rectangles of newer, darker asphalt inside a sealed joint
  '  vec2 plC = plP / vec2(' + LANE.cell[0].toFixed(1) + ', ' + LANE.cell[1].toFixed(1) + ');',
  '  float plH = step(' + LANE.patch.toFixed(2) + ', fract(sin(dot(floor(plC), vec2(12.9898, 78.233))) * 43758.5453));',
  '  vec2 plF = fract(plC) * vec2(' + LANE.cell[0].toFixed(1) + ', ' + LANE.cell[1].toFixed(1) + ');',
  '  float plE = min(min(plF.x, ' + LANE.cell[0].toFixed(1) + ' - plF.x), min(plF.y, ' + LANE.cell[1].toFixed(1) + ' - plF.y));',
  '  plPatch = plH * step(0.3, plE);',
  '  float plSeal = plH * (1.0 - smoothstep(0.3, 0.4, plE));',
  // cracks: thin dark lines along a noise contour, in some regions only, faded out where they go sub-pixel
  '  float plK = abs(plN2.b + (plN3.r - 0.5) * 0.05 - 0.5), plW2 = max(0.006, fwidth(plK) * 1.5);',
  '  plCrack = (1.0 - smoothstep(0.0, plW2, plK)) * min(1.0, 0.006 / plW2) * smoothstep(0.45, 0.7, plN1.g);',
  '  float plEdge = smoothstep(' + (LANE.half - 1.2).toFixed(1) + ', ' + LANE.half.toFixed(1) + ', abs(plZ));',
  // worn, dusty asphalt: lighter than a fresh one, so the shaded lane keeps its texture
  '  diffuseColor.rgb *= ' + LANE.lift.toFixed(2) + ' * mix(0.78, 1.3, plN1.r * 0.6 + plN2.r * 0.4);',
  '  diffuseColor.rgb *= 1.0 + 0.4 * plTrack - 0.22 * plPatch;',
  '  diffuseColor.rgb *= 1.0 - 0.6 * plCrack - 0.5 * plSeal - 0.22 * plEdge;',
  '}',
].join('\n');
const LANE_ROUGH = 'roughnessFactor = clamp(roughnessFactor * (1.0 - 0.5 * plTrack) + 0.1 * plPatch + 0.2 * plCrack, 0.05, 1.0);';

let laneMat = null;
export function laneMaterial(M) {
  if (laneMat) return laneMat;
  laneMat = M.asphalt.clone();
  laneMat.userData = {}; // withAO installs the ambient-occlusion, weather and surface-detail hooks again
  withAO(laneMat, 'pbr', (shader) => {
    shader.uniforms.plNoise = SD_UNIFORMS.sdNoise;
    shader.uniforms.plQ = SD_UNIFORMS.sdQ;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D plNoise;\nuniform float plQ;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + LANE_ALBEDO)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + LANE_ROUGH);
  });
  setSurfaceDetail(laneMat, 'ground');
  return laneMat;
}

// Quay bollards sit at BOLLARD_X0 + k * BOLLARD_STEP (the spacing of quayEdge above).
const BOLLARD_X0 = -70, BOLLARD_STEP = 8;
const SHIP = { frame: 6.4, deck: 5.7, bulwark: 1.15, stripe: 0.22, strake: 0.4, streaks: 16, decks: [8.0, 10.9, 13.8], windows: 6 };
// Mooring lines in world x along the hull, each leading `lead` m to the nearest bollard.
const MOORING = [[-44, -6], [-14, 6], [16, -6], [46, 6]];

// Small deterministic generator for the dressing layout (the same on every build).
function sequence(seed) { let a = seed >>> 0; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; }

// Rust runs: vertical streaks that start at the top edge of a quad and fade downward (alpha in the map).
let streakMat = null;
function streakMaterial() {
  if (streakMat) return streakMat;
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d'), rnd = sequence(7);
  for (let i = 0; i < 24; i++) {
    const w = 3 + rnd() * 16, len = 70 + rnd() * 170, x = 14 + rnd() * 228;
    const gr = g.createLinearGradient(0, 0, 0, len);
    gr.addColorStop(0, `rgba(255,255,255,${(0.3 + rnd() * 0.45).toFixed(3)})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(x - w / 2, 0, w, len);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  streakMat = new THREE.MeshStandardMaterial({ map: t, color: new THREE.Color().setRGB(0.34, 0.15, 0.07, THREE.SRGBColorSpace),
    transparent: true, depthWrite: false, roughness: 0.85, metalness: 0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  streakMat.userData.noAO = true; streakMat.userData.noShadow = true;
  return streakMat;
}

// Upright quad w x h on a wall whose outward normal is n (+1 / -1 along z); its top edge is at y1.
function wallQuad(x, y1, z, w, h, n) {
  const hw = w / 2, g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-hw, -h, 0, hw, -h, 0, hw, 0, 0, -hw, 0, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, n, 0, 0, n, 0, 0, n, 0, 0, n], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex(n > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
  g.translate(x, y1, z);
  return g;
}

// What a moored ship shows from the quay: a bulwark and cap rail instead of a bare deck edge, a sheer
// stripe and rubbing strake along the topsides, rust running down from the deck, mooring lines to the
// bollards, and a deckhouse with windows, bridge wings, a mast and a lifeboat.
function shipDressing(b, M, x, z, len, s, hull, white) {
  const beam = 24, zc = z + s * beam / 2, face = zc - s * beam / 2, out = -s, deck = SHIP.deck;
  const pale = M.paint(0.74, 0.76, 0.76), orange = M.paint(0.85, 0.36, 0.08), o = { collide: false };
  const win = M.paint(0.05, 0.07, 0.09); // dark paint, not M.glass: a thin glass box registers a breakable pane
  // the hull's top edge is chamfered, so the bulwark starts where the side face ends (no gap under it)
  const bw0 = deck - 0.3, bw1 = deck + SHIP.bulwark;
  b.box(hull, x, (bw0 + bw1) / 2, face - out * 0.06, len, bw1 - bw0, 0.12, o);
  b.box(pale, x, deck + SHIP.bulwark + 0.04, face - out * 0.06, len, 0.08, 0.26, o);
  b.box(pale, x, deck - 0.45, face + out * 0.05, len, SHIP.stripe, 0.1, o);
  b.box(M.steel, x, 1.5, face + out * 0.12, len, SHIP.strake, 0.24, o);
  b.box(hull, x, 3.5, face + out * 0.03, len, 0.06, 0.06, o); // plate seam
  const seam = M.paint(0.12, 0.15, 0.2);
  for (const y of [-0.6, 0.4]) b.box(seam, x, y, face + out * 0.03, len, 0.05, 0.06, o);
  for (let px = x - len / 2 + 4; px < x + len / 2 - 2; px += SHIP.frame) b.box(seam, px, 2.0, face + out * 0.03, 0.05, 7.4, 0.06, o); // butt welds
  // draught marks at bow and stern and a load line amidships, in the stripe's pale paint
  for (const px of [x - len / 2 + 3, x + len / 2 - 7]) {
    b.box(pale, px - 0.24, 0.9, face + out * 0.03, 0.05, 5.0, 0.07, o); // the scale the marks hang on
    for (let i = 0; i < 9; i++) b.box(pale, px, -1.5 + i * 0.6, face + out * 0.03, 0.44, 0.2, 0.07, o);
  }
  b.box(pale, x + 6, 0.1, face + out * 0.03, 1.1, 0.07, 0.07, o);
  b.box(pale, x + 6, 0.1, face + out * 0.03, 0.07, 1.0, 0.07, o);
  const rnd = sequence(11), streak = streakMaterial();
  for (let i = 0; i < SHIP.streaks; i++) {
    const px = x - len / 2 + (i + 0.2 + rnd() * 0.6) * (len / SHIP.streaks), w = 2.2 + rnd() * 2.4;
    b.add(streak, wallQuad(px, deck - 0.62, face + out * 0.02, w, 3.2 + rnd() * 1.8, out));
  }
  // deckhouse: window rows on the quay side and the forward face, bridge wings, mast, funnel band, lifeboat
  const ax = x - len / 2 + 9, zf = zc - s * (beam / 2 - 2);
  for (const y of SHIP.decks) {
    for (let i = 0; i < SHIP.windows; i++) b.box(win, ax - 4.5 + i * 1.8, y, zf + out * 0.02, 1.1, 0.7, 0.06, o);
    b.box(win, ax + 6.02, y, zc, 0.06, 0.7, beam - 8, o);
  }
  b.box(win, ax, 18.6, zf + out * 0.02, 10.4, 1.0, 0.06, o);
  b.box(white, ax, 17.0, zc, 5, 0.25, beam + 1.2, o);
  for (const d of [-1, 1]) {
    const rz = zc + d * (beam / 2 + 0.5);
    b.box(M.rail, ax, 17.6, rz, 5, 0.06, 0.06, o);
    for (const dx of [-2.4, 0, 2.4]) b.box(M.rail, ax + dx, 17.36, rz, 0.05, 0.5, 0.05, o);
  }
  b.box(white, ax, 23, zc, 0.3, 6, 0.3, o);
  b.box(white, ax, 24.5, zc, 0.2, 0.2, 4.4, o);
  b.box(white, ax + 0.35, 25.4, zc, 0.7, 0.14, 0.18, o);
  b.box(pale, ax + 0.7, 25.4, zc, 0.3, 0.3, 2.6, o);
  b.add(M.steel, place(cylGeo(1.86, 1.86, 0.9, 16), x - len / 2 + 5, 24.1, zc));
  const boat = cylGeo(1.0, 1.0, 5.6, 12); boat.rotateZ(Math.PI / 2);
  b.add(orange, place(boat, ax + 1, 11.4, zf + out * 1.3));
  for (const dx of [-2, 2]) b.box(white, ax + 1 + dx, 12.6, zf + out * 0.7, 0.2, 1.6, 1.4, o);
  // mooring lines: hull fairlead to the bollard below, with a little sag
  const bz = z - s * 7.9;
  for (const [hx, lead] of MOORING) {
    const bx = BOLLARD_X0 + BOLLARD_STEP * Math.round((hx + lead - BOLLARD_X0) / BOLLARD_STEP);
    const mx = (hx + bx) / 2, my = 1.9, mz = (face + bz) / 2;
    b.box(M.steel, hx, 5.0, face + out * 0.1, 0.6, 0.5, 0.2, o);
    b.add(M.steel, rodGeo(hx, 5.0, face + out * 0.2, mx, my, mz, 0.045, 6));
    b.add(M.steel, rodGeo(mx, my, mz, bx, 0.4, bz, 0.045, 6));
  }
}

// ------------------------------------------------------------------ gantry crane dressing
// The shared gantryCrane (src/props_industrial.js) is four legs, two girders and a trolley of plain boxes:
// legs at cx +- 5 and cz +- 14 (0.9 m square, 24 m tall), girders at cx +- 1.3 (46 m long, top at 26.35),
// handrail posts at cx +- 1.92, the trolley at cz + 6 with its spreader at y = 14.6.
export const CRANE = { legX: 5, legZ: 14, sill: 3.3, girderX: 1.3, girderTop: 26.35, girderHalf: 23, post: 2.2, trolleyZ: 6, spreaderY: 14.6 };

// What a working gantry shows: bolted collars and bogies on the legs, a caged ladder up the shed-side leg,
// web stiffeners and a walkway along the girders (the handrail posts stood on nothing), end stops,
// floodlights under the girders and a second window on the operator cab. m = 1 / -1 is the map half.
export function craneDressing(b, M, cx, cz, m) {
  const o = { collide: false }, yel = M.paint(0.72, 0.42, 0.08), dark = M.paint(0.05, 0.07, 0.09);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = cx + sx * CRANE.legX, z = cz + sz * CRANE.legZ;
    for (let y = 6.5; y < 23; y += 4) b.box(yel, x, y, z, 1.1, 0.14, 1.1, o);
    b.box(M.steel, x, 0.78, z, 2.7, 0.42, 0.8, o);
    for (const e of [-1, 1]) b.box(M.rubber, x + e * 1.45, 0.78, z, 0.2, 0.3, 0.5, o);
    b.box(M.rail, x + sx * 0.47, 1.5, z, 0.04, 0.9, 0.9, o);
  }
  // gusset where the diagonals cross, and hazard blocks along the sill beams between the legs
  for (const sz of [-1, 1]) {
    const z = cz + sz * CRANE.legZ;
    b.box(yel, cx, 12.9, z, 1.0, 1.0, 0.5, o);
    for (const f of [-1, 1]) for (let i = 0; i < 6; i++) {
      b.box(i % 2 ? M.steel : M.rail, cx - 4.5 + (i + 0.5) * 1.5, CRANE.sill, z + f * 0.67, 1.5, 0.9, 0.04, o);
    }
  }
  // caged ladder from the sill beam to the portal beam, on the face of the leg toward the shed
  const lx = cx + m * (CRANE.legX + 0.55), lz = cz - CRANE.legZ;
  for (const e of [-0.25, 0.25]) b.box(M.steel, lx, 13.85, lz + e, 0.05, 19.9, 0.05, o);
  for (let y = 4.2; y < 23.7; y += 0.5) b.box(M.steel, lx, y, lz, 0.04, 0.04, 0.5, o);
  for (let y = 6; y < 23.7; y += 2) {
    b.box(M.steel, lx + m * 0.7, y, lz, 0.04, 0.04, 0.64, o);
    for (const e of [-0.3, 0.3]) b.box(M.steel, lx + m * 0.35, y, lz + e, 0.7, 0.04, 0.04, o);
  }
  for (const sx of [-1, 1]) {
    const gx = cx + sx * CRANE.girderX;
    b.box(M.tread, cx + sx * 1.725, CRANE.girderTop + 0.025, cz, 0.65, 0.05, CRANE.girderHalf * 2, o);
    for (let z = -CRANE.girderHalf + 1; z <= CRANE.girderHalf - 1 + 1e-6; z += CRANE.post) b.box(yel, gx + sx * 0.475, 25.6, cz + z, 0.05, 1.3, 0.16, o);
    for (const sz of [-1, 1]) b.box(M.rail, gx, 26.62, cz + sz * (CRANE.girderHalf - 0.15), 0.3, 0.4, 0.3, o);
    const reg = registryOf(b);
    for (const z of [-18, -6, 6, 18]) {
      b.box(M.steel, gx, 24.74, cz + z, 0.5, 0.22, 0.5, o);
      const drawLamp = () => b.box(M.lampOff, gx, 24.615, cz + z, 0.36, 0.03, 0.36, o);
      if (reg) reg.decor('lampFit', reg.capture(drawLamp)); else drawLamp();
    }
  }
  for (const z of [-1, 1]) b.box(M.steel, cx, 29.78, cz - 20.5 + z, 0.8, 0.5, 0.8, o); // machinery house vents
  const tz = cz + CRANE.trolleyZ;
  b.box(dark, cx - 3.36, 24.4, tz + 0.4, 0.04, 1.2, 1.5, o);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(M.rail, cx + sx * 3.0, CRANE.spreaderY - 0.15, tz + sz * 1.1, 0.25, 0.35, 0.25, o);
}

export { catwalk };
