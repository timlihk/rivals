// Reticle geometry as data: procedurally built, resolution independent, in mrad (src/aim_reticles.js units).
// The stadia are a list of capsules - every visible mark is the set of points within `w` mrad (the stroke
// half-width) of the segment a -> b, so a zero-length segment is a dot and a polyline with round caps is a
// stroke with round joins. The GPU layer (src/reticle_shader.js) draws exactly this list, which is why the
// reticles stay crisp at any resolution and device pixel ratio: nothing here is rasterised, and the
// pixel-space width floor is applied at draw time (see halfWidthPx in src/reticle_math.js).
//
// Stadia positions come from the mil data in src/aim_reticles.js where that data exists (mil-dot grid,
// BDC ladder, holo ring); the parts it does not carry (the 4x chevron, the 6x mil hash, the range
// numbers and hold marks) are built here from the same units. Nothing in this file knows about a
// field of view: FFP scaling is a property of the projection (src/reticle_math.js), so one spec serves
// every magnification.
import { RETICLES, holdOverMils, milsFromRange } from './aim_optics.js';
import { numerics } from './mathx.js';

/** Geometry tuning for the reticles below (mrad unless noted). */
export const RETICLE_CFG = {
  hair: 0.035,   // half-width: the finest etched hairline
  thin: 0.05,
  mid: 0.085,
  heavy: 0.16,
  moaMrad: Math.PI / 180 / 60 * 1000, // 1 MOA in mrad: 0.290888
  redDotMoa: 2,        // illuminated dot diameter, MOA (2 MOA is the classic red dot)
  holoDotMrad: 0.25,   // half-width of the holographic dot
  dotMinPx: 0.8,       // a dot never draws thinner than this (CSS px): mil dots must read as dots, not beads
  emitterMinPx: 1.5, // CSS px radius: a 3 px dot at 1x, which also covers the four centre samples on even-sized buffers
  milDotMinPx: 1.55, // retain a visible shoulder on either side of the fine wire at 4x
  holoRingAlpha: 0.12, // the 68 MOA ring is much dimmer than the dot (overlapping segments add up)
  chevron: { half: 2.6, drop: 3.4, tipUp: 0.2 }, // 4x chevron arms: half width and height, mrad
  hash: { len: 0.6, wide: 0.95, every: 2 },        // 6x mil hash tick length, mrad
  number: { h: 1.15, stroke: 0.062, cell: 0.62, advance: 0.78 }, // digit cell height / stroke / spacing
  // ranging ladder: a hairline on the left with a tick at the mil height a 1.8 m target fills at that range,
  // and the range in hundreds of metres written to the right of the line (1.35 mrad tall so it reads at 8x)
  // Numbers are sized to stay legible at the magnifications the optic uses: a 900 px tall screen resolves
  // about a fifth of what the eye does, so a real 0.5 mrad engraving has to be drawn at 1.5-2 mrad.
  ladder: { x: -8.0, tick: 0.3, labelX: -7.5, labelH: 2.0, line: 0.035 },
  ranging: { heightM: 1.8, ranges: [200, 400, 800] },
  // Range marks: a bar at each range's hold-over, in columns that keep their place in the glass (lens radii),
  // so the labels have the same room at every magnification and screen size. labelPx: the labels' height, CSS px.
  hold: { startLens: 0.15, columnLens: 0.105, tickLens: 0.062, labelH: 2.2, labelGap: 0.55, labelPx: 14, barMinPx: 1.25 },
  // Outer posts: heavy, solid, from `fromLens` lens radii out past the edge of the glass (the layer cuts them
  // there). They lead the eye to the fine centre at low magnification, where a hairline alone is lost.
  post: { fromLens: 0.5, toLens: 1.05, w: 0.2, minPx: 2.6 },
  // least stroke half-widths, CSS px: the weights must stay apart when the magnification is low
  minPx: { thin: 0.9, mid: 1.25 },
  // detail that is only drawn once it has room (CSS px per mrad): odd mil dots, mil numbers, the ranging ladder
  show: { fine: 10, oddDot: 10 },
  illum: {
    reddot: [1.0, 0.07, 0.03],
    holo: [1.0, 0.12, 0.05],
    acog: [1.0, 0.22, 0.02],
    dmr: [1.0, 0.08, 0.03],
    sniper: [1.0, 0.05, 0.02],
  },
};

const { finite, positive } = numerics('reticle_spec');

// ------------------------------------------------------------------------- primitive builders

/**
 * A capsule: everything within `w` mrad of the segment (x0, y0) -> (x1, y1).
 * @returns {{ a: number[], b: number[], w: number, illum: number, alpha: number }}
 */
