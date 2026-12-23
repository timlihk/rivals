// Closed block shells for the Hillside School map. A block is an axis-aligned box [x0, x1, y0, y1, z0, z1]
// with enterable voids cut into it (rooms, corridors, door openings). shellOf() works out, without any
// WebGL: the solid colliders (the block minus its voids, merged into few boxes), the outward-facing façade
// pieces (each side minus the openings where a void reaches it) and the inward-facing room surfaces (each
// void face minus the parts shared with a neighbouring void or open to the outside). Everything a player
// can see is therefore wound to face the space it bounds: a closed block reads as a solid mass from every
// side and a room as a room from inside (test/school_shell.test.mjs checks both).
const EPS = 1e-6;

// Sorted unique cut coordinates of a range and the spans that fall inside it.
function cuts(lo, hi, spans) {
  const s = new Set([lo, hi]);
  for (const [a, b] of spans) { if (a > lo && a < hi) s.add(a); if (b > lo && b < hi) s.add(b); }
  return [...s].sort((p, q) => p - q);
}

// 2D rectangle [u0, u1, v0, v1] minus holes (same form): the remaining area as a few merged rectangles.
export function rectMinus(r, holes) {
  const hs = holes.map((h) => [Math.max(h[0], r[0]), Math.min(h[1], r[1]), Math.max(h[2], r[2]), Math.min(h[3], r[3])])
    .filter((h) => h[1] - h[0] > EPS && h[3] - h[2] > EPS);
  if (!hs.length) return [r.slice()];
  const us = cuts(r[0], r[1], hs.map((h) => [h[0], h[1]])), vs = cuts(r[2], r[3], hs.map((h) => [h[2], h[3]]));
  const nu = us.length - 1, nv = vs.length - 1, free = new Uint8Array(nu * nv);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const cu = (us[i] + us[i + 1]) / 2, cv = (vs[j] + vs[j + 1]) / 2;
    free[j * nu + i] = hs.some((h) => cu > h[0] && cu < h[1] && cv > h[2] && cv < h[3]) ? 0 : 1;
  }
  const out = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    if (!free[j * nu + i]) continue;
    let i1 = i;
    while (i1 + 1 < nu && free[j * nu + i1 + 1]) i1++;
    let j1 = j;
    const rowFree = (jj) => { for (let k = i; k <= i1; k++) if (!free[jj * nu + k]) return false; return true; };
    while (j1 + 1 < nv && rowFree(j1 + 1)) j1++;
    for (let jj = j; jj <= j1; jj++) for (let k = i; k <= i1; k++) free[jj * nu + k] = 0;
    out.push([us[i], us[i1 + 1], vs[j], vs[j1 + 1]]);
  }
  return out;
}

// Box [x0, x1, y0, y1, z0, z1] minus voids (same form): merged solid boxes in the same form.
export function boxMinus(box, voids) {
  const vs = voids.filter((v) => v[1] > box[0] && v[0] < box[1] && v[3] > box[2] && v[2] < box[3] && v[5] > box[4] && v[4] < box[5]);
  const xs = cuts(box[0], box[1], vs.map((v) => [v[0], v[1]]));
  const ys = cuts(box[2], box[3], vs.map((v) => [v[2], v[3]]));
  const zs = cuts(box[4], box[5], vs.map((v) => [v[4], v[5]]));
  const nx = xs.length - 1, ny = ys.length - 1, nz = zs.length - 1, solid = new Uint8Array(nx * ny * nz);
  const at = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2, cz = (zs[k] + zs[k + 1]) / 2;
    solid[at(i, j, k)] = vs.some((v) => cx > v[0] && cx < v[1] && cy > v[2] && cy < v[3] && cz > v[4] && cz < v[5]) ? 0 : 1;
  }
  const out = [];
  const full = (i0, i1, j0, j1, k0, k1) => {
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (!solid[at(i, j, k)]) return false;
    return true;
  };
  for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    if (!solid[at(i, j, k)]) continue;
    let i1 = i, k1 = k, j1 = j;
    while (i1 + 1 < nx && full(i1 + 1, i1 + 1, j, j, k, k)) i1++;
    while (k1 + 1 < nz && full(i, i1, j, j, k1 + 1, k1 + 1)) k1++;
    while (j1 + 1 < ny && full(i, i1, j1 + 1, j1 + 1, k, k1)) j1++;
    for (let kk = k; kk <= k1; kk++) for (let jj = j; jj <= j1; jj++) for (let ii = i; ii <= i1; ii++) solid[at(ii, jj, kk)] = 0;
    out.push([xs[i], xs[i1 + 1], ys[j], ys[j1 + 1], zs[k], zs[k1 + 1]]);
  }
  return out;
}

// The four sides of a block in clockwise order on screen (+x right, +z down), so that FacadeBatch.wall(a, b)
// faces outward: axis 'z' sides run along x at fixed z, axis 'x' sides along z at fixed x.
// out: outward normal [nx, nz]; at: the fixed coordinate; seg(p0, p1) -> [ax, az, bx, bz] for a piece.
export function sidesOf(box) {
  const [x0, x1, , , z0, z1] = box;
  return [
    { key: 'n', axis: 'z', at: z0, lo: x0, hi: x1, out: [0, -1], seg: (p, q) => [p, z0, q, z0] },
    { key: 'e', axis: 'x', at: x1, lo: z0, hi: z1, out: [1, 0], seg: (p, q) => [x1, p, x1, q] },
    { key: 's', axis: 'z', at: z1, lo: x0, hi: x1, out: [0, 1], seg: (p, q) => [q, z1, p, z1] },
    { key: 'w', axis: 'x', at: x0, lo: z0, hi: z1, out: [-1, 0], seg: (p, q) => [x0, q, x0, p] },
  ];
}

