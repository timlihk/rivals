// Pure minimap geometry, deterministic static footprint builder, offscreen baker and zero-allocation
// 2D canvas renderer (src/hud_minimap.js drives it at 10 Hz). No THREE import; safe to test in Node.
import { drawRoutes } from './map_guidance.js';
import { MOBILE, TOUCH } from './config_touch.js';
import { minimapPalette } from './access_colors.js';

export const MINIMAP = Object.freeze({
  tabletSize: 132,        // px diameter on tablets and desktop
  phoneSize: 104,         // px diameter on phones (short side <= MOBILE.phoneHeight)
  redrawHz: 10,           // dynamic canvas redraw cadence
  rangeM: 46,             // world metres from centre to circular rim
  minWallH: 1.2,          // m: boxes taller than this enter the static footprint
  deepFloorY: -1.5,       // m: boxes starting at or below this are ground / terrain slabs
  minBoxSpan: 0.25,       // m: skip slivers narrower than this on both X and Z
  largeMapSpan: 90,       // m: maps spanning more than this use cellLarge, else cellSmall
  cellSmall: 0.5,         // m grid resolution on small maps
  cellLarge: 1.0,         // m grid resolution on large maps
  staticPpm: 3,           // offscreen static canvas pixels per metre
  maxStaticPx: 1024,      // cap offscreen canvas dimension
  fireRevealSec: 2.0,     // s an enemy stays revealed after unsuppressed gunfire
  fireRangeM: 60,         // m max distance from viewer for gunfire reveal
  deadMarkSec: 3.0,       // s a dead teammate cross remains visible
  losRangeM: 90,          // m max teammate line-of-sight reveal distance
  losCosHalfFov: 0.342,   // cos(70 deg) forward vision cone for teammate LOS
  eyeOffsetY: 1.55,       // m above feet for teammate LOS origin
  chestOffsetY: 1.2,      // m above feet for enemy LOS target
  unsuppressedNoise: 15,  // minimum weapon noise (m) to count as unsuppressed
  recoilJump: 0.05,       // bot.recoil rise threshold to detect a shot
  recoilPeak: 0.99,       // bot.recoil peak value on shot frame
  markerPad: 7,           // px inside rim for edge-clamped markers
  northInset: 8,          // px inside rim for North badge centre
  topBarPad: 2,           // px clearance below top bar when shifted down
  maxSlots: 16,           // fixed pre-allocated combatant / marker slots
  firePulseSec: 0.45,     // s subtle pulse ring after a gunshot
});

export const MARKER = Object.freeze({ mate: 1, deadMate: 2, enemy: 3, body: 4, ping: 5 }); // ping: a team ping (src/ping.js) // body: the drone pilot's own body (src/hud_minimap.js)

const COLORS = Object.freeze({
  bg: 'rgba(6, 10, 15, 0.76)',
  floor: 'rgba(28, 39, 52, 0.42)',
  bounds: 'rgba(165, 190, 215, 0.32)',
  wall: 'rgba(182, 200, 218, 0.48)',
  wallEdge: 'rgba(220, 236, 250, 0.52)',
  ring: 'rgba(255, 255, 255, 0.12)',
  axis: 'rgba(255, 255, 255, 0.07)',
  rim: 'rgba(255, 255, 255, 0.34)',
  darkStroke: 'rgba(4, 7, 11, 0.92)',
  self: '#f4fbff',
  enemy: '#ff3b30',
  enemyRing: '#ff6e5a',
  northBg: 'rgba(6, 10, 15, 0.88)',
  northRim: 'rgba(255, 211, 106, 0.55)',
  northText: '#ffd36a',
  mateBlue: '#56b4ff',
  mateRed: '#ff7d57',
  mateOrange: '#ffaa44',
});

// Scratch points reused on every 10 Hz redraw (zero steady-state allocations).
const _pt = { x: 0, y: 0 };
const _clamped = { x: 0, y: 0, clamped: false };
const _north = { x: 0, y: 0 };

/** Diameter in CSS pixels: 104 on phones, 132 on tablets and desktop. */
export function minimapSize(w, h) {
  return Math.min(w, h) <= MOBILE.phoneHeight ? MINIMAP.phoneSize : MINIMAP.tabletSize;
}

/**
 * Top-left minimap rectangle inside the safe area, shifted down only if it would overlap topBar.
 * Pure maths so src/touch_layout.js and desktop sizing share one placement rule.
 */
