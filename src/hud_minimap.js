// Circular HUD minimap controller and pure reveal-tracking logic.
// Static footprint is built once per map (src/hud_minimap_draw.js); dynamic layer redraws at 10 Hz
// with zero steady-state allocations. No network messages are added; reveals use only data the client has.
import { GUIDES } from './map_guidance.js';
import { NOISE, WEAPONS } from './config.js';
import { rulesOf } from './rules.js';
import { RAY } from './physics.js';
import { TEAMS } from './soldier_config.js';
import { injectMinimapCss } from './hud_minimap_css.js';
import { PILOT_VIEW } from './config_drone_sortie.js';
import {
  MINIMAP, MARKER, minimapRect, buildFootprint, bakeStaticLayer, createDrawState, drawMinimap,
} from './hud_minimap_draw.js';

const NO_SAFE = Object.freeze({ top: 0, right: 0, bottom: 0, left: 0 });

/** True when firing this weapon produces an unsuppressed gunshot that reveals on radar. */
export function isUnsuppressedWeapon(weaponId, weapons = WEAPONS) {
  const w = weaponId ? weapons[weaponId] : null;
  if (!w) return true;
  if (w.suppressed || w.melee) return false;
  const loud = Number.isFinite(w.noise) ? w.noise : NOISE.gunshot;
  return loud >= MINIMAP.unsuppressedNoise;
}

/** Pre-allocated tracker for gunfire reveals and teammate death timestamps (zero steady-state allocs). */
export function createTracker() {
  const slots = new Array(MINIMAP.maxSlots);
  for (let i = 0; i < MINIMAP.maxSlots; i++) {
    slots[i] = {
      id: 0, life: -1, alive: false, seen: false,
      prevRecoil: 0, prevShotT: -9,
      fireRevealUntil: -Infinity, lastFireT: -Infinity,
      deathT: -Infinity, deathX: 0, deathZ: 0,
    };
  }
  return { slots, count: 0, mates: new Array(MINIMAP.maxSlots), mateCount: 0, lastTime: -1 };
}

export function resetTracker(tr) {
  tr.count = 0;
  tr.mateCount = 0;
  tr.lastTime = -1;
  for (let i = 0; i < tr.slots.length; i++) {
    const s = tr.slots[i];
    s.id = 0; s.life = -1; s.alive = false; s.seen = false;
    s.prevRecoil = 0; s.prevShotT = -9;
    s.fireRevealUntil = -Infinity; s.lastFireT = -Infinity;
    s.deathT = -Infinity; s.deathX = 0; s.deathZ = 0;
  }
}

function getSlot(tr, id) {
  for (let i = 0; i < tr.count; i++) if (tr.slots[i].id === id) return tr.slots[i];
  if (tr.count >= tr.slots.length) return null;
  const s = tr.slots[tr.count++];
  s.id = id; s.life = -1; s.alive = false; s.seen = false;
  s.prevRecoil = 0; s.prevShotT = -9;
  s.fireRevealUntil = -Infinity; s.lastFireT = -Infinity;
  s.deathT = -Infinity; s.deathX = 0; s.deathZ = 0;
  return s;
}

// The pilot of a spy drone looks at the map from the drone: it is the centre and gives the heading, and the
// pilot's own body gets a marker (MARKER.body), which sits on the rim, towards home, when the body is off the map.
export function pilotView(game) {
  const s = PILOT_VIEW.minimap && game.specials && game.specials.feedActive && game.specials.feedActive() ? game.specials.slots.get(game.myId) : null;
  return s && s.drone && s.drone.pos ? s.drone : null;
}

