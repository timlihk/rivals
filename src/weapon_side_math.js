// Pure maths for the sidearm / melee models (weapon_models_revolver.js, weapon_models_knife.js): grids of
// rows -> triangle soups, the revolver cylinder's machined outer surface (ball-end flutes that stop short
// of both faces, cylinder-stop notches with their lead ramps, chamfered front edge) and oval grip sections.

// Triangles joining consecutive rows (each row a list of [x, y, z] points of equal length).
// closed: the last point of each row joins the first (a tube). flip: reverse the winding.
// With rows advancing along +a and points running counter-clockwise seen from +a, faces point outward.
export function gridPositions(rows, closed = false, flip = false) {
  const n = rows[0].length, segs = closed ? n : n - 1;
  const out = new Float32Array((rows.length - 1) * segs * 18);
  let o = 0;
  const put = (p) => { out[o++] = p[0]; out[o++] = p[1]; out[o++] = p[2]; };
  for (let r = 0; r < rows.length - 1; r++) {
    const A = rows[r], B = rows[r + 1];
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % n;
      if (flip) { put(A[i]); put(B[i]); put(A[j]); put(A[j]); put(B[i]); put(B[j]); }
      else { put(A[i]); put(A[j]); put(B[i]); put(A[j]); put(B[j]); put(B[i]); }
    }
  }
  return out;
}

const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const wrap = (a) => { const t = a % (2 * Math.PI); return t < -Math.PI ? t + 2 * Math.PI : t > Math.PI ? t - 2 * Math.PI : t; };

// Revolver cylinder outer radius at angle th (rad, 0 = +x, chambers at PI/2 + k*2PI/n) and z (local, the
// rear face at +len/2). P: { R, len, n, fluteW, fluteD, fluteZ: [z0, z1], chamfer, rearChamfer,
//   notch: { z: [z0, z1], w, d, lead } | null }.
export function cylRadius(th, z, P) {
  const step = (2 * Math.PI) / P.n, h = P.len / 2;
  let r = P.R;
  // ball-end flutes centred between the chambers: a cutter of radius rf whose cut is fluteW wide
  const df = wrap(th - Math.PI / 2 - step / 2), kf = Math.round(df / step), x = P.R * (df - kf * step);
  const rf = (P.fluteW * P.fluteW + P.fluteD * P.fluteD) / (2 * P.fluteD);
  const ez = z < P.fluteZ[0] ? P.fluteZ[0] - z : z > P.fluteZ[1] ? z - P.fluteZ[1] : 0;
  const q = rf * rf - x * x - ez * ez;
  if (q > 0) r -= Math.max(0, Math.sqrt(q) - (rf - P.fluteD));
  // cylinder-stop notch over each chamber, with a shallow lead ramp ahead of it (direction of turn)
  if (P.notch && z > P.notch.z[0] && z < P.notch.z[1]) {
    const dn = wrap(th - Math.PI / 2), kn = Math.round(dn / step), a = dn - kn * step;
    if (Math.abs(a) < P.notch.w) r = Math.min(r, P.R - P.notch.d);
    else if (a > 0 && a < P.notch.w + P.notch.lead) r = Math.min(r, P.R - P.notch.d * 0.45 * (1 - (a - P.notch.w) / P.notch.lead));
  }
  // rounded chamfer on the front edge, small break on the rear edge
  const cf = P.chamfer, front = z + h;
  if (front < cf) r = Math.min(r, P.R - cf + Math.sqrt(Math.max(0, cf * cf - (cf - front) * (cf - front))));
  const rc = P.rearChamfer, back = h - z;
  if (back < rc) r = Math.min(r, P.R - rc + back);
  return r;
}

// z stations for the cylinder surface: uniform spacing plus extra rings at every feature edge.
export function cylStations(P, step) {
  const h = P.len / 2, s = new Set();
  for (let z = -h; z < h; z += step) s.add(+z.toFixed(6));
  s.add(h);
  const f = P.chamfer;
  for (let k = 0; k <= 4; k++) s.add(+(-h + (f * k) / 4).toFixed(6));
  s.add(+(h - P.rearChamfer).toFixed(6));
  for (const e of P.fluteZ) for (const d of [-0.0024, -0.0016, -0.0008, 0, 0.0008]) {
    const z = e + (e === P.fluteZ[0] ? -d : d);
    if (z > -h && z < h) s.add(+z.toFixed(6));
  }
  if (P.notch) for (const e of P.notch.z) { s.add(+(e - 1e-5).toFixed(6)); s.add(+(e + 1e-5).toFixed(6)); }
  return [...s].sort((a, b) => a - b);
}

// Superellipse-ish oval section point: angle phi (0 = +x side, PI/2 = front), half-width a (x), front and
// back depths (along the forward vector), exponent e (2 = ellipse, larger = boxier).
export function ovalPoint(phi, a, front, back, e = 2.4) {
  const c = Math.cos(phi), s = Math.sin(phi), k = 2 / e;
  const x = Math.sign(c) * Math.abs(c) ** k * a;
  const f = Math.sign(s) * Math.abs(s) ** k * (s >= 0 ? front : back);
  return [x, f];
}

// Piecewise-linear lookup in [[t, v], ...] (t ascending), clamped at the ends.
export function lerpTable(tab, t) {
  if (t <= tab[0][0]) return tab[0][1];
  for (let i = 1; i < tab.length; i++) {
    if (t <= tab[i][0]) { const [t0, v0] = tab[i - 1], [t1, v1] = tab[i]; return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0); }
  }
  return tab[tab.length - 1][1];
}

export { smooth };
