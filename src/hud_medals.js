// Kill-medal banner. One compact line under the crosshair, queued two deep.
// Placement is pure so the tests can check it with no document. The driver reads kills
// the client already has: it sends nothing and stores nothing.
import { COACH_CONFIG, COACH_STEPS, placeCoachCard } from './hud_coach_steps.js';
import { injectMedalCss } from './hud_medals_css.js';
import { rulesOf } from './rules.js';
import {
  MEDAL_LABEL, createMedalState, emptyQueue, enqueueMedals, noteAllyHurt as ruleAllyHurt,
  noteDeath as ruleDeath, noteForeignKill, noteKill as ruleKill, tickQueue,
} from './medal_rules.js';
import { t } from './menu_text.js';
import { medalLabel } from './text_data.js';
import { accuracyRatio, buildSummary, formatAccuracy, mountSummary } from './hud_summary.js';
import { minimapRect } from './hud_minimap_draw.js';
import { rectsOverlap, touchLayout } from './touch_layout.js';

const BANNER = Object.freeze({
  W: 232,
  H: 36,
  W_NARROW: 200,
  H_NARROW: 30,
  NARROW_SIDE: 500,
  GAP: 8,
  PAD: 4,
  STEP: 8,
  MARGIN: 8,
  CARD_W: 220,
  CARD_H: 52,
  HEALTH_X: 34,
  HEALTH_BOTTOM: 135,
  HEALTH_W: 255,
  HEALTH_H: 110,
});

const DEFAULT_ACTIONS = Object.freeze({ zoomIn: true, zoomOut: true, breath: true });

const svg = (body) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>';

// Static drawings only. The banner never puts a name or a count through innerHTML.
const GLYPH = Object.freeze({
  FIRST_BLOOD: svg('<path d="M12 3l2.2 5.6H20l-4.6 3.6 1.8 5.8L12 15.8 6.8 18l1.8-5.8L4 8.6h5.8z"/>'),
  COMEBACK: svg('<path d="M4 16l6-6 4 4 6-7"/><path d="M14 7h6v6"/>'),
  MULTI: svg('<path d="M12 3l2 6 6 .5-5 4 2 6L12 16l-5 3.5 2-6-5-4 6-.5z"/>'),
  TRIPLE: svg('<path d="M5 17l4-10 3 6 3-6 4 10"/>'),
  DOUBLE: svg('<path d="M8 6l-4 6 4 6"/><path d="M16 6l-4 6 4 6"/>'),
  STREAK_8: svg('<path d="M13 2L4 14h7l-1 8 10-14h-7z"/>'),
  STREAK_5: svg('<path d="M13 2L4 14h7l-1 8 10-14h-7z"/>'),
  STREAK_3: svg('<path d="M13 2L4 14h7l-1 8 10-14h-7z"/>'),
  HEADSHOT: svg('<circle cx="12" cy="12" r="7"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>'),
  LONG: svg('<path d="M3 12h16"/><path d="M14 6l6 6-6 6"/>'),
  REVENGE: svg('<path d="M20 11a8 8 0 1 0 1.2 4"/><path d="M20 4v7h-7"/>'),
  SAVIOUR: svg('<path d="M12 3l7 3v6c0 4.5-3 6.8-7 8-4-1.2-7-3.5-7-8V6z"/>'),
  CLOSE: svg('<path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 4.6-7 9-7 9z"/>'),
});

const _atk = { id: 0 };

export function bannerSize(view) {
  const w = Math.max(1, view?.w || 1);
  const h = Math.max(1, view?.h || 1);
  if (Math.min(w, h) < BANNER.NARROW_SIDE) return { w: BANNER.W_NARROW, h: BANNER.H_NARROW };
  return { w: BANNER.W, h: BANNER.H };
}

function desktopHealth(h) {
  return { x: BANNER.HEALTH_X, y: h - BANNER.HEALTH_BOTTOM, w: BANNER.HEALTH_W, h: BANNER.HEALTH_H };
}

function resolveLayout(view, opts, touch) {
  if (!touch) return null;
  if (opts.layout) return opts.layout;
  const given = opts.profile;
  const profile = given && given.layout ? given : {
    extra: 'phone',
    preset: opts.preset || 'standard',
    layout: {},
    mirror: !!(given && given.mirror),
  };
  return touchLayout(view, {
    team: !!opts.team,
    profile,
    actions: opts.actions || DEFAULT_ACTIONS,
  });
}

