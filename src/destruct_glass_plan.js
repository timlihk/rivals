// What a breaking pane throws, worked out before anything is drawn (pure: no THREE, no scene; tests in
// test/glass_break.test.mjs). Looks only: the pane's state, and what a round or a sight line passes, is
// src/destruct_state.js and src/destruct.js.
//   isTempered(def, groundY)      vehicle glass, glass that collides, a tall pane standing on the floor
//   burstCount(area, tempered, q) pieces one pane throws on a graphics tier
//   burstPlan(o)                  the pieces: where on the pane, how large, when each lets go
//   clipRect(...)                 the part of a crack card that lies on its pane
import { GLASS as G } from './config_glass.js';
import { DESTRUCT as D } from './config_world.js';
import { tierCap } from './config_fx_tablet.js';

export function makeRnd(seed) {
  let r = (seed >>> 0) || 0x9e3779b9;
  return () => { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return r / 4294967296; };
}

// Tempered (toughened) glass crumbles into small cubes; ordinary plate breaks into blades.
export function isTempered(def, groundY = null) {
  if (!def) return false;
  if (def.tempered !== undefined) return def.tempered;
  const name = def.mat && typeof def.mat.name === 'string' ? def.mat.name : '';
  if (D.vehicleGlass.test(name) || def.glassCol) return true;
  const T = G.tempered;
  if (!(def.h >= T.tall) || !(def.w * def.h >= T.area) || !def.c || !def.v || Math.abs(def.v[1]) < 0.9) return false;
  if (groundY === null || !Number.isFinite(groundY)) return false;
  return def.c[1] - def.h / 2 - groundY <= T.sill;
}

export const tier = (table, q) => tierCap(table, q, table.tablet);

export function burstCount(area, tempered, q) {
  const want = Math.round(Math.max(0, area) * (tempered ? G.perM2.tempered : G.perM2.plate));
  return Math.max(Math.min(6, tier(G.burst, q)), Math.min(tier(G.burst, q), want));
}

// Pieces of a pane w x h m (u along it, v up it, both from its centre), struck at (hu, hv).
// Returns { n, data }: STRIDE numbers a piece: u, v, long side, short side, thickness, delay, near (1: by the hit),
// kind (0 a blade of plate glass, 1 a cube or a clump of cubes, 2 a crazed sheet of tempered glass still in one piece,
// which crumbles where it lands).
// One piece a cell of a grid over the pane, so a large pane comes down as a curtain and not as a cloud in
// its middle. The same seed and count give the same pieces on every client.
export const STRIDE = 8;
export function burstPlan({ w, h, hu = 0, hv = 0, tempered = false, blast = false, count, seed = 1 }) {
  const n = Math.max(0, count | 0), data = new Float32Array(n * STRIDE);
  if (!n || !(w > 0) || !(h > 0)) return { n: 0, data };
  const rnd = makeRnd(seed);
  const cols = Math.max(1, Math.round(Math.sqrt(n * w / h))), rows = Math.max(1, Math.ceil(n / cols));
  const cw = w / cols, ch = h / rows, cell = Math.sqrt(w * h / n);
  const longMax = Math.min(G.shardMax, Math.max(G.plate.min, 0.45 * Math.min(w, h)));
  for (let i = 0; i < n; i++) {
    const cx = i % cols, cy = Math.floor(i / cols) % rows, o = i * STRIDE;
    const u = -w / 2 + (cx + rnd()) * cw, v = -h / 2 + (cy + rnd()) * ch;
    const dist = Math.hypot(u - hu, v - hv);
    let a, b, t;
    let kind = 0;
    if (tempered && rnd() < G.dice.sheets) {
      kind = 2; a = Math.min(G.dice.sheet[1], Math.max(G.dice.sheet[0], cell * (0.7 + rnd() * 0.9))); b = a * (0.5 + rnd() * 0.45); t = 0.006;
    } else if (tempered) {
      kind = 1;
      const clump = rnd() < G.dice.clumps, r = clump ? G.dice.clump : G.dice.one;
      a = r[0] + rnd() * (r[1] - r[0]); b = a * (0.7 + rnd() * 0.3); t = clump ? a * (0.3 + rnd() * 0.3) : a * (0.7 + rnd() * 0.3);
    } else {
      a = Math.min(longMax, Math.max(G.plate.min, cell * (0.55 + rnd() * 0.95)));
      b = Math.max(G.plate.min * 0.5, a * (G.plate.slim[0] + rnd() * (G.plate.slim[1] - G.plate.slim[0]))); t = 0.006;
    }
    data[o] = u; data[o + 1] = v; data[o + 2] = a; data[o + 3] = b; data[o + 4] = t;
    data[o + 5] = blast ? rnd() * 0.02 : Math.min(G.delay.max, G.delay.base + dist * G.delay.perM) + rnd() * G.delay.jitter;
    data[o + 6] = dist < G.speed.nearR ? 1 : 0; data[o + 7] = kind;
  }
  return { n, data };
}

// A crack card of `size` m centred (cu, cv) on a pane w x h: the part of the unit quad (-0.5 .. 0.5) on the pane.
export function clipRect(cu, cv, size, w, h, out = [0, 0, 0, 0]) {
  const hw = w / 2, hh = h / 2, s = Math.max(size, 1e-6);
  out[0] = Math.max(-0.5, (-hw - cu) / s); out[1] = Math.max(-0.5, (-hh - cv) / s);
  out[2] = Math.min(0.5, (hw - cu) / s); out[3] = Math.min(0.5, (hh - cv) / s);
  if (out[2] < out[0]) out[2] = out[0];
  if (out[3] < out[1]) out[3] = out[1];
  return out;
}

// Height in metres of the glass left standing along the frame: the limit the card's shader works under
// (src/destruct_pane_mat.js); a blast leaves crumbs, tempered glass a row of dice.
export function fringeDepth(w, h, tempered, blast) {
  const F = G.fringe;
  if (tempered) return Math.min(F.tempered, F.share * Math.min(w, h)) * (blast ? 0.5 : 1);
  return Math.min(F.depth, F.share * Math.min(w, h)) * (blast ? F.blast : 1);
}
