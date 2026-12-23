// Hold HUD maths and the DOM strip. The host and every guest draw from the same snapshot, so a capture
// call is a diff of two snapshots (rules events are not on the wire). Placement of the in-point bar is pure,
// the same way the medal banner is, so the tests can check it with no document.
import { DOM } from './dom_config.js';
import { COACH_CONFIG } from './hud_coach_steps.js';
import { bannerObstacles, medalBannerRect } from './hud_medals.js';
import { rectsOverlap, touchLayout } from './touch_layout.js';
import { injectHoldCss } from './hud_hold_css.js';
import { t as tr } from './menu_text.js';

const LETTERS = ['A', 'B', 'C'];
const teamName = (team) => tr(team === 0 ? 'team.blue' : 'team.red');
const N = DOM.points;

export const HOLD_HUD = Object.freeze({
  barW: 440,
  barWNarrow: 300,
  barH: 44,
  barHNarrow: 34,
  narrowSide: 500,
  gap: 8,
  margin: 8,
  step: 8,
  edgeInset: 28,
  edgeTop: 188,
  behind: 0.2, // a point this far through the near plane counts as behind the camera
  pad: 4,            // obstacles are grown by this so a shared edge is not treated as clear
  aimWeight: 2,      // how hard the search pulls toward the band under the badges
  widthPenalty: 0.75, // per px under the design width; above 0.5 so a wider bar beats a narrower one that is only closer because the stick ate the left side
  // Boxes copied from hud_hold_css.js. Short is the max-height 420 layout.
  badgeY: 96, badgeW: 178, badgeH: 60,
  badgeYShort: 72, badgeWShort: 126, badgeHShort: 42,
  meterY: 154, meterYShort: 114, meterW: 174, meterH: 30,
  callY: 176, callW: 320, callH: 28,
  callYShort: 132, callWShort: 260, callHShort: 24,
  shortH: 420,
});

const BAR_ACTIONS = Object.freeze({ zoomIn: true, zoomOut: true, breath: true });

function homeCap(team) {
  return team === 0 ? 1 : -1;
}

// The line under the crosshair. Null when this player is not standing in a point.
export function barText(letter, owner, myTeam, friends, enemies, cap) {
  if (myTeam !== 0 && myTeam !== 1) return null;
  if (!(friends > 0)) return null;
  const owned = owner === myTeam;
  const home = owned && Math.abs(cap - homeCap(myTeam)) < 0.02;
  if (enemies > 0 && friends === enemies) return tr('hold.contested');
  if (owned && enemies > friends) return tr('hold.losing', { p: letter });
  if (owned && home && enemies === 0) return tr('hold.defending', { p: letter });
  if (friends > enemies) return tr('hold.capturing', { p: letter });
  return tr('hold.losing', { p: letter });
}

export function createHoldModel() {
  const points = [];
  for (let i = 0; i < N; i++) points.push({ letter: LETTERS[i], owner: -1, cap: 0, fill: 0, side: -1, contested: false, friends: 0, enemies: 0 });
  return { points, bar: { on: false, letter: 'A', text: '', fill: 0, friends: 0, enemies: 0 }, limit: DOM.limit, phase: 0, score: [0, 0] };
}

// Writes into `model` (created once). counts[i] = [blue, red] inside that point.
export function fillHoldModel(state, me, counts, model) {
  const limit = (state.rules && state.rules.limit) || state.limit || DOM.limit;
  const myTeam = me && (me.team === 0 || me.team === 1) ? me.team : -1;
  const r2 = DOM.radius * DOM.radius;
  model.limit = limit;
  model.phase = state.phase || 0;
  model.score[0] = state.score[0] || 0;
  model.score[1] = state.score[1] || 0;
  model.bar.on = false;
  for (let i = 0; i < N; i++) {
    const owner = state.owner[i];
    const cap = state.cap[i];
    const count = (counts && counts[i]) || (state.count && state.count[i]) || [0, 0];
    const friends = myTeam < 0 ? 0 : count[myTeam] || 0;
    const enemies = myTeam < 0 ? 0 : count[1 - myTeam] || 0;
    const p = state.points[i];
    let inside = false;
    if (myTeam >= 0 && p && me) {
      const dx = me.x - p[0], dz = me.z - p[2];
      inside = dx * dx + dz * dz <= r2;
    }
    const slot = model.points[i];
    slot.owner = owner; slot.cap = cap; slot.fill = Math.min(1, Math.abs(cap));
    slot.side = cap > 0.001 ? 0 : cap < -0.001 ? 1 : -1;
    slot.contested = count[0] > 0 && count[1] > 0;
    slot.friends = friends; slot.enemies = enemies;
    if (!inside) continue;
    model.bar.on = true;
    model.bar.letter = LETTERS[i];
    model.bar.text = barText(LETTERS[i], owner, myTeam, friends, enemies, cap);
    model.bar.fill = slot.fill;
    model.bar.friends = friends;
    model.bar.enemies = enemies;
  }
  return model;
}