export function capsule(x0, y0, x1, y1, w, opts) {
  finite(x0, 'x0'); finite(y0, 'y0'); finite(x1, 'x1'); finite(y1, 'y1');
  positive(w, 'w');
  const o = opts || {};
  const p = { a: [x0, y0], b: [x1, y1], w, illum: o.illum ? 1 : 0, alpha: o.alpha === undefined ? 1 : o.alpha };
  if (o.minPx) p.minPx = o.minPx;
  if (o.show) p.show = o.show;
  if (o.dark) p.dark = 1;
  if (o.la) p.la = o.la;
  if (o.lb) p.lb = o.lb;
  return p;
}

/** A round dot of radius `r` mrad. Dots get a larger minimum on-screen size than a hairline. */
export function dot(x, y, r, opts) {
  const o = { minPx: opts?.illum ? RETICLE_CFG.emitterMinPx : RETICLE_CFG.dotMinPx, ...(opts || {}) };
  return capsule(x, y, x, y, r, o);
}

/** A polyline as consecutive capsules with round joins: `pts` is [x0, y0, x1, y1, ...] mrad. */
export function polyline(pts, w, opts) {
  if (!Array.isArray(pts) || pts.length < 4 || pts.length % 2) throw new TypeError('reticle_spec: polyline needs an even point list of 2+ points');
  const out = [];
  for (let i = 0; i + 3 < pts.length; i += 2) out.push(capsule(pts[i], pts[i + 1], pts[i + 2], pts[i + 3], w, opts));
  return out;
}

/** A circle of radius `r` centred on (cx, cy) as `segments` chords. */
export function circle(cx, cy, r, segments, w, opts) {
  positive(r, 'r');
  positive(segments, 'segments');
  const n = Math.max(6, Math.round(segments)), pts = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2;
    pts.push(cx + Math.cos(t) * r, cy + Math.sin(t) * r);
  }
  return polyline(pts, w, opts);
}

/**
 * Width of a digit string in mrad, so labels can be right-aligned or centred on a tick.
 * @param {string} text digits only
 * @param {number} [h] digit cell height, mrad
 * @returns {number} mrad
 */
export function textWidth(text, h = RETICLE_CFG.number.h) {
  positive(h, 'h');
  const n = String(text).length;
  const c = RETICLE_CFG.number;
  return n === 0 ? 0 : (n - 1) * h * c.advance + h * c.cell;
}

/**
 * A digit string as atlas cells, anchored at the bottom-left of the first cell.
 * @param {string} text digits only
 * @param {number} x mrad
 * @param {number} y mrad, bottom of the digits
 * @param {{ h?: number, align?: 'left'|'right'|'centre', illum?: number, alpha?: number, stroke?: number }} [opts]
 * @returns {Array<object>} primitives
 */
export function digits(text, x, y, opts = {}) {
  const s = String(text);
  if (!/^[0-9]+$/.test(s)) throw new RangeError('reticle_spec: digits() takes 0-9, got ' + s);
  const c = RETICLE_CFG.number;
  const h = opts.h === undefined ? c.h : positive(opts.h, 'h');
  const stroke = opts.stroke === undefined ? h * c.stroke : positive(opts.stroke, 'stroke');
  const w = textWidth(s, h);
  const align = opts.align || 'left';
  let x0 = x;
  if (align === 'right') x0 = x - w;
  else if (align === 'centre') x0 = x - w / 2;
  const out = [];
  for (let i = 0; i < s.length; i++) {
    const ox = x0 + i * h * c.advance;
    const cell = capsule(ox, y, ox + h * c.cell, y + h, stroke, opts);
    cell.digit = Number(s[i]);
    cell.labelX = x0;
    out.push(cell);
  }
  return out;
}

function spec(id, label, primitives, opts = {}) {
  return {
    id, label,
    plane: opts.plane || 'ffp',
    illumColor: RETICLE_CFG.illum[opts.illum || id] || RETICLE_CFG.illum.reddot,
    // bloom strength around the lit elements: a dot blooms, a thin illuminated line must not white out
    glow: opts.glow === undefined ? 0.5 : opts.glow,
    primitives,
  };
}

// data lines from src/aim_reticles.js -> capsules; weight 1 is a hairline, 3 a heavy post
function dataLines(lines, weights = { 1: RETICLE_CFG.thin, 3: RETICLE_CFG.heavy }, opts) {
  const out = [];
  for (const l of lines) {
    const w = weights[l.weight] || weights[1];
    if (l.axis === 'x') out.push(capsule(l.fromMrad, l.atMrad, l.toMrad, l.atMrad, w, opts));
    else out.push(capsule(l.atMrad, l.fromMrad, l.atMrad, l.toMrad, w, opts));
  }
  return out;
}

