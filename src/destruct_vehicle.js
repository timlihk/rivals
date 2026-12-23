// Breakable parts of the kit cars (pure maths, no THREE; tests in test/destruct.test.mjs). Vehicle space:
// x forward, y up, z to the right, ground at 0 (src/vehicle_types.js). A car has its windows (windscreen
// 'ws', rear screen 'rs', side windows 'side<k><L|R>'), four tyres (corner 0 front-left .. 3 rear-right,
// as src/vehicle_car.js carWheels) and its head / tail lamps. Each part carries a bit for the shaders
// (src/vehicle_paint.js reads them per instance): windows 0 ws, 1 rs, 2..4 left side k, 5..7 right side k,
// 8 head lamps, 9 tail lamps. Parts that the car's look already has broken (vr.broken windows, the flat or
// missing wheel) are left out.
export const BIT = { ws: 0, rs: 1, head: 8, tail: 9 };
export const sideBit = (k, right) => (right ? 5 : 2) + k;

// height of a [x, y] profile (x descending, as spec.top / spec.belt) at x
export function profileAt(pts, x) {
  if (x >= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (x >= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; return y1 + (y0 - y1) * (x - x1) / (x0 - x1); }
  }
  return pts[pts.length - 1][1];
}

const box = (x0, y0, z0, x1, y1, z1) => ({ minX: Math.min(x0, x1), minY: y0, minZ: Math.min(z0, z1), maxX: Math.max(x0, x1), maxY: y1, maxZ: Math.max(z0, z1) });

// The parts of one car: [{ key, kind: 'vglass' | 'tyre' | 'lamp', bit, corner?, box (vehicle space) }]
export function carParts(spec, vr = {}) {
  const G = spec.glass, hw = spec.W / 2, hl = spec.L / 2, out = [], broken = vr.broken || [];
  const roof = (x) => profileAt(spec.top, x), belt = (x) => profileAt(spec.belt, x);
  const win = (key, bit, x0, x1, z0, z1) => {
    if (broken.includes(key)) return;
    out.push({ key, kind: 'vglass', bit, box: box(x0, Math.min(belt(x0), belt(x1)), z0, x1, Math.max(roof(x0), roof(x1)) + 0.02, z1) });
  };
  win('ws', BIT.ws, G.ws[0], G.ws[1], -hw + 0.08, hw - 0.08);
  if (G.rs) win('rs', BIT.rs, G.rs[0], G.rs[1], -hw + 0.08, hw - 0.08);
  G.side.forEach((r, k) => {
    for (const right of [false, true]) win('side' + k + (right ? 'R' : 'L'), sideBit(k, right), r[0], r[1], right ? hw - 0.25 : -hw, right ? hw : -hw + 0.25);
  });
  const { r, w } = spec.tyre;
  spec.axles.forEach((ax, a) => {
    for (const right of [false, true]) {
      const corner = a * 2 + (right ? 1 : 0);
      if (vr.flat === corner || vr.blocks === corner) continue;
      out.push({ key: 'tyre' + corner, kind: 'tyre', corner, bit: -1, box: box(ax - r, 0, right ? hw - w - 0.05 : -hw, ax + r, 2 * r, right ? hw : -hw + w + 0.05) });
    }
  });
  out.push({ key: 'head', kind: 'lamp', bit: BIT.head, box: box(hl - 0.32, 0.5, -hw, hl + 0.05, 0.95, hw) });
  out.push({ key: 'tail', kind: 'lamp', bit: BIT.tail, box: box(-hl - 0.05, 0.55, -hw, -hl + 0.3, 1.0, hw) });
  return out;
}

// x boundaries between the side windows (front to back), for the glass shader; -99 where there is none
export function sideSplits(spec) {
  const s = spec.glass.side, out = [-99, -99];
  for (let k = 0; k < Math.min(2, s.length - 1); k++) out[k] = (s[k][0] + s[k + 1][1]) / 2;
  return out;
}