export function minimapRect({ w, h, safe, bounds, topBar }) {
  const size = minimapSize(w, h);
  const sl = safe?.left || 0, st = safe?.top || 0, sr = safe?.right || 0, sb = safe?.bottom || 0;
  const b = bounds || {
    x: sl + TOUCH.edge,
    y: st + TOUCH.edge,
    w: Math.max(size, w - sl - sr - TOUCH.edge * 2),
    h: Math.max(size, h - st - sb - TOUCH.edge * 2),
  };
  const x = Math.round(b.x);
  let y = Math.round(b.y);
  if (topBar && Number.isFinite(topBar.x) && Number.isFinite(topBar.w) && Number.isFinite(topBar.bottom)) {
    const overlapsX = x < topBar.x + topBar.w && topBar.x < x + size;
    const overlapsY = y < topBar.bottom && 0 < y + size;
    if (overlapsX && overlapsY) {
      y = Math.min(Math.round(b.y + b.h - size), Math.ceil(topBar.bottom) + MINIMAP.topBarPad);
    }
  }
  return { x, y, w: size, h: size };
}

/**
 * Project world (wx, wz) relative to viewer (px, pz, yaw) into radar pixel offset from centre.
 * Forward (-sin(yaw), -cos(yaw)) maps to UP (-y); right (cos(yaw), -sin(yaw)) maps to RIGHT (+x).
 */
export function worldToRadar(wx, wz, px, pz, yaw, scale, out = { x: 0, y: 0 }) {
  const dx = wx - px, dz = wz - pz;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  out.x = (c * dx - s * dz) * scale;
  out.y = (s * dx + c * dz) * scale;
  return out;
}

/** Clamp a radar offset (x, y) to stay within maxR of centre. */
export function clampToRadius(x, y, maxR, out = { x: 0, y: 0, clamped: false }) {
  const d2 = x * x + y * y;
  if (d2 > maxR * maxR && d2 > 0) {
    const k = maxR / Math.sqrt(d2);
    out.x = x * k; out.y = y * k; out.clamped = true;
  } else {
    out.x = x; out.y = y; out.clamped = false;
  }
  return out;
}

/** Rim offset of world North (-z) at radius r when the viewer faces yaw. */
export function northMarkerPos(yaw, r, out = { x: 0, y: 0 }) {
  out.x = Math.sin(yaw) * r;
  out.y = -Math.cos(yaw) * r;
  return out;
}

function resolveBounds(colliders, bounds) {
  if (bounds && Number.isFinite(bounds.minX) && Number.isFinite(bounds.maxX) &&
      Number.isFinite(bounds.minZ) && Number.isFinite(bounds.maxZ)) {
    return { minX: bounds.minX, maxX: bounds.maxX, minZ: bounds.minZ, maxZ: bounds.maxZ };
  }
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (!c || c.bulletPass || c.minY <= MINIMAP.deepFloorY) continue;
    if (c.maxY - c.minY <= MINIMAP.minWallH || c.maxY - Math.max(0, c.minY) <= MINIMAP.minWallH) continue;
    if (c.minX < minX) minX = c.minX;
    if (c.maxX > maxX) maxX = c.maxX;
    if (c.minZ < minZ) minZ = c.minZ;
    if (c.maxZ > maxZ) maxZ = c.maxZ;
  }
  if (!Number.isFinite(minX)) return { minX: -32, maxX: 32, minZ: -22, maxZ: 22 };
  return { minX, maxX, minZ, maxZ };
}

/**
 * Deterministically build a simplified 2D solid footprint from map colliders taller than 1.2 m.
 * Rasterises qualifying solids onto a canonical grid and merges adjacent runs horizontally and
 * vertically, so output is independent of collider input order and removes redundant inner geometry.
 */