// Every rectangle the banner must stay clear of. Tests use the same list.
export function bannerObstacles(view, opts = {}) {
  const w = Math.max(1, view?.w || 1);
  const h = Math.max(1, view?.h || 1);
  const touch = opts.touch !== false;
  const box = { w, h, safe: view?.safe };
  const layout = resolveLayout(box, opts, touch);
  const pad = COACH_CONFIG.crosshairPad;
  const out = [{ x: w / 2 - pad, y: h / 2 - pad, w: pad * 2, h: pad * 2 }];
  if (layout?.rects?.fire) out.push(layout.rects.fire);
  if (layout?.rects?.extraFire) out.push(layout.rects.extraFire);
  const health = touch ? layout?.hud?.health : desktopHealth(h);
  if (health) out.push(health);
  const mm = (touch && layout?.hud?.minimap) || minimapRect({
    w, h, safe: view?.safe || layout?.safe, bounds: layout?.bounds,
  });
  if (mm) out.push(mm);
  const card = { w: BANNER.CARD_W, h: BANNER.CARD_H };
  const mirror = !!(opts.profile && opts.profile.mirror);
  for (let i = 0; i < COACH_STEPS.length; i++) {
    const placed = placeCoachCard({
      step: COACH_STEPS[i], touchMode: touch, view: box, card, layout,
      healthRect: health || undefined, mirror,
    });
    out.push({ x: placed.x, y: placed.y, w: placed.w, h: placed.h });
    if (placed.ring) out.push(placed.ring);
  }
  const safe = layout?.safe || view?.safe || {};
  out.push({
    x: (safe.left || 0) + COACH_CONFIG.skipPad,
    y: (safe.top || 0) + COACH_CONFIG.skipPad,
    w: COACH_CONFIG.skipW,
    h: COACH_CONFIG.skipH,
  });
  return out;
}

function inflatedHit(blocks, x, y, size) {
  const box = { x, y, w: size.w, h: size.h };
  for (let i = 0; i < blocks.length; i++) if (rectsOverlap(box, blocks[i])) return true;
  return false;
}

// Under the crosshair, then the nearest clear cell. Obstacles are grown by PAD so a
// shared edge still leaves a gap. The search runs on resize, not every frame.
export function medalBannerRect(view, opts = {}) {
  const w = Math.max(1, view?.w || 1);
  const h = Math.max(1, view?.h || 1);
  const size = bannerSize({ w, h });
  const raw = bannerObstacles({ w, h, safe: view?.safe }, opts);
  const blocks = [];
  const p = BANNER.PAD;
  for (let i = 0; i < raw.length; i++) {
    const r = raw[i];
    blocks.push({ x: r.x - p, y: r.y - p, w: r.w + p * 2, h: r.h + p * 2 });
  }
  const minY = h / 2 + COACH_CONFIG.crosshairPad + BANNER.GAP;
  const margin = BANNER.MARGIN;
  const maxX = Math.max(margin, w - size.w - margin);
  const maxY = Math.max(minY, h - size.h - margin);
  const cx = Math.round((w - size.w) / 2);
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const y0 = Math.round(Math.min(maxY, minY));
  const x0 = clamp(cx, margin, maxX);
  if (!inflatedHit(blocks, x0, y0, size)) return { x: x0, y: y0, w: size.w, h: size.h };
  for (let y = y0; y <= maxY; y += BANNER.STEP) {
    for (let dx = 0; dx <= maxX; dx += BANNER.STEP) {
      const left = clamp(cx - dx, margin, maxX);
      if (!inflatedHit(blocks, left, y, size)) return { x: left, y, w: size.w, h: size.h };
      if (!dx) continue;
      const right = clamp(cx + dx, margin, maxX);
      if (right !== left && !inflatedHit(blocks, right, y, size)) return { x: right, y, w: size.w, h: size.h };
    }
  }
  return { x: x0, y: y0, w: size.w, h: size.h };
}

function attackerId(senses) {
  _atk.id = 0;
  const tracks = senses && senses.tracks;
  if (!tracks || typeof tracks.forEach !== 'function') return 0;
  const best = senses.hurtT;
  tracks.forEach((tr, id) => {
    if (tr && tr.hurtT === best) _atk.id = Number(id);
  });
  return _atk.id > 0 ? _atk.id : 0;
}

function emptyAcc() {
  return { shots: 0, hits: 0, heads: 0, dealt: 0 };
}

function readAcc(a) {
  return {
    shots: a && a.shots || 0,
    hits: a && a.hits || 0,
    heads: a && a.heads || 0,
    dealt: a && a.dealt || 0,
  };
}

