// Layout of the on-screen touch controls (pure maths, no DOM). Given the viewport, the safe-area insets and
// which optional buttons exist, it returns a rectangle for every button and for the two HUD blocks that share
// the screen with them. src/input.js applies the rectangles as inline styles and re-runs the layout on every
// resize; test/touch_layout.test.mjs checks at each supported size that nothing overlaps, nothing is smaller
// than a finger and nothing leaves the safe area.
import { placeButton } from './touch_profile.js';
import { TOUCH, MOBILE } from './config_touch.js';
import { I18N } from './config_i18n.js';
import { CONTEXT } from './config_context.js';
import { minimapRect } from './hud_minimap_draw.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const px = (v) => Math.round(v);
const scaled = (triple, k) => px(clamp(triple[0] * k, triple[1], triple[2]));

// Rows of the right-hand cluster, each filled from the right edge. An optional button keeps its slot, so a
// button that appears while aiming (zoom, hold breath) never moves.
const ROW_A = ['fire', 'ads', 'reload'];
const ROW_B = ['jump', 'crouch', 'nade', 'swap', 'ping', 'leanR', 'leanL'];
const ROW_C = ['zoomIn', 'zoomOut', 'breath', 'optic', 'streak'];
const CORE = new Set(['fire', 'ads', 'reload', 'jump', 'crouch', 'nade', 'swap']);

/** Size scale of the controls for a screen: 1 on a 768 px short side (iPad landscape), smaller on a phone. */
export function touchScale(w, h) {
  return clamp(Math.min(w, h) / TOUCH.refShort, TOUCH.kMin, TOUCH.kMax);
}

/** Width and height (px) of one button at scale k. Every button is at least TOUCH.minTarget. */
export function touchButtonSize(id, k) {
  if (id === 'score') return { w: Math.max(scaled(TOUCH.size.score, k), TOUCH.minTarget), h: TOUCH.minTarget };
  const v = Math.max(scaled(TOUCH.size[id] || TOUCH.size.optional, k), TOUCH.minTarget);
  return { w: v, h: v };
}

function normSafe(s) {
  const out = { top: 0, right: 0, bottom: 0, left: 0 };
  if (s) for (const key of Object.keys(out)) { const v = Number(s[key]); if (Number.isFinite(v) && v > 0) out[key] = v; }
  return out;
}

export const rectsOverlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const rectInside = (r, b) => r.x >= b.x - 0.01 && r.y >= b.y - 0.01 && r.x + r.w <= b.x + b.w + 0.01 && r.y + r.h <= b.y + b.h + 0.01;

/** Reserve the top-left corner WebKit's element-full-screen exit "X" sits on (touch). Returns the safe
 *  insets to lay out against in full screen: the device insets, plus the "X" inset at the top and left. */
export function fullscreenSafe(safe) {
  const s = normSafe(safe);
  return { ...s, top: Math.max(s.top, TOUCH.fsXInset), left: Math.max(s.left, TOUCH.fsXInset) };
}

/**
 * @param {{ w: number, h: number, safe?: { top?: number, right?: number, bottom?: number, left?: number } }} view
 * @param {{ team?: boolean, actions?: Record<string, boolean>, topBar?: { x: number, w: number, bottom: number } }} [opts]
 *   team: the SCORE button exists; actions: which optional buttons exist (TOUCH.actions keys);
 *   topBar: where the duel / team top bar is drawn, so the ammo block can clear it (omitted: the block keeps
 *   below TOUCH.hud.topBand)
 * @returns {{ k: number, gap: number, rects: Record<string, {x:number,y:number,w:number,h:number}>,
 *   hud: { health: object, ammo: object }, stick: {x:number,y:number,w:number,h:number}, clusterW: number,
 *   bounds: {x:number,y:number,w:number,h:number}, safe: object, fonts: object }} hud.ammo.compact is set when
 *   the weapon name line was dropped to make room
 */
