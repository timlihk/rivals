// Inside the West Lookout and the Tram Terminus, drawn only (no colliders): a stone floor finish laid over the
// structural slabs, suspended ceilings under them (so no room looks up at the underside of paving), frames
// round the ceiling fittings, downstand beams on the column lines, the boarded soffit, rooflight and pendant
// fittings of the tram shed, the platform finish with its edge strip, skirtings, and what stands against the
// walls: perch benches under the windows, framed notices, ticket machines, hose reels and clocks. Everything
// on a wall is at most 0.3 m deep (a body of radius 0.34 m cannot reach it) or above head height. The furniture
// plan (furnishPlan) adds entrance mats, bins, benches, display shelving, a timber dado and the ducts and
// sprinkler mains under the ceilings on the same rule, so none of it needs a collider.
import * as THREE from 'three';
import { withAO } from './materials.js';
import { boxGeo, cylGeo, place, rodGeo } from './geo.js';
import { noCast } from './peak_far.js';
import { onWall, wallXZ, solidSpans } from './peak_arch.js';
import { signFace } from './peak_signs.js';
import { PEAK_ROOMS } from './peak_indoor.js';
import { PEAK_LEVELS as L, PEAK_ZONES as Z, PEAK_STAIRS, PEAK_STAIR } from './peak_config.js';
import { registryOf } from './destruct_registry.js';
import { canvasTexture, leanCanvas } from './peak_canvas.js';

const NO = { collide: false };
const T = 0.19; // half a wall
// Stairwells through each floor: [x0, x1, z0, z1] (src/peak_buildings.js).
const HOLE = {
  west2: [[-48.0, -44.0, -2.2, 5.2]], westR: [[-52.3, -48.7, -12.4, -4.8], [-32.3, -28.7, -5.2, 2.4]],
  east2: [[33.1, 36.9, 0.3, 7.7]], eastR: [[29.2, 32.8, -20.8, -13.3], [39.2, 42.8, 0.5, 8.7]],
};
const WEST = [-56 + T, -26 - T, -22 + T, 10 - T], HALL = [26 + T, 46 - T, -26 + T, 12 - T], SHED = [46 + T, 64 - T, -26 + T, 12 - T];

// A thin horizontal sheet over [x0, x1, z0, z1] at y0..y1 with rectangular holes cut out (holes do not overlap).
function sheet(b, mat, [x0, x1, z0, z1], y0, y1, holes = []) {
  const hs = [...holes].sort((p, q) => p[0] - q[0]), y = (y0 + y1) / 2, h = y1 - y0;
  const put = (a0, a1, c0, c1) => { if (a1 - a0 > 0.02 && c1 - c0 > 0.02) b.box(mat, (a0 + a1) / 2, y, (c0 + c1) / 2, a1 - a0, h, c1 - c0, NO); };
  let cur = x0;
  for (const [hx0, hx1, hz0, hz1] of hs) {
    put(cur, hx0, z0, z1); put(hx0, hx1, z0, hz0); put(hx0, hx1, hz1, z1);
    cur = hx1;
  }
  put(cur, x1, z0, z1);
}