function resolveViewer(game, out) {
  const p = game.player;
  const sp = game.spectate;
  const drone = pilotView(game);
  out.body = !!drone && !!p?.body;
  if (out.body) {
    out.px = drone.pos.x; out.pz = drone.pos.z; out.yaw = drone.cam ? drone.cam.yaw || 0 : drone.yaw || 0;
    out.id = game.roster ? game.roster.localId : 0;
    return;
  }
  if (sp && sp.active && sp.target && game.roster) {
    const c = game.roster.get(sp.target);
    if (c && c.ent && c.ent.alive && c.ent.body) {
      out.px = c.ent.body.x; out.pz = c.ent.body.z; out.yaw = c.ent.yaw || 0; out.id = c.id;
      return;
    }
  }
  out.px = p?.body ? p.body.x : 0;
  out.pz = p?.body ? p.body.z : 0;
  out.yaw = p ? (p.yaw || 0) : 0;
  out.id = game.roster ? game.roster.localId : 0;
}

const _viewer = { px: 0, pz: 0, yaw: 0, id: 0, body: false };

/**
 * Sample firing and death transitions on every simulation tick (cheap O(N), zero allocations)
 * so short recoil spikes are never missed between 10 Hz canvas redraws.
 */
export function stepTracker(tr, game, now, weapons = WEAPONS) {
  if (now < tr.lastTime) resetTracker(tr);
  tr.lastTime = now;
  const R = game.roster;
  if (!R || !R.list) return;
  const list = R.list;
  const local = R.local;
  const localId = local ? local.id : R.me;
  const isTeam = game.mode !== 'duel';
  const myTeam = local ? local.team : -1;
  resolveViewer(game, _viewer);
  const maxD2 = MINIMAP.fireRangeM * MINIMAP.fireRangeM;

  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (!c || !c.ent || !c.ent.body || c.kind === 'local' || c.id === localId) continue;
    const ent = c.ent;
    const slot = getSlot(tr, c.id);
    if (!slot) continue;
    const life = Number.isFinite(ent.life) ? ent.life : 0;
    const alive = !!ent.alive;
    const rec = ent.recoil || 0;
    const shotT = Number.isFinite(ent.shotT) ? ent.shotT : -9;

    if (!slot.seen || life !== slot.life) {
      slot.seen = true;
      slot.life = life;
      slot.alive = alive;
      slot.prevRecoil = rec;
      slot.prevShotT = shotT;
      slot.fireRevealUntil = -Infinity;
      slot.lastFireT = -Infinity;
      slot.deathT = -Infinity;
      continue;
    }

    if (slot.alive && !alive) {
      slot.deathT = now;
      slot.deathX = ent.body.x;
      slot.deathZ = ent.body.z;
      slot.fireRevealUntil = -Infinity;
    }
    slot.alive = alive;
    if (!alive) {
      slot.prevRecoil = rec;
      slot.prevShotT = shotT;
      continue;
    }

    const isMate = isTeam && myTeam >= 0 && c.team === myTeam;
    if (!isMate) {
      const fx = ent.remoteFx || 0;
      const fired =
        (rec > slot.prevRecoil + MINIMAP.recoilJump) ||
        (rec >= MINIMAP.recoilPeak && slot.prevRecoil < MINIMAP.recoilPeak) ||
        (shotT > slot.prevShotT) ||
        ((ent.flameT || 0) > 0) ||
        ((ent.arcT || 0) > 0) ||
        ((fx & 10) !== 0);
      if (fired && isUnsuppressedWeapon(ent.current, weapons)) {
        const dx = ent.body.x - _viewer.px, dz = ent.body.z - _viewer.pz;
        if (dx * dx + dz * dz <= maxD2) {
          slot.fireRevealUntil = now + MINIMAP.fireRevealSec;
          slot.lastFireT = now;
        }
      }
    }
    slot.prevRecoil = rec;
    slot.prevShotT = shotT;
  }
}

function hasLos(phys, ax, ay, az, bx, by, bz) {
  if (!phys) return false;
  if (phys.ray && phys.losRay) {
    const r = phys.ray;
    r[RAY.OX] = ax; r[RAY.OY] = ay; r[RAY.OZ] = az;
    r[RAY.TX] = bx; r[RAY.TY] = by; r[RAY.TZ] = bz;
    return phys.losRay();
  }
  return typeof phys.los === 'function' ? !!phys.los(ax, ay, az, bx, by, bz) : false;
}