export class MedalBanner {
  constructor(game) {
    this.game = game;
    this.state = createMedalState();
    this.queue = emptyQueue();
    this._prev = emptyAcc();
    this._duel = emptyAcc();
    this._seen = new Set();
    this._hurtAt = new Map();
    this._sig = null;
    this._shown = 0;
    this._rectKey = '';
    this._root = null;
    this._glyph = null;
    this._text = null;
    this._sum = null;
    if (typeof document !== 'undefined') this._mount();
  }

  _mount() {
    injectMedalCss(document);
    const hud = document.getElementById('hud');
    if (!hud) return;
    const root = document.createElement('div');
    root.id = 'medalBanner';
    root.className = 'kc-medal hidden';
    const glyph = document.createElement('span');
    glyph.className = 'kc-glyph';
    glyph.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    text.className = 'kc-text';
    root.append(glyph, text);
    hud.appendChild(root);
    this._root = root;
    this._glyph = glyph;
    this._text = text;
  }

  // A new duel (round 1, 0-0, countdown or live) or a new team-match object.
  // 'duel-run' is the same duel after the first point, so a later round does not clear medals.
  _sigNow() {
    const g = this.game;
    if (!g) return null;
    if (g.tdm) return g.tdm;
    if (g.mode === 'tdm') return null;
    const sc = g.score;
    const fresh = g.round === 1 && sc && sc[0] === 0 && sc[1] === 0 && (g.state === 'countdown' || g.state === 'live');
    return fresh ? 'duel0' : 'duel-run';
  }

  // Called before a kill is applied and at the start of every update. Entering a fresh
  // match clears the previous one first, so a kill on the opening live frame is kept.
  _followMatch() {
    const sig = this._sigNow();
    if (sig === this._sig) return;
    if (sig && sig !== 'duel-run') this.reset();
    this._sig = sig;
  }

  reset() {
    const a = this.game && this.game.arsenal;
    this.state = createMedalState();
    this.queue = emptyQueue();
    this._prev = readAcc(a);
    this._duel = emptyAcc();
    this._seen = new Set();
    this._hurtAt = new Map();
    this._shown = 0;
    this._hide();
  }

  update(dt) {
    this._followMatch();
    const st = this.game && this.game.state;
    if (st === 'countdown' || st === 'live' || st === 'roundEnd') this._watchArsenal();
    if (st !== 'live' && st !== 'roundEnd') {
      this._hide();
      return;
    }
    if (st === 'live') {
      this._watchKills();
      this._watchAlly();
    }
    const prev = this.queue.items.length ? this.queue.items[0].token : 0;
    this.queue = tickQueue(this.queue, dt);
    const head = this.queue.items[0];
    if (!head) this._hide();
    else if (head.token !== prev) this._present(head);
    else this._place();
  }

  // c is the combatant (id, team, ent). info is the existing kill info { head, weapon, lethal }.
  noteKill(c, info) {
    const g = this.game;
    if (!c || !g || g.state !== 'live') return;
    this._followMatch();
    const ent = c.ent || c;
    const id = Number.isFinite(c.id) ? c.id : (ent && ent.id) || 0;
    const life = Number.isFinite(c.life) ? c.life : (ent && ent.life) || 0;
    this._markLog(id, life);
    const me = g.roster && g.roster.local;
    const enemy = !me || g.mode !== 'tdm' || c.team !== me.team;
    if (!enemy) return;
    if (this._otherBlood(id, life)) this.state = noteForeignKill(this.state);
    const dist = this._dist(ent);
    let hp = g.player && g.player.hp;
    if (!Number.isFinite(hp)) hp = 100;
    const out = ruleKill(this.state, {
      t: g.time || 0, victim: id, head: !!(info && info.head), dist, hp, enemy: true,
    });
    this.state = out.state;
    this._enqueue(out.medals);
  }

  // An enemy hurt a teammate. Two feeds go through here: a teammate this client
  // simulates (BotSenses, _watchAlly) and the 'hit' a remote teammate's attacker already broadcast
  // (net_game.js _mpHit). The local player's own id is not a candidate: it never earns the medal for a
  // teammate. The rule keeps the latest time per enemy and refuses an unattributed hurt.
  noteAllyHurt(ev) {
    const R = this.game && this.game.roster;
    const me = R && R.local;
    const by = Number(ev && ev.by);
    if (me && by === me.id) return;
    this.state = ruleAllyHurt(this.state, ev);
  }