const posters = new Map();
const POSTER_CELLS = 4;
function posterMaterial() {
  const lean = leanCanvas();
  if (posters.has(lean)) return posters.get(lean);
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 1536;
  const g = cv.getContext('2d'), font = (w, px) => `${w} ${px}px "PingFang HK","Noto Sans CJK TC","Helvetica Neue",sans-serif`;
  const cell = (i, fn) => { g.save(); g.translate((i % 2) * 512, Math.floor(i / 2) * 768); g.beginPath(); g.rect(0, 0, 512, 768); g.clip(); fn(); g.restore(); };
  cell(0, () => { // tram timetable
    g.fillStyle = '#f1ede2'; g.fillRect(0, 0, 512, 768); g.fillStyle = '#7a1c1a'; g.fillRect(0, 0, 512, 120);
    g.fillStyle = '#f6ecd6'; g.font = font(700, 50); g.fillText('纜車時間表', 30, 62); g.font = font(600, 26); g.fillText('TRAM TIMETABLE', 32, 100);
    g.fillStyle = '#2b2a28'; g.font = font(500, 24);
    for (let r = 0; r < 17; r++) {
      if (r % 2) { g.fillStyle = '#e4dfd1'; g.fillRect(24, 140 + r * 34, 464, 34); g.fillStyle = '#2b2a28'; }
      g.fillText(String(7 + r).padStart(2, '0'), 40, 166 + r * 34);
      for (let k = 0; k < 5; k++) g.fillText(String((r * 7 + k * 12 + 3) % 60).padStart(2, '0'), 130 + k * 72, 166 + r * 34);
    }
    g.fillStyle = '#7a1c1a'; g.fillRect(100, 140, 3, 578);
  });
  cell(1, () => { // trail map
    g.fillStyle = '#e9efe3'; g.fillRect(0, 0, 512, 768); g.fillStyle = '#1c4a3c'; g.fillRect(0, 0, 512, 110);
    g.fillStyle = '#f2efe4'; g.font = font(700, 40); g.fillText('山頂環迴步行徑', 26, 54); g.font = font(600, 24); g.fillText('PEAK CIRCLE WALK', 28, 92);
    g.fillStyle = '#c4d6b9'; g.beginPath(); g.ellipse(256, 420, 200, 250, 0.2, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#9db592'; g.lineWidth = 3; for (let r = 40; r < 200; r += 34) { g.beginPath(); g.ellipse(250, 410, r, r * 1.2, 0.3, 0, Math.PI * 2); g.stroke(); }
    g.strokeStyle = '#b3402e'; g.lineWidth = 8; g.setLineDash([18, 10]); g.beginPath(); g.ellipse(256, 420, 150, 196, 0.2, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#b3402e'; g.beginPath(); g.arc(330, 250, 14, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#26322f'; g.font = font(600, 22); g.fillText('你在此 YOU ARE HERE', 190, 222); g.fillText('3.5 km · 60 min', 180, 720);
  });
  cell(2, () => { // harbour print
    const sky = g.createLinearGradient(0, 0, 0, 520); sky.addColorStop(0, '#31466b'); sky.addColorStop(1, '#e3a36c');
    g.fillStyle = sky; g.fillRect(0, 0, 512, 768);
    g.fillStyle = '#4d5a76'; g.beginPath(); g.moveTo(0, 430); for (let i = 0; i <= 16; i++) g.lineTo(i * 32, 420 - 40 * Math.abs(Math.sin(i * 0.7)) - 14 * Math.sin(i * 2.1)); g.lineTo(512, 520); g.lineTo(0, 520); g.fill();
    g.fillStyle = '#b98f78'; g.fillRect(0, 500, 512, 70);
    g.fillStyle = '#232c40'; for (let i = 0; i < 26; i++) { const h = 60 + ((i * 53) % 170); g.fillRect(8 + i * 19.6, 640 - h, 15, h); }
    g.fillStyle = '#1a2130'; g.fillRect(0, 640, 512, 128);
    g.fillStyle = '#e9dcc4'; g.font = font(600, 26); g.fillText('維港景色  HARBOUR VIEW', 30, 712);
  });
  cell(3, () => { // safety notice
    g.fillStyle = '#f3f1ea'; g.fillRect(0, 0, 512, 768); g.fillStyle = '#e0b32a'; g.fillRect(0, 0, 512, 96);
    g.fillStyle = '#1d1d1b'; g.font = font(700, 44); g.fillText('注意 NOTICE', 30, 64);
    const row = (y, zh, en, tri) => {
      g.fillStyle = tri ? '#e0b32a' : '#b3402e'; g.beginPath();
      if (tri) { g.moveTo(80, y - 58); g.lineTo(136, y + 40); g.lineTo(24, y + 40); } else g.arc(80, y, 52, 0, Math.PI * 2);
      g.fill(); g.fillStyle = '#f3f1ea'; g.fillRect(tri ? 74 : 40, tri ? y - 22 : y - 9, tri ? 12 : 80, tri ? 40 : 18);
      g.fillStyle = '#1d1d1b'; g.font = font(700, 36); g.fillText(zh, 170, y - 6); g.font = font(600, 24); g.fillText(en, 172, y + 30);
    };
    row(210, '小心梯級', 'MIND THE STEP', true); row(380, '請勿奔跑', 'NO RUNNING', false); row(550, '小心月台空隙', 'MIND THE GAP', true);
    g.fillStyle = '#55554f'; g.font = font(500, 20); g.fillText('請照顧同行小童  PLEASE MIND CHILDREN', 30, 716);
  });
  const tex = canvasTexture(cv, lean); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const m = withAO(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0 }), 'simple');
  m.name = 'Peak Posters';
  posters.set(lean, m);
  return m;
}
export const peakPosterMaterial = posterMaterial;