function teammateSees(tr, enemyEnt, phys, visRange) {
  const eb = enemyEnt.body;
  const maxD2 = visRange * visRange;
  for (let i = 0; i < tr.mateCount; i++) {
    const m = tr.mates[i];
    const mb = m.body;
    const dx = eb.x - mb.x, dz = eb.z - mb.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > maxD2) continue;
    if (d2 > 1e-4) {
      const dist = Math.sqrt(d2);
      const fwdDot = (-Math.sin(m.yaw || 0) * dx - Math.cos(m.yaw || 0) * dz) / dist;
      if (fwdDot < MINIMAP.losCosHalfFov) continue;
    }
    if (hasLos(phys, mb.x, mb.y + MINIMAP.eyeOffsetY, mb.z, eb.x, eb.y + MINIMAP.chestOffsetY, eb.z)) {
      return true;
    }
  }
  return false;
}

/**
 * Populate the pre-allocated drawState markers at 10 Hz (zero allocations).
 * In team mode: teammates always shown, dead teammates for 3 s, enemies on gunfire OR teammate LOS.
 * In duel / solo mode: enemy revealed by gunfire only.
 */
export function buildMarkers(tr, game, outState, now) {
  const R = game.roster;
  resolveViewer(game, _viewer);
  outState.px = _viewer.px;
  outState.pz = _viewer.pz;
  outState.yaw = _viewer.yaw;
  outState.markerCount = 0;
  if (_viewer.body && game.player && game.player.body && outState.markers.length) { // first, so it always has a slot
    const m = outState.markers[outState.markerCount++], b = game.player.body;
    m.kind = MARKER.body; m.x = b.x; m.z = b.z; m.yaw = game.player.yaw || 0; m.team = -1; m.age = 0;
  }
  // team pings (src/ping_play.js): this page's own team's only; they keep their slots before the soldiers
  const pings = game.ping ? game.ping.list : null;
  if (pings) for (let i = 0; i < pings.length && outState.markerCount < outState.markers.length; i++) {
    const p = pings[i], m = outState.markers[outState.markerCount++];
    m.kind = MARKER.ping; m.x = p.x; m.z = p.z; m.yaw = 0; m.team = -1; m.age = now - p.at;
  }
  if (!R || !R.list) return outState;

  const list = R.list;
  const local = R.local;
  const localId = local ? local.id : R.me;
  const isTeam = game.mode !== 'duel';
  const myTeam = local ? local.team : -1;
  outState.myTeam = myTeam;

  // Gather living non-local teammates once for LOS checks (team mode only).
  tr.mateCount = 0;
  if (isTeam && myTeam >= 0) {
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!c || c.kind === 'local' || c.id === localId || c.team !== myTeam) continue;
      if (!c.ent || !c.ent.alive || !c.ent.body || (c.ent.remote && c.seen === false)) continue;
      if (tr.mateCount < tr.mates.length) tr.mates[tr.mateCount++] = c.ent;
    }
  }

  const phys = game.physics;
  const wxRange = game.weather && Number.isFinite(game.weather.range) ? game.weather.range : Infinity;
  const visRange = Math.min(MINIMAP.losRangeM, wxRange);
  const markers = outState.markers;
  const maxM = markers.length;

  // Pass 1: dead teammates, Pass 2: living teammates, Pass 3: revealed enemies (stable z-order).
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < list.length && outState.markerCount < maxM; i++) {
      const c = list[i];
      if (!c || !c.ent || !c.ent.body || c.id === _viewer.id) continue;
      if (c.kind === 'local' && _viewer.id === localId) continue;
      const ent = c.ent;
      const isMate = isTeam && myTeam >= 0 && c.team === myTeam;
      const slot = getSlot(tr, c.id);

      if (pass === 0) {
        if (!isMate || ent.alive || !slot) continue;
        const age = now - slot.deathT;
        if (age >= 0 && age < MINIMAP.deadMarkSec) {
          const m = markers[outState.markerCount++];
          m.kind = MARKER.deadMate;
          m.x = slot.deathX; m.z = slot.deathZ;
          m.yaw = 0; m.team = c.team; m.age = age;
        }
      } else if (pass === 1) {
        if (!isMate || !ent.alive || (ent.remote && c.seen === false)) continue;
        const m = markers[outState.markerCount++];
        m.kind = MARKER.mate;
        m.x = ent.body.x; m.z = ent.body.z;
        m.yaw = ent.yaw || 0; m.team = c.team; m.age = 0;
      } else {
        if (isMate || !ent.alive || (ent.remote && c.seen === false) || !rulesOf(game).hud.minimapEnemies) continue;
        const fireRevealed = !!slot && now < slot.fireRevealUntil;
        const losRevealed = isTeam && !fireRevealed && tr.mateCount > 0 && teammateSees(tr, ent, phys, visRange);
        if (!fireRevealed && !losRevealed) continue;
        const m = markers[outState.markerCount++];
        m.kind = MARKER.enemy;
        m.x = ent.body.x; m.z = ent.body.z;
        m.yaw = ent.yaw || 0; m.team = c.team;
        m.age = fireRevealed ? Math.max(0, now - slot.lastFireT) : 99;
      }
    }
  }
  return outState;
}