// Which part a bullet that met the car's collision box at local point (x, y, z), face normal (nx, ny, nz)
// went into: a part key, or null for bodywork.
export function classifyCarHit(spec, x, y, z, nx, ny, nz) {
  const G = spec.glass, hl = spec.L / 2, { r } = spec.tyre;
  const roof = profileAt(spec.top, Math.max(-hl, Math.min(hl, x))), belt = profileAt(spec.belt, Math.max(-hl, Math.min(hl, x)));
  const side = Math.abs(nz) > 0.5, right = z > 0;
  if (side && y < 2 * r + 0.04) {
    for (let a = 0; a < spec.axles.length; a++) if (Math.abs(x - spec.axles[a]) < r + 0.06) return 'tyre' + (a * 2 + (right ? 1 : 0));
  }
  if (Math.abs(x) > hl - 0.32 && y > 0.5 && y < 0.95 && Math.abs(z) > 0.25 && !(ny > 0.5)) return x > 0 ? 'head' : 'tail';
  const inR = (rg) => rg && x >= Math.min(rg[0], rg[1]) - 0.04 && x <= Math.max(rg[0], rg[1]) + 0.04;
  if (ny > 0.5) return inR(G.ws) ? 'ws' : inR(G.rs) ? 'rs' : null;
  if (Math.abs(nx) > 0.5) {
    if (nx > 0) return y > profileAt(spec.top, G.ws[1]) - 0.02 && y < profileAt(spec.top, G.ws[0]) + 0.05 ? 'ws' : null;
    return G.rs && y > profileAt(spec.top, G.rs[0]) - 0.02 && y < profileAt(spec.top, G.rs[1]) + 0.05 ? 'rs' : null;
  }
  if (side && y > belt && y < roof + 0.03) {
    for (let k = 0; k < G.side.length; k++) if (inR(G.side[k])) return 'side' + k + (right ? 'R' : 'L');
  }
  return null;
}

// Where on the glass a bullet that met the box at local p (direction d) lands: the point pushed along d
// onto the glass's own plane (side glass leans in by the tumblehome; screens are raked), for the crack.
export function glassPoint(spec, key, p, d) {
  const hw = spec.W / 2, G = spec.glass;
  let t = 0;
  if (key.startsWith('side')) {
    const right = key.endsWith('R'), belt = profileAt(spec.belt, p.x);
    const zg = (hw - (spec.tuck || 0.05)) - Math.tan(spec.tumble || 0.4) * Math.max(0, p.y - belt);
    const target = right ? zg : -zg;
    if (Math.abs(d.z) > 1e-3) t = (target - p.z) / d.z;
  } else {
    const rg = key === 'ws' ? G.ws : G.rs;
    if (!rg) return p;
    const xa = rg[0], xb = rg[1], ya = profileAt(spec.top, xa), yb = profileAt(spec.top, xb);
    // plane through (xa, ya) and (xb, yb), normal in the x-y plane
    const ex = xb - xa, ey = yb - ya, nx = -ey, ny = ex;
    const den = nx * d.x + ny * d.y;
    if (Math.abs(den) > 1e-4) t = (nx * (xa - p.x) + ny * (ya - p.y)) / den;
  }
  t = Math.max(0, Math.min(0.6, t));
  return { x: p.x + d.x * t, y: p.y + d.y * t, z: p.z + d.z * t };
}

// Settle toward flat corners (set of corner numbers): { dy, rx, rz } for a rotation about x (roll), z
// (pitch) and a drop, applied in vehicle space (src/destruct_cars.js turns it into the instance matrix).
import { DESTRUCT as D } from './config_world.js';

export function tiltFor(spec, flats, drop) {
  if (!flats.size) return { dy: 0, rx: 0, rz: 0 };
  const h = [0, 1, 2, 3].map((k) => (flats.has(k) ? -drop : 0));
  const front = (h[0] + h[1]) / 2, rear = (h[2] + h[3]) / 2, left = (h[0] + h[2]) / 2, rightH = (h[1] + h[3]) / 2;
  const wb = spec.axles[0] - spec.axles[spec.axles.length - 1], track = spec.W - spec.tyre.w;
  const dy = (h[0] + h[1] + h[2] + h[3]) / 4;
  // a degenerate wheelbase or track (a one-axle or hand-made spec) has no tilt to give: dividing by it would
  // put NaN into the car's instance matrix, and a NaN matrix takes every triangle of that car off the screen
  return { dy, rz: Math.abs(wb) > 1e-3 ? (front - rear) / wb : 0, rx: Math.abs(track) > 1e-3 ? -(rightH - left) / track : 0 };
}