export function touchLayout(view, opts = {}) {
  const w = Math.max(1, view.w), h = Math.max(1, view.h);
  const safe = normSafe(view.safe);
  const k = touchScale(w, h);
  const gap = px(clamp(TOUCH.gapK * k, TOUCH.gapMin, TOUCH.gapMax));
  const on = opts.actions || {};
  const fireExtra = px(TOUCH.fireGapExtra * clamp((k - TOUCH.kMin) / (1 - TOUCH.kMin), 0, 1));
  const L = safe.left + TOUCH.edge, T = safe.top + TOUCH.edge;
  const R = w - safe.right - TOUCH.edge, B = h - safe.bottom - TOUCH.edge;
  const rects = {};

  // top row: pause in the corner, the scoreboard button beside it in team play
  const p = touchButtonSize('pause', k);
  rects.pause = { x: R - p.w, y: T, w: p.w, h: p.h };
  let topBottom = T + p.h;
  if (opts.team) {
    const s = touchButtonSize('score', k);
    rects.score = { x: rects.pause.x - gap - s.w, y: T, w: s.w, h: s.h };
    topBottom = Math.max(topBottom, T + s.h);
  }

  // right-hand cluster: rows stacked from the bottom edge, each filled from the right, bottom-aligned
  const rows = [ROW_A, ROW_B.filter((id) => CORE.has(id) || on[id]), ROW_C.filter((id) => on[id])];
  let bottom = B, clusterTop = B;
  const rowTops = []; // top of each placed row: A, B, then C when an aim-only button is enabled
  for (const ids of rows) {
    if (!ids.length) continue;
    let x = R, rowH = 0;
    for (const id of ids) {
      const d = touchButtonSize(id, k);
      x -= d.w;
      rects[id] = { x, y: bottom - d.h, w: d.w, h: d.h };
      x -= id === 'fire' ? gap + fireExtra : gap;
      rowH = Math.max(rowH, d.h);
    }
    clusterTop = bottom - rowH;
    rowTops.push(clusterTop);
    bottom -= rowH + gap;
  }

  // HUD blocks: health right of the stick zone at the bottom, ammo under the pause row and the top bar
  const hf = scaled(TOUCH.hud.healthFont, k), af = scaled(TOUCH.hud.ammoFont, k), nf = scaled(TOUCH.hud.nameFont, k);
  const hw = scaled(TOUCH.hud.healthW, k), hh = px(TOUCH.hud.healthBase + TOUCH.hud.healthLine * hf);
  const aw = scaled(TOUCH.hud.ammoW, k), ah = px(nf * TOUCH.hud.nameLine + af * TOUCH.hud.ammoLine);
  // The ammo block sits in the top-right corner under the pause / SCORE row. It has to clear the duel or team
  // top bar when it reaches that far left (opts.topBar, measured by src/input.js) and the top row of the button
  // cluster below it. Where there is no room for both lines the weapon name is dropped and the block narrows to
  // the count alone (compact), which on a short phone is the difference between a readable count and an overlap.
  const topBar = opts.topBar && Number.isFinite(opts.topBar.x) && Number.isFinite(opts.topBar.bottom) ? opts.topBar : null;
  // band: with no top bar measured, keep below where one would be (topBand); the compact block on a short phone
  // drops that guess, since nothing is drawn there
  const ammoAt = (bw, bh, band) => {
    const x = R - bw;
    const under = topBar && x < topBar.x + topBar.w && x + bw > topBar.x;
    const y = px(Math.max(topBottom + gap, under ? topBar.bottom + gap : topBar || !band ? 0 : safe.top + TOUCH.hud.topBand));
    return { x, y, w: bw, h: bh, fits: y + bh <= clusterTop - gap };
  };
  let ammo = ammoAt(aw, ah, true);
  if (!ammo.fits) {
    ammo = ammoAt(Math.min(aw, scaled(TOUCH.hud.ammoCompactW, k)), px(af * TOUCH.hud.ammoLine), false);
    ammo.compact = true;
  }
  delete ammo.fits;
  // The in-match FULL SCREEN button (src/fullscreen_ui.js shows and hides it): the right edge, just below the
  // ammo block. Anchored to the ammo block (not the button cluster) so it never moves when the aim-only
  // buttons appear; omitted on a screen too short to clear the cluster (small phones). The spec needs it at
  // the iPad sizes.
  const fsz = touchButtonSize('fullscreen', k);
  const tablet = Math.min(w, h) >= TOUCH.fsMinShort;
  if (tablet && ammo.y + ammo.h + gap + fsz.h <= clusterTop - gap) {
    rects.fullscreen = { x: R - fsz.w, y: ammo.y + ammo.h + gap, w: fsz.w, h: fsz.h };
  }
  // what the context slot must stay under: the full ammo block and, on a tablet, the FULL SCREEN button (both
  // taken at their largest, so the slot does not move when either changes)
  const cc = CONTEXT.centreClear, centre = { x: w / 2 - cc, y: h / 2 - cc, w: 2 * cc, h: 2 * cc };
  rects.context = contextRect(k, gap, R, rowTops[1], ammo.y + ah + (tablet ? gap + fsz.h : 0), centre, safe.top + TOUCH.hud.topBand + gap);
  const clusterLeft = Math.min(...Object.keys(rects).filter((id) => id !== 'pause' && id !== 'score').map((id) => rects[id].x));
  const stickW = px(Math.max(L, Math.min(w * TOUCH.stickZone, clusterLeft - gap)));
  const hud = {
    health: { x: Math.max(L, stickW + gap), y: B - hh, w: hw, h: hh },
    ammo,
    minimap: minimapRect({ w, h, safe, bounds: { x: L, y: T, w: R - L, h: B - T }, topBar }),
  };
  const bounds = { x:L, y:T, w:R-L, h:B-T };
  const profile = opts.profile;
  if (profile?.extra === 'on' || (profile?.extra === 'phone' && Math.min(w,h)<=MOBILE.phoneHeight)) {
    rects.extraFire={x:L+bounds.w*MOBILE.extraX,y:T+bounds.h*MOBILE.extraY,w:MOBILE.extraSize,h:MOBILE.extraSize};
  }
  const base={...rects};
  if (profile) {
    for (const id of Object.keys(rects)) rects[id]=placeButton(rects[id],bounds,profile.layout[id],profile.mirror);
    if (profile.mirror) for (const r of Object.values(hud)) r.x=L+R-r.x-r.w;
  }
  return {
    k, gap, rects, base, hud,
    stick: { x: 0, y: 0, w: stickW, h },
    clusterW: R - clusterLeft,
    bounds: { x: L, y: T, w: R - L, h: B - T },
    safe,
    fonts: { health: hf, ammo: af, name: nf },
  };
}

