// The triangle soup a car is gathered into: two meshes (the opaque body with everything bolted to it, and the
// glazing), each vertex carrying its finish. colour: fixed (sRGB) or a zone to be filled with the car's own
// paint (1 body, 2 roof). uv: [a, kind] read by the car shader (src/hk_car_paint.js):
//   kind 0 plain (a = roughness), 1 lacquered paint (a = roughness under the dirt), 2 bright metal (a = roughness),
//   3 lit (a = strength), 4 cabin trim seen through the glass (a = roughness); glazing: a = opacity.
import * as THREE from 'three';

export const FINISH = {
  paint: { zone: 1, a: 0.16, k: 1 }, paint2: { zone: 2, a: 0.16, k: 1 },
  gap: { rgb: [0.012, 0.012, 0.014], a: 0.9, k: 0 }, plastic: { rgb: [0.045, 0.045, 0.05], a: 0.55, k: 0 }, trim: { rgb: [0.02, 0.02, 0.022], a: 0.22, k: 0 },
  rubber: { rgb: [0.035, 0.035, 0.037], a: 0.8, k: 0 }, tyre: { rgb: [0.06, 0.06, 0.062], a: 0.78, k: 0 }, dark: { rgb: [0.016, 0.016, 0.018], a: 0.95, k: 0 },
  mesh: { rgb: [0.02, 0.02, 0.022], a: 0.7, k: 0 }, chrome: { rgb: [0.92, 0.92, 0.94], a: 0.07, k: 2 }, alloy: { rgb: [0.78, 0.79, 0.8], a: 0.3, k: 2 }, barrel: { rgb: [0.1, 0.1, 0.105], a: 0.5, k: 0 },
  iron: { rgb: [0.36, 0.35, 0.34], a: 0.42, k: 2 }, bowl: { rgb: [0.55, 0.56, 0.58], a: 0.16, k: 2 }, bowlR: { rgb: [0.5, 0.02, 0.015], a: 0.2, k: 3 },
  glowR: { rgb: [1, 0.05, 0.03], a: 0.55, k: 3 }, glowW: { rgb: [1, 0.96, 0.88], a: 0.9, k: 3 }, amber: { rgb: [1, 0.42, 0.04], a: 0.12, k: 3 },
  lampFar: { rgb: [0.62, 0.64, 0.66], a: 0.2, k: 2 }, tailFar: { rgb: [0.5, 0.02, 0.015], a: 0.3, k: 3 }, rimFar: { rgb: [0.3, 0.3, 0.31], a: 0.4, k: 0 }, caliper: { rgb: [0.2, 0.2, 0.21], a: 0.4, k: 0 },
  coachPanel: { rgb: [0.72, 0.7, 0.6], a: 0.2, k: 1 },
  cPaint: { zone: 1, a: 0.2, k: 1 }, cPaint2: { zone: 2, a: 0.2, k: 1 }, // a coach's paint: a = 0.2 marks the panelled side for the shader
  seat: { rgb: [0.42, 0.4, 0.36], a: 0.85, k: 4 }, cabin: { rgb: [0.07, 0.07, 0.075], a: 0.8, k: 4 },
  glass: { m: 1, rgb: [0.03, 0.045, 0.05], a: 0.64 }, glassFar: { m: 1, rgb: [0.03, 0.045, 0.05], a: 0.94 }, frit: { m: 1, rgb: [0.004, 0.004, 0.005], a: 1 },
  lens: { m: 1, rgb: [0.75, 0.82, 0.86], a: 0.1 }, lensR: { m: 1, rgb: [0.3, 0.004, 0.004], a: 0.6 },
};

export function makeSoup() {
  const mk = () => ({ p: [], n: [], c: [], u: [], z: [], i: [], seen: new Map() }), M = [mk(), mk()], col = new THREE.Color();
  const of = (name) => { const f = FINISH[name]; if (!f) throw new Error('car finish ' + name); return f; };
  const vert = (name, x, y, z, nx, ny, nz) => {
    const f = of(name), m = M[f.m || 0];
    if (f.rgb) col.setRGB(f.rgb[0], f.rgb[1], f.rgb[2], THREE.SRGBColorSpace); else col.setRGB(1, 1, 1);
    m.p.push(x, y, z); m.n.push(nx, ny, nz); m.c.push(col.r, col.g, col.b); m.u.push(f.a, f.k || 0); m.z.push(f.zone || 0);
    return m.z.length - 1;
  };
  let tris = 0;
  return {
    // a vertex shared by every cell of one finish that touches grid point `key`
    shared(name, key, ...v) { const m = M[of(name).m || 0], k = name + key; if (!m.seen.has(k)) m.seen.set(k, vert(name, ...v)); return m.seen.get(k); },
    tri(name, ids) { M[of(name).m || 0].i.push(...ids); tris++; },
    // a whole geometry in one finish
    geo(name, g) {
      const m = M[of(name).m || 0], P = g.attributes.position, N = g.attributes.normal, base = m.z.length, ix = g.index;
      for (let i = 0; i < P.count; i++) vert(name, P.getX(i), P.getY(i), P.getZ(i), N.getX(i), N.getY(i), N.getZ(i));
      const n = ix ? ix.count : P.count;
      for (let i = 0; i < n; i++) m.i.push(base + (ix ? ix.getX(i) : i));
      tris += n / 3; g.dispose();
    },
    get tris() { return tris; },
    // [body, glazing]: positions, normals, colours, uv, indices and the paint zone of every vertex
    done: () => M.map((m) => ({ p: new Float32Array(m.p), n: new Float32Array(m.n), c: new Float32Array(m.c), u: new Float32Array(m.u), z: Uint8Array.from(m.z), i: m.i.length > 65535 || m.z.length > 65535 ? Uint32Array.from(m.i) : Uint16Array.from(m.i) })),
  };
}