  noteDeath(info) {
    if (!this.game) return;
    this._followMatch();
    const by = info && Number(info.by);
    this.state = ruleDeath(this.state, { by: Number.isInteger(by) && by > 0 ? by : 0 });
  }

  snapshot() {
    const g = this.game || {};
    const a = g.arsenal;
    const s = this.state;
    let shots, hits, heads, dealt;
    if (g.tdm && g.tdm.stats) {
      const st = g.tdm.stats;
      shots = (st.shots || 0) + (a && a.shots || 0);
      hits = (st.hits || 0) + (a && a.hits || 0);
      heads = (st.heads || 0) + (a && a.heads || 0);
      dealt = (st.dealt || 0) + (a && a.dealt || 0);
    } else {
      shots = this._duel.shots + (a && a.shots || 0);
      hits = this._duel.hits + (a && a.hits || 0);
      heads = this._duel.heads + (a && a.heads || 0);
      dealt = this._duel.dealt + (a && a.dealt || 0);
    }
    return {
      kills: s.kills, deaths: s.deaths, heads, hits, shots, dealt,
      longest: s.longest, bestStreak: s.bestStreak, medals: { ...s.medals },
    };
  }

  fillDuel(_win, youScore, foeScore, st) {
    if (typeof document === 'undefined') return;
    const card = document.querySelector('#end .card');
    const btns = card && card.querySelector('.btns');
    if (!this._sum && card) this._sum = mountSummary(card, btns);
    if (!this._sum) return;
    this._sum.set(this._duelModel(youScore, foeScore, st));
    this._syncLegacy();
  }

  _duelModel(youScore, foeScore, st) {
    const g = this.game || {};
    const snap = this.snapshot();
    const foeEl = typeof document !== 'undefined' ? document.getElementById('foeName') : null;
    const foeName = foeEl && foeEl.textContent ? foeEl.textContent : t('hudSoldier');
    const foeId = (g.bot && g.bot.id) || ((g.myId || 1) + 1);
    const rows = [
      { id: g.myId || 1, name: t('hudYou'), k: snap.kills, d: snap.deaths, dmg: snap.dealt, score: youScore, unit: 'rounds' },
      { id: foeId, name: foeName, k: snap.deaths, d: snap.kills, dmg: st ? st.taken : 0, score: foeScore, unit: 'rounds' },
    ];
    return buildSummary({ snap, rows, myId: g.myId || 1, unit: 'rounds' });
  }

  _syncLegacy() {
    const snap = this.snapshot();
    const acc = document.getElementById('stAcc');
    const head = document.getElementById('stHead');
    const dmg = document.getElementById('stDmg');
    if (acc) acc.textContent = formatAccuracy(accuracyRatio(snap.hits, snap.shots));
    if (head) head.textContent = String(snap.heads);
    if (dmg) dmg.textContent = String(Math.round(snap.dealt));
  }

  _watchArsenal() {
    const g = this.game;
    const a = g && g.arsenal;
    if (!a || (g.tdm && g.tdm.stats)) return;
    const p = this._prev;
    if (a.shots === p.shots && a.hits === p.hits && a.heads === p.heads && a.dealt === p.dealt) return;
    if (a.shots < p.shots || a.hits < p.hits || a.heads < p.heads || a.dealt < p.dealt) {
      this._duel = {
        shots: this._duel.shots + p.shots,
        hits: this._duel.hits + p.hits,
        heads: this._duel.heads + p.heads,
        dealt: this._duel.dealt + p.dealt,
      };
    }
    this._prev = readAcc(a);
  }

  _watchKills() {
    const kills = this.game.tdm && this.game.tdm.kills;
    if (!kills) return;
    const n = kills.length;
    const last = n ? kills[n - 1] : null;
    if (n === this._kn && last === this._klast) return;
    this._kn = n;
    this._klast = last;
    for (let i = 0; i < n; i++) {
      const k = kills[i];
      if (this._seen.has(k)) continue;
      this._seen.add(k);
      if (!k.s || k.s === k.v || this._sameTeam(k.s, k.v)) continue;
      if (k.s === this.game.myId) this._awardFromLog(k);
      else this.state = noteForeignKill(this.state);
    }
  }