// The context action slot (src/context_slot.js): at the right edge right above the cluster, where the right
// thumb reaches by sliding up from JUMP. The aim-only row's height is always reserved below it, so the slot never
// moves when + / - / HOLD appear. Where that column is too short (phones: it would reach the FULL SCREEN button or
// the ammo block), it sits at the left end of the aim-only row's reserved width instead, bottom-aligned with it,
// raised above the crosshair box when it would cover it and there is room under the top bar band.
function contextRect(k, gap, R, rowBTop, aboveBottom, centre, topLimit) {
  const c = touchButtonSize('context', k), o = touchButtonSize('optional', k);
  const bottom = rowBTop - gap - o.h - gap;
  if (bottom - c.h >= aboveBottom + gap) return { x: R - c.w, y: bottom - c.h, w: c.w, h: c.h };
  const rowW = ROW_C.length * (o.w + gap);
  const r = { x: R - rowW - c.w, y: rowBTop - gap - c.h, w: c.w, h: c.h };
  const up = centre.y - gap - c.h;
  return rectsOverlap(r, centre) && up >= topLimit ? { ...r, y: up } : r;
}

/**
 * The button a touch that hit no button should still press: the nearest of `ids` whose rim is within its slop
 * (TOUCH.slop), or null. Buttons are round, so the distance is taken from the rim of the inscribed circle.
 * @param {number} x @param {number} y touch position (px)
 * @param {Record<string, {x:number,y:number,w:number,h:number}>} rects placed buttons (touchLayout().rects)
 * @param {Iterable<string>} ids the buttons that are on screen right now
 */
export function touchSlopTarget(x, y, rects, ids, S = TOUCH.slop) {
  let best = null, bestD = Infinity;
  for (const id of ids) {
    const r = rects && rects[id];
    if (!r || S.none.includes(id)) continue;
    const d = Math.hypot(x - (r.x + r.w / 2), y - (r.y + r.h / 2)) - Math.min(r.w, r.h) / 2;
    const slop = id === 'fire' || id === 'extraFire' ? S.fire : S.other;
    if (d <= slop && d < bestD) { best = id; bestD = d; }
  }
  return best;
}

/** Font size (px) of a button label: scaled with the button, larger for a one- or two-character label. */
const CJK = /[\u3400-\u9fff]/;
export function touchLabelFont(size, label) {
  const s = String(label);
  // Chinese: each glyph is about 1 em wide, so fit the glyph count, with a higher floor (src/config_i18n.js)
  if (CJK.test(s)) return px(clamp(size * I18N.cjkLabelFill / Math.max(2, s.length), I18N.cjkLabelMin, I18N.cjkLabelMax));
  if (s.length <= 2) return px(clamp(size * TOUCH.iconFontK, TOUCH.fontMin, 22));
  return px(clamp(size * TOUCH.fontK, TOUCH.fontMin, TOUCH.fontMax));
}
