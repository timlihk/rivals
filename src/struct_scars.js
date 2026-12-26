// Scars: what structural damage leaves on the surfaces that still stand, drawn as marks (the look and the draw
// of src/damage_view.js and src/damage_shader.js, in a second layer that is never evicted):
//   a wound      a crater in the wall's own material on the face that was struck, cracks running out of it as
//                it deepens, the far face of a thin wall cracked and scabbed before it gives (MARK_KIND.wound);
//   a hole       its coat knocked off round it in a band of uneven width and cracks running on, on both faces
//                (MARK_KIND.rim); settled dust and small debris on the floor at its foot (MARK_KIND.dust);
//   a collapse   the dust that settles round the heap, thinning out over a metre or two: the heap has no edge.
// Nothing is sent for them: every client derives the same list from the same wounds, holes and stages
// (scarSpecs: pure but for the floor probes), fits each onto the drawn surface (src/damage_skin.js) and masks
// what hangs over an opening. Nothing here collides.
import { STRUCT as S } from './config_struct.js';
import { DAMAGE, MARK_KIND } from './config_damage.js';
import { FRAMES, faceRect, hashSeed } from './damage_marks.js';
import { fitMark } from './damage_skin.js';
import { isLoop } from './struct_plan.js';
import { woundPoint } from './struct_fire.js';
import { breachOf } from './struct_house.js';

const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
const dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;
const HIT = {};

// A mark record on face f of box b centred at p (kept on the face), radius r, drawn hu / hv metres either side
// of the centre along the face's u / v (clipped to the face). null when the face is too small to carry it.
export function scarOn(b, f, p, r, c, k, hu, hv, seed, clip = true) {
  const F = FRAMES[f], [fu0, fu1, fv0, fv1] = faceRect(b, f), min = DAMAGE.blast.minFace;
  if (fu1 - fu0 < min || fv1 - fv0 < min) return null;
  const pu = Math.min(fu1, Math.max(fu0, dot(F.u, p.x, p.y, p.z))), pv = Math.min(fv1, Math.max(fv0, dot(F.v, p.x, p.y, p.z)));
  const plane = f === 0 ? b.maxX : f === 1 ? b.minX : f === 2 ? b.maxY : f === 3 ? b.minY : f === 4 ? b.maxZ : b.minZ, ax = f >> 1, pt = [0, 0, 0];
  for (let i = 0; i < 3; i++) pt[i] = i === ax ? plane : F.u[i] * pu + F.v[i] * pv;
  const rec = { x: r2(pt[0]), y: r2(pt[1]), z: r2(pt[2]), f, r: r3(r), c, k, seed: seed === undefined ? hashSeed(pt[0], pt[1], pt[2], k) : seed & 0xffff,
    u0: r2(clip ? Math.max(-hu, fu0 - pu) : -hu), u1: r2(clip ? Math.min(hu, fu1 - pu) : hu), v0: r2(clip ? Math.max(-hv, fv0 - pv) : -hv), v1: r2(clip ? Math.min(hv, fv1 - pv) : hv), s: 0 };
  return rec.u1 - rec.u0 >= min && rec.v1 - rec.v0 >= min ? rec : null;
}