// One framed poster (0.8 x 1.2 m) on the wall face `at`, facing `n` (+1 / -1 across the wall).
function poster(b, P, axis, at, n, c, y, k) {
  onWall(b, P.frame, axis, at + n * 0.02, c, y, 0.88, 1.28, 0.04);
  const g = new THREE.PlaneGeometry(0.8, 1.2), uv = g.attributes.uv, i = ((k % POSTER_CELLS) + POSTER_CELLS) % POSTER_CELLS;
  for (let v = 0; v < uv.count; v++) uv.setXY(v, (uv.getX(v) + (i % 2)) / 2, 1 - (1 - uv.getY(v) + Math.floor(i / 2)) / 2);
  const [x, z] = wallXZ(axis, at + n * 0.043, c);
  b.add(posterMaterial(), place(g, x, y, z, axis === 'x' ? (n > 0 ? 0 : Math.PI) : (n > 0 ? Math.PI / 2 : -Math.PI / 2)));
}

function perch(b, P, axis, at, n, c, y, len, seat = P.timber, leg = P.frame) {
  onWall(b, seat, axis, at + n * 0.17, c, y + 0.46, len, 0.05, 0.3);
  onWall(b, seat, axis, at + n * 0.03, c, y + 0.86, len, 0.3, 0.04);
  for (const e of [-1, 1]) onWall(b, leg, axis, at + n * 0.15, c + e * (len / 2 - 0.2), y + 0.22, 0.05, 0.44, 0.26);
}

function ticketMachine(b, P, axis, at, n, c, y) {
  onWall(b, P.stuccoSlate, axis, at + n * 0.14, c, y + 0.9, 0.74, 1.8, 0.28);
  const reg = registryOf(b), drawScreen = () => onWall(b, P.screen, axis, at + n * 0.285, c - 0.08, y + 1.32, 0.42, 0.32, 0.01);
  if (reg) reg.decor('screen', reg.capture(drawScreen)); else drawScreen();
  onWall(b, P.roadYellow, axis, at + n * 0.285, c, y + 0.86, 0.6, 0.1, 0.01);
  onWall(b, P.frame, axis, at + n * 0.285, c + 0.1, y + 0.62, 0.3, 0.14, 0.012);
  onWall(b, P.brass, axis, at + n * 0.29, c + 0.24, y + 1.28, 0.08, 0.16, 0.012);
}

function hoseReel(b, P, axis, at, n, c, y) {
  onWall(b, P.tramRed, axis, at + n * 0.09, c, y + 1.15, 0.62, 0.78, 0.18);
  onWall(b, P.glazingFixed, axis, at + n * 0.185, c, y + 1.15, 0.46, 0.6, 0.01);
}

function clock(b, P, axis, at, n, c, y) {
  const [x, z] = wallXZ(axis, at + n * 0.04, c), rx = axis === 'x' ? Math.PI / 2 : 0, rz = axis === 'x' ? 0 : Math.PI / 2;
  b.add(P.frame, place(cylGeo(0.25, 0.25, 0.07, 20), x, y, z, 0, rx, rz));
  const [x2, z2] = wallXZ(axis, at + n * 0.08, c);
  b.add(P.trim, place(cylGeo(0.215, 0.215, 0.02, 20), x2, y, z2, 0, rx, rz));
  onWall(b, P.frame, axis, at + n * 0.095, c + 0.045, y + 0.05, 0.13, 0.022, 0.006);
  onWall(b, P.frame, axis, at + n * 0.095, c, y + 0.07, 0.02, 0.17, 0.006);
}

// What stands against the inside faces: benches under the windows, things on the blank stretches.
// dressPlan works out, once, which things go on which inside face: { w, n, face, items: [{ kind, c, k }] }.
// The inside of a wall is solid behind a shop bay, so the bays are not cut out here.
function dressPlan(walls) {
  const faces = [];
  let k = 0;
  for (const w of walls) {
    if (w.y0 < L.plazaY || w.h > 4.5 && w.out === 0) continue;
    const east = w.at > 0 || w.a0 > 20;
    for (const n of w.ins) {
      const face = w.at + n * w.t / 2, items = [];
      for (const [a, c] of solidSpans(w, () => true, false)) {
        const len = c - a - 0.8;
        if (len < 1.0) continue;
        const m = Math.max(1, Math.floor(len / 2.3));
        for (let i = 0; i < m; i++, k++) {
          const at = a + 0.4 + (len * (i + 0.5)) / m, q = (k * 7 + (east ? 3 : 0)) % 9;
          const kind = q === 2 && east && w.y0 === L.plazaY ? 'ticket' : q === 5 ? 'reel' : q === 7 ? 'clock' : 'poster';
          items.push({ kind, c: at, k: k + (east ? 0 : 1) });
        }
      }
      faces.push({ w, n, face, items });
    }
  }
  return faces;
}

