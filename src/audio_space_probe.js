// The space around a shooter, for the recorded gun tails (src/audio_events.js): open field, urban street
// (slapback off walls), indoor hall or small room. A few physics rays (sky above, walls around) per 2 m cell,
// cached per cell and refreshed at most SPACE_PROBE.perFrame cells per frame from AudioSys.update. A shot
// only reads the cache and never casts a ray; an unprobed cell answers from the weather shelter grid and the
// map's outdoor type until its turn comes.
import { SPACE_PROBE, SPACE, TAILS } from './config_audio.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const UP = [[0, 1, 0], [0.57, 0.82, 0], [-0.29, 0.82, 0.5], [-0.29, 0.82, -0.5]];
const AROUND = [];
for (let i = 0; i < SPACE_PROBE.dirs; i++) { const a = (i / SPACE_PROBE.dirs) * Math.PI * 2; AROUND.push([Math.cos(a), 0, Math.sin(a)]); }

// weights { open, urban, indoor, room } (sum 1) from cover (0..1, share of up rays that hit) and the distances
// of the horizontal rays that hit a wall within SPACE_PROBE.reach (misses are not listed)
export function classifySpace(cover, walls, n, out = {}) {
  const S = SPACE_PROBE;
  let sum = 0;
  for (let i = 0; i < walls.length; i++) sum += walls[i];
  const mean = (sum + (n - walls.length) * S.reach) / Math.max(1, n);
  const enclosure = walls.length / Math.max(1, n);
  const roomy = clamp01((mean - S.room) / (S.hall - S.room));          // 0 small room .. 1 hall
  const inside = clamp01((cover - (S.cover - 0.35)) / 0.35) * clamp01(enclosure / 0.5);
  const urban = clamp01((enclosure - S.street) / 0.4);
  out.room = inside * (1 - roomy);
  out.indoor = inside * roomy;
  out.urban = (1 - inside) * urban;
  out.open = (1 - inside) * (1 - urban);
  return out;
}

// weights when no probe has run yet: the shelter grid's indoor share and the map's outdoor reverb type
export function guessSpace(srcIn, outdoor, out = {}) {
  const urb = outdoor === 'street' || outdoor === 'yard' ? 0.6 : 0;
  out.room = 0; out.indoor = srcIn; out.urban = (1 - srcIn) * urb; out.open = (1 - srcIn) * (1 - urb);
  return out;
}

// room-dependent early-reflection delay from the second-smallest valid wall hit, blended toward fallback by enclosure
export function reflectionDelay(walls, n, fallback = TAILS.delay, out = {}) {
  const S = SPACE_PROBE, count = walls.length;
  const enclosure = clamp01(count / Math.max(1, n));
  if (!count) {
    out.wallDist = S.reach;
    out.enclosure = 0;
    out.delay = fallback;
    return out;
  }
  let m1 = Infinity, m2 = Infinity;
  for (let i = 0; i < count; i++) {
    const d = walls[i];
    if (d < m1) { m2 = m1; m1 = d; } else if (d < m2) m2 = d;
  }
  const wallDist = count >= 2 ? m2 : m1;
  const raw = (2 * wallDist) / SPACE.c;
  const clamped = Math.max(S.delayMin, Math.min(S.delayMax, raw));
  out.wallDist = wallDist;
  out.enclosure = enclosure;
  out.delay = fallback + (clamped - fallback) * enclosure;
  return out;
}

const HIT = { t: 0 };

export class SpaceProbe {
  constructor() {
    this.cells = new Map();   // cell key -> { w, t, wallDist, enclosure, delay }
    this.want = new Map();    // cell key -> [x, y, z]
    this.rays = 0; this.probes = 0;
    this._walls = [];
    this._warm = { active: false, k: 0, x: 0, y: 0, z: 0 };
    this._meta = { wallDist: SPACE_PROBE.reach, enclosure: 0, delay: TAILS.delay };
  }

  static key(x, y, z) { return (Math.round(x / 2) * 131 + Math.round(z / 2)) * 64 + Math.round(y / 3); }

  // request warming of a cell (e.g. listener's own cell) without casting rays synchronously
  warm(x, y, z, now) {
    const k = SpaceProbe.key(x, y, z), c = this.cells.get(k);
    if (!c || now - c.t > SPACE_PROBE.ttl) {
      const w = this._warm;
      w.active = true; w.k = k; w.x = x; w.y = y; w.z = z;
    }
  }

  // cached weights for a source at (x, y, z) copied into out, or null (queued for a probe); now: ctx time
  read(x, y, z, now, out, meta = null) {
    const k = SpaceProbe.key(x, y, z), c = this.cells.get(k);
    if (!c || now - c.t > SPACE_PROBE.ttl) { if (!this.want.has(k)) this.want.set(k, [x, y, z]); }
    if (!c) return null;
    out.open = c.w.open; out.urban = c.w.urban; out.indoor = c.w.indoor; out.room = c.w.room;
    if (meta) {
      meta.wallDist = c.wallDist;
      meta.enclosure = c.enclosure;
      meta.delay = c.delay;
      meta.probed = true;
    }
    return out;
  }

  // run the waiting probes, at most SPACE_PROBE.perFrame (per frame from AudioSys.update)
  update(physics, now) {
    if (!physics || (!this.want.size && !this._warm.active)) return;
    let n = 0;
    if (this._warm.active && n < SPACE_PROBE.perFrame) {
      const wm = this._warm;
      wm.active = false;
      this.want.delete(wm.k);
      this._store(wm.k, wm.x, wm.y, wm.z, physics, now);
      n++;
    }
    for (const [k, p] of this.want) {
      if (n++ >= SPACE_PROBE.perFrame) break;
      this.want.delete(k);
      this._store(k, p[0], p[1], p[2], physics, now);
    }
  }

  _store(k, x, y, z, physics, now) {
    const w = this.probe(physics, x, y, z, {});
    const m = this._meta;
    const c = this.cells.get(k);
    if (c) {
      c.w = w; c.t = now;
      c.wallDist = m.wallDist; c.enclosure = m.enclosure; c.delay = m.delay;
    } else {
      if (this.cells.size >= SPACE_PROBE.keep) this.cells.delete(this.cells.keys().next().value);
      this.cells.set(k, { w, t: now, wallDist: m.wallDist, enclosure: m.enclosure, delay: m.delay });
    }
  }

  // cast the rays at one point (eye height above y) and classify
  probe(physics, x, y, z, out) {
    const S = SPACE_PROBE, oy = y + S.eye, walls = this._walls;
    let up = 0;
    for (const d of UP) { this.rays++; if (physics.raycast(x, oy, z, d[0], d[1], d[2], S.up, HIT)) up++; }
    walls.length = 0;
    for (const d of AROUND) { this.rays++; if (physics.raycast(x, oy, z, d[0], d[1], d[2], S.reach, HIT)) walls.push(HIT.t); }
    this.probes++;
    reflectionDelay(walls, AROUND.length, TAILS.delay, this._meta);
    return classifySpace(up / UP.length, walls, AROUND.length, out);
  }

  clear() { this.cells.clear(); this.want.clear(); this._warm.active = false; }
}