/**
 * Outer posts of a tube reticle: for each direction a hairline from the end of the engraved wire (`fromMrad`
 * along the direction) to the post, then the solid post out past the edge of the glass.
 * @param {Array<[number, number, number]>} dirs [dx, dy, fromMrad] with (dx, dy) a unit axis direction
 * @returns {Array<object>} primitives
 */
export function outerPosts(dirs) {
  const P = RETICLE_CFG.post, out = [];
  for (const [dx, dy, from] of dirs) {
    out.push(capsule(dx * from, dy * from, 0, 0, RETICLE_CFG.thin, { lb: [dx * P.fromLens, dy * P.fromLens], minPx: RETICLE_CFG.minPx.thin }));
    out.push(capsule(0, 0, 0, 0, P.w, { la: [dx * P.fromLens, dy * P.fromLens], lb: [dx * P.toLens, dy * P.toLens], minPx: P.minPx, dark: 1 }));
  }
  return out;
}

// ------------------------------------------------------------------------------- the reticles

/**
 * Every optic reticle the game can show, keyed by OPTICS.sights[].reticle where that matches, plus
 * 'mildot_hash' (the 6x DMR).
 * 'dot' | 'holo' | 'bdc' | 'mildot' are the ids in src/aim_reticles.js.
 * @param {string} id
 * @returns {object} spec
 */
export function reticleSpec(id) {
  switch (id) {
    case 'dot': return redDotSpec();
    case 'holo': return holoSpec();
    case 'bdc': return chevronSpec();
    case 'mildot': return milDotSpec();
    case 'mildot_hash': return milHashSpec();
    default: throw new RangeError('reticle_spec: unknown reticle ' + id);
  }
}

/** @type {string[]} */
export const RETICLE_IDS = ['dot', 'holo', 'bdc', 'mildot', 'mildot_hash'];

/**
 * Red dot: one 2 MOA illuminated dot. Its brightness is driven by scene luminance at draw time
 * (src/reticle_shader.js), and it never renders smaller than a pixel and a bit at 1x.
 */
export function redDotSpec() {
  const r = (RETICLE_CFG.redDotMoa * RETICLE_CFG.moaMrad) / 2;
  return spec('dot', 'Red dot 2 MOA', [dot(0, 0, r, { illum: 1 })], { illum: 'reddot', glow: 0.85 });
}

/**
 * Holographic: the 68 MOA ring from RETICLES.holo (radius ringMrad) plus a fine centre dot, both
 * illuminated, the ring dimmer than the dot.
 */
export function holoSpec() {
  const ring = RETICLES.holo.ringMrad;
  const prims = circle(0, 0, ring, 36, RETICLE_CFG.thin, { illum: 1, alpha: RETICLE_CFG.holoRingAlpha });
  prims.push(dot(0, 0, RETICLE_CFG.holoDotMrad, { illum: 1 }));
  // a many-segment ring must not glow per segment or the 64 capsules pile up into a blob at 1x
  return spec('holo', 'Holographic ring + dot', prims, { illum: 'holo', glow: 0.15 });
}

/**
 * 4x prism: an illuminated chevron with its tip on the aiming point over the BDC ladder from
 * RETICLES.bdc (drop bars every mil below the centre).
 */
export function chevronSpec() {
  const c = RETICLE_CFG.chevron;
  const prims = polyline([-c.half, c.tipUp - c.drop, 0, c.tipUp, c.half, c.tipUp - c.drop], RETICLE_CFG.mid, { illum: 1 });
  prims.push(...dataLines(RETICLES.bdc.lines));
  prims.push(dot(0, 0, RETICLE_CFG.hair, { illum: 0 }));
  prims.push(...outerPosts([[-1, 0, 9], [1, 0, 9], [0, -1, 7.5]]));
  return spec('bdc', 'Prism 4x chevron + BDC', prims, { illum: 'acog', glow: 0.25 });
}

/**
 * 6x DMR: German #4 heavy posts with a fine illuminated crosshair and mil hash marks every mrad, for
 * holding over targets at unknown range without a lit ladder.
 */
