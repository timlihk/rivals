// Weathering and trim colours for the heavy vehicles. The paint material (vehicle_paint.js) does the
// fine noise itself; here every vertex gets the story: aux = (dirt, flake, wear) from where it is on
// the truck (height, wheel spray, upward faces collect dust, edges chip, tipper floors are bare), and
// trim pieces get roughness / metalness / glow (or a negative glow = a dust film). Pure functions.
import * as THREE from 'three';
import { vgeo, lin } from './vehicle_mesh.js';
import { fbm } from './vehicle_look.js';

// Trim colours: [linear rgb, aux (roughness, metalness, glow or -dust)].
export const K = {
  black: [lin([0.05, 0.05, 0.05]), [0.75, 0, 0]], gloss: [lin([0.03, 0.03, 0.035]), [0.3, 0, 0]],
  rubber: [lin([0.04, 0.04, 0.04]), [0.9, 0, 0]], seal: [lin([0.025, 0.025, 0.025]), [0.6, 0, 0]],
  chrome: [lin([0.8, 0.8, 0.81]), [0.12, 1, 0]], steel: [lin([0.45, 0.46, 0.47]), [0.42, 0.85, -0.25]],
  alu: [lin([0.68, 0.69, 0.7]), [0.32, 0.9, 0]], aluDull: [lin([0.6, 0.61, 0.62]), [0.5, 0.8, -0.3]],
  chassis: [lin([0.09, 0.09, 0.095]), [0.6, 0.3, -0.45]], chassisMud: [lin([0.09, 0.085, 0.08]), [0.75, 0.2, -0.8]],
  dark: [lin([0.06, 0.06, 0.06]), [0.6, 0.2, -0.3]], mesh: [lin([0.02, 0.02, 0.02]), [0.55, 0.4, -0.2]],
  bumper: [lin([0.1, 0.1, 0.105]), [0.7, 0, -0.35]],
  grilleBack: [lin([0.012, 0.012, 0.012]), [0.9, 0, 0]],
  // lamps: a dark smoked lens over a brighter reflector; glow only at night
  lensClear: [lin([0.16, 0.17, 0.18]), [0.06, 0.2, 0.8]], reflector: [lin([0.75, 0.76, 0.77]), [0.1, 1, 0.6]],
  lensRed: [lin([0.3, 0.02, 0.015]), [0.08, 0.1, 0.9]], lensAmber: [lin([0.55, 0.24, 0.02]), [0.08, 0.1, 0.4]],
  beacon: [lin([0.75, 0.32, 0.02]), [0.12, 0, 0.4]], marker: [lin([0.65, 0.3, 0.02]), [0.1, 0, 0.4]],
  fabric: [lin([0.12, 0.115, 0.11]), [0.95, 0, 0]], dash: [lin([0.05, 0.05, 0.055]), [0.65, 0, 0]],
  liner: [lin([0.2, 0.2, 0.19]), [0.9, 0, 0]], linerDark: [lin([0.07, 0.07, 0.072]), [0.85, 0, 0]], floorMat: [lin([0.06, 0.06, 0.06]), [0.95, 0, -0.5]],
  oil: [lin([0.018, 0.015, 0.012]), [0.18, 0, 0]], oilOld: [lin([0.05, 0.04, 0.03]), [0.45, 0, -0.2]],
  tread: [lin([0.38, 0.38, 0.38]), [0.45, 0.85, -0.55]], wearPlate: [lin([0.56, 0.55, 0.53]), [0.42, 0.85, -0.45]], rust: [lin([0.2, 0.08, 0.03]), [0.9, 0.1, 0]],
  flap: [lin([0.04, 0.04, 0.04]), [0.85, 0, -0.75]], tyreDust: [lin([0.045, 0.045, 0.045]), [0.9, 0, -0.55]],
  rimDust: [lin([0.33, 0.34, 0.35]), [0.5, 0.6, -0.6]],
};
export const trim = (P, g, k) => { P.trim.push(vgeo(g, K[k][0], K[k][1])); return g; };
// Clear lamp lens in the glass material, so the reflector behind it shows (dusty, slightly smoked).
export const lens = (P, g, dust = 0.25) => { P.glass.push(vgeo(g, [0.32, 0.33, 0.34], [0, dust, 0.85])); return g; };

