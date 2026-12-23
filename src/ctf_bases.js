// Flag bases for Capture the Flag (pure: no DOM, no three.js).
//   placeBases({ spawns: { A, B }, nav, los, override }) -> { ok: true, bases: [[x, y, z] blue, red], fairness }
//                                                         | { ok: false, reason, fairness }
// The search works on the nav grid's own travel distances (src/dom_points.js pathField: one Dijkstra from each
// team's spawn centre). A blue candidate is CTF.place.near m of travel from blue's spawns and well away from
// red's; red's likewise. Every blue x red pair is scored on
//   attack  the route from each spawn to the enemy base: the two must be within CTF.place.tol (15 %)
//   home    each side's walk from its spawn to its own base (similar, so neither defends from closer)
//   expose  the share of sight lines open around each base (similar, so neither is a sniper's gift)
// and the best pair must have a second route between the bases (the first one's middle blocked, the detour at
// most CTF.place.altMax times as long). `override` ({ A, B } from CTF.overrides) replaces the search but is
// measured the same way, so the test holds a hand-placed pair to the same bar (measure: false skips that: the
// game's own call, where only the positions matter).
// nav: src/nav.js (count, mainList, nodeH, x(id), z(id), nodeAt, linkLo/linkHi/linkTo/linkCost)
// los(ax, ay, az, bx, by, bz) -> true when the segment is clear
import { CTF } from './config_ctf.js';
import { pathField } from './dom_points.js';

const P = CTF.place;
const fin = Number.isFinite;
export const BASE_REASON = Object.freeze({ noSpawns: 'no-team-spawns', noNav: 'no-nav', noCandidates: 'no-candidates', unfair: 'no-fair-pair', oneRoute: 'one-route' });

const centre = (list) => {
  let x = 0, y = 0, z = 0;
  for (const p of list) { x += p[0]; y += p[1]; z += p[2]; }
  return [x / list.length, y / list.length, z / list.length];
};

const nodeOf = (nav, p) => nav.nodeAt(p[0], p[1], p[2], P.snap);

// a node with open, level ground all round it (the plate and a player standing on it)
function clear(nav, id) {
  const x = nav.x(id), z = nav.z(id), h = nav.nodeH[id];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, n = nav.nodeAt(x + Math.cos(a) * P.clear, h, z + Math.sin(a) * P.clear, 1);
    if (!n || Math.abs(n.h - h) > 0.35 || Math.hypot(n.x - x - Math.cos(a) * P.clear, n.z - z - Math.sin(a) * P.clear) > 0.5) return false;
  }
  return true;
}

// share of the sample sight lines that are open around a point (0 = boxed in, 1 = in the open)
export function exposure(los, x, y, z) {
  if (typeof los !== 'function') return 0;
  let open = 0, n = 0;
  const ey = y + P.eye;
  for (let k = 0; k < P.rays; k++) {
    const a = (k / P.rays) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    for (const r of P.rayLen) { n++; if (los(x, ey, z, x + c * r, ey, z + s * r)) open++; }
  }
  return n ? open / n : 0;
}

// one node per CTF.place.cell square among the nodes `keep` accepts, thinned to CTF.place.maxCand
function candidates(nav, keep) {
  const seen = new Map(), out = [];
  const list = nav.mainList || Array.from({ length: nav.count }, (_, i) => i);
  for (const id of list) {
    if (nav.dead && nav.dead[id]) continue;
    if (!keep(id)) continue;
    const key = Math.floor(nav.x(id) / P.cell) * 100003 + Math.floor(nav.z(id) / P.cell) * 7 + Math.floor(nav.nodeH[id] / 2.5);
    if (seen.has(key)) continue;
    seen.set(key, id);
    out.push(id);
  }
  if (out.length <= P.maxCand) return out;
  const step = out.length / P.maxCand, thin = [];
  for (let i = 0; i < P.maxCand; i++) thin.push(out[Math.floor(i * step)]);
  return thin;
}

const pos = (nav, id) => [nav.x(id), nav.nodeH[id], nav.z(id)];