export function holdHudModel(state, me, counts) {
  return fillHoldModel(state, me, counts, createHoldModel());
}

function inflate(blocks, pad) {
  const out = [];
  for (let i = 0; i < blocks.length; i++) {
    const r = blocks[i];
    out.push({ x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 });
  }
  return out;
}

function hits(blocks, x, y, size) {
  const box = { x, y, w: size.w, h: size.h };
  for (let i = 0; i < blocks.length; i++) if (rectsOverlap(box, blocks[i])) return true;
  return false;
}

// Point badges, the score meters and the call line. Same boxes the stylesheet draws, so the
// capture bar can be kept off them without a document.
export function holdChrome(view) {
  const w = Math.max(1, view?.w || 1);
  const short = Math.max(1, view?.h || 1) <= HOLD_HUD.shortH;
  const specs = short
    ? [[HOLD_HUD.badgeYShort, HOLD_HUD.badgeWShort, HOLD_HUD.badgeHShort],
      [HOLD_HUD.meterYShort, HOLD_HUD.meterW, HOLD_HUD.meterH],
      [HOLD_HUD.callYShort, HOLD_HUD.callWShort, HOLD_HUD.callHShort]]
    : [[HOLD_HUD.badgeY, HOLD_HUD.badgeW, HOLD_HUD.badgeH],
      [HOLD_HUD.meterY, HOLD_HUD.meterW, HOLD_HUD.meterH],
      [HOLD_HUD.callY, HOLD_HUD.callW, HOLD_HUD.callH]];
  const out = [];
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    out.push({ x: Math.round((w - s[1]) / 2), y: s[0], w: s[1], h: s[2] });
  }
  return out;
}

function controlProfile(opts) {
  const given = opts.profile;
  if (given && given.layout) return given;
  return {
    extra: 'phone',
    preset: opts.preset || 'standard',
    layout: {},
    mirror: !!(given && given.mirror),
  };
}

// Stick zone, every touch button, the medal, the Hold chrome and the coach cards.
// A mirrored layout puts the stick on the right, matching input.js.
function controlBlocks(view, opts, touch) {
  const blocks = bannerObstacles(view, opts).concat(holdChrome(view));
  if (opts.medal) blocks.push(opts.medal);
  if (!touch) return blocks;
  const profile = controlProfile(opts);
  const layout = opts.layout || touchLayout(view, {
    team: !!opts.team,
    profile,
    actions: opts.actions || BAR_ACTIONS,
  });
  const stick = layout.stick;
  if (stick) {
    blocks.push(profile.mirror
      ? { x: view.w - stick.w, y: 0, w: stick.w, h: view.h }
      : { x: 0, y: 0, w: stick.w, h: view.h });
  }
  const rects = layout.rects;
  if (rects) for (const id in rects) blocks.push(rects[id]);
  const hud = layout.hud || {};
  if (hud.health) blocks.push(hud.health);
  if (hud.ammo) blocks.push(hud.ammo);
  if (hud.minimap) blocks.push(hud.minimap);
  return blocks;
}