// A shelf is 1.9 m tall and stands in front of the wall, so a notice it would cover is left out.
export const coveredByShelf = (plan, f, c) => plan.some((p) => p.kind === 'shelf' && p.f === f && Math.abs(p.c - c) < p.len / 2 + 0.5);

function wallDressing(b, P, faces, plan) {
  faces.forEach(({ w, n, face, items }, f) => {
    for (const [a, c] of solidSpans(w, (o) => o.y === 0, false)) onWall(b, P.frame, w.axis, face + n * 0.012, (a + c) / 2, w.y0 + 0.07, c - a, 0.14, 0.024);
    for (const op of w.ops) if (op.y > 0 && op.y < 1.2 && op.w >= 3) perch(b, P, w.axis, face, n, op.c, w.y0, Math.min(op.w - 0.8, 2.6));
    for (const it of items) {
      if (it.kind === 'poster' && coveredByShelf(plan, f, it.c)) continue;
      if (it.kind === 'ticket') ticketMachine(b, P, w.axis, face, n, it.c, w.y0);
      else if (it.kind === 'reel') hoseReel(b, P, w.axis, face, n, it.c, w.y0);
      else if (it.kind === 'clock') clock(b, P, w.axis, face, n, it.c, w.y0 + 2.75);
      else poster(b, P, w.axis, face, n, it.c, w.y0 + 1.72, it.k);
    }
  });
}

// ---- furniture: drawn only, and all of it where a body of radius 0.34 m cannot be ----
const FACE = { collide: false };
const DOOR_MAX = 6.4; // wider openings (balconies, the tram portal) get no mat and no bin
const BIN = { len: 0.46, dep: 0.29 }, BENCH = { len: 2.0, dep: 0.32 }, SHELF = { len: 1.8, dep: 0.28 };
// Services under the suspended ceilings of the four rooms (the shed is open to its roof): a supply duct hung
// under the downstand beams and a sprinkler main beside it, [axis, across, a0, a1, pipe across, floor y].
const SERVICES = [
  ['x', -14.6, -54.6, -27.4, -16.2, L.plazaY], ['x', -14.6, -54.6, -27.4, -16.2, L.upperY],
  ['z', 38.2, -24.6, 10.6, 39.0, L.plazaY], ['z', 38.2, -24.6, 10.6, 39.0, L.upperY],
].map(([axis, at, a0, a1, pipe, y]) => ({ axis, at, a0, a1, pipe, y }));

// A box against a wall face: `gap` off the wall, `ch` chamfer.
const onFace = (b, mat, axis, face, n, c, y, len, h, dep, gap = 0, ch = 0) => (axis === 'x'
  ? b.box(mat, c, y, face + n * (gap + dep / 2), len, h, dep, { collide: false, c: ch })
  : b.box(mat, face + n * (gap + dep / 2), y, c, dep, h, len, { collide: false, c: ch }));
// A box in the room: len along the wall axis, dep across it, centred `at` across and `c` along.
const inRoom = (b, mat, axis, at, c, y, len, dep, h) => (axis === 'x' ? b.box(mat, c, y, at, len, h, dep, FACE) : b.box(mat, at, y, c, dep, h, len, FACE));

const cut = (spans, a, c) => spans.flatMap(([s0, s1]) => (c <= s0 || a >= s1 ? [[s0, s1]] : [[s0, a], [c, s1]].filter(([p, q]) => q - p > 0.05)));
const inside = (spans, a, c, pad) => spans.some(([s0, s1]) => a >= s0 + pad && c <= s1 - pad);
const roomAt = (x, y, z) => PEAK_ROOMS.findIndex(({ box }) => x > box[0] && x < box[1] && y > box[2] && y < box[3] && z > box[4] && z < box[5]);
// The stair blocks that stand free in the room with floor y: [x0, x1, z0, z1].
const stairBlocks = (y) => PEAK_STAIRS.filter((s) => s.y0 === y).map((s) => {
  const run = PEAK_STAIR.stepsPerLevel * PEAK_STAIR.tread;
  return { x0: s.x - s.w / 2, x1: s.x + s.w / 2, z0: s.dir === '-z' ? s.z - run : s.z, z1: s.dir === '+z' ? s.z + run : s.z };
});
// How far a point of a wall face is from the nearest of those blocks.
const openness = (axis, at, c, blocks) => {
  const [x, z] = wallXZ(axis, at, c);
  return Math.min(...blocks.map((s) => Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.z0 - z, 0, z - s.z1))));
};

