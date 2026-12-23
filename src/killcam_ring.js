// The kill replay's rolling history (pure: no THREE, no DOM; tests in test/killcam_ring.test.mjs). All storage
// is allocated once: typed arrays written in place, so recording makes no garbage.
//   createRing(o)                  { cap samples, slots, items, events } -> ring
//   slotFor(ring, id, now, keep)   the slot of combatant id (a free or long-unseen slot on first sight), -1 if full
//   beginSample(ring, t)           opens the next sample at time t and returns its index
//   writePose(ring, i, slot, src)  one combatant's pose in sample i (src: { flags, x, y, z, yaw, pitch, ex, ey, ez,
//                                  vx, vz, crouch, gun, dx, dy, dz, dyaw, dpitch }; F_* flags below)
//   writeItem(ring, i, x, y, z, owner, kind)  a grenade / rocket in flight in sample i
//   pushEvent(ring, t, type, owner, x, y, z, dx, dy, dz, code)  a shot (dir) or a blast (EV_*)
//   span(ring, t, out)             { i0, i1, f }: the two samples around t and the blend, false outside the history
//   poseAt(ring, slot, t, out)     the interpolated pose (angles the short way round), false when not present
//   eventsIn(ring, t0, t1, fn)     calls fn(ring, k) for every event with t0 < t <= t1, oldest first
export const F_PRESENT = 1, F_ALIVE = 2, F_GROUND = 4, F_DRONE = 8, F_FLAG = 16; // F_FLAG: carries the enemy flag (CTF)
export const EV_SHOT = 1, EV_BLAST = 2;
export const POSE = ['flags', 'x', 'y', 'z', 'yaw', 'pitch', 'ex', 'ey', 'ez', 'vx', 'vz', 'crouch', 'gun', 'dx', 'dy', 'dz', 'dyaw', 'dpitch'];
const NF = POSE.length, NI = 5, NE = 11;
const ANGLES = new Set(['yaw', 'pitch', 'dyaw', 'dpitch']);
const DISCRETE = new Set(['flags', 'gun']);
const TAU = Math.PI * 2;

export function createRing({ cap, slots, items, events }) {
  return {
    cap, slots, nItems: items, nEvents: events,
    t: new Float64Array(cap), head: -1, count: 0,
    ids: new Int32Array(slots), seen: new Float64Array(slots).fill(-Infinity),
    pose: new Float32Array(cap * slots * NF),
    item: new Float32Array(cap * items * NI), itemN: new Uint8Array(cap),
    ev: new Float64Array(events * NE), evHead: -1, evCount: 0,
  };
}

export function clearRing(r) {
  r.head = -1; r.count = 0; r.evHead = -1; r.evCount = 0;
  r.ids.fill(0); r.seen.fill(-Infinity); r.pose.fill(0); r.itemN.fill(0);
}

export function slotFor(r, id, now, keep) {
  let free = -1;
  for (let s = 0; s < r.slots; s++) {
    if (r.ids[s] === id) { r.seen[s] = now; return s; }
    if (free < 0 && (r.ids[s] === 0 || now - r.seen[s] > keep)) free = s;
  }
  if (free < 0) return -1;
  // a reused slot must not carry the old combatant's poses into the new one's history
  for (let i = 0; i < r.cap; i++) r.pose[(i * r.slots + free) * NF] = 0;
  r.ids[free] = id; r.seen[free] = now;
  return free;
}

export function beginSample(r, t) {
  r.head = (r.head + 1) % r.cap;
  if (r.count < r.cap) r.count++;
  r.t[r.head] = t;
  r.itemN[r.head] = 0;
  const base = r.head * r.slots * NF;
  for (let s = 0; s < r.slots; s++) r.pose[base + s * NF] = 0; // nobody present until written
  return r.head;
}

export function writePose(r, i, slot, src) {
  const o = (i * r.slots + slot) * NF;
  for (let k = 0; k < NF; k++) { const v = src[POSE[k]]; r.pose[o + k] = Number.isFinite(v) ? v : 0; }
  r.pose[o] = (src.flags | 0) | F_PRESENT;
}

export function writeItem(r, i, x, y, z, owner, kind) {
  const n = r.itemN[i];
  if (n >= r.nItems) return false;
  const o = (i * r.nItems + n) * NI;
  r.item[o] = x; r.item[o + 1] = y; r.item[o + 2] = z; r.item[o + 3] = owner; r.item[o + 4] = kind;
  r.itemN[i] = n + 1;
  return true;
}