export function milHashSpec() {
  const W = RETICLE_CFG, gap = 0.55;
  const prims = [
    capsule(-9, 0, -gap, 0, W.thin), capsule(gap, 0, 9, 0, W.thin),
    capsule(0, -9, 0, -gap, W.thin), capsule(0, gap, 0, 9, W.thin),
    ...outerPosts([[-1, 0, 9], [1, 0, 9], [0, -1, 9]]), // German #4: posts at 3, 6 and 9 o'clock
  ];
  prims.push(...dataLines(RETICLES.mildot_hash.lines, { 1: W.hair }));
  prims.push(dot(0, 0, 0.14, { illum: 1 }));
  return spec('mildot_hash', 'DMR 6x mil hash', prims, { illum: 'dmr', glow: 0.4 });
}

/**
 * Variable sniper: the mil-dot grid from RETICLES.mildot (thin centre wires, heavy outer posts, a dot
 * every mil), an illuminated centre dot, mil numbers 2/4/6/8 beside the lower vertical wire and a
 * target-height ranging ladder on the lower left: each tick sits at the mil mark a 1.8 m target fills at
 * that range, so the number beside it is the range in hundreds of metres (milsFromRange).
 */
export function milDotSpec() {
  const R = RETICLES.mildot, W = RETICLE_CFG;
  const prims = dataLines(R.lines, { 1: W.thin, 3: W.mid });
  // sizeMrad is a diameter; the odd mils wait for room, so a low magnification shows dots, not a bead chain
  for (const m of R.marks) prims.push(dot(m.xMrad, m.yMrad, m.sizeMrad / 2, { minPx: W.milDotMinPx, show: (m.xMrad + m.yMrad) % 2 ? W.show.oddDot : 0 }));
  prims.push(...outerPosts([[-1, 0, 9], [1, 0, 9], [0, -1, 9]]));
  prims.push(dot(0, 0, 0.13, { illum: 1 }));
  // mil numbers beside the lower vertical wire
  for (let i = 2; i <= 8; i += 2) prims.push(...digits(String(i), 0.85, -i - 0.8, { h: 1.6, alpha: 0.9, show: W.show.fine, minPx: 11 }));
  // ranging ladder: y = -mils needed for a 1.8 m target at that range
  const L = W.ladder, rg = W.ranging;
  const ys = rg.ranges.map((r) => -milsFromRange(rg.heightM, r));
  const fine = { show: W.show.fine };
  prims.push(capsule(L.x, ys[ys.length - 1] - 0.5, L.x, ys[0] - 0.5, L.line, fine));
  rg.ranges.forEach((r, i) => {
    const y = ys[i];
    prims.push(capsule(L.x - L.tick, y, L.x + L.tick, y, W.hair, fine));
    prims.push(...digits(String(Math.round(r / 100)), L.labelX, y - L.labelH / 2, { h: L.labelH, alpha: 0.85, show: W.show.fine, minPx: 11 }));
  });
  return spec('mildot', 'Sniper mil-dot + ranging', prims, { illum: 'sniper', glow: 0.6 });
}

// Bars to the right of the central engraving show gameplay drop: each bar's height is the hold-over in world
// angles (the `scale` of the engraving is divided out), so a target sitting on the bar is hit at that range.
// The columns are staggered horizontally (on a fast rifle the 100 and 200 m bars are less than a mil apart)
// and anchored to the glass, not to the magnification.
export function addHoldMarks(spec, rows, scale = 1) {
  const h = RETICLE_CFG.hold;
  rows.forEach(({ rangeM, dropM }, i) => {
    const y = -holdOverMils(dropM, rangeM) / scale, lens = [h.startLens + i * h.columnLens, 0];
    spec.primitives.push(capsule(0, y, 0, y, RETICLE_CFG.mid, { la: lens, lb: [lens[0] + h.tickLens, 0], minPx: h.barMinPx }));
    spec.primitives.push(...digits(String(rangeM), 0, y - h.labelH - h.labelGap, { h: h.labelH, la: lens, lb: lens, minPx: h.labelPx }));
  });
  return spec;
}

/**
 * Throws unless every number in a spec is finite and every stroke is positive: the GPU layer uploads this
 * data straight into a buffer, so a NaN here would be an invisible or exploding reticle.
 * @param {object} s spec
 * @returns {object} the same spec
 */
export function checkSpec(s) {
  if (!s || !Array.isArray(s.primitives) || !s.primitives.length) throw new TypeError('reticle_spec: empty spec');
  for (const p of s.primitives) {
    finite(p.a[0], 'a[0]'); finite(p.a[1], 'a[1]'); finite(p.b[0], 'b[0]'); finite(p.b[1], 'b[1]');
    positive(p.w, 'w');
    finite(p.alpha === undefined ? 1 : p.alpha, 'alpha');
    if (p.alpha !== undefined && (p.alpha < 0 || p.alpha > 1)) throw new RangeError('reticle_spec: alpha out of range');
  }
  return s;
}
