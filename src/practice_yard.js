// The practice yard's rules (pure: no DOM, no THREE). The page side is src/practice_yard_play.js.
//   yardPosts(origin, yaw, probe)   where the targets stand: [{ x, y, z, walk, ax, az, bx, bz }]
//       origin { x, y, z }: the player's feet; yaw: the player's facing; probe(x, z) -> the ground's height there when
//       a target can stand there in the player's view, else null. The fan of YARD.targets is turned as a whole until it
//       finds room; a post without room is tried closer, a walk without room is halved, then becomes a standing target.
//   yardLayout(origin, yaw, probe)  -> { yaw, posts }: the same, with the facing the fan was turned to
//   yardProbe(physics, origin, nav) the probe the page uses;  yardStart(origin, yaw, starts, layoutAt) -> { origin, yaw, posts, moved }:
//       the player's start, or the map's best start point when a drill could not be done at the player's own
//   faceYaw(from, to)               the yaw at `from` that looks at `to`
//   stepWalk(post, state, x, z, blocked) -> { state, vx, vz }   a walking target's velocity this frame
//   DRILL_IDS, newDrillRun(), noteDown(run, { head, walk, dist, weapon }), noteFlight(run, dt)
//   drillProgress(id, run) -> { have, need, done };  nextDrill(doneFlags, { drone }) -> id | null;  drillsLeft(doneFlags)
import { YARD } from './config_practice.js';

const D = YARD.drill, RAD = Math.PI / 180;
const fin = (v) => (Number.isFinite(v) ? v : null);

// a walk is good when a target can stand at every step of it and no step is higher than a foot lifts
function walkOk(x, z, rx, rz, walk, y, probe) {
  const n = Math.ceil((2 * walk) / YARD.walkStep);
  let last = null;
  for (let i = 0; i <= n; i++) {
    const k = -walk + (2 * walk * i) / n, h = fin(probe(x + rx * k, z + rz * k));
    if (h === null || Math.abs(h - y) > YARD.walkRise * 2 || (last !== null && Math.abs(h - last) > YARD.walkRise)) return false;
    last = h;
  }
  return true;
}

// the nearest two posts (or their walks) come to each other, sampled along both
function apart(p, q) {
  let best = Infinity;
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
    const d = Math.hypot(p.ax + ((p.bx - p.ax) * i) / 4 - q.ax - ((q.bx - q.ax) * j) / 4, p.az + ((p.bz - p.az) * i) / 4 - q.az - ((q.bz - q.az) * j) / 4);
    if (d < best) best = d;
  }
  return best;
}

function postAt(origin, yaw, T, scale, probe) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
  const dist = Math.max(YARD.minDist, T.dist * scale), x = origin.x + fx * dist + rx * T.side * scale, z = origin.z + fz * dist + rz * T.side * scale;
  const y = fin(probe(x, z));
  if (y === null) return null;
  for (const walk of T.walk > 0 ? [T.walk, T.walk / 2] : []) {
    if (walkOk(x, z, rx, rz, walk, y, probe)) return { x, y, z, walk, ax: x - rx * walk, az: z - rz * walk, bx: x + rx * walk, bz: z + rz * walk };
  }
  return { x, y, z, walk: 0, ax: x, az: z, bx: x, bz: z };
}

function fan(origin, yaw, probe) {
  const out = [];
  for (const T of YARD.targets) {
    let p = null;
    for (const s of YARD.shrink) {
      p = postAt(origin, yaw, T, s, probe);
      if (p && out.some((q) => apart(p, q) < YARD.apart)) p = null; // never two targets in one place
      if (p) break;
    }
    if (p) out.push({ ...p, wants: T.walk > 0 });
  }
  return out;
}

// { yaw, posts }: the facing the fan was turned to (the player is turned the same way, so the targets are ahead)
export function yardLayout(origin, yaw, probe) {
  let best = [], bestScore = 0, bestYaw = yaw;
  for (const deg of YARD.turns) {
    const posts = fan(origin, yaw + deg * RAD, probe);
    // a walking target that walks counts a little more than one that had to stand
    const score = posts.reduce((a, p) => a + (p.wants && !p.walk ? 0.8 : 1), 0);
    if (score > bestScore + 1e-9) { best = posts; bestScore = score; bestYaw = yaw + deg * RAD; }
    if (bestScore >= YARD.targets.length) break;
  }
  return { yaw: bestYaw, posts: best.map(({ wants, ...p }) => p) };
}