// the marks of one wound of wall or block t
export function woundScars(t, wd) {
  const W = S.wound, L = wd.level, out = [], c = DAMAGE.classes[t.cls] ?? DAMAGE.classes.concrete;
  if (!(L > 0)) return out;
  // one mark a face: the crater, and the cracks running out of it as far as the mark's own area reaches
  const front = woundPoint(t, wd), crack = W.crack[L - 1], r = W.radius[L - 1] * (wd.src ? 1.15 : 1), h = Math.max(r * 2, crack);
  out.push(scarOn(t.c, front.f, front, r, c, MARK_KIND.wound, h, h, wd.seed));
  // the far face of a wall: cracked through, a scab of its surface knocked off from behind
  if (t.L !== undefined && W.scab[L - 1] > 0 && t.t <= S.wound.through) {
    const back = woundPoint(t, wd, wd.face ? 0 : 1), sr = W.scab[L - 1], hb = Math.max(sr * 2, crack * 0.8);
    out.push(scarOn(t.c, back.f, back, sr, c, MARK_KIND.wound, hb, hb, wd.seed + 1));
  }
  return out.filter(Boolean);
}
// the floor (an upward face of a collider) under (x, z) from height y: { solid, y } or null
function floorAt(physics, x, y, z) {
  if (!physics || !physics.raycast(x, y, z, 0, -1, 0, 3, HIT) || !HIT.solid || !(HIT.ny > 0.9)) return null;
  const s = HIT.solid;
  return s.dynamic || s.breakable || s.vehicle || s.stair || s.noMarks ? null : { solid: s, y: y - HIT.t };
}
// the marks round one opening of wall w (not a loophole: its wound carries them)
export function holeScars(w, h, physics) {
  const H = S.scar, c = w.c, cls = DAMAGE.classes[w.cls] ?? DAMAGE.classes.concrete, R = h.rect.map((v) => v / 100), out = [];
  const um = (R[0] + R[1]) / 2, vm = (R[2] + R[3]) / 2, hu = (R[1] - R[0]) / 2, hv = (R[3] - R[2]) / 2;
  const mid = w.ax === 0 ? (c.minX + c.maxX) / 2 : (c.minZ + c.maxZ) / 2;
  for (const side of [0, 1]) {
    // settled dust and grit on the floor at the foot of an opening that reaches it
    if (R[2] <= 0.3) {
      const off = (side ? 1 : -1) * (w.t / 2 + H.dust * 0.55), x = w.ax === 0 ? mid + off : w.lo + um, z = w.ax === 0 ? w.lo + um : mid + off;
      const fl = floorAt(physics, x, c.minY + R[2] + 0.6, z);
      if (fl) { const a = hu + H.dust * 0.7, b = H.dust; out.push(scarOn(fl.solid, 2, { x, y: fl.y, z }, H.dust * 0.6, cls, MARK_KIND.dust, w.ax === 0 ? b : a, w.ax === 0 ? a : b, h.seed + side)); }
    }
    const p = woundPoint(w, { u: um, v: vm }, side);
    // a blown opening is scorched: soot round it that climbs the wall (it lasts as long as the opening does)
    if (R[1] - R[0] >= H.sootMin) {
      const sr = Math.max(hu, hv) + H.soot, sp = woundPoint(w, { u: um, v: vm + hv * H.sootUp }, side);
      out.push(scarOn(c, sp.f, sp, sr * 0.8, cls, MARK_KIND.soot, sr * 1.5, sr * 1.7, h.seed + 11 + side));
    }
    // (not clipped to the face: the shader reads the opening's rectangle off the mark's own, H.rim in from its edge)
    out.push(scarOn(c, p.f, p, H.rim, cls, MARK_KIND.rim, hu + H.rim, hv + H.rim, h.seed + 7 + side, false));
  }
  return out.filter(Boolean);
}
// the dust that settles round a collapsed block's heap
export function stageScars(b, physics) {
  const H = S.scar, c = b.c, cls = DAMAGE.classes[b.cls] ?? DAMAGE.classes.concrete, cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2;
  const hx = (c.maxX - c.minX) / 2, hz = (c.maxZ - c.minZ) / 2, k = b.stage >= 2 ? 1 : 0.6, m = H.heapDust * k, out = [], seen = new Set();
  // (the ground round it may be several floors: one mark on each that a side of the block stands by)
  for (const [x, z] of [[c.minX - 0.4, cz], [c.maxX + 0.4, cz], [cx, c.minZ - 0.4], [cx, c.maxZ + 0.4]]) {
    const fl = floorAt(physics, x, c.minY + 0.5, z);
    if (!fl || seen.has(fl.solid) || Math.abs(fl.y - c.minY) > 0.35) continue;
    seen.add(fl.solid);
    out.push(scarOn(fl.solid, 2, { x: cx, y: fl.y, z: cz }, m, cls, MARK_KIND.dust, hx + m, hz + m, b.id * 7 + b.stage));
  }
  return out.filter(Boolean);
}
// every scar of the map's present state, the least important first (a low graphics tier draws the last ones)
export function scarSpecs(st, physics) {
  const dust = [], rims = [], wounds = [];
  for (const b of st.blocks) {
    if (b.stage) dust.push(...stageScars(b, physics));
    else for (const wd of b.wounds) if (!(b.house && breachOf(b, wd))) wounds.push(...woundScars(b, wd)); // (a house's blast wound is a hole: src/struct_house.js)
  }
  for (const w of st.walls) {
    for (const h of w.holes) if (!isLoop(h.rect)) for (const m of holeScars(w, h, physics)) (m.k === MARK_KIND.dust ? dust : rims).push(m);
    for (const wd of w.wounds) wounds.push(...woundScars(w, wd));
  }
  return dust.concat(rims, wounds);
}

const keyOf = (m) => `${m.x},${m.y},${m.z},${m.f},${m.k},${m.r},${m.seed},${m.u0},${m.u1},${m.v0},${m.v1}`;
// The drawn layer. view: a DamageView of its own (src/damage_view.js); skin(): the map's drawn surfaces.
export class StructScars {
  constructor(view, skin, cutout) {
    this.view = view; this.skin = skin; this.cutout = cutout;
    this.store = { list: [], version: 0, takeEvicted: () => [] };
    this.fits = new Map();
    this.stats = { marks: 0, fitMs: 0 };
  }
  onMap() { this.view.onMap(this.skin()); this.fits = new Map(); this.reset(); }
  reset() { this.store.list = []; this.store.version++; this.fits = new Map(); this.view.reset(); }
  setWarmVisible(on) { this.view.setWarmVisible(on); }
  // the marks to draw now: each fitted onto the drawn surface once; it keeps the wall's own class (what the
  // broken section and the rubble are made of), whatever the drawn surface there is named
  set(recs) {
    const t0 = performance.now(), skin = this.skin(), next = new Map(), list = [];
    for (const m of recs) {
      const key = keyOf(m);
      let fit = this.fits.get(key);
      if (fit === undefined) { const f = skin ? fitMark(skin, m) : m; fit = f ? { ...f, c: m.c } : null; }
      next.set(key, fit);
      if (fit) list.push(fit);
    }
    this.fits = next;
    this.store.list = list; this.store.version++;
    // what was masked may have changed with the openings
    // (only the cut, a few marks a frame: the coverage of a mark that stays is kept, src/damage_view.js recut)
    this.view.recut(this.cutout); this.view.dirty = true;
    this.stats.marks = list.length; this.stats.fitMs = performance.now() - t0;
  }
  update(dt) { this.view.update(dt, this.store); }
}