export function createTiltSpring() {
  return { dy: 0, rx: 0, rz: 0, vdy: 0, vrx: 0, vrz: 0, tdy: 0, trx: 0, trz: 0, active: false };
}

export function setTiltTarget(sp, target, silent = false, cfg = D.tyreSpring) {
  sp.tdy = target.dy; sp.trx = target.rx; sp.trz = target.rz;
  if (silent) {
    sp.dy = target.dy; sp.rx = target.rx; sp.rz = target.rz;
    sp.vdy = sp.vrx = sp.vrz = 0;
    sp.active = false;
    return sp;
  }
  const ddy = target.dy - sp.dy, drx = target.rx - sp.rx, drz = target.rz - sp.rz;
  if (Math.abs(ddy) > 1e-6) sp.vdy += Math.sign(ddy) * Math.abs(cfg.kickVy);
  sp.vrx += drx * cfg.kickRot;
  sp.vrz += drz * cfg.kickRot;
  sp.active = true;
  return sp;
}

export function stepTiltSpring(sp, dt, cfg = D.tyreSpring) {
  if (!sp.active || !(dt > 0)) return false;
  const stepMax = cfg.maxSubStep || 1 / 60;
  const clamped = Math.min(dt, 0.1);
  const n = Math.max(1, Math.ceil(clamped / stepMax));
  const h = clamped / n;
  const w2 = cfg.omega * cfg.omega, c = 2 * cfg.zeta * cfg.omega;
  for (let i = 0; i < n; i++) {
    sp.vdy += (-w2 * (sp.dy - sp.tdy) - c * sp.vdy) * h;
    sp.dy += sp.vdy * h;
    sp.vrx += (-w2 * (sp.rx - sp.trx) - c * sp.vrx) * h;
    sp.rx += sp.vrx * h;
    sp.vrz += (-w2 * (sp.rz - sp.trz) - c * sp.vrz) * h;
    sp.rz += sp.vrz * h;
  }
  const pe = cfg.epsPos, ve = cfg.epsVel;
  if (Math.abs(sp.dy - sp.tdy) < pe && Math.abs(sp.rx - sp.trx) < pe && Math.abs(sp.rz - sp.trz) < pe &&
      Math.abs(sp.vdy) < ve && Math.abs(sp.vrx) < ve && Math.abs(sp.vrz) < ve) {
    sp.dy = sp.tdy; sp.rx = sp.trx; sp.rz = sp.trz;
    sp.vdy = sp.vrx = sp.vrz = 0;
    sp.active = false;
  }
  return true;
}

export function wreckSmokeProfile(age, cfg = D.wreckSmoke) {
  if (!(age >= 0) || age >= cfg.totalDur) return { active: false, smokeScale: 0, alphaScale: 0, emberScale: 0, warmScale: 0 };
  if (age <= cfg.emberDur) {
    const f = cfg.emberDur > 0 ? age / cfg.emberDur : 1;
    return { active: true, smokeScale: 1, alphaScale: 1, emberScale: 1 - 0.5 * f, warmScale: 1 - f };
  }
  const span = Math.max(1e-3, cfg.totalDur - cfg.emberDur);
  const u = Math.min(1, (age - cfg.emberDur) / span);
  return {
    active: true,
    smokeScale: 1 + (cfg.thinRateMul - 1) * u,
    alphaScale: 1 + (cfg.thinAlphaMul - 1) * u,
    emberScale: 0,
    warmScale: 0,
  };
}

export function hoodPoint(spec, cfg = D.wreckSmoke) {
  const x = spec?.axles?.length ? spec.axles[0] : (spec?.L || 4) * 0.28;
  const y = spec?.belt ? profileAt(spec.belt, x) + cfg.hoodLift : 0.95;
  return { x, y, z: 0 };
}
