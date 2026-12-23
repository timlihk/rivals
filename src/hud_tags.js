// Name tags as a DOM overlay (#tmTags), positioned by projecting a world point (as gadgets._playerLock does
// for the lock box), so no rendering code is touched. Teammates: name + diamond, through walls, fading with
// distance, hidden beyond TEAM.tagDist. Enemies: a red name only while under the crosshair and visible.
// At most TEAM.tagMax elements, pooled; positions update at TEAM.tagHz however often tags() is called.
import * as THREE from 'three';
import { tagFade } from './hud_team_format.js';
import { T, el, setText } from './hud_dom.js';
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
