// Name tags as a DOM overlay (#tmTags), positioned by projecting a world point (as gadgets._playerLock does
// for the lock box), so no rendering code is touched. Teammates: name + diamond, through walls, fading with
// distance, hidden beyond TEAM.tagDist. Enemies: a red name only while under the crosshair and visible.
// At most TEAM.tagMax elements, pooled; positions update at TEAM.tagHz however often tags() is called.
import * as THREE from 'three';
import { tagFade } from './hud_team_format.js';
import { T, el, setText, injectCss } from './hud_dom.js';
import { PING } from './ping.js';
import { shownName } from './name_text.js';

const EDGE = 1.02; // NDC beyond which a tag counts as off-screen
const _v = new THREE.Vector3();

export class NameTags {
  constructor(parent, game) {
    this.game = game;
    this.el = el('div');
    this.el.id = 'tmTags';
    parent.appendChild(this.el);
    this.pool = Array.from({ length: T.tagMax }, () => {
      const t = el('div', 'tg');
      t.append(el('b'), el('i'));
      t.setAttribute('translate', 'no'); // names
      this.el.appendChild(t);
      return t;
    });
    this.last = -Infinity;
    this.shown = 0;
  }

  // the tags worth drawing this update: the aimed enemy first, then the nearest teammates
  _pick(items, aim) {
    const list = Array.isArray(items) ? items : [];
    const foe = list.filter((it) => it && !it.mate && it.alive !== false && it.visible && aim != null && it.id === aim).slice(0, 1);
    const mates = list.filter((it) => it && it.mate && it.alive !== false && Number.isFinite(it.dist) && it.dist <= T.tagDist)
      .sort((a, b) => a.dist - b.dist);
    return [...foe, ...mates].slice(0, T.tagMax);
  }

  // camera: THREE camera; items: [{ id, name, team, mate, pos, alive, dist, visible }]; aim: id under the crosshair
  update(camera, items, aim) {
    const now = performance.now();
    if (now - this.last < 1000 / T.tagHz) return;
    this.last = now;
    let n = 0;
    if (camera) {
      const w = this.game?.viewWidth ?? window.innerWidth, h = this.game?.viewHeight ?? window.innerHeight;
      for (const it of this._pick(items, aim)) {
        if (!it.pos) continue;
        _v.copy(it.pos).project(camera);
        if (_v.z > 1 || Math.abs(_v.x) > EDGE || Math.abs(_v.y) > EDGE) continue;
        this._place(this.pool[n++], it, (_v.x + 1) * 0.5 * w, (1 - _v.y) * 0.5 * h);
      }
    }
    for (let i = n; i < this.shown; i++) this.pool[i].classList.remove('on');
    this.shown = n;
  }

  _place(t, it, x, y) {
    setText(t.firstChild, shownName(it.name));
    t.classList.toggle('foe', !it.mate);
    t.classList.add('on');
    t.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%,-100%)';
    const a = it.mate ? tagFade(it.dist, T.tagDist) : 1;
    t.style.opacity = a.toFixed(2);
  }

  clear() { for (const t of this.pool) t.classList.remove('on'); this.shown = 0; this.last = -Infinity; }
}

// Team pings (src/ping.js, src/ping_play.js): a marker over each marked point with who placed it and how far it is.
// One that is off the screen waits at the screen's edge, so "there" can always be found. Only this page's own team's
// pings ever reach the list.
const PING_CSS = `
#pingTags { position: absolute; inset: 0; overflow: hidden; z-index: 1; pointer-events: none; }
.pg { position: absolute; left: 0; top: 0; display: none; flex-direction: column; align-items: center; gap: 4px; will-change: transform; white-space: nowrap; }
.pg.on { display: flex; }
.pg b { padding: 1px 6px; background: rgba(4,7,10,0.6); font-size: 13px; letter-spacing: 0.06em; font-weight: 700; color: #ffd36a; text-shadow: 0 1px 2px #000; max-width: 200px; overflow: hidden; text-overflow: ellipsis; }
.pg i { width: 16px; height: 16px; border: 3px solid #ffd36a; border-radius: 50%; box-shadow: 0 0 0 1.5px rgba(0,0,0,0.6), 0 0 10px #ffd36a; }
.pg.new i { animation: pgPulse 0.5s ease-out 2; }
.pg.edge { opacity: 0.8; }
.pg.edge i { width: 9px; height: 9px; }
@keyframes pgPulse { from { transform: scale(2.4); opacity: 0.3; } to { transform: scale(1); opacity: 1; } }
body.reduced-motion .pg.new i { animation: none; }
`;
const PING_EDGE = 0.9; // NDC a marker off the screen is held at

export class PingTags {
  constructor(parent, game) {
    this.game = game;
    injectCss('pingCss', PING_CSS);
    this.el = el('div');
    this.el.id = 'pingTags';
    parent.appendChild(this.el);
    this.pool = Array.from({ length: PING.max }, () => {
      const t = el('div', 'pg');
      t.append(el('b'), el('i'));
      t.setAttribute('translate', 'no');
      this.el.appendChild(t);
      return t;
    });
    this.shown = 0;
  }

  // pings: [{ s, x, y, z, at }]; roster: names of the placers; now: game seconds
  update(camera, pings, roster, now) {
    let n = 0;
    if (camera && pings.length) {
      const w = this.game?.viewWidth ?? window.innerWidth, h = this.game?.viewHeight ?? window.innerHeight;
      camera.getWorldPosition(_v);
      const ex = _v.x, ey = _v.y, ez = _v.z;
      for (const p of pings) {
        if (n >= this.pool.length) break;
        const dist = Math.hypot(p.x - ex, p.y - ey, p.z - ez);
        _v.set(p.x, p.y, p.z).project(camera);
        const behind = _v.z > 1, off = behind || Math.abs(_v.x) > PING_EDGE || Math.abs(_v.y) > PING_EDGE;
        let x = behind ? -_v.x : _v.x, y = behind ? -_v.y : _v.y;
        if (off) { const k = PING_EDGE / Math.max(Math.abs(x), Math.abs(y), 1e-6); x *= k; y *= k; }
        const t = this.pool[n++], c = roster && roster.get(p.s), mine = !!c && c.kind === 'local';
        setText(t.firstChild, (mine || !c ? '' : shownName(c.name) + ' · ') + Math.round(dist) + ' m');
        t.classList.add('on');
        t.classList.toggle('edge', off);
        t.classList.toggle('new', now - p.at < 1);
        t.dataset.s = String(p.s);
        t.style.transform = 'translate(' + ((x + 1) * 0.5 * w).toFixed(1) + 'px,' + ((1 - y) * 0.5 * h).toFixed(1) + 'px) translate(-50%,-100%)';
      }
    }
    for (let i = n; i < this.shown; i++) this.pool[i].classList.remove('on');
    this.shown = n;
  }

  clear() { for (const t of this.pool) t.classList.remove('on'); this.shown = 0; }
}