function readTopBar(doc) {
  let x = Infinity, r = -Infinity, bottom = 0, seen = false;
  for (const id of ['top', 'tmTop']) {
    const e = doc.getElementById(id);
    if (!e) continue;
    const b = e.getBoundingClientRect();
    if (!(b.width > 1 && b.height > 1)) continue;
    x = Math.min(x, b.left); r = Math.max(r, b.right); bottom = Math.max(bottom, b.bottom); seen = true;
  }
  return seen ? { x, w: r - x, bottom } : null;
}

export class Minimap {
  constructor(game, doc = document) {
    this.game = game;
    this.doc = doc;
    injectMinimapCss(doc);
    const parent = doc.getElementById('hud') || doc.body;
    this.el = doc.createElement('div');
    this.el.id = 'minimap';
    this.canvas = doc.createElement('canvas');
    this.el.appendChild(this.canvas);
    parent.appendChild(this.el);
    this.ctx = this.canvas.getContext('2d');

    this.tracker = createTracker();
    this.drawState = createDrawState();
    this.staticLayer = null;
    this._solidsRef = null;
    this._layoutRef = null;
    this._acc = 1 / MINIMAP.redrawHz;
    this._lx = -1; this._ly = -1; this._ls = -1; this._dpr = 0; this._vis = null; this._mirror = null;
    this._vw = 0; this._vh = 0; this._modeRef = ''; this._stateRef = '';
    this.perf = { count: 0, sumMs: 0, avgMs: 0, maxMs: 0, lastMs: 0 };

    const win = doc.defaultView || (typeof window !== 'undefined' ? window : null);
    this._win = win;
    if (win) win.addEventListener('resize', () => this.sync());
    this.sync();
  }

  onMap() {
    const g = this.game;
    if (!g.physics || !g.physics.solids) return;
    this.drawState.guide = GUIDES[g.mapKey];
    this._solidsRef = g.physics.solids;
    const fp = buildFootprint(g.physics.solids, g.map && g.map.bounds);
    this.staticLayer = bakeStaticLayer(fp, this.doc);
    resetTracker(this.tracker);
    this._acc = 1 / MINIMAP.redrawHz;
  }

  // the map's colliders changed in place (a breached wall, a collapsed block: src/struct.js): the plan is drawn
  // again, what is tracked stays
  onSolids() {
    const g = this.game;
    if (!g.physics || !g.physics.solids || !this.staticLayer) return;
    this.staticLayer = bakeStaticLayer(buildFootprint(g.physics.solids, g.map && g.map.bounds, g.destruct?.struct?.gaps?.()), this.doc);
    this._acc = 1 / MINIMAP.redrawHz;
  }