  _watchAlly() {
    const g = this.game;
    const R = g.roster;
    if (!R || g.mode !== 'tdm' || !R.local) return;
    const me = R.local;
    const list = R.list || [];
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!c || c === me || c.team !== me.team || !c.ent || c.ent.remote) continue;
      const senses = c.ent.senses;
      if (!senses) continue;
      const ht = senses.hurtT;
      if (this._hurtAt.get(c.id) === ht) continue;
      this._hurtAt.set(c.id, ht);
      const by = attackerId(senses);
      if (by > 0 && by !== me.id) this.noteAllyHurt({ t: ht, by });
    }
  }

  _markLog(id, life) {
    const kills = this.game.tdm && this.game.tdm.kills;
    if (!kills) return;
    for (let i = kills.length - 1; i >= 0; i--) {
      const k = kills[i];
      if (k.v === id && k.l === life) { this._seen.add(k); return; }
    }
  }

  _otherBlood(id, life) {
    const kills = this.game.tdm && this.game.tdm.kills;
    if (!kills) return false;
    for (let i = 0; i < kills.length; i++) {
      const k = kills[i];
      if (k.v === id && k.l === life) continue;
      if (!k.s || k.s === k.v || this._sameTeam(k.s, k.v)) continue;
      return true;
    }
    return false;
  }

  _sameTeam(a, b) {
    const R = this.game.roster;
    if (!R || this.game.mode !== 'tdm' || typeof R.teamOf !== 'function') return false;
    const ta = R.teamOf(a);
    const tb = R.teamOf(b);
    return ta >= 0 && ta === tb;
  }

  _awardFromLog(k) {
    const R = this.game.roster;
    const c = R && R.get && R.get(k.v);
    if (!c) return;
    const before = this._seen;
    this.noteKill(c, { head: !!k.head, weapon: k.w });
    if (this._seen !== before) return;
  }

  _dist(ent) {
    const mine = this.game.player && this.game.player.body;
    const body = ent && ent.body;
    if (!mine || !body) return 0;
    const dx = mine.x - body.x, dy = mine.y - body.y, dz = mine.z - body.z;
    const d = Math.hypot(dx, dy, dz);
    return Number.isFinite(d) ? d : 0;
  }

  _enqueue(ids) {
    if (!rulesOf(this.game).hud.medals) return; // realistic: medals count for the round-end summary, never pop up
    const prev = this.queue.items.length ? this.queue.items[0].token : 0;
    this.queue = enqueueMedals(this.queue, ids);
    const head = this.queue.items[0];
    if (head && head.token !== prev) this._present(head);
  }

  _present(item) {
    if (!item) return;
    this._shown = item.token;
    if (this._root) {
      const draw = GLYPH[item.id];
      if (draw) this._glyph.innerHTML = draw;
      this._text.textContent = MEDAL_LABEL[item.id] ? medalLabel(item.id) : item.id;
      this._root.classList.remove('hidden');
      this._root.classList.remove('kc-in');
      void this._root.offsetWidth;
      this._root.classList.add('kc-in');
      try {
        this._root.dispatchEvent(new CustomEvent('rivals-medal', { detail: { id: item.id } }));
      } catch { /* the page can still show the medal */ }
    }
    this._place();
    this._tick();
  }

  _tick() {
    const g = this.game;
    const ui = g && g.audio && g.audio.ui;
    if (typeof ui === 'function') {
      try { ui.call(g.audio); } catch { /* sound must not block the banner */ }
    }
    if (g && typeof g.onMedal === 'function') {
      try { g.onMedal(this.queue.items[0] && this.queue.items[0].id); } catch { /* a hook is optional */ }
    }
  }

  _hide() {
    if (this._root && !this._root.classList.contains('hidden')) this._root.classList.add('hidden');
  }

  _place() {
    if (!this._root || typeof window === 'undefined') return;
    const g = this.game;
    const input = g && g.input;
    const w = g?.viewWidth ?? window.innerWidth;
    const h = g?.viewHeight ?? window.innerHeight;
    const touch = !!(g && g.touchMode);
    const fire = touch && input && input.layout && input.layout.rects && input.layout.rects.fire;
    const key = w + 'x' + h + (fire ? ':' + fire.x + ',' + fire.y : ':desk') + (g && g.mode === 'tdm' ? ':t' : ':d');
    if (key === this._rectKey) return;
    this._rectKey = key;
    let actions = null;
    if (touch && input && input.features) actions = input.features;
    const rect = medalBannerRect({ w, h, safe: input && input.layout && input.layout.safe }, {
      touch,
      team: !!(g && g.mode === 'tdm'),
      layout: touch && input ? input.layout : null,
      profile: touch && input ? input.touchPrefs : null,
      actions,
    });
    const s = this._root.style;
    s.left = rect.x + 'px';
    s.top = rect.y + 'px';
    s.width = rect.w + 'px';
    s.height = rect.h + 'px';
  }
}
