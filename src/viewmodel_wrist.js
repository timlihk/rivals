// Wrist comfort for the first-person arms (pure maths on plain {x, y, z} vectors; no three.js needed).
// A hand is put on its grip by the weapon; the forearm then has to arrive at an angle a wrist can make. Two parts:
//   wristElbow   per frame: the elbow for a hand, as near the body's elbow as the wrist's range allows
//   seatSupport  once per weapon: turn a support hand about what it holds until the forearm lines up with it
// Hand axes (unit, world): F wrist -> knuckles, B out of the back of the hand, T toward the thumb.
// Wrist angles of the forearm direction d (elbow -> wrist) in those axes: flex = atan2(d.B, d.F) (+ bends the palm
// toward the forearm, - is extension), dev = atan2(d.T, d.F) (+ ulnar: the hand turns to the little finger).

const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// Wrist angles [flex, dev] (rad) of a forearm arriving along d.
export function wristAngles(d, F, B, T, out = [0, 0]) {
  const f = dot(d, F);
  out[0] = Math.atan2(dot(d, B), f); out[1] = Math.atan2(dot(d, T), f);
  return out;
}

// Keeps a part of the arm that the picture should not show (a shoulder, an elbow at rest) under the lower edge of the
// view. p: camera space (the eye at the origin looking down -z, +y up); tan: tangent of half the vertical field of
// view; margin: how far under the edge (m: the sleeve's radius and a little more). Lowers p.y in place; returns p.
export function underView(p, tan, margin) {
  const top = -(p.z < 0 ? -p.z : 0) * tan - margin;
  if (p.y > top) p.y = top;
  return p;
}

const _a = [0, 0];
// Elbow for a wrist at W whose forearm (length L) would like to come from `want`: the direction is brought inside
// lim = { flex, extend, ulnar, radial } (rad), so the wrist never bends further than a wrist can. Writes out.
export function wristElbow(W, F, B, T, want, L, lim, out) {
  let dx = W.x - want.x, dy = W.y - want.y, dz = W.z - want.z;
  const len = Math.hypot(dx, dy, dz) || 1;
  out.x = dx / len; out.y = dy / len; out.z = dz / len;
  wristAngles(out, F, B, T, _a);
  const flex = clamp(_a[0], -lim.extend, lim.flex), dev = clamp(_a[1], -lim.radial, lim.ulnar);
  const tb = Math.tan(flex), tt = Math.tan(dev);
  dx = F.x + B.x * tb + T.x * tt; dy = F.y + B.y * tb + T.y * tt; dz = F.z + B.z * tb + T.z * tt;
  const k = L / (Math.hypot(dx, dy, dz) || 1);
  out.x = W.x - dx * k; out.y = W.y - dy * k; out.z = W.z - dz * k;
  return out;
}

// Rotate v about unit axis k by a (Rodrigues), into out.
function turn(v, k, a, out) {
  const c = Math.cos(a), s = Math.sin(a), kv = dot(k, v) * (1 - c);
  const x = v.x * c + (k.y * v.z - k.z * v.y) * s + k.x * kv;
  const y = v.y * c + (k.z * v.x - k.x * v.z) * s + k.y * kv;
  out.z = v.z * c + (k.x * v.y - k.y * v.x) * s + k.z * kv; out.x = x; out.y = y;
  return out;
}

// A support hand may turn about what it holds: roll round the gripped axis A (through the grip point G) and yaw about
// its own palm normal (so the part lies diagonally across the palm, as a real hand takes a fore-end). Finds the pair
// that leaves the wrist nearest its rest angles for an elbow at `elbow`.
//   G, A: grip point and gripped axis (unit); F, B: the hand as authored; ts: thumb side (+1 / -1);
//   back, seat: wrist distance behind / above the grip point; opt = { roll, yaw: [min, max] (rad), step,
//   rest: [flex, dev] the wrist's easy angles, stiff: [roll, yaw] cost of turning away from the authored hold }
// Returns { roll, yaw, F, B, cost } (F, B plain objects).
export function seatSupport(G, A, F, B, ts, elbow, back, seat, opt) {
  const best = { roll: 0, yaw: 0, F: { ...F }, B: { ...B }, cost: Infinity };
  const f1 = { x: 0, y: 0, z: 0 }, b1 = { x: 0, y: 0, z: 0 }, f2 = { x: 0, y: 0, z: 0 }, t = { x: 0, y: 0, z: 0 }, d = { x: 0, y: 0, z: 0 };
  const W = { x: 0, y: 0, z: 0 }, ang = [0, 0], step = opt.step || 0.0873;
  // whole steps either side of the authored hold, so that hold itself is one of the candidates
  for (let i = Math.ceil(opt.roll[0] / step - 1e-6); i * step <= opt.roll[1] + 1e-6; i++) {
    const roll = i * step;
    turn(F, A, roll, f1); turn(B, A, roll, b1);
    for (let j = Math.ceil(opt.yaw[0] / step - 1e-6); j * step <= opt.yaw[1] + 1e-6; j++) {
      const yaw = j * step;
      turn(f1, b1, yaw, f2);
      t.x = (f2.y * b1.z - f2.z * b1.y) * ts; t.y = (f2.z * b1.x - f2.x * b1.z) * ts; t.z = (f2.x * b1.y - f2.y * b1.x) * ts;
      W.x = G.x - f2.x * back + b1.x * seat; W.y = G.y - f2.y * back + b1.y * seat; W.z = G.z - f2.z * back + b1.z * seat;
      d.x = W.x - elbow.x; d.y = W.y - elbow.y; d.z = W.z - elbow.z;
      const l = Math.hypot(d.x, d.y, d.z) || 1;
      d.x /= l; d.y /= l; d.z /= l;
      wristAngles(d, f2, b1, t, ang);
      const cost = (ang[0] - opt.rest[0]) ** 2 + (ang[1] - opt.rest[1]) ** 2 + opt.stiff[0] * roll * roll + opt.stiff[1] * yaw * yaw;
      if (cost < best.cost) { best.cost = cost; best.roll = roll; best.yaw = yaw; Object.assign(best.F, f2); Object.assign(best.B, b1); }
    }
  }
  return best;
}