// The furniture plan (pure data). A wall piece is { kind, f, axis, at, n, c, y, len, dep }: on face f of the
// list (index), centre c along the wall face at `at`, len along it, dep out from it. The services are
// { kind, axis, at, a0, a1, y }.
export function furnishPlan(faces) {
  const out = [];
  faces.forEach(({ w, n, face, items }, f) => {
    const y = w.y0, axis = w.axis, [fx, fz] = wallXZ(axis, face + n * 0.5, (w.a0 + w.a1) / 2);
    const room = roomAt(fx, y + 1, fz), gallery = room === 1 || room === 3, solid = solidSpans(w, () => true, false);
    let free = solid;
    for (const it of items) if (it.kind === 'ticket' || it.kind === 'reel') free = cut(free, it.c - 0.5, it.c + 0.5);
    const piece = (kind, c, len, dep) => out.push({ kind, f, axis, at: face, n, c, y, len, dep });
    // a mat inside each doorway and a bin beside it
    for (const op of w.ops) {
      if (op.y !== 0 || op.w > DOOR_MAX) continue;
      const len = Math.min(op.w - 0.8, 3.2), overTrack = axis === 'x' && op.c + len / 2 > Z.tram.cx - 1.7 && op.c - len / 2 < Z.tram.cx + 1.7;
      if (!overTrack) piece('mat', op.c, len, 1.32);
      for (const s of [1, -1]) {
        const c = op.c + s * (op.w / 2 + 0.55);
        if (!inside(free, c - BIN.len / 2, c + BIN.len / 2, 0.05)) continue;
        piece('bin', c, BIN.len, BIN.dep);
        free = cut(free, c - BIN.len / 2, c + BIN.len / 2);
        break;
      }
    }
    // a timber dado on the blank stretches downstairs and on the platform
    if (!gallery) for (const [a, c] of solid) if (c - a >= 2.0) piece('dado', (a + c) / 2, c - a, 0.03);
    // one piece on the free stretch of its face that is most open to the room: a bench downstairs and on the
    // platform, display shelving in the galleries
    const blocks = stairBlocks(y), need = gallery ? 2.4 : 2.6;
    const c = free.filter(([a, e]) => e - a >= need).map(([a, e]) => (a + e) / 2).sort((p, q) => openness(axis, face, q, blocks) - openness(axis, face, p, blocks))[0];
    if (c !== undefined) piece(gallery ? 'shelf' : 'bench', c, gallery ? SHELF.len : BENCH.len, gallery ? SHELF.dep : BENCH.dep);
    if (gallery && c !== undefined) out[out.length - 1].k = f;
  });
  for (const s of SERVICES) out.push({ kind: 'duct', ...s }, { kind: 'pipe', ...s, at: s.pipe });
  return out;
}

