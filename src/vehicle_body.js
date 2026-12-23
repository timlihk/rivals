// Vehicle body builder: a type spec (real-world dimensions and side-profile curves, vehicle_types.js)
// becomes stations and sculpted cross-sections, lofted into one smooth shell. The half section runs
//   bottom centre - rocker edge (tucked under, except round the arches) - widest point - shoulder
//   crease (the character line) - beltline (set in from the crease, so the shoulder catches the sky) -
//   cant rail (side glass leans in by the tumblehome) - roof centre (one crowned sweep),
// so sides are never slabs. Wheel arches are cut into the rocker line and flared, the glasshouse is
// split into inset glass with rubber seals and pillars, doors / bonnet / boot get shut-line grooves,
// a pickup bed is left open, and the skin under the front and rear fascia panels (vehicle_fascia.js)
// is pulled inside so those panels close onto it along the beltline like a real bumper cover.
import { curve, planHalfWidth, archBottom, roundedPath, pathAtV, makeStations, refineStations, loftGrid, smoothstep } from './vehicle_loft.js';
import { gridMeshes, fromArrays } from './vehicle_mesh.js';

// Samples per cross-section run (7) / corner (ctrl index 1..6) for each level of detail. `chord`: the
// near shell also gets stations wherever a profile line would stand more than that far (m) off its chord.
export const RES = {
  near: { seg: [0, 0, 1, 0, 0, 0, 0], arc: [0, 3, 4, 3, 3, 5, 9], base: 0.3, step: 0.07, archN: 17, shut: 0.0055, under: true, merge: 0.006, nose: 3, chord: 0.002 },
  mid: { seg: [0, 0, 0, 0, 0, 0, 0], arc: [0, 2, 3, 2, 2, 3, 5], base: 0.9, step: 0.1, archN: 9, shut: 0, under: false, merge: 0.09, nose: 1 },
  far: { seg: [0, 0, 0, 0, 0, 0, 0], arc: [0, 2, 2, 2, 2, 2, 2], base: 1.2, step: 0.4, archN: 5, shut: 0, under: false, merge: 0.09, nose: 0 },
  hull: { seg: [0, 0, 0, 0, 0, 0, 0], arc: [0, 2, 2, 2, 2, 2, 2], base: 9, step: 9, archN: 0, shut: 0, under: true, merge: 0.5, nose: 0, hull: true },
};
const LITE = RES.far, EDGE = 'c4'; // the fascia panels close onto the first point of the belt corner

// What a ring cell is, from its roundedPath tag: under | low | belt | side | cant | top.
export function cellRole(tag, first) {
  if (tag === 's0' || (tag === 'c1' && first)) return 'under';
  if (tag === 'c4') return 'belt';
  if (tag === 's4') return 'side';
  if (tag === 'c5') return 'cant';
  if (tag === 's5' || tag === 'c6' || tag === 's6') return 'top';
  return 'low';
}