// Openings of one side: the parts of voids that reach it, as [u0, u1, y0, y1].
function openingsOf(side, voids) {
  const out = [];
  for (const v of voids) {
    const touches = side.axis === 'z' ? (side.out[1] < 0 ? Math.abs(v[4] - side.at) < EPS : Math.abs(v[5] - side.at) < EPS)
      : (side.out[0] < 0 ? Math.abs(v[0] - side.at) < EPS : Math.abs(v[1] - side.at) < EPS);
    if (touches) out.push(side.axis === 'z' ? [v[0], v[1], v[2], v[3]] : [v[4], v[5], v[2], v[3]]);
  }
  return out;
}

// Six faces of void v with the inward normal; rect in the face's own (u, w) coordinates.
function voidFaces(v) {
  const [x0, x1, y0, y1, z0, z1] = v;
  return [
    { kind: 'floor', axis: 1, at: y0, n: [0, 1, 0], rect: [x0, x1, z0, z1] },
    { kind: 'ceil', axis: 1, at: y1, n: [0, -1, 0], rect: [x0, x1, z0, z1] },
    { kind: 'wall', axis: 0, at: x0, n: [1, 0, 0], rect: [z0, z1, y0, y1] },
    { kind: 'wall', axis: 0, at: x1, n: [-1, 0, 0], rect: [z0, z1, y0, y1] },
    { kind: 'wall', axis: 2, at: z0, n: [0, 0, 1], rect: [x0, x1, y0, y1] },
    { kind: 'wall', axis: 2, at: z1, n: [0, 0, -1], rect: [x0, x1, y0, y1] },
  ];
}
const faceRectOf = (f, w) => (f.axis === 1 ? [w[0], w[1], w[4], w[5]] : f.axis === 0 ? [w[4], w[5], w[2], w[3]] : [w[0], w[1], w[2], w[3]]);
// Does void w lie on the other side of face f (sharing its plane)?
function across(f, w) {
  const lo = f.axis === 1 ? w[2] : f.axis === 0 ? w[0] : w[4], hi = f.axis === 1 ? w[3] : f.axis === 0 ? w[1] : w[5];
  const dir = f.n[0] + f.n[1] + f.n[2]; // +1: the void lies on the + side of the plane, its neighbour on the - side
  return dir > 0 ? Math.abs(hi - f.at) < EPS : Math.abs(lo - f.at) < EPS;
}

// shellOf(block) -> { solids, facade: [{ seg: [ax, az, bx, bz], y0, y1, side }], rooms: [{ void, kind, axis,
// at, n, rect }] }. block: { box: [x0, x1, y0, y1, z0, z1], voids: [[x0, x1, y0, y1, z0, z1, room?]] }.
export function shellOf(block) {
  const box = block.box, voids = block.voids || [];
  const solids = boxMinus(box, voids);
  const facade = [];
  for (const side of sidesOf(box)) {
    for (const [p, q, y0, y1] of rectMinus([side.lo, side.hi, box[2], box[3]], openingsOf(side, voids))) {
      facade.push({ seg: side.seg(p, q), y0, y1, side: side.key, out: side.out });
    }
  }
  const rooms = [];
  voids.forEach((v, i) => {
    for (const f of voidFaces(v)) {
      const onShell = f.axis === 0 ? (Math.abs(f.at - box[0]) < EPS || Math.abs(f.at - box[1]) < EPS)
        : f.axis === 2 ? (Math.abs(f.at - box[4]) < EPS || Math.abs(f.at - box[5]) < EPS) : Math.abs(f.at - box[3]) < EPS && f.kind === 'ceil';
      if (onShell) continue; // open to the outside (a door) or to the sky
      const holes = voids.filter((w, k) => k !== i && across(f, w)).map((w) => faceRectOf(f, w));
      for (const r of rectMinus(f.rect, holes)) rooms.push({ void: i, room: v[6], kind: f.kind, axis: f.axis, at: f.at, n: f.n, rect: r });
    }
  });
  return { solids, facade, rooms };
}

// Quad corners (counter-clockwise seen from the side the normal points to) of a room face.
export function roomQuad(f) {
  const [u0, u1, w0, w1] = f.rect, at = f.at;
  let p;
  if (f.axis === 1) p = [[u0, at, w0], [u1, at, w0], [u1, at, w1], [u0, at, w1]];
  else if (f.axis === 0) p = [[at, w0, u0], [at, w0, u1], [at, w1, u1], [at, w1, u0]];
  else p = [[u0, w0, at], [u1, w0, at], [u1, w1, at], [u0, w1, at]];
  // order so (p1 - p0) x (p2 - p0) points along n
  const e1 = p[1].map((c, k) => c - p[0][k]), e2 = p[2].map((c, k) => c - p[0][k]);
  const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  return cr[0] * f.n[0] + cr[1] * f.n[1] + cr[2] * f.n[2] < 0 ? [p[0], p[3], p[2], p[1]] : p;
}