const FURNITURE = {
  // a ribbed mat in a brass frame, 1.2 m deep, just inside the door
  mat(b, P, { axis, at, n, c, y, len }) {
    inRoom(b, noCast(P.brass), axis, at + n * 0.68, c, y + 0.018, len + 0.08, 1.28, 0.008);
    inRoom(b, noCast(P.stuccoSlate), axis, at + n * 0.68, c, y + 0.024, len, 1.2, 0.012);
    for (const d of [-0.36, 0, 0.36]) inRoom(b, noCast(P.dark), axis, at + n * (0.68 + d), c, y + 0.031, len - 0.1, 0.06, 0.004);
  },
  bin(b, P, { axis, at, n, c, y }) {
    onFace(b, noCast(P.tramCream), axis, at, n, c, y + 0.39, 0.44, 0.78, 0.26, 0.02);
    onFace(b, noCast(P.dark), axis, at, n, c, y + 0.81, 0.46, 0.06, 0.28, 0.01);
    onFace(b, noCast(P.dark), axis, at, n, c, y + 0.66, 0.3, 0.1, 0.012, 0.275);
  },
  // a pale seat and back on dark legs, so it stands off the timber dado behind it
  bench(b, P, { axis, at, n, c, y, len }) { perch(b, P, axis, at, n, c, y, len, noCast(P.trim), noCast(P.frame)); },
  // two uprights, four shelves, a back panel and plain boxed stock (no lettering)
  shelf(b, P, { axis, at, n, c, y, k }) {
    onFace(b, noCast(P.trim), axis, at, n, c, y + 0.97, 1.8, 1.86, 0.02);
    for (const e of [-1, 1]) onFace(b, noCast(P.frame), axis, at, n, c + e * 0.88, y + 0.97, 0.04, 1.9, 0.28);
    for (const h of [0.12, 0.62, 1.12, 1.62]) onFace(b, noCast(P.soffit), axis, at, n, c, y + h, 1.72, 0.03, 0.26, 0.02);
    for (let i = 0; i < 4; i++) {
      const h = [0.12, 0.62, 1.12][i % 3] + 0.015, hh = 0.2 + ((i * 7 + k) % 4) * 0.05, u = ((((i * 37 + k * 11) % 13) / 13) - 0.5) * 1.2;
      onFace(b, noCast([P.tramCream, P.stuccoSlate, P.soffit][(i + k) % 3]), axis, at, n, c + u, y + h + hh / 2, 0.28, hh, 0.18, 0.05);
    }
  },
  dado(b, P, { axis, at, n, c, y, len }) {
    onFace(b, noCast(P.soffit), axis, at, n, c, y + 0.52, len, 0.76, 0.018);
    onFace(b, noCast(P.brass), axis, at, n, c, y + 0.915, len, 0.03, 0.03);
  },
  // the duct hangs 3 cm under the downstand beams (bottom 3.0 m above the floor): flanged joints, rod hangers
  // at every other joint, a diffuser under every other section
  duct(b, P, { axis, at, a0, a1, y }) {
    const len = a1 - a0, mid = (a0 + a1) / 2, yc = y + 3.18, top = y + 3.63, D = noCast(P.trim), joints = Math.round(len / 4.5);
    inRoom(b, D, axis, at, mid, yc, len, 0.56, 0.3);
    for (let i = 0; i <= joints; i++) {
      const c = a0 + (len * i) / joints;
      inRoom(b, D, axis, at, c, yc, 0.04, 0.6, 0.34);
      if (i % 2) continue;
      for (const e of [-1, 1]) { const [x, z] = wallXZ(axis, at + e * 0.3, c); b.add(noCast(P.frame), rodGeo(x, yc + 0.15, z, x, top, z, 0.008, 4)); }
    }
    for (let i = 0; i < joints; i += 2) {
      const c = a0 + (len * (i + 0.5)) / joints;
      inRoom(b, D, axis, at, c, yc - 0.19, 0.6, 0.5, 0.08);
      inRoom(b, noCast(P.dark), axis, at, c, yc - 0.235, 0.5, 0.4, 0.012);
    }
  },
  // the sprinkler main runs at the duct's level with a drop head every 4.8 m, hung from the ceiling slab
  // (y + 3.63, as the duct's rods) on a rod over every head
  pipe(b, P, { axis, at, a0, a1, y }) {
    const [x0, z0] = wallXZ(axis, at, a0), [x1, z1] = wallXZ(axis, at, a1), yp = y + 3.29, top = y + 3.63, heads = Math.round((a1 - a0) / 4.8);
    b.add(noCast(P.tramRed), rodGeo(x0, yp, z0, x1, yp, z1, 0.04, 6));
    for (let i = 0; i < heads; i++) {
      const c = a0 + ((a1 - a0) * (i + 0.5)) / heads, [hx, hz] = wallXZ(axis, at, c);
      inRoom(b, noCast(P.brass), axis, at, c, yp - 0.09, 0.05, 0.05, 0.12);
      b.add(noCast(P.frame), rodGeo(hx, yp + 0.04, hz, hx, top, hz, 0.008, 4));
    }
  },
};

export function furnish(b, P, plan) { for (const p of plan) FURNITURE[p.kind](b, P, p); }

// The faces and the plan the interiors of a builder were dressed from (the tests read them back).
const dressed = new WeakMap();
export const interiorsOf = (b) => dressed.get(b);

