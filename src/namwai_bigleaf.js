// The broad-leaved plants of Nam Wai's gardens and stream banks: banana, papaya, taro and rows of leaf
// vegetables. Each leaf is a real shape cut out of one generated texture (tattered banana blade with its
// midrib and side veins, a dry hanging one, a lobed papaya leaf, a rosette, an arrowhead taro leaf) on bent
// strips of the shared leaf-card material, so they take the sun, glow against it and move in the wind like
// the trees do (src/namwai_flora.js). Drawn only; trunks get their colliders in src/namwai_plants.js.

// Regions of the texture as [u0, u1, v0, v1].
const R = { fresh: [0, 0.5, 0, 1], dry: [0.75, 1, 0, 1], papaya: [0.5, 0.75, 0, 0.25], veg: [0.5, 0.75, 0.25, 0.5], taro: [0.5, 0.75, 0.5, 1] };

// Paints the five leaves into an N x N texture through put(x, y, tint).
export function paintBigLeaves(N, put, rnd) {
  const s = N / 256;
  // a banana blade along y, its midrib at xc: splits run in from the edge the way wind tears them
  const blade = (xc, halfW, nsplit, tint, dry) => {
    const splits = [];
    for (let i = 0; i < nsplit; i++) splits.push({ v: 0.1 + rnd() * 0.85, depth: 0.35 + rnd() * 0.6, side: rnd() < 0.5 ? -1 : 1 });
    for (let y = 0; y < N; y++) {
      const t = (y + 0.5) / N, hw = halfW * Math.min(1, t * 7) ** 0.6 * (1 - t ** 4) ** 0.5;
      for (let x = Math.ceil(xc - hw); x < xc + hw; x++) {
        const side = x + 0.5 < xc ? -1 : 1, d = Math.abs(x + 0.5 - xc) / hw;
        if (d >= 1) continue;
        let cut = false;
        for (const q of splits) {
          if (q.side !== side || d < 1 - q.depth) continue;
          if (Math.abs(t - q.v - 0.035 * d) < 0.0008 + (dry ? 0.012 : 0.006) * (d - 1 + q.depth) / q.depth) { cut = true; break; }
        }
        if (cut) continue;
        const vein = 0.86 + 0.14 * Math.sin((y - Math.abs(x + 0.5 - xc) * 0.45) * 1.15 / s), rib = Math.abs(x + 0.5 - xc) < 1.7 * s;
        const edge = d > 0.9 && Math.sin(y * 0.11 / s + side) > 0.2, sh = vein * (0.78 + 0.3 * (1 - d)) * (0.9 + 0.2 * t);
        put(x, y, rib ? [1.7 * tint[0], 1.6 * tint[1], 1.2 * tint[2]] : edge ? [1.5 * sh, 1.1 * sh, 0.6 * sh] : [tint[0] * sh, tint[1] * sh, tint[2] * sh]);
      }
    }
  };
  blade(N / 4, N / 4 - 2 * s, 16, [1, 1, 1], false);
  blade(N * 7 / 8, N / 8 - 2 * s, 22, [1.9, 1.05, 0.75], true);
  // papaya: seven lobes round the point where the stalk meets the leaf
  const Q = N / 4, pc = [N * 5 / 8, N / 8];
  for (let y = 0; y < Q; y++) for (let x = N / 2; x < N * 3 / 4; x++) {
    const dx = x + 0.5 - pc[0], dy = y + 0.5 - pc[1];
    for (let k = -3; k <= 3; k++) {
      const a = k * 0.8, ca = Math.sin(a), sa = Math.cos(a), u = dx * ca + dy * sa, v = -dx * sa + dy * ca, Rk = (Q / 2 - s) * (1 - 0.1 * Math.abs(k));
      if (u <= 0 || u >= Rk) continue;
      const w = 0.24 * Rk * Math.sin(Math.PI * (u / Rk) ** 0.8) ** 0.7 * (1 + 0.35 * Math.sin(u / Rk * 9.4));
      if (Math.abs(v) >= w) continue;
      const sh = 0.8 + 0.3 * (u / Rk);
      put(x, y, Math.abs(v) < 0.8 * s ? [1.6, 1.6, 1.1] : [0.9 * sh, 1.05 * sh, 0.9 * sh]);
      break;
    }
  }
  // leaf vegetable: a rosette of oval leaves on pale stalks, fanning from the foot of the card
  for (let k = -3; k <= 3; k++) {
    const a = k * 0.36 + (rnd() - 0.5) * 0.15, len = Q * (0.92 - 0.1 * Math.abs(k)), ca = Math.sin(a), sa = Math.cos(a), tone = 0.8 + rnd() * 0.5;
    for (let y = Q; y < 2 * Q; y++) for (let x = N / 2; x < N * 3 / 4; x++) {
      const dx = x + 0.5 - N * 5 / 8, dy = y + 0.5 - Q, u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
      if (u <= 0 || u >= len) continue;
      const t = u / len, w = t < 0.3 ? 1.6 * s : 0.19 * len * Math.sin(Math.PI * ((t - 0.3) / 0.7) ** 0.75) ** 0.8;
      if (Math.abs(v) >= Math.max(w, 1.2 * s)) continue;
      put(x, y, t < 0.3 || Math.abs(v) < 0.7 * s ? [1.5, 1.7, 1.2] : [0.85 * tone, 1.1 * tone, 0.8 * tone]);
    }
  }
  // taro: an arrowhead blade hanging tip down from the top of a pale stalk
  const tc = [N * 5 / 8, N * 0.8];
  for (let y = N / 2; y < N; y++) for (let x = N / 2; x < N * 3 / 4; x++) {
    const X = (x + 0.5 - tc[0]) / (Q * 0.4), Y = (y + 0.5 - tc[1]) / (N * 0.155), h = X * X + (Y - 0.75 * Math.sqrt(Math.abs(X))) ** 2;
    if (h < 1) { const vein = Math.abs(Math.sin(Math.atan2(Y - 0.9, X) * 6)) < 0.07 || Math.abs(X) < 0.035, sh = 0.75 + 0.35 * (1 - h); put(x, y, vein ? [1.5, 1.5, 1.1] : [0.8 * sh, 1.05 * sh, 0.85 * sh]); }
    else if (Math.abs(x + 0.5 - tc[0]) < 1.3 * s && y < N * 0.8) put(x, y, [1.3, 1.5, 1.0]);
  }
}