export function pushEvent(r, t, type, owner, x, y, z, dx, dy, dz, code) {
  r.evHead = (r.evHead + 1) % r.nEvents;
  if (r.evCount < r.nEvents) r.evCount++;
  const o = r.evHead * NE, e = r.ev;
  e[o] = t; e[o + 1] = type; e[o + 2] = owner; e[o + 3] = x; e[o + 4] = y; e[o + 5] = z;
  e[o + 6] = dx; e[o + 7] = dy; e[o + 8] = dz; e[o + 9] = code; e[o + 10] = 0;
}

// field of event k (an index into the event store, as eventsIn passes it)
export const evField = (r, k, f) => r.ev[k * NE + f];
export const EVF = { t: 0, type: 1, owner: 2, x: 3, y: 4, z: 5, dx: 6, dy: 7, dz: 8, code: 9 };

// sample index n steps back from the newest (0 = newest)
const back = (r, n) => (r.head - n + r.cap * 2) % r.cap;

export function span(r, t, out) {
  if (!r.count) return false;
  const oldest = back(r, r.count - 1);
  if (t < r.t[oldest] || t > r.t[r.head]) return false;
  // newest first: replay times are close to the newest samples
  for (let n = 0; n < r.count - 1; n++) {
    const i1 = back(r, n), i0 = back(r, n + 1);
    if (r.t[i0] <= t) {
      const dt = r.t[i1] - r.t[i0];
      out.i0 = i0; out.i1 = i1; out.f = dt > 0 ? (t - r.t[i0]) / dt : 1;
      return true;
    }
  }
  out.i0 = out.i1 = r.head; out.f = 0;
  return true;
}

function angleMix(a, b, f) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
  return a + d * f;
}

const _sp = { i0: 0, i1: 0, f: 0 };
export function poseAt(r, slot, t, out) {
  if (slot < 0 || !span(r, t, _sp)) return false;
  const a = (_sp.i0 * r.slots + slot) * NF, b = (_sp.i1 * r.slots + slot) * NF, P = r.pose;
  const pa = P[a] & F_PRESENT, pb = P[b] & F_PRESENT;
  if (!pa && !pb) return false;
  // present in only one of the two: hold that one (a join or a leave between the samples)
  const A = pa ? a : b, B = pb ? b : a, f = pa && pb ? _sp.f : 0;
  for (let k = 0; k < NF; k++) {
    const name = POSE[k], x = P[A + k], y = P[B + k];
    if (DISCRETE.has(name)) out[name] = f < 0.5 ? x : y;
    else out[name] = ANGLES.has(name) ? angleMix(x, y, f) : x + (y - x) * f;
  }
  // a jump of the body between two samples (a respawn) is never blended across
  if (Math.hypot(P[B + 1] - P[A + 1], P[B + 3] - P[A + 3]) > 6) for (let k = 1; k < NF; k++) if (!DISCRETE.has(POSE[k])) out[POSE[k]] = f < 0.5 ? P[A + k] : P[B + k];
  return true;
}

export function eventsIn(r, t0, t1, fn) {
  for (let n = r.evCount - 1; n >= 0; n--) {
    const k = (r.evHead - n + r.nEvents * 2) % r.nEvents, t = r.ev[k * NE];
    if (t > t0 && t <= t1) fn(r, k);
  }
}

// items of the sample nearest t: calls fn(x, y, z, owner, kind) for each
export function itemsAt(r, t, fn) {
  if (!span(r, t, _sp)) return 0;
  const i = _sp.f < 0.5 ? _sp.i0 : _sp.i1, n = r.itemN[i];
  for (let k = 0; k < n; k++) {
    const o = (i * r.nItems + k) * NI;
    fn(r.item[o], r.item[o + 1], r.item[o + 2], r.item[o + 3], r.item[o + 4]);
  }
  return n;
}

// the newest time the history holds for slot (-Infinity when never present)
export function lastSeenIn(r, slot) {
  for (let n = 0; n < r.count; n++) {
    const i = back(r, n);
    if (r.pose[(i * r.slots + slot) * NF] & F_PRESENT) return r.t[i];
  }
  return -Infinity;
}

export function slotOf(r, id) {
  for (let s = 0; s < r.slots; s++) if (r.ids[s] === id) return s;
  return -1;
}

// the oldest time in the history (Infinity when empty)
export const oldestT = (r) => (r.count ? r.t[back(r, r.count - 1)] : Infinity);