// Frames round the recessed fittings; in the shed the fittings hang on rods under a housing.
function fittings(b, P) {
  PEAK_ROOMS.forEach((room, r) => {
    for (const [x, y, z] of room.lamps) {
      if (r === 4) {
        b.box(noCast(P.frame), x, y + 0.07, z, 2.56, 0.1, 0.66, NO);
        for (const e of [-1, 1]) b.add(noCast(P.frame), rodGeo(x + e * 1.0, y + 0.1, z, x + e * 1.0, L.roofY - 0.02, z, 0.012, 5));
        continue;
      }
      for (const e of [-1, 1]) {
        b.box(noCast(P.trim), x, y - 0.01, z + e * 0.275, 2.5, 0.05, 0.05, NO);
        b.box(noCast(P.trim), x + e * 1.225, y - 0.01, z, 0.05, 0.05, 0.5, NO);
      }
    }
  });
}

function hangingSign(b, M, P, key, x, y, z, w, ry, drop = 0.82) {
  const s = Math.sin(ry), c = Math.cos(ry);
  b.add(noCast(P.frame), place(boxGeo(w + 0.08, 0.46, 0.06), x, y, z, ry));
  signFace(b, M, key, x, y, z, w, 0.38, ry);
  for (const e of [-1, 1]) b.add(noCast(P.frame), rodGeo(x + c * e * w * 0.4, y + 0.2, z - s * e * w * 0.4, x + c * e * w * 0.4, y + drop, z - s * e * w * 0.4, 0.012, 5));
}

// The three cover blocks inside the halls (colliders in src/peak_buildings.js) dressed as service counters:
// a worktop with an overhang, a recessed dark plinth, pale front panels, a brass strip, a screen, a bell-push
// and a leaflet rack. Drawn only; everything added sits on top of the block or within 5 cm of its faces.
const COUNTERS = [[-38.5, -10.5, -37.2, -4.5, L.plazaY, 1.05], [-40.5, -16.5, -35.0, -15.4, L.upperY, 1.02], [31.0, -11.5, 34.5, -7.0, L.plazaY, 1.05]];
function dressCounter(b, P, [x0, z0, x1, z1, y, h]) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0, NO = { collide: false };
  b.box(noCast(P.trim), cx, y + h + 0.02, cz, w + 0.1, 0.04, d + 0.1, { collide: false, c: 0.012 });
  b.box(noCast(P.dark), cx, y + 0.06, cz, w + 0.012, 0.12, d + 0.012, NO);
  b.box(noCast(P.brass), cx, y + h - 0.07, cz, w + 0.02, 0.02, d + 0.02, NO);
  const long = d > w, n = Math.max(1, Math.floor((long ? d : w) / 2.2)), reg = registryOf(b);
  for (let i = 0; i < n; i++) {
    const t = ((i + 0.5) / n - 0.5) * (long ? d : w), px = long ? cx : cx + t, pz = long ? cz + t : cz;
    b.box(noCast(P.dark), px, y + h + 0.06, pz, 0.2, 0.04, 0.2, NO);
    b.box(noCast(P.dark), px, y + h + 0.2, pz, long ? 0.03 : 0.42, 0.3, long ? 0.42 : 0.03, NO);
    const drawScreen = () => b.box(P.screen, px + (long ? 0.017 : 0), y + h + 0.2, pz + (long ? 0 : 0.017), long ? 0.005 : 0.38, 0.25, long ? 0.38 : 0.005, NO);
    if (reg) reg.decor('screen', reg.capture(drawScreen)); else drawScreen();
    b.box(noCast(P.timber), px + (long ? 0 : 0.6), y + h + 0.1, pz + (long ? 0.6 : 0), 0.22, 0.12, 0.22, NO);
  }
}

// Pale front panels on the long faces of the three counter blocks, within 3 cm of their faces. Drawn only.
export function counterFronts(b, P) {
  for (const [x0, z0, x1, z1, y, h] of COUNTERS) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0, ph = h - 0.28, py = y + 0.16 + ph / 2;
    for (const e of [-1, 1]) {
      if (d > w) b.box(noCast(P.trim), cx + e * (w / 2 + 0.012), py, cz, 0.024, ph, d - 0.12, NO);
      else b.box(noCast(P.trim), cx, py, cz + e * (d / 2 + 0.012), w - 0.12, ph, 0.024, NO);
    }
  }
}