// Under the point badges when that band is clear, otherwise just above the medal.
// The stick zone is an obstacle, so on a phone the bar sits beside the thumb, not under it.
export function captureBarRect(view, opts = {}) {
  const w = Math.max(1, view?.w || 1);
  const h = Math.max(1, view?.h || 1);
  const touch = opts.touch !== false;
  const narrow = Math.min(w, h) < HOLD_HUD.narrowSide;
  const want = narrow ? HOLD_HUD.barWNarrow : HOLD_HUD.barW;
  const bh = narrow ? HOLD_HUD.barHNarrow : HOLD_HUD.barH;
  const widths = narrow ? [want, 260, 220, 200, 180, 160] : [want, 400, 360, 320, 280, 240];
  const medal = opts.medal || medalBannerRect({ w, h, safe: view?.safe }, opts);
  const blocks = inflate(controlBlocks({ w, h, safe: view?.safe }, { ...opts, medal }, touch), HOLD_HUD.pad);
  const chrome = holdChrome({ w, h });
  let under = 0;
  for (let i = 0; i < chrome.length; i++) under = Math.max(under, chrome[i].y + chrome[i].h);
  const aims = [under + HOLD_HUD.gap, medal.y - HOLD_HUD.gap - bh];
  let placed = null;
  for (let i = 0; i < widths.length; i++) {
    const size = { w: Math.min(widths[i], w - HOLD_HUD.margin * 2), h: bh };
    const hit = searchBar(w, h, size, blocks, aims, want);
    if (hit && (!placed || hit.score < placed.score)) placed = hit;
  }
  if (!placed) return null;
  return { x: placed.x, y: placed.y, w: placed.w, h: placed.h };
}

function searchBar(w, h, size, blocks, aims, want) {
  const margin = HOLD_HUD.margin;
  const maxX = w - size.w - margin;
  const maxY = h - size.h - margin;
  if (maxX < margin || maxY < margin) return null;
  const pen = (want - size.w) * HOLD_HUD.widthPenalty;
  let best = null;
  for (let y = margin; y <= maxY; y += HOLD_HUD.step) {
    for (let x = margin; x <= maxX; x += HOLD_HUD.step) {
      if (hits(blocks, x, y, size)) continue;
      const dx = Math.abs(x + size.w / 2 - w / 2);
      let dy = Math.abs(y - aims[0]);
      for (let i = 1; i < aims.length; i++) {
        const d = Math.abs(y - aims[i]);
        if (d < dy) dy = d;
      }
      const score = dx + dy * HOLD_HUD.aimWeight + pen;
      if (!best || score < best.score) best = { x, y, w: size.w, h: size.h, score };
    }
  }
  return best;
}

const _basis = {
  right: { x: 1, y: 0, z: 0 },
  up: { x: 0, y: 1, z: 0 },
  look: { x: 0, y: 0, z: -1 },
};

// Camera basis matches player.applyCamera: rotation.order 'YXZ', yaw then pitch.
// Positive pitch looks up. At yaw 0 pitch 0 the camera looks down -Z.
export function cameraBasis(yaw, pitch, roll = 0, out) {
  const d = out || { right: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 0, z: 0 }, look: { x: 0, y: 0, z: 0 } };
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const lx = -sy * cp, ly = sp, lz = -cy * cp;
  const rx = cy * cr + sy * sp * sr, ry = cp * sr, rz = -sy * cr + cy * sp * sr;
  d.look.x = lx; d.look.y = ly; d.look.z = lz;
  d.right.x = rx; d.right.y = ry; d.right.z = rz;
  // right × look. look × right points down, which parked behind-camera chevrons on the top edge.
  d.up.x = ry * lz - rz * ly; d.up.y = rz * lx - rx * lz; d.up.z = rx * ly - ry * lx;
  return d;
}

const dot = (a, x, y, z) => a.x * x + a.y * y + a.z * z;

// Screen-edge chevron for one point. onScreen means no chevron. `out` is reused by the frame loop.
export function edgeIndicator(cam, target, view, out) {
  const d = out || { onScreen: true, dist: 0, x: 0, y: 0, angle: 0, letter: '' };
  const dx = target.x - cam.x, dy = target.y - cam.y, dz = target.z - cam.z;
  d.dist = Math.hypot(dx, dy, dz);
  const basis = cameraBasis(cam.yaw || 0, cam.pitch || 0, cam.roll || 0, _basis);
  let sx = dot(basis.right, dx, dy, dz);
  let sy = dot(basis.up, dx, dy, dz);
  const sz = dot(basis.look, dx, dy, dz);
  const w = Math.max(1, view.w || 1), h = Math.max(1, view.h || 1);
  const fov = cam.fov > 0 ? cam.fov : 75;
  const th = Math.tan((fov * Math.PI / 180) / 2);
  const aspect = w / h;
  if (sz > HOLD_HUD.behind && Math.abs(sx / sz) < aspect * th * 0.92 && Math.abs(sy / sz) < th * 0.92) {
    d.onScreen = true; d.x = w / 2; d.y = h / 2; d.angle = 0;
    return d;
  }
  if (sz <= HOLD_HUD.behind) { sx = -sx; sy = -sy; }
  if (Math.abs(sx) < 1e-4 && Math.abs(sy) < 1e-4) sy = -1;
  const len = Math.hypot(sx, sy) || 1;
  const nx = sx / len, ny = -sy / len;
  const side = HOLD_HUD.edgeInset;
  const hw = Math.max(1, w / 2 - side);
  // The score bar and the point badges occupy the top. On a short screen that band cannot
  // be 188px or the chevron lands on the crosshair, so it stops just above the crosshair.
  const reserve = Math.max(side, Math.min(HOLD_HUD.edgeTop, h / 2 - COACH_CONFIG.crosshairPad - HOLD_HUD.gap));
  const limY = ny < 0 ? Math.max(1, h / 2 - reserve) : Math.max(1, h / 2 - side);
  const s = Math.max(Math.abs(nx) / hw, Math.abs(ny) / limY) || 1;
  d.onScreen = false;
  d.x = w / 2 + nx / s; d.y = h / 2 + ny / s; d.angle = Math.atan2(nx, -ny);
  return d;
}