// travel from a to b along the field (a's field), as node ids, by walking downhill from b
function routeNodes(nav, field, to) {
  const out = [to];
  let cur = to;
  for (let guard = 0; guard < 20000 && field[cur] > 0; guard++) {
    let best = -1, bd = field[cur];
    for (let k = nav.linkLo[cur], e = nav.linkHi[cur]; k < e; k++) {
      const m = nav.linkTo[k];
      if (field[m] < bd) { bd = field[m]; best = m; }
    }
    if (best < 0) break;
    cur = best; out.push(cur);
  }
  return out;
}

// the second route: block a band around the middle of the first and measure again
export function altRoute(nav, a, b) {
  const na = nodeOf(nav, a), nb = nodeOf(nav, b);
  if (!na || !nb) return { len: Infinity, alt: Infinity };
  const f = pathField(nav, a), len = f[nb.id];
  if (!fin(len)) return { len: Infinity, alt: Infinity };
  const route = routeNodes(nav, f, nb.id);
  const blocked = new Uint8Array(nav.count);
  const lo = Math.floor(route.length * P.altShare[0]), hi = Math.ceil(route.length * P.altShare[1]);
  for (let i = lo; i < hi; i++) {
    const id = route[i], x = nav.x(id), z = nav.z(id), h = nav.nodeH[id];
    const r = Math.ceil(P.altBlock / (nav.cell || 0.5));
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      const n = nav.nodeAt(x + dx * (nav.cell || 0.5), h, z + dz * (nav.cell || 0.5), 0);
      if (n && Math.hypot(n.x - x, n.z - z) <= P.altBlock && Math.abs(n.h - h) < 3) blocked[n.id] = 1;
    }
  }
  blocked[na.id] = 0; blocked[nb.id] = 0;
  const cut = {
    count: nav.count, nodeAt: (x, y, z, c) => nav.nodeAt(x, y, z, c), linkLo: nav.linkLo, linkHi: nav.linkHi, linkTo: nav.linkTo,
    linkCost: (id, k) => (blocked[nav.linkTo[k]] ? Infinity : nav.linkCost(id, k)),
  };
  const g = pathField(cut, a);
  return { len, alt: g[nb.id] };
}

// the measured fairness of one pair of bases (also used for an override and by the test)
export function measure(nav, los, spawns, b0, b1, fields) {
  const A = centre(spawns.A), B = centre(spawns.B);
  const fA = fields ? fields.fA : pathField(nav, A), fB = fields ? fields.fB : pathField(nav, B);
  const n0 = nodeOf(nav, b0), n1 = nodeOf(nav, b1), nB = nodeOf(nav, B);
  if (!n0 || !n1) return null;
  const attack = [fA[n1.id], fB[n0.id]], home = [fA[n0.id], fB[n1.id]];
  const asym = Math.abs(attack[0] - attack[1]) / Math.max(attack[0], attack[1]);
  const r = altRoute(nav, b0, b1);
  return {
    attack: attack.map(round1), home: home.map(round1), asym: round3(asym),
    exposure: [round3(exposure(los, b0[0], b0[1], b0[2])), round3(exposure(los, b1[0], b1[1], b1[2]))],
    route: round1(r.len), alt: fin(r.alt) ? round1(r.alt) : null, spawns: nB ? round1(fA[nB.id]) : null,
  };
}
const round1 = (v) => (fin(v) ? Math.round(v * 10) / 10 : null);
const round3 = (v) => (fin(v) ? Math.round(v * 1000) / 1000 : null);

// lower is better; Infinity is not a fair pair. `home` is the walk from the spawn to the own base the map's size
// asks for (CTF.place.homeShare of the spawn-to-spawn route, inside CTF.place.near); bases farther apart than
// CTF.place.span (straight line) cost more with every metre (a long carry home almost never succeeds).
function score(c0, c1, home) {
  const atk = Math.max(c0.atk, c1.atk), asym = Math.abs(c0.atk - c1.atk) / atk;
  if (asym > P.tol * 0.8) return Infinity; // keep a margin under the 15 % the test allows
  return asym * 6 + Math.abs(c0.home - c1.home) / 12 + Math.max(0, Math.abs(c0.exp - c1.exp) - P.exposureTol * 0.25) * P.exposureW
    + (Math.abs(c0.home - home) + Math.abs(c1.home - home)) / 24
    + Math.max(0, Math.hypot(c0.x - c1.x, c0.z - c1.z) - P.span) / P.spanSoft;
}