export function buildInteriors(b, M, P, walls) {
  const faces = dressPlan(walls), plan = furnishPlan(faces);
  dressed.set(b, { faces, plan });
  for (const c of COUNTERS) dressCounter(b, P, c);
  counterFronts(b, P);
  furnish(b, P, plan);
  const y1 = L.plazaY, y2 = L.upperY, y3 = L.roofY, CL = 0.37, FL = 0.014;
  // floors
  sheet(b, P.floorIn, WEST, y1, y1 + FL); sheet(b, P.floorIn, HALL, y1, y1 + FL);
  sheet(b, P.floorIn, WEST, y2, y2 + FL, HOLE.west2); sheet(b, P.floorIn, HALL, y2, y2 + FL, HOLE.east2);
  // ceilings (their underside sits 1 cm above the fittings' faces)
  sheet(b, P.ceiling, WEST, y2 - CL, y2 - 0.3, HOLE.west2); sheet(b, P.ceiling, HALL, y2 - CL, y2 - 0.3, HOLE.east2);
  sheet(b, P.ceiling, WEST, y3 - CL, y3 - 0.3, HOLE.westR); sheet(b, P.ceiling, HALL, y3 - CL, y3 - 0.3, HOLE.eastR);
  // downstand beams on the column lines of the arcade and across the ticket hall
  for (const x of [-49, -35]) b.box(noCast(P.trim), x, y2 - CL - 0.14, -6, 0.5, 0.28, 31.6, NO);
  for (const z of [-16.5, -7.5]) b.box(noCast(P.trim), 36, y2 - CL - 0.14, z, 19.6, 0.28, 0.5, NO);
  for (const cx of [-49, -35]) for (const cz of [-14, 2]) {
    b.box(P.trim, cx, y1 + 0.09, cz, 0.84, 0.18, 0.84, NO);
    b.box(P.trim, cx, y2 - CL - 0.36, cz, 0.9, 0.16, 0.9, NO);
  }
  // tram shed: platform finish either side of the track, edge strips, boarded soffit, rooflight
  const tx = Z.tram.cx;
  sheet(b, P.platform, [SHED[0], tx - 1.62, SHED[2], SHED[3]], y1, y1 + FL);
  sheet(b, P.platform, [tx + 1.62, SHED[1], SHED[2], SHED[3]], y1, y1 + FL);
  for (const e of [-1, 1]) {
    b.box(noCast(P.roadYellow), tx + e * 1.84, y1 + 0.012, -11.6, 0.3, 0.02, 28.4, NO);
    b.box(noCast(P.paveBand), tx + e * 1.64, y1 + 0.03, -11.6, 0.1, 0.06, 28.4, NO);
  }
  sheet(b, P.soffit, [46.2, 52.6, -26.4, 12.4], y3 - 0.035, y3 - 0.002);
  sheet(b, P.soffit, [57.4, 64.4, -26.4, 12.4], y3 - 0.035, y3 - 0.002);
  b.box(P.rooflight, tx, y3 + 1.12, -7, 6.3, 0.05, 38.6, NO);
  for (const e of [-1, 1]) b.box(noCast(P.frame), tx + e * 2.5, y3 + 0.5, -7, 0.16, 0.3, 38.6, NO);
  fittings(b, P);
  wallDressing(b, P, faces, plan);
  // way-finding hung from the ceilings
  hangingSign(b, M, P, 'tickets', 36, y1 + 2.86, -5.2, 2.2, 0);
  hangingSign(b, M, P, 'platform', 44.2, y1 + 2.86, -12, 2.2, Math.PI / 2);
  hangingSign(b, M, P, 'exit', 36, y1 + 2.86, 9.6, 1.6, 0);
  // in the shed the rods run up to the boarded soffit's underside (they stopped 0.3 m short of it)
  const shedSignY = y1 + 3.6, shedDrop = y3 - 0.035 - shedSignY;
  hangingSign(b, M, P, 'platform', 50.4, shedSignY, -9, 2.4, 0, shedDrop);
  hangingSign(b, M, P, 'mindgap', 50.4, shedSignY, -20, 2.6, 0, shedDrop);
  hangingSign(b, M, P, 'exit', 59.6, shedSignY, 6, 1.6, 0, shedDrop);
  hangingSign(b, M, P, 'arcade', -41, y1 + 2.86, 7.6, 2.2, 0);
  hangingSign(b, M, P, 'deckup', -41, y1 + 2.86, -10, 2.6, 0);
  hangingSign(b, M, P, 'exit', -30, y1 + 2.86, -13, 1.6, Math.PI / 2);
  hangingSign(b, M, P, 'gallery', -41, y2 + 2.86, -6, 2.2, 0);
  hangingSign(b, M, P, 'deckup', -34, y2 + 2.86, 4, 2.6, Math.PI / 2);
  hangingSign(b, M, P, 'exit', 36, y2 + 2.86, -8, 1.6, 0);
}