export function edgeIndicators(cam, points, view, into) {
  const out = into || [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const slot = out[i] || (out[i] = { letter: LETTERS[i], onScreen: true, dist: 0, x: 0, y: 0, angle: 0 });
    slot.letter = LETTERS[i];
    edgeIndicator(cam, { x: p[0], y: (p[1] || 0) + 2, z: p[2] }, view, slot);
  }
  out.length = points.length;
  return out;
}

// Copy the fields a later frame diffs. `into` is reused.
export function copyHoldSnap(state, both, into) {
  const d = into || { owner: [0, 0, 0], cap: [0, 0, 0], score: [0, 0], both: [0, 0, 0], phase: 0, limit: DOM.limit };
  for (let i = 0; i < N; i++) {
    d.owner[i] = state.owner[i];
    d.cap[i] = state.cap[i];
    d.both[i] = both[i] ? 1 : 0;
  }
  d.score[0] = state.score[0]; d.score[1] = state.score[1];
  d.phase = state.phase;
  d.limit = (state.rules && state.rules.limit) || DOM.limit;
  return d;
}

export function diffHoldEvents(prev, next, into) {
  const out = into || [];
  out.length = 0;
  if (!prev || !next) return out;
  for (let i = 0; i < N; i++) {
    if (next.owner[i] !== prev.owner[i] && next.owner[i] !== -1) out.push(tr('hold.captured', { team: teamName(next.owner[i]), p: LETTERS[i] }));
    else if (next.owner[i] !== prev.owner[i]) out.push(tr('hold.neutral', { p: LETTERS[i] }));
    if (next.both[i] && !prev.both[i]) out.push(tr('hold.pContested', { p: LETTERS[i] }));
  }
  for (let t = 0; t < 2; t++) {
    let now = true, was = true;
    for (let i = 0; i < N; i++) { if (next.owner[i] !== t) now = false; if (prev.owner[i] !== t) was = false; }
    if (now && !was) out.push(tr('hold.all', { team: teamName(t) }));
  }
  const pct = Math.round(DOM.closeAt * 100);
  const line = next.limit * DOM.closeAt;
  for (let t = 0; t < 2; t++) {
    if (prev.score[t] < line && next.score[t] >= line && next.score[t] >= next.score[1 - t]) {
      out.push(tr('hold.leads', { pct, team: teamName(t) }));
    }
  }
  const mp = next.limit - DOM.matchPoint;
  if (Math.max(prev.score[0], prev.score[1]) < mp && Math.max(next.score[0], next.score[1]) >= mp && next.phase !== 2) {
    out.push(tr('duel.matchPoint'));
  }
  if (prev.phase === 0 && next.phase === 1) out.push(tr('hold.sudden'));
  return out;
}

export function createHoldBoard() {
  return {
    byId: Object.create(null), prevOwner: [-1, -1, -1], prevBoth: [0, 0, 0], ready: false,
    scratch: [], flag: [0, 0, 0],
  };
}

function entryOf(board, id) {
  let e = board.byId[id];
  if (!e) { e = { cap: 0, def: 0, time: 0, inside: 0, live: 0 }; board.byId[id] = e; }
  return e;
}