export function buildFootprint(colliders, bounds, gaps = null) {
  const list = Array.isArray(colliders) ? colliders : [];
  const B = resolveBounds(list, bounds);
  const spanX = Math.max(1, B.maxX - B.minX);
  const spanZ = Math.max(1, B.maxZ - B.minZ);
  const cell = Math.max(spanX, spanZ) > MINIMAP.largeMapSpan ? MINIMAP.cellLarge : MINIMAP.cellSmall;
  const cols = Math.max(1, Math.ceil(spanX / cell));
  const rows = Math.max(1, Math.ceil(spanZ / cell));
  const grid = new Uint8Array(cols * rows);

  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (!c || c.bulletPass || c.overhead) continue; // overhead: what is left above a breach (src/struct.js)
    if (!Number.isFinite(c.minX + c.maxX + c.minY + c.maxY + c.minZ + c.maxZ)) continue;
    if (c.minY <= MINIMAP.deepFloorY) continue;
    if (c.maxY - c.minY <= MINIMAP.minWallH) continue;
    if (c.maxY - Math.max(0, c.minY) <= MINIMAP.minWallH) continue;
    const x0 = Math.max(B.minX, c.minX), x1 = Math.min(B.maxX, c.maxX);
    const z0 = Math.max(B.minZ, c.minZ), z1 = Math.min(B.maxZ, c.maxZ);
    if (x1 <= x0 || z1 <= z0) continue;
    if (x1 - x0 < MINIMAP.minBoxSpan && z1 - z0 < MINIMAP.minBoxSpan) continue;
    const ix0 = Math.max(0, Math.min(cols - 1, Math.floor((x0 - B.minX) / cell)));
    const ix1 = Math.max(ix0 + 1, Math.min(cols, Math.ceil((x1 - B.minX) / cell)));
    const iz0 = Math.max(0, Math.min(rows - 1, Math.floor((z0 - B.minZ) / cell)));
    const iz1 = Math.max(iz0 + 1, Math.min(rows, Math.ceil((z1 - B.minZ) / cell)));
    for (let rz = iz0; rz < iz1; rz++) {
      const rowOff = rz * cols;
      for (let cx = ix0; cx < ix1; cx++) grid[rowOff + cx] = 1;
    }
  }

  // Breaches walked through (src/struct.js gaps: { minX, maxX, minZ, maxZ }): the wall's line is opened there,
  // by every cell whose middle lies in the gap and at least the cell at its centre (a cell can be wider than it).
  for (const q of gaps || []) {
    const mx = Math.floor(((q.minX + q.maxX) / 2 - B.minX) / cell), mz = Math.floor(((q.minZ + q.maxZ) / 2 - B.minZ) / cell);
    const x0 = Math.min(mx, Math.ceil((q.minX - B.minX) / cell - 0.5)), x1 = Math.max(mx, Math.floor((q.maxX - B.minX) / cell - 0.5));
    const z0 = Math.min(mz, Math.ceil((q.minZ - B.minZ) / cell - 0.5)), z1 = Math.max(mz, Math.floor((q.maxZ - B.minZ) / cell - 0.5));
    for (let rz = Math.max(0, z0); rz <= Math.min(rows - 1, z1); rz++) for (let cx = Math.max(0, x0); cx <= Math.min(cols - 1, x1); cx++) grid[rz * cols + cx] = 0;
  }

  // Run-length extract horizontal strips and merge identical vertical neighbours.
  const rects = [];
  let prev = new Map();
  for (let rz = 0; rz < rows; rz++) {
    const next = new Map();
    const rowOff = rz * cols;
    let cx = 0;
    while (cx < cols) {
      if (!grid[rowOff + cx]) { cx++; continue; }
      const start = cx;
      while (cx < cols && grid[rowOff + cx]) cx++;
      const key = start * (cols + 1) + cx;
      const existing = prev.get(key);
      if (existing) {
        existing.d = Math.min(B.maxZ, B.minZ + (rz + 1) * cell) - existing.z;
        next.set(key, existing);
      } else {
        const rx = B.minX + start * cell;
        const rzW = B.minZ + rz * cell;
        const rw = Math.min(B.maxX, B.minX + cx * cell) - rx;
        const rd = Math.min(B.maxZ, B.minZ + (rz + 1) * cell) - rzW;
        const r = { x: rx, z: rzW, w: rw, d: rd };
        rects.push(r);
        next.set(key, r);
      }
    }
    prev = next;
  }
  return { bounds: B, cell, rects };
}

