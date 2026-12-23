// Screen rectangle of the first-person weapon, pure maths with no three.js. The weapon pass
// (src/render_passes.js ViewmodelPass) clears depth, draws and resolves only inside this rectangle instead of over
// the whole multisampled scene target: the weapon and hands cover a fraction of the screen, and a full-target depth
// clear plus a full MSAA resolve cost about as much as drawing them.
//
// Per box: the part in front of the near plane is projected (a projection maps a convex solid in front of the camera
// to the convex outline of its projected vertices), and that outline is clipped to the screen.

// Whole-pixel rectangle [x, y, w, h] (GL convention, origin lower left) of an NDC rectangle in a w x h target,
// padded by pad pixels and clamped to the target. null when nothing of it is on screen.
export function ndcToPixels(ndc, w, h, pad) {
  if (!ndc) return null;
  const x0 = Math.max(0, Math.floor((ndc[0] + 1) * 0.5 * w - pad)), x1 = Math.min(w, Math.ceil((ndc[2] + 1) * 0.5 * w + pad));
  const y0 = Math.max(0, Math.floor((ndc[1] + 1) * 0.5 * h - pad)), y1 = Math.min(h, Math.ceil((ndc[3] + 1) * 0.5 * h + pad));
  if (x1 <= x0 || y1 <= y0) return null;
  return [x0, y0, x1 - x0, y1 - y0];
}

// Union of two pixel rectangles (either may be null).
export function unionRect(a, b) {
  if (!a) return b;
  if (!b) return a;
  const x0 = Math.min(a[0], b[0]), y0 = Math.min(a[1], b[1]);
  return [x0, y0, Math.max(a[0] + a[2], b[0] + b[2]) - x0, Math.max(a[1] + a[3], b[1] + b[3]) - y0];
}

// Convex hull of 2D points [[x, y], ...] (Andrew's monotone chain), counter-clockwise.
export function hull2d(points) {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

// A convex polygon clipped to the screen square [-1, 1]^2 (Sutherland-Hodgman).
export function clipToScreen(poly) {
  let out = poly;
  for (const [axis, sign] of [[0, 1], [0, -1], [1, 1], [1, -1]]) {
    const inp = out, inside = (q) => sign * q[axis] <= 1;
    out = [];
    for (let i = 0; i < inp.length; i++) {
      const a = inp[i], b = inp[(i + 1) % inp.length];
      if (inside(a)) out.push(a);
      if (inside(a) !== inside(b)) {
        const t = (sign - a[axis]) / (b[axis] - a[axis]);
        out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      }
    }
    if (!out.length) return out;
  }
  return out;
}

// NDC rectangle of the visible part of a box given by its 8 view-space corners (flat [x, y, z] * 8, corner c has bit 1,
// 2, 4 for its x, y, z side): the box is cut at the near plane (its corners in front plus the points where its edges
// cross the plane), projected, and the convex outline is clipped to the screen. Exact for the box: a part of it far off
// screen (an upper arm reaching past the camera) does not widen the rectangle. null when nothing of it is on screen.
export function cornersToNdc(c, e, near) {
  return boxNdc(c, e, near, _ndc) ? [_ndc[0], _ndc[1], _ndc[2], _ndc[3]] : null;
}

// The same rectangle written into out ([x0, y0, x1, y1]); false when nothing of the box is on screen. This is what the
// weapon pass calls for every bone box on every frame, so it works in fixed scratch buffers and allocates nothing
// (hull2d and clipToScreen above built some 110 KB of short-lived arrays a frame). The arithmetic and its order are
// those of hull2d and clipToScreen, which stay as the reference (test/viewmodel_rect_math.test.mjs compares them).
const MAX_PTS = 20;                       // 8 corners + 12 edges crossing the near plane
const _ndc = new Float64Array(4);
const _px = new Float64Array(MAX_PTS), _py = new Float64Array(MAX_PTS), _order = new Int8Array(MAX_PTS);
const _hx = new Float64Array(MAX_PTS * 2), _hy = new Float64Array(MAX_PTS * 2);
const _ax = new Float64Array(MAX_PTS * 4), _ay = new Float64Array(MAX_PTS * 4); // clip buffers: each side adds one vertex at most
const _bx = new Float64Array(MAX_PTS * 4), _by = new Float64Array(MAX_PTS * 4);
const _cross = (ox, oy, ax, ay, bx, by) => (ax - ox) * (by - oy) - (ay - oy) * (bx - ox);

// one side of the screen square: (xs, ys)[0..n) -> (xo, yo), returns the new count
function clipSide(xs, ys, n, xo, yo, vertical, sign) {
  let m = 0;
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    const a = vertical ? ys[i] : xs[i], b = vertical ? ys[j] : xs[j];
    const inA = sign * a <= 1, inB = sign * b <= 1;
    if (inA) { xo[m] = xs[i]; yo[m] = ys[i]; m++; }
    if (inA !== inB) {
      const t = (sign - a) / (b - a);
      xo[m] = xs[i] + t * (xs[j] - xs[i]); yo[m] = ys[i] + t * (ys[j] - ys[i]); m++;
    }
  }
  return m;
}