// Roster rows with ent.body. A capture is counted for whoever was inside when the owner became
// their team, one defend per contest rising edge, and seconds stood on a point that team fully owns.
// counts, when passed, is filled with [blue, red] per point. Returns 0/1 per point for "both teams inside".
// The scratch list is reused, so a steady frame allocates nothing.
export function noteHoldBoard(board, list, state, dt, radius, counts) {
  const r2 = radius * radius;
  const bits = [0, 0, 0];
  if (counts) for (let i = 0; i < N; i++) { counts[i][0] = 0; counts[i][1] = 0; }
  for (const id in board.byId) board.byId[id].live = 0;
  const scratch = board.scratch;
  let n = 0;
  for (let k = 0; k < list.length; k++) {
    const c = list[k];
    const e = c && c.ent;
    if (!e || !e.alive || !e.body || (c.team !== 0 && c.team !== 1)) continue;
    let mask = 0;
    for (let i = 0; i < N; i++) {
      const p = state.points[i];
      const dx = e.body.x - p[0], dz = e.body.z - p[2];
      if (dx * dx + dz * dz > r2) continue;
      mask |= 1 << i;
      bits[i] |= c.team === 0 ? 1 : 2;
      if (counts) counts[i][c.team]++;
    }
    const row = scratch[n] || (scratch[n] = { id: 0, team: 0, mask: 0, was: 0 });
    const slot = entryOf(board, c.id);
    row.id = c.id; row.team = c.team; row.mask = mask; row.was = slot.inside;
    slot.live = 1;
    n++;
  }
  scratch.length = n;
  for (const id in board.byId) if (!board.byId[id].live) board.byId[id].inside = 0;
  const flag = board.flag;
  for (let i = 0; i < N; i++) flag[i] = bits[i] === 3 ? 1 : 0;
  if (!board.ready) {
    for (let i = 0; i < n; i++) entryOf(board, scratch[i].id).inside = scratch[i].mask;
    for (let i = 0; i < N; i++) { board.prevOwner[i] = state.owner[i]; board.prevBoth[i] = flag[i]; }
    board.ready = true;
    return flag;
  }
  for (let i = 0; i < n; i++) {
    const row = scratch[i];
    const slot = entryOf(board, row.id);
    const stood = row.mask | row.was;
    for (let p = 0; p < N; p++) {
      const bit = 1 << p;
      if (state.owner[p] === row.team && state.owner[p] !== board.prevOwner[p] && (stood & bit)) slot.cap++;
      if (state.owner[p] === row.team && flag[p] && !board.prevBoth[p] && (row.mask & bit)) slot.def++;
      if ((row.mask & bit) && state.owner[p] === row.team && Math.abs(state.cap[p] - homeCap(row.team)) < 0.02) slot.time += dt;
    }
    slot.inside = row.mask;
  }
  for (let i = 0; i < N; i++) { board.prevOwner[i] = state.owner[i]; board.prevBoth[i] = flag[i]; }
  return flag;
}

export function holdBoardRow(board, id) {
  const e = board && board.byId[id];
  return { cap: e ? e.cap : 0, def: e ? e.def : 0, time: e ? e.time : 0 };
}

function el(tag, cls) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
}

function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

export class HoldHud {
  constructor(doc) {
    const d = doc || document;
    injectHoldCss(d);
    const hud = d.getElementById('hud') || d.body;
    this.root = el('div', 'hold-hud hidden');
    this.root.id = 'holdHud';
    this.badges = [];
    const row = el('div', 'hold-badges');
    row.id = 'holdBadges';
    for (let i = 0; i < N; i++) {
      const b = el('div', 'hb neutral');
      const ring = el('i', 'hb-ring');
      const letter = el('b', null);
      letter.textContent = LETTERS[i];
      b.append(ring, letter);
      row.appendChild(b);
      this.badges.push({ root: b, ring, letter, cls: '' });
    }
    this.meters = el('div', 'hold-meters');
    this.scoreN = [el('b', null), el('b', null)];
    this.scoreF = [el('i', null), el('i', null)];
    for (let t = 0; t < 2; t++) {
      const s = el('span', t === 0 ? 't0' : 't1');
      s.append(this.scoreN[t], this.scoreF[t]);
      this.meters.appendChild(s);
    }
    this.banner = el('div', 'hold-call');
    this.banner.id = 'holdCall';
    this.cap = el('div', 'hold-cap hidden');
    this.cap.id = 'holdCap';
    this.capLabel = el('b', null);
    this.capFill = el('i', null);
    this.capVs = el('span', null);
    const track = el('em', null);
    track.appendChild(this.capFill);
    this.cap.append(this.capLabel, track, this.capVs);
    this.edges = [];
    const edgeRoot = el('div', 'hold-edges');
    for (let i = 0; i < N; i++) {
      const e = el('div', 'hold-edge hidden');
      const mark = el('i', null);
      const name = el('b', null);
      name.textContent = LETTERS[i];
      const dist = el('small', null);
      e.append(mark, name, dist);
      edgeRoot.appendChild(e);
      this.edges.push({ root: e, mark, dist, key: '' });
    }
    this.root.append(row, this.meters, this.banner, this.cap, edgeRoot);
    hud.appendChild(this.root);
    this.call = '';
    this.callT = 0;
    this.capKey = '';
    this.scoreKey = '';
  }