/** Bake a map footprint once into an offscreen canvas (never called per frame). */
export function bakeStaticLayer(footprint, doc = document) {
  if (!doc || !footprint) return null;
  const B = footprint.bounds;
  const spanX = Math.max(1, B.maxX - B.minX);
  const spanZ = Math.max(1, B.maxZ - B.minZ);
  const ppm = Math.min(MINIMAP.staticPpm, MINIMAP.maxStaticPx / Math.max(spanX, spanZ));
  const w = Math.max(2, Math.ceil(spanX * ppm));
  const h = Math.max(2, Math.ceil(spanZ * ppm));
  const canvas = doc.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = COLORS.floor;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = COLORS.wall;
  const rects = footprint.rects;
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    ctx.fillRect((r.x - B.minX) * ppm, (r.z - B.minZ) * ppm, r.w * ppm, r.d * ppm);
  }
  ctx.strokeStyle = COLORS.wallEdge;
  ctx.lineWidth = Math.max(0.75, ppm * 0.25);
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    ctx.strokeRect((r.x - B.minX) * ppm, (r.z - B.minZ) * ppm, r.w * ppm, r.d * ppm);
  }

  ctx.strokeStyle = COLORS.bounds;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(0.75, 0.75, w - 1.5, h - 1.5);

  return { canvas, minX: B.minX, minZ: B.minZ, ppm, w, h };
}

/** Pre-allocated draw state handed to drawMinimap every 10 Hz tick (zero steady-state allocations). */
export function createDrawState() {
  const markers = new Array(MINIMAP.maxSlots);
  for (let i = 0; i < MINIMAP.maxSlots; i++) {
    markers[i] = { kind: 0, x: 0, z: 0, yaw: 0, team: -1, age: 0 };
  }
  return { px: 0, pz: 0, yaw: 0, myTeam: -1, markerCount: 0, markers };
}

function mateColor(team, palette) {
  const p = minimapPalette(palette);
  return team === 1 ? p.team1 : p.team0;
}

function drawDeadMate(ctx, mx, my, m, clamped, palette) {
  const fade = Math.max(0.18, 0.72 * (1 - m.age / MINIMAP.deadMarkSec));
  const d = clamped ? 2.8 : 3.6;
  ctx.globalAlpha = fade;
  ctx.strokeStyle = mateColor(m.team, palette);
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(mx - d, my - d); ctx.lineTo(mx + d, my + d);
  ctx.moveTo(mx + d, my - d); ctx.lineTo(mx - d, my + d);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawMate(ctx, mx, my, m, yaw, clamped, palette) {
  const col = mateColor(m.team, palette), rDot = clamped ? 3.0 : 3.6;
  const rel = yaw - m.yaw, fx = Math.sin(rel), fy = -Math.cos(rel);
  ctx.strokeStyle = COLORS.darkStroke; ctx.lineWidth = 3.0;
  ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx + fx * (rDot + 4.0), my + fy * (rDot + 4.0)); ctx.stroke();
  ctx.strokeStyle = col; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx + fx * (rDot + 3.6), my + fy * (rDot + 3.6)); ctx.stroke();
  ctx.fillStyle = col; ctx.strokeStyle = COLORS.darkStroke; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(mx, my, rDot, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
}