// The probe the page uses (and test/practice_yard_maps.test.mjs, on every map): can a target stand at (x, z) in the
// view of a player whose feet are at origin? -> the ground's height there, or null. ph: src/physics.js; nav (optional):
// src/nav.js, then the spot must also be ground a soldier can walk to. A spot is good when its ground is near the
// player's own level and level under the whole body, a body has room there with YARD.clear to spare, and the player
// sees its chest and head.
const EYE = 1.6, CHEST = 1.2, DROP = 2.5, LEVEL = 1.2; // m: probe heights; a post lies within LEVEL of the player's feet (not on a container)
const RING = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
export function yardProbe(ph, origin, nav = null) {
  const hit = {}, B = YARD.body, r = B.r + YARD.clear;
  const ground = (x, z) => (ph.raycast(x, origin.y + DROP, z, 0, -1, 0, DROP + LEVEL, hit) && hit.t > 0.05 ? origin.y + DROP - hit.t : null);
  return (x, z) => {
    const y = ground(x, z);
    if (y === null || Math.abs(y - origin.y) > LEVEL) return null;
    for (const [dx, dz] of RING) { // level ground under the feet: no kerb, no edge, no crate top
      const h = ground(x + dx * r, z + dz * r);
      if (h === null || Math.abs(h - y) > YARD.flat) return null;
    }
    if (!ph.boxFree(x, y + YARD.flat, z, r, B.h - YARD.flat)) return null;
    if (nav) { const id = nav.nodeIdAt(x, y, z, 1); if (id < 0 || !nav.main[id] || Math.abs(nav.nodeH[id] - y) > 0.5) return null; }
    return ph.los(origin.x, origin.y + EYE, origin.z, x, y + CHEST, z) && ph.los(origin.x, origin.y + EYE, origin.z, x, y + EYE, z) ? y : null;
  };
}

// How good a yard is: its targets, and a little more when one walks and one is far enough for the far drill
export function layoutScore(origin, posts) {
  return posts.length + (posts.some((p) => p.walk > 0) ? 0.5 : 0) + (posts.some((p) => Math.hypot(p.x - origin.x, p.z - origin.z) >= D.far) ? 0.5 : 0);
}
export const FULL_SCORE = YARD.targets.length + 1;

// Where the yard is held. The player's own start when every drill can be done there; else the best of the map's
// start points `starts` ([{ x, y, z, yaw }], the first of equals), when that is better. layoutAt(origin, yaw) -> { yaw, posts }.
// -> { origin, yaw, posts, moved }
export function yardStart(origin, yaw, starts, layoutAt) {
  const own = layoutAt(origin, yaw);
  let best = { origin, ...own, moved: false }, bestScore = layoutScore(origin, own.posts);
  if (!YARD.moveStart || bestScore >= FULL_SCORE) return best;
  for (const s of starts || []) {
    const o = { x: s.x, y: s.y, z: s.z }, L = layoutAt(o, s.yaw), score = layoutScore(o, L.posts);
    if (score > bestScore + 1e-9) { best = { origin: o, ...L, moved: true }; bestScore = score; }
    if (bestScore >= FULL_SCORE) break;
  }
  return best;
}

export function yardPosts(origin, yaw, probe) { return yardLayout(origin, yaw, probe).posts; }

export function faceYaw(from, to) { return Math.atan2(-(to.x - from.x), -(to.z - from.z)); }

// state { dir: 1 | -1 }: towards b or towards a. It turns at an end and when something is in the way.
export function stepWalk(post, state, x, z, blocked) {
  const dir0 = state && state.dir === -1 ? -1 : 1, tx0 = dir0 > 0 ? post.bx : post.ax, tz0 = dir0 > 0 ? post.bz : post.az;
  const dir = blocked || Math.hypot(tx0 - x, tz0 - z) < 0.25 ? -dir0 : dir0;
  const tx = dir > 0 ? post.bx : post.ax, tz = dir > 0 ? post.bz : post.az, d = Math.hypot(tx - x, tz - z) || 1;
  return { state: { dir }, vx: ((tx - x) / d) * YARD.walkSpeed, vz: ((tz - z) / d) * YARD.walkSpeed };
}

// ---- drills ----
export const DRILL_IDS = Object.freeze(['down3', 'head', 'mover', 'far', 'guns3', 'drone']);

export function newDrillRun() { return { downs: 0, heads: 0, movers: 0, fars: 0, guns: {}, flew: 0 }; }

export function noteDown(run, ev = {}) {
  const gun = typeof ev.weapon === 'string' && ev.weapon ? { [ev.weapon]: 1 } : {};
  return {
    ...run, downs: run.downs + 1, heads: run.heads + (ev.head ? 1 : 0), movers: run.movers + (ev.walk ? 1 : 0),
    fars: run.fars + (ev.dist >= D.far ? 1 : 0), guns: { ...run.guns, ...gun },
  };
}

export function noteFlight(run, dt) { return dt > 0 && Number.isFinite(dt) ? { ...run, flew: run.flew + dt } : run; }

export function drillProgress(id, run) {
  const r = run || newDrillRun();
  const row = {
    down3: [r.downs, D.downs], head: [r.heads, D.heads], mover: [r.movers, D.movers], far: [r.fars, D.fars],
    guns3: [Object.keys(r.guns || {}).length, D.guns], drone: [Math.floor(r.flew), D.droneS],
  }[id];
  if (!row) return { have: 0, need: 0, done: false };
  return { have: Math.min(row[0], row[1]), need: row[1], done: row[0] >= row[1] };
}

const offered = (o) => DRILL_IDS.filter((id) => id !== 'drone' || !o || o.drone !== false);
export function nextDrill(done, o) { return offered(o).find((id) => !(done && done[id])) || null; }
export function drillsLeft(done, o) { return offered(o).filter((id) => !(done && done[id])).length; }