  show(on) { this.root.classList.toggle('hidden', !on); }

  setCall(text) {
    this.call = text || '';
    this.callT = this.call ? 2.6 : 0;
    setText(this.banner, this.call);
    this.banner.classList.toggle('on', !!this.call);
  }

  tick(dt) {
    if (this.callT <= 0) return;
    this.callT -= dt;
    if (this.callT <= 0) { this.call = ''; setText(this.banner, ''); this.banner.classList.remove('on'); }
  }

  // model from holdHudModel, plus the bar rectangle (or null) and edge slots.
  paint(model, barRect, edges) {
    for (let i = 0; i < N; i++) {
      const p = model.points[i];
      const slot = this.badges[i];
      const side = p.owner === 0 ? 'blue' : p.owner === 1 ? 'red' : 'neutral';
      const gain = p.side === 0 ? ' gain-blue' : p.side === 1 ? ' gain-red' : '';
      const cls = 'hb ' + side + gain + (p.contested ? ' pulse' : '');
      if (slot.cls !== cls) { slot.root.className = cls; slot.cls = cls; }
      const fill = p.fill.toFixed(3);
      if (slot.ring.style.getPropertyValue('--p') !== fill) slot.ring.style.setProperty('--p', fill);
    }
    const limit = model.limit || 1;
    const key = model.score[0] + '/' + model.score[1] + '/' + limit + '/' + model.phase;
    if (key !== this.scoreKey) {
      this.scoreKey = key;
      for (let t = 0; t < 2; t++) {
        setText(this.scoreN[t], model.score[t] + '/' + limit);
        const pct = Math.max(0, Math.min(100, (model.score[t] / limit) * 100));
        this.scoreF[t].style.width = pct.toFixed(1) + '%';
      }
      this.meters.classList.toggle('sudden', model.phase === 1);
    }
    const bar = model.bar;
    if (!bar || !bar.on || !bar.text || !barRect) {
      if (this.capKey) { this.cap.classList.add('hidden'); this.capKey = ''; }
    } else {
      const ck = bar.text + '|' + bar.friends + '|' + bar.enemies + '|' + bar.fill.toFixed(2) + '|' + barRect.x + '|' + barRect.y + '|' + barRect.h;
      if (ck !== this.capKey) {
        this.capKey = ck;
        this.cap.classList.remove('hidden');
        setText(this.capLabel, bar.text);
        setText(this.capVs, bar.friends + ' v ' + bar.enemies);
        this.capFill.style.width = Math.round(bar.fill * 100) + '%';
        this.cap.style.left = barRect.x + 'px';
        this.cap.style.top = barRect.y + 'px';
        this.cap.style.width = barRect.w + 'px';
        this.cap.style.height = barRect.h + 'px';
      }
    }
    for (let i = 0; i < N; i++) {
      const e = edges[i];
      const slot = this.edges[i];
      if (!e || e.onScreen) {
        if (slot.key) { slot.root.classList.add('hidden'); slot.key = ''; }
        continue;
      }
      const k = Math.round(e.x) + ':' + Math.round(e.y) + ':' + Math.round(e.dist);
      if (k === slot.key) continue;
      slot.key = k;
      slot.root.classList.remove('hidden');
      slot.root.style.left = Math.round(e.x) + 'px';
      slot.root.style.top = Math.round(e.y) + 'px';
      slot.mark.style.transform = 'rotate(' + e.angle.toFixed(3) + 'rad)';
      setText(slot.dist, Math.round(e.dist) + 'm');
    }
  }
}