function sideCands(nav, los, fOwn, fFoe, spawnRoute) {
  const ids = candidates(nav, (id) => fOwn[id] >= P.near[0] && fOwn[id] <= P.near[1] && fFoe[id] >= spawnRoute * P.farShare && clear(nav, id));
  return ids.map((id) => {
    const [x, y, z] = pos(nav, id);
    return { id, x, y, z, home: fOwn[id], atk: fFoe[id], exp: exposure(los, x, y, z) };
  });
}

export function placeBases(o = {}) {
  const A = o.spawns && o.spawns.A, B = o.spawns && o.spawns.B, nav = o.nav;
  if (!Array.isArray(A) || !A.length || !Array.isArray(B) || !B.length) return { ok: false, reason: BASE_REASON.noSpawns, fairness: {} };
  if (!nav || typeof nav.nodeAt !== 'function' || !nav.count) return { ok: false, reason: BASE_REASON.noNav, fairness: {} };
  const cA = centre(A), cB = centre(B);
  if (o.override && o.override.A && o.override.B && o.measure === false) {
    const b0 = snapped(nav, o.override.A), b1 = snapped(nav, o.override.B);
    if (b0 && b1) return { ok: true, bases: [b0, b1], fairness: { override: true } };
  }
  const fA = pathField(nav, cA), fB = pathField(nav, cB);
  const fields = { fA, fB };
  if (o.override && o.override.A && o.override.B) {
    const b0 = snapped(nav, o.override.A), b1 = snapped(nav, o.override.B);
    const f = b0 && b1 ? measure(nav, o.los, o.spawns, b0, b1, fields) : null;
    return f ? { ok: true, bases: [b0, b1], fairness: { ...f, override: true } } : { ok: false, reason: BASE_REASON.noNav, fairness: {} };
  }
  return search(nav, o, fields, 1)[0] || { ok: false, reason: BASE_REASON.oneRoute, fairness: {} };
}

// the best `n` fair pairs that have a second route, best first (placeBases takes the first; a tuning tool may
// play several: tools/ctf-basetune.mjs). An unfair map gives one entry with ok: false and the reason.
export function rankBases(o, n) {
  const nav = o.nav, A = o.spawns.A, B = o.spawns.B;
  return search(nav, o, { fA: pathField(nav, centre(A)), fB: pathField(nav, centre(B)) }, n);
}

function search(nav, o, fields, n) {
  const { fA, fB } = fields, nB = nodeOf(nav, centre(o.spawns.B));
  const spawnRoute = nB ? fA[nB.id] : Infinity;
  if (!fin(spawnRoute)) return [{ ok: false, reason: BASE_REASON.noNav, fairness: {} }];
  const blue = sideCands(nav, o.los, fA, fB, spawnRoute), red = sideCands(nav, o.los, fB, fA, spawnRoute);
  if (!blue.length || !red.length) return [{ ok: false, reason: BASE_REASON.noCandidates, fairness: { blue: blue.length, red: red.length } }];
  const pairs = [], home = Math.min(P.near[1], Math.max(P.near[0], spawnRoute * P.homeShare));
  for (const c0 of blue) for (const c1 of red) {
    const s = score(c0, c1, home);
    if (fin(s)) pairs.push({ s, c0, c1 });
  }
  if (!pairs.length) return [{ ok: false, reason: BASE_REASON.unfair, fairness: { blue: blue.length, red: red.length } }];
  pairs.sort((p, q) => p.s - q.s || p.c0.id - q.c0.id || p.c1.id - q.c1.id);
  const out = [];
  for (let k = 0; k < pairs.length && out.length < n && k < P.tries * n; k++) {
    const { c0, c1 } = pairs[k], b0 = [c0.x, c0.y, c0.z], b1 = [c1.x, c1.y, c1.z];
    const f = measure(nav, o.los, o.spawns, b0, b1, fields);
    if (f && f.alt !== null && f.alt <= f.route * P.altMax) out.push({ ok: true, bases: [b0, b1], fairness: { ...f, tried: k + 1 } });
  }
  return out.length ? out : [{ ok: false, reason: BASE_REASON.oneRoute, fairness: { pairs: pairs.length } }];
}

function snapped(nav, p) {
  if (!Array.isArray(p) || !p.every(fin)) return null;
  const n = nodeOf(nav, p);
  return n ? [n.x, n.h, n.z] : null;
}