export function boxNdc(c, e, near, out) {
  let n = 0;
  for (let i = 0; i < 8; i++) {
    const d = -c[i * 3 + 2];
    if (d >= near) { _px[n] = e[0] * c[i * 3] / d - e[8]; _py[n] = e[5] * c[i * 3 + 1] / d - e[9]; n++; }
  }
  for (let i = 0; i < 8; i++) {
    for (let bit = 1; bit <= 4; bit <<= 1) {
      if (i & bit) continue;
      const j = i | bit, da = -c[i * 3 + 2], db = -c[j * 3 + 2];
      if ((da - near) * (db - near) >= 0) continue;
      const t = (near - da) / (db - da);
      _px[n] = e[0] * (c[i * 3] + t * (c[j * 3] - c[i * 3])) / near - e[8];
      _py[n] = e[5] * (c[i * 3 + 1] + t * (c[j * 3 + 1] - c[i * 3 + 1])) / near - e[9];
      n++;
    }
  }
  if (!n) return false;
  // convex outline (Andrew's monotone chain over the points sorted by x, then y)
  for (let i = 0; i < n; i++) {
    let k = i;
    while (k > 0 && (_px[_order[k - 1]] - _px[i] || _py[_order[k - 1]] - _py[i]) > 0) { _order[k] = _order[k - 1]; k--; }
    _order[k] = i;
  }
  let h = 0;
  if (n < 3) {
    for (let i = 0; i < n; i++) { _ax[h] = _px[_order[i]]; _ay[h] = _py[_order[i]]; h++; }
  } else {
    let lo = 0;
    for (let i = 0; i < n; i++) {
      const x = _px[_order[i]], y = _py[_order[i]];
      while (lo >= 2 && _cross(_hx[lo - 2], _hy[lo - 2], _hx[lo - 1], _hy[lo - 1], x, y) <= 0) lo--;
      _hx[lo] = x; _hy[lo] = y; lo++;
    }
    for (let i = 0; i < lo - 1; i++) { _ax[h] = _hx[i]; _ay[h] = _hy[i]; h++; }
    let up = 0;
    for (let i = n - 1; i >= 0; i--) {
      const x = _px[_order[i]], y = _py[_order[i]];
      while (up >= 2 && _cross(_hx[up - 2], _hy[up - 2], _hx[up - 1], _hy[up - 1], x, y) <= 0) up--;
      _hx[up] = x; _hy[up] = y; up++;
    }
    for (let i = 0; i < up - 1; i++) { _ax[h] = _hx[i]; _ay[h] = _hy[i]; h++; }
  }
  // clipped to the screen square, side by side (Sutherland-Hodgman)
  h = clipSide(_ax, _ay, h, _bx, _by, false, 1);
  if (h) h = clipSide(_bx, _by, h, _ax, _ay, false, -1);
  if (h) h = clipSide(_ax, _ay, h, _bx, _by, true, 1);
  if (h) h = clipSide(_bx, _by, h, _ax, _ay, true, -1);
  if (!h) return false;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < h; i++) { x0 = Math.min(x0, _ax[i]); x1 = Math.max(x1, _ax[i]); y0 = Math.min(y0, _ay[i]); y1 = Math.max(y1, _ay[i]); }
  out[0] = x0; out[1] = y0; out[2] = x1; out[3] = y1;
  return true;
}

// The rectangle of boxNdc in whole pixels of a w x h target (the arithmetic of ndcToPixels), joined into the running
// box acc = [x0, y0, x1, y1] (start it at [Infinity, Infinity, -Infinity, -Infinity]). False when the box adds nothing.
export function growPixelBox(acc, c, e, near, w, h, pad) {
  if (!boxNdc(c, e, near, _ndc)) return false;
  const x0 = Math.max(0, Math.floor((_ndc[0] + 1) * 0.5 * w - pad)), x1 = Math.min(w, Math.ceil((_ndc[2] + 1) * 0.5 * w + pad));
  const y0 = Math.max(0, Math.floor((_ndc[1] + 1) * 0.5 * h - pad)), y1 = Math.min(h, Math.ceil((_ndc[3] + 1) * 0.5 * h + pad));
  if (x1 <= x0 || y1 <= y0) return false;
  if (x0 < acc[0]) acc[0] = x0; if (y0 < acc[1]) acc[1] = y0;
  if (x1 > acc[2]) acc[2] = x1; if (y1 > acc[3]) acc[3] = y1;
  return true;
}