// Shape functions of a spec: plan width, bottom line with arches, roof / belt / shoulder lines, sections.
export function bodyShape(spec) {
  const top = curve(spec.top), belt = curve(spec.belt), shoulder = curve(spec.shoulder);
  const L = spec.L, hw0 = spec.W / 2, [rf, rr] = spec.plan, b = spec.bot;
  const arches = spec.axles.map((ax) => ({ x: ax, cy: spec.tyre.r, r: spec.tyre.r + spec.archGap }));
  const botBase = (x) => {
    const tf = smoothstep(L / 2 - b.fLen, L / 2, x), tr = smoothstep(-L / 2 + b.rLen, -L / 2, x);
    return b.base + (b.front - b.base) * tf + (b.rear - b.base) * tr;
  };
  const botY = (x) => archBottom(x, botBase(x), arches);
  const hwAt = (x) => planHalfWidth(x, L, hw0, rf, rr, spec.planN || 2);
  const sillAt = (x) => { // the rocker tucks under between the wheels, not round the arch lips
    let k = 1;
    for (const a of arches) k = Math.min(k, smoothstep(0, 0.2, Math.abs(x - a.x) - a.r));
    return spec.sill * k;
  };
  // the roof corner is a sweep (vehicle_loft.js cornerArcs): one parabolic crown from the cant rail to the centre line
  const tanT = Math.tan(spec.tumble), radii = [0, ...spec.radii.slice(0, 5), Infinity, 0];
  const ctrl = (x) => {
    const t = top(x), bo = botY(x), hw = hwAt(x), k = hw / hw0;
    const be = Math.max(bo + 0.1, Math.min(belt(x), t - 0.012));
    const ys = Math.max(bo + 0.07, Math.min(shoulder(x), be - 0.025));
    const yW = Math.min(Math.max(spec.yMaxW, bo + 0.05), ys - 0.02);
    const gh = t - be, crownH = Math.min(spec.crown, gh * 0.45);
    const zb = hw - spec.tuck * k, gw = Math.max(0.05, zb - Math.max(0, gh - crownH) * tanT);
    return [[0, bo], [Math.max(0.04, hw - sillAt(x) * k), bo], [hw, yW], [hw - 0.006 * k, ys], [zb, be], [gw, t - crownH], [gw * 0.5, t], [0, t]];
  };
  const ring = (res) => (x) => roundedPath(ctrl(x), radii, res.arc, res.seg);
  // z of the +z side surface at height y (between the rocker and the roof), on the exact rounded section
  const surfaceZ = (x, y) => {
    const c = ctrl(x), z = pathAtV(c, radii, y);
    return z !== null ? z : y < c[0][1] ? hwAt(x) : 0;
  };
  // the line the fascia panels close onto: [z, y] of the belt corner's first point at x
  const jEdge = ring(LITE)(0).tags.indexOf(EDGE);
  const edgeAt = (x) => ring(LITE)(x).pts[jEdge];
  // where the front / rear fascia panel starts on the body side: just clear of the arch
  const wrapX = [arches[0].x + arches[0].r + (spec.front?.gap ?? 0.05), arches[arches.length - 1].x - arches[arches.length - 1].r - (spec.rear?.gap ?? 0.05)];
  return { spec, L, hw0, top, belt, shoulder, botY, hwAt, arches, ring, surfaceZ, edgeAt, wrapX };
}

const shutLines = (spec) => [...(spec.shut.doors || []), ...(spec.shut.across || [])];
// Stations for one resolution: arch outlines, glass and pillar edges, shut lines, the fascia starts and
// the nose / tail they close onto, refined on the curves.
function stations(sh, res) {
  const { spec, L } = sh, G = spec.glass;
  // keys in order of importance: a later key within res.merge of an earlier one is dropped
  const keys = [spec.top.reduce((m, q) => (q[1] > m[1] ? q : m))[0]]; // the roof peak
  for (const e of [0, 1]) {
    if (res.hull || !(e ? spec.rear : spec.front)) continue;
    const s = e ? -1 : 1, xo = sh.wrapX[e], n = res.nose;
    keys.push(xo, xo + s * 0.03);
    for (let k = 1; k <= n; k++) keys.push(xo + (s * L / 2 - xo) * (1 - ((n + 1 - k) / (n + 1)) ** 1.7)); // closer together towards the tip
  }
  for (const a of sh.arches) for (let k = 0; k < res.archN; k++) keys.push(a.x + a.r * Math.cos(Math.PI * k / (res.archN - 1)));
  for (const r of [G.ws, G.rs, spec.bed]) if (r) keys.push(r[0], r[1]);
  if (!res.hull) {
    for (const r of [...G.side, ...(G.black || [])]) keys.push(r[0], r[1]);
    keys.push(L / 2 - spec.plan[0], -L / 2 + spec.plan[1], ...(spec.keys || []));
  }
  if (res.shut) for (const x of shutLines(spec)) keys.push(x - res.shut, x + res.shut);
  const kept = [];
  for (const k of keys) if (kept.every((q) => Math.abs(q - k) >= res.merge || Math.abs(q - k) < 1e-6)) kept.push(k);
  const f = (x) => [sh.top(x) / res.step, sh.hwAt(x) / (res.step * 1.6)]; // arches have their own stations
  const xs = makeStations(-L / 2, L / 2, kept, res.base, f, 1, Math.max(0.02, res.merge));
  if (!res.chord) return xs;
  // silhouette lines (roof, plan outline, belt, shoulder) stay within `chord` of their true curves
  return refineStations(xs, (x) => [sh.top(x), sh.hwAt(x), sh.belt(x), sh.shoulder(x)], res.chord);
}