  sync(inFrame = false) {
    const g = this.game, doc = this.doc, win = this._win;
    const on = g.settings.minimap !== false;
    if (this._vis !== on) {
      this._vis = on;
      this.el.classList.toggle('hidden', !on);
      if (doc.body) doc.body.classList.toggle('mm-on', on);
    }
    if (!on || !win) return;

    const lay = g.touchMode && g.input && g.input.layout;
    // Team setup has just written the entire touch HUD. Its layout already
    // contains the top-bar clearance and resize() has the CSS viewport.
    // Reading innerWidth here would force the browser to lay it out again.
    const touch = lay?.hud?.minimap;
    const w = (inFrame && touch && g.viewWidth) || win.innerWidth || 1024;
    const h = (inFrame && touch && g.viewHeight) || win.innerHeight || 768;
    this._layoutRef = lay || null;
    this._vw = w; this._vh = h;
    this._modeRef = g.mode || '';
    this._stateRef = g.state || '';
    const rect = touch ||
      minimapRect({ w, h, safe: NO_SAFE, topBar: readTopBar(doc) });
    const dpr = Math.min(2, Math.max(1, win.devicePixelRatio || 1));

    if (rect.x !== this._lx || rect.y !== this._ly || rect.w !== this._ls) {
      this._lx = rect.x; this._ly = rect.y; this._ls = rect.w;
      const st = doc.documentElement.style;
      st.setProperty('--mm-x', rect.x + 'px');
      st.setProperty('--mm-y', rect.y + 'px');
      st.setProperty('--mm-size', rect.w + 'px');
      st.setProperty('--mm-right', (rect.x + rect.w) + 'px');
      st.setProperty('--mm-bottom', (rect.y + rect.h) + 'px');
      const mir = rect.x > w * 0.5;
      if (this._mirror !== mir) {
        this._mirror = mir;
        if (doc.body) doc.body.classList.toggle('mm-mirror', mir);
      }
    }
    if (this._dpr !== dpr || this.canvas.width !== Math.round(rect.w * dpr)) {
      this._dpr = dpr;
      this.canvas.width = Math.round(rect.w * dpr);
      this.canvas.height = Math.round(rect.h * dpr);
      this._acc = 1 / MINIMAP.redrawHz;
    }
  }

  update(dt) {
    const g = this.game;
    if (g.settings.minimap === false) {
      if (this._vis !== false) this.sync();
      return;
    }
    if (this._vis !== true) this.sync();
    if (g.physics && g.physics.solids !== this._solidsRef) this.onMap();
    const lay = g.touchMode && g.input && g.input.layout;
    // The resize listener already syncs viewport dimensions. Reading them
    // here can flush every scoreboard/HUD mutation in the current tick.
    if ((lay || null) !== this._layoutRef ||
        (g.mode || '') !== this._modeRef || (g.state || '') !== this._stateRef) this.sync(true);

    const now = g.time || 0;
    stepTracker(this.tracker, g, now);

    const step = 1 / MINIMAP.redrawHz;
    this._acc += dt;
    if (this._acc < step) return;
    this._acc = this._acc >= step * 2 ? 0 : this._acc - step;

    const t0 = performance.now();
    buildMarkers(this.tracker, g, this.drawState, now);
    const pal = (g.hudTeam && g.hudTeam.palette) || TEAMS.palette || 'standard';
    drawMinimap(this.ctx, this._ls > 0 ? this._ls : MINIMAP.tabletSize, this._dpr || 1, this.staticLayer, this.drawState, pal);
    const ms = performance.now() - t0;
    const p = this.perf;
    p.lastMs = ms;
    p.count++;
    p.sumMs += ms;
    p.avgMs = p.sumMs / p.count;
    if (ms > p.maxMs) p.maxMs = ms;
  }
}