const cl = (v) => Math.min(1, Math.max(0, v));
// A painter: fn(p [x, y, z], n [x, y, z], edge 0..1) -> [dirt, flake, wear]; reads the geometry's
// `edge` attribute (if any) before vgeo drops it.
// cap: highest wear allowed (distance shells pass ~0.25: their big triangles would smear chips).
export function painter(P, rgb, fn, cap = 1) {
  const col = lin(rgb);
  return (g, extra = null) => {
    if (!g.attributes.normal) g.computeVertexNormals();
    const e = g.attributes.edge ? Array.from(g.attributes.edge.array) : null;
    const v = vgeo(g, col, [0, 0, 0]), p = v.attributes.position, n = v.attributes.normal, a = v.attributes.aux;
    for (let i = 0; i < p.count; i++) {
      const pp = [p.getX(i), p.getY(i), p.getZ(i)], nn = [n.getX(i), n.getY(i), n.getZ(i)];
      const w = (extra || fn)(pp, nn, e ? e[i] : 0);
      a.setXYZ(i, cl(w[0]), cl(w[1]), Math.min(cap, cl(w[2])));
    }
    P.paint.push(v);
    return v;
  };
}

// Mud spray behind and round a wheel at (ax, r) seen from the side: 1 at the tread, 0 far away.
export const spray = (x, y, ax, r) => cl(1 - (Math.hypot(x - ax, y - r) - r * 0.95) / (r * 0.9));

// Generic heavy-truck weathering: dirt rises towards the ground and round the wheels, upward faces
// hold dust, edges chip. o: { ground (m where the dirt fades out), axles [x], r (tyre radius),
// dirt, wear (base levels), chip (edge wear gain) }.
export function weather(o) {
  const ground = o.ground ?? 1.6, axles = o.axles || [], r = o.r || 0.5, base = o.dirt ?? 0.15, wb = o.wear ?? 0.12, chip = o.chip ?? 0.5;
  return ([x, y, z], [, ny], e) => {
    const nz = fbm(x * 1.7 + 3, y * 1.9, z * 1.7), nf = fbm(x * 5.1, y * 5.3 + 2, z * 5.1);
    let d = base + cl((ground - y) / ground) ** 1.3 * 0.75;
    for (const ax of axles) d += spray(x, y, ax, r) * 0.55;
    if (ny > 0.55) d += (ny - 0.55) * 0.5;                       // settled dust on top faces
    if (ny < -0.5) d += 0.25;                                     // undersides are filthy
    d += (nz - 0.5) * 0.35;
    let w = wb + (nz - 0.5) * 0.1 + e * chip * (0.75 + nf * 0.5);
    if (y < ground * 0.6) w += 0.08 * e;                          // low edges take stone chips
    return [d, 0, w];
  };
}

// Dark oil run-off: a few drip streaks hanging down from (x, y, z) on a plane facing `dir`
// ('x' | '-x' | 'z' | '-z'); fresh (glossy) streaks with an older matt halo. seed varies the drips.
export function oilStain(P, x, y, z, dir, w = 0.25, len = 0.5, seed = 1) {
  const ax = dir.endsWith('x') ? 'x' : 'z', s = dir.startsWith('-') ? -1 : 1, off = 0.004;
  const put = (u, top, bot, half, k) => {
    const g = new THREE.BufferGeometry();
    const pts = [[u - half, top], [u + half, top], [u + half * 0.5, bot], [u - half * 0.5, bot]];
    const P3 = pts.map(([uu, yy]) => (ax === 'x' ? [x + s * off * (k === 'oil' ? 2 : 1), yy, z + uu] : [x + uu, yy, z + s * off * (k === 'oil' ? 2 : 1)]));
    g.setAttribute('position', new THREE.Float32BufferAttribute(P3.flat(), 3));
    const n = ax === 'x' ? [s, 0, 0] : [0, 0, s];
    g.setAttribute('normal', new THREE.Float32BufferAttribute([...n, ...n, ...n, ...n], 3));
    const flipW = ax === 'x' ? s < 0 : s > 0; // [0, 1, 2] faces +x (u along z) or -z (u along x)
    g.setIndex(flipW ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]);
    trim(P, g, k);
  };
  put(0, y, y - len * 0.55, w / 2, 'oilOld');
  const n = 3 + Math.floor(fbm(seed, 1, 2) * 3);
  for (let k = 0; k < n; k++) {
    const h = fbm(seed * 3.1 + k, k * 1.7, 0.5);
    put((h - 0.5) * w * 0.8, y + 0.01, y - len * (0.35 + h * 0.65), 0.012 + 0.018 * fbm(k, seed, 3), 'oil');
  }
}