// The loft grid for resolution `resKey`. pull = false keeps the skin under the fascia panels (tests).
export function bodyGrid(sh, resKey, warp = null, pull = true) {
  const res = RES[resKey], g = loftGrid(stations(sh, res), sh.ring(res), warp);
  return pull && !res.hull ? pullUnder(sh, g) : g;
}
// The same grid, kept per shape, level and warp key (archWarp gives its warps one), so every car of a type
// that is dented the same way, or not at all, shares one loft. Callers must not write to it.
const GRIDS = new WeakMap();
export function sharedGrid(sh, resKey, warp = null) {
  if (!warp || warp.key === undefined) return bodyGrid(sh, resKey, warp);
  let m = GRIDS.get(sh);
  if (!m) GRIDS.set(sh, m = new Map());
  const k = resKey + '|' + warp.key;
  if (!m.has(k)) m.set(k, bodyGrid(sh, resKey, warp));
  return m.get(k);
}
// Tucks the skin under the fascia panels inside them (in place).
function pullUnder(sh, g) {
  const jE = g.tags.indexOf(EDGE), D = 0.085;
  let moved = false;
  for (let i = 0; i < g.S; i++) {
    const x = g.xs[i], e = x > sh.wrapX[0] + 1e-4 && sh.spec.front ? 0 : x < sh.wrapX[1] - 1e-4 && sh.spec.rear ? 1 : -1;
    if (e < 0) continue;
    const xo = sh.wrapX[e];
    for (let j = 0; j < g.R; j++) {
      const hj = j < g.h ? j : g.R - j;
      if (hj >= jE) continue;
      const o = (i * g.R + j) * 3, dx = g.pos[o] - xo, dz = g.pos[o + 2], d = Math.hypot(dx, dz), k = Math.min(D, d * 0.5) / (d || 1);
      g.pos[o] -= dx * k; g.pos[o + 2] -= dz * k;
      moved = true;
    }
  }
  if (moved) g.pulled = true; // normals stay those of the unpulled skin, so the wing shades cleanly up to the panel edge
  return g;
}