const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

// cards: the collector of the big-leaf material; bark: the trunk collector; rooted: the grounding list.
export function bigLeafPlants(cards, bark, rooted) {
  // One arching blade from p0 along (dx, dz): `seg` bent segments, each a left and a right half folded up
  // from the midrib, so the leaf is a trough and not a flat ribbon.
  function arch(reg, p0, dx, dz, len, w, rise, sag, col, seg = 5, wind = 0.8) {
    const sx = -dz, sz = dx, um = (reg[0] + reg[1]) / 2, fold = 0.28 * w;
    const at = (t) => { const q = t * len; return [p0[0] + dx * q, p0[1] + rise * q - (sag * q * q) / len, p0[2] + dz * q]; };
    for (let k = 0; k < seg; k++) {
      const t0 = k / seg, t1 = (k + 1) / seg, a = at(t0), c = at(t1), v0 = reg[2] + (reg[3] - reg[2]) * t0, v1 = reg[2] + (reg[3] - reg[2]) * t1;
      const up = norm([-dx * (c[1] - a[1]), Math.hypot(c[0] - a[0], c[2] - a[2]) + 0.02, -dz * (c[1] - a[1])]);
      for (const e of [-1, 1]) {
        const ea = [a[0] + sx * w * e, a[1] + fold, a[2] + sz * w * e], ec = [c[0] + sx * w * e, c[1] + fold, c[2] + sz * w * e];
        const n = norm([up[0] - sx * e * 0.5, up[1], up[2] - sz * e * 0.5]);
        if (e < 0) cards.quad([ea, a, c, ec], [n, up, up, n], col, t0 * wind, t1 * wind, reg[0], um, v0, v1);
        else cards.quad([a, ea, ec, c], [up, n, n, up], col, t0 * wind, t1 * wind, um, reg[1], v0, v1);
      }
    }
  }
  // Banana: a leaning pseudostem, a fan of arching blades (the youngest nearly upright), two dry ones hanging.
  function banana(x, y, z, rnd) {
    const h = 1.6 + rnd() * 0.9, n = 7 + Math.floor(rnd() * 3), lx = (rnd() - 0.5) * 0.3, lz = (rnd() - 0.5) * 0.3, top = [x + lx, y + h, z + lz];
    rooted.push({ x, z, y: y - 0.1 });
    bark.tube([[x, y - 0.1, z], [x + lx * 0.4, y + h * 0.5, z + lz * 0.4], top], [0.14, 0.11, 0.075], 7);
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + rnd() * 0.6, young = i / n, len = 1.7 + rnd() * 0.9, t = 0.8 + 0.35 * rnd();
      arch(R.fresh, top, Math.cos(a), Math.sin(a), len, 0.27 + rnd() * 0.08, 0.35 + young * 1.5, 0.9 + rnd() * 0.5, [t * (0.95 + 0.2 * rnd()), t, t * 0.9]);
    }
    for (let i = 0; i < 2; i++) { const a = rnd() * 6.283; arch(R.dry, [top[0], top[1] - 0.15, top[2]], Math.cos(a), Math.sin(a), 1.2 + rnd() * 0.4, 0.15, -0.9, 1.6, [0.75, 0.7, 0.6], 3, 0.5); }
  }
  // Papaya: a slim scarred trunk, long stalks and a lobed leaf at the end of each.
  function papaya(x, y, z, rnd) {
    const h = 2.3 + rnd() * 0.9, n = 9 + Math.floor(rnd() * 3), top = [x, y + h, z];
    rooted.push({ x, z, y: y - 0.1 });
    bark.tube([[x, y - 0.1, z], [x + 0.04, y + h * 0.5, z], top], [0.1, 0.075, 0.05], 6);
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + rnd() * 0.5, len = 0.6 + rnd() * 0.4, dx = Math.cos(a), dz = Math.sin(a), dy = 0.35 - (i / n) * 0.7;
      const e = [x + dx * len, y + h + dy * len, z + dz * len], r = 0.3 + rnd() * 0.1, t = 0.8 + 0.4 * rnd(), sx = -dz * r, sz = dx * r, up = norm([dx * 0.3, 1, dz * 0.3]);
      bark.tube([[x, y + h - 0.05, z], e], [0.014, 0.008], 3);
      cards.quad([[e[0] - dx * r - sx, e[1] + 0.06, e[2] - dz * r - sz], [e[0] - dx * r + sx, e[1] + 0.06, e[2] - dz * r + sz], [e[0] + dx * r + sx, e[1] - 0.16, e[2] + dz * r + sz], [e[0] + dx * r - sx, e[1] - 0.16, e[2] + dz * r - sz]],
        [up, up, up, up], [t, t, t * 0.9], 0.5, 0.9, R.papaya[0], R.papaya[1], R.papaya[2], R.papaya[3]);
    }
  }
  // An upright card of region reg, w wide and h tall, standing on (x, y, z) at angle a and leaning by `lean`.
  function stand(reg, x, y, z, w, h, a, lean, col, wind = 0.6) {
    const dx = Math.cos(a) * w / 2, dz = Math.sin(a) * w / 2, lx = -Math.sin(a) * lean * h, lz = Math.cos(a) * lean * h, n = norm([-Math.sin(a) * 0.5, 0.85, Math.cos(a) * 0.5]);
    cards.quad([[x - dx, y - 0.02, z - dz], [x + dx, y - 0.02, z + dz], [x + dx + lx, y + h, z + dz + lz], [x - dx + lx, y + h, z - dz + lz]], [n, n, n, n], col, 0, wind, reg[0], reg[1], reg[2], reg[3]);
  }
  // A head of leaf vegetable: two crossed rosettes.
  function veg(x, y, z, h, rnd) {
    const a = rnd() * 3.14, t = 0.8 + 0.4 * rnd();
    for (let k = 0; k < 2; k++) stand(R.veg, x, y, z, h * 1.1, h, a + k * 1.57, (rnd() - 0.5) * 0.3, [t * 0.95, t, t * 0.85], 0.3);
  }
  // A clump of taro: arrowhead leaves on stalks of different heights, turned every way.
  function taro(x, y, z, h, rnd, n = 4) {
    for (let k = 0; k < n; k++) {
      const a = rnd() * 6.283, r = rnd() * 0.25, hk = h * (0.6 + 0.5 * rnd()), t = 0.5 + 0.25 * rnd();
      stand(R.taro, x + Math.cos(a) * r, y, z + Math.sin(a) * r, hk * 0.5, hk, a + 1.57, (rnd() - 0.5) * 0.5, [t * 1.05, t, t * 0.8]);
    }
  }
  return { banana, papaya, veg, taro };
}