function drawEnemy(ctx, mx, my, m, clamped, palette) {
  const p = minimapPalette(palette), col = p.enemy, ring = p.enemyRing; // enemies are 'the enemy' colour, any team
  const rDot = clamped ? 3.1 : 3.9;
  if (m.age < MINIMAP.firePulseSec) {
    const f = 1 - m.age / MINIMAP.firePulseSec;
    ctx.globalAlpha = 0.75 * f;
    ctx.strokeStyle = ring; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(mx, my, rDot + (1 - f) * 5.5, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = col; ctx.strokeStyle = COLORS.darkStroke; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(mx, my, rDot, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
}

// the drone pilot's own body: a ring in the player's own colour with a dot, a little larger than a soldier's mark,
// so "home" cannot be mistaken for anybody else
function drawBody(ctx, mx, my, clamped) {
  const r = clamped ? 4.2 : 5.2;
  ctx.strokeStyle = COLORS.darkStroke; ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.arc(mx, my, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = COLORS.self; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(mx, my, r, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = COLORS.self;
  ctx.beginPath(); ctx.arc(mx, my, 1.9, 0, Math.PI * 2); ctx.fill();
}

// a team ping: a yellow ring with a dot, with a second ring closing in on it in its first second
function drawPing(ctx, mx, my, m, clamped) {
  const r = clamped ? 3.6 : 4.8;
  if (m.age < 1) {
    ctx.globalAlpha = 0.7 * m.age + 0.2;
    ctx.strokeStyle = COLORS.northText; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(mx, my, r + (1 - m.age) * 9, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.strokeStyle = COLORS.darkStroke; ctx.lineWidth = 3.6;
  ctx.beginPath(); ctx.arc(mx, my, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = COLORS.northText; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(mx, my, r, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = COLORS.northText;
  ctx.beginPath(); ctx.arc(mx, my, 1.6, 0, Math.PI * 2); ctx.fill();
}

let holdPainter = null;

/** Hold points (A/B/C) paint themselves. The painter is registered by src/hold_markers.js. */
export function setMinimapHoldPainter(fn) { holdPainter = fn; }

function drawSelf(ctx, cx, cy) {
  ctx.fillStyle = COLORS.self; ctx.strokeStyle = COLORS.darkStroke; ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 6.2); ctx.lineTo(cx + 4.6, cy + 4.8); ctx.lineTo(cx, cy + 2.4); ctx.lineTo(cx - 4.6, cy + 4.8);
  ctx.closePath(); ctx.fill(); ctx.stroke();
}

function drawRimAndNorth(ctx, cx, cy, R, yaw) {
  ctx.strokeStyle = COLORS.rim; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
  northMarkerPos(yaw, R - MINIMAP.northInset, _north);
  const nx = cx + _north.x, ny = cy + _north.y;
  ctx.fillStyle = COLORS.northBg; ctx.strokeStyle = COLORS.northRim; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(nx, ny, 6.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // Vector 'N' avoids per-redraw font parsing and text layout overhead.
  ctx.strokeStyle = COLORS.northText; ctx.lineWidth = 1.4;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(nx - 2.2, ny + 2.8); ctx.lineTo(nx - 2.2, ny - 2.8);
  ctx.lineTo(nx + 2.2, ny + 2.8); ctx.lineTo(nx + 2.2, ny - 2.8);
  ctx.stroke();
}

/** Redraw the minimap 2D canvas at 10 Hz. Performs zero heap allocations in steady state. */
export function drawMinimap(ctx, size, dpr, staticLayer, state, colorblind = false) {
  if (!ctx || size <= 0) return;
  const cx = size * 0.5, cy = size * 0.5, R = cx - 1;
  const scale = R / MINIMAP.rangeM, clampR = R - MINIMAP.markerPad;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, size, size);

  if (staticLayer && staticLayer.canvas) {
    const ppm = staticLayer.ppm, k = scale / ppm;
    const cxSrc = (state.px - staticLayer.minX) * ppm;
    const cySrc = (state.pz - staticLayer.minZ) * ppm;
    const halfPx = MINIMAP.rangeM * 1.05 * ppm;
    const sx0 = Math.max(0, Math.floor(cxSrc - halfPx));
    const sy0 = Math.max(0, Math.floor(cySrc - halfPx));
    const sx1 = Math.min(staticLayer.w, Math.ceil(cxSrc + halfPx));
    const sy1 = Math.min(staticLayer.h, Math.ceil(cySrc + halfPx));
    const sw = sx1 - sx0, sh = sy1 - sy0;
    if (sw > 0 && sh > 0) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(state.yaw);
      ctx.drawImage(staticLayer.canvas, sx0, sy0, sw, sh, (sx0 - cxSrc) * k, (sy0 - cySrc) * k, sw * k, sh * k);
      ctx.restore();
    }
  }

  ctx.strokeStyle = COLORS.ring; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.5, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = COLORS.axis;
  ctx.beginPath();
  ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy);
  ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R);
  ctx.stroke();

  drawRoutes(ctx, state.guide, state, cx, scale);
  const count = state.markerCount, markers = state.markers;
  for (let i = 0; i < count; i++) {
    const m = markers[i];
    worldToRadar(m.x, m.z, state.px, state.pz, state.yaw, scale, _pt);
    clampToRadius(_pt.x, _pt.y, clampR, _clamped);
    const mx = cx + _clamped.x, my = cy + _clamped.y;
    if (m.kind === MARKER.deadMate) drawDeadMate(ctx, mx, my, m, _clamped.clamped, colorblind);
    else if (m.kind === MARKER.mate) drawMate(ctx, mx, my, m, state.yaw, _clamped.clamped, colorblind);
    else if (m.kind === MARKER.enemy) drawEnemy(ctx, mx, my, m, _clamped.clamped, colorblind);
    else if (m.kind === MARKER.body) drawBody(ctx, mx, my, _clamped.clamped);
    else if (m.kind === MARKER.ping) drawPing(ctx, mx, my, m, _clamped.clamped);
  }
  if (holdPainter) holdPainter(ctx, cx, cy, state, scale, colorblind);
  drawSelf(ctx, cx, cy);
  drawRimAndNorth(ctx, cx, cy, R, state.yaw);
}