// Builds the shell for resolution `resKey` ('near' | 'mid' | 'far'). look: { paintFn(p, n) -> { c, a },
// glass: rgb, glassAux, broken: [glass ids], crazed: [ids], warp }. Returns { paint, trim, glass, grid }.
export function buildBody(sh, resKey, look) {
  const res = RES[resKey], spec = sh.spec, G = spec.glass;
  const grid = sharedGrid(sh, resKey, look.warp || null);
  const first = { c1: grid.tags.indexOf('c1') };
  const inR = (x, r) => r && x > Math.min(r[0], r[1]) && x < Math.max(r[0], r[1]);
  const shut = res.shut ? spec.shut : { doors: [], across: [] };
  const near = (x, list) => (list || []).some((d) => Math.abs(x - d) < res.shut + 1e-4);
  const sideGroup = (x) => G.side.findIndex((r) => inR(x, r));
  const isBlack = (x) => (G.black || []).some((r) => inR(x, r));
  const glassCls = (id) => (resKey !== 'near' ? 'dglass' : (look.broken || []).includes(id) ? 'hole' : (look.crazed || []).includes(id) ? 'crazed' : 'glass');
  const hidden = (x) => (spec.front && x > sh.wrapX[0]) || (spec.rear && x < sh.wrapX[1]);
  const classify = (i, j, info) => {
    if (res.hull) return 'paint';
    const x = (info.xa + info.xb) / 2, role = cellRole(info.tag, info.hj === first.c1);
    if (role === 'under') return res.under && !hidden(x) ? 'under' : null;
    if (role === 'low') {
      return hidden(x) ? null : near(x, shut.doors) ? 'gap' : 'paint'; // a fascia panel replaces the skin it covers
    }
    const glazed = sideGroup(x) >= 0 || isBlack(x);
    if (role === 'belt') return glazed ? 'seal' : res.shut && (inR(x, spec.shut.bonnet) || inR(x, spec.shut.boot)) ? 'gap' : 'paint';
    if (role === 'side') {
      if (isBlack(x)) return 'black';
      const k = sideGroup(x);
      return k < 0 ? (near(x, shut.pillar) ? 'gap' : 'paint') : glassCls('side' + k + (info.side > 0 ? 'R' : 'L'));
    }
    if (role === 'cant') return 'paint';
    if (inR(x, spec.bed)) return resKey === 'far' ? 'bedfar' : null;
    if (near(x, shut.across)) return 'gap';
    if (inR(x, G.ws)) return glassCls('ws');
    if (inR(x, G.rs)) return glassCls('rs');
    return 'paint';
  };
  const parts = gridMeshes(grid, classify, {
    inset: { glass: 0.008, crazed: 0.008, hole: 0.03 }, seal: { glass: 'seal', crazed: 'seal', hole: 'seal' },
    // Close both ends with paint even behind a fascia: a fascia only reaches the beltline, so the body's
    // own end wall above it (a van's high tail, a pickup's tailgate) must still close the shell.
    skip: ['hole'], cap: ['paint', 'paint'],
  });
  const TRIM = { under: [[0.02, 0.02, 0.02], [0.95, 0, 0]], gap: [[0.006, 0.006, 0.006], [0.9, 0, 0]], bedfar: [[0.03, 0.03, 0.03], [0.9, 0, 0]],
    seal: [[0.012, 0.012, 0.012], [0.5, 0, 0]], black: [[0.01, 0.01, 0.011], [0.16, 0, 0]], dglass: [[0.022, 0.028, 0.032], [0.06, 0.6, 0]] };
  const out = { paint: [], trim: [], glass: [] };
  const geo = (b, fn) => fromArrays(b.pos, b.nor, b.idx, fn);
  if (parts.paint) out.paint.push(geo(parts.paint, look.paintFn));
  for (const [k, [c, a]] of Object.entries(TRIM)) if (parts[k]) out.trim.push(geo(parts[k], () => ({ c, a })));
  const gc = look.glass || [0.02, 0.03, 0.03], ga = look.glassAux || [0, 0, 0];
  if (parts.glass) out.glass.push(geo(parts.glass, () => ({ c: gc, a: ga })));
  if (parts.crazed) out.glass.push(geo(parts.crazed, () => ({ c: [0.3, 0.33, 0.33], a: [1, ga[1], 0] })));
  out.grid = grid;
  return out;
}

// Wheel-arch flare (and optional dents) as a loft warp: the side swells out round each arch and blends
// back over `w` metres up the wing; the lip itself turns out a little further.
export function archWarp(sh, flare, dents = []) {
  const { arches, hw0 } = sh, w = 0.24;
  const warp = (x, y, z) => {
    let dz = 0;
    const az = Math.abs(z);
    if (az > hw0 * 0.55) {
      for (const a of arches) {
        const r = Math.hypot(x - a.x, y - a.cy);
        if (r < a.r + w && y > a.cy - 0.14) {
          const k = r < a.r ? 1 : 1 - smoothstep(0, w, r - a.r);
          dz += flare * (0.7 * k + 0.3 * k * k * k * k);
        }
      }
      for (const d of dents) {
        if (Math.sign(z) !== d.s) continue;
        const q = ((x - d.x) ** 2 + (y - d.y) ** 2) / (d.r * d.r);
        if (q < 4) dz -= d.depth * Math.exp(-q * 1.5);
      }
    }
    return [x, y, z + Math.sign(z) * dz];
  };
  warp.key = flare + '|' + JSON.stringify(dents);
  return warp;
}
