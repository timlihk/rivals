// The death card's "how you died" block: a small dial with you in the middle facing up and a
// red marker on the rim where the fatal hit came from, the direction in words, the distance, a headshot,
// and the street the shooter stood near (maps with named places only). The data is frozen at the moment of
// death (src/death_capture.js); nothing here follows the killer afterwards.
//   renderDeath(box, report)  fills a block (the team respawn card uses it, src/hud_respawn.js)
//   DuelDeathCard             the same block under the duel round-end banner, shown while the local player
//                             is dead in the round the report belongs to
import { deathCardModel } from './death_text.js';
import { t } from './menu_text.js';
import { DEATH_CSS } from './hud_death_css.js';

let styled = false;
function ensureStyle() {
  if (styled || typeof document === 'undefined') return;
  styled = true;
  const s = document.createElement('style');
  s.id = 'deathCardCss';
  s.textContent = DEATH_CSS;
  document.head.appendChild(s);
}

const node = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

// fill box with the block for report; hides the box when there is nothing to say. Returns the model.
export function renderDeath(box, report) {
  ensureStyle();
  const m = deathCardModel(report);
  box.classList.toggle('hidden', !m);
  if (!m) { box.replaceChildren(); return null; }
  const parts = [];
  if (m.arrow != null) {
    const dial = node('div', 'dc-dial');
    dial.setAttribute('aria-hidden', 'true');
    const arrow = node('i', 'dc-arrow');
    arrow.style.transform = 'rotate(' + m.arrow + 'deg)';
    dial.append(node('i', 'dc-you'), arrow);
    parts.push(dial);
  }
  const txt = node('div', 'dc-txt');
  if (m.dir) txt.appendChild(node('b', 'dc-dir', m.dir));
  for (const line of m.lines) txt.appendChild(node('span', 'dc-line', line));
  parts.push(txt);
  box.setAttribute('aria-label', t('deathWhy'));
  box.replaceChildren(...parts);
  return m;
}

// a place for a w x h card near (centre, y0) that touches none of the obstacle rects ({ left, top, right,
// bottom }), scanning outward from the centre and then downward; null when there is none
export function fitCard(view, w, h, y0, obstacles, margin = 8, step = 8) {
  const clear = (x, y) => obstacles.every((o) => x + w + margin <= o.left || o.right + margin <= x || y + h + margin <= o.top || o.bottom + margin <= y);
  const x0 = Math.round((view.w - w) / 2), xMax = view.w - w - margin;
  for (let y = y0; y + h + margin <= view.h; y += step) {
    for (let d = 0; x0 - d >= margin || x0 + d <= xMax; d += step) {
      if (x0 - d >= margin && clear(x0 - d, y)) return { x: x0 - d, y };
      if (d && x0 + d <= xMax && clear(x0 + d, y)) return { x: x0 + d, y };
    }
  }
  return null;
}

export class DuelDeathCard {
  constructor(game) {
    this.game = game;
    this.report = null;
    this.el = null;
  }

  _mount() {
    if (this.el || typeof document === 'undefined') return;
    this.el = node('div', 'dc dc-duel hidden');
    this.el.id = 'deathCard';
    document.body.appendChild(this.el);
  }

  // per frame (src/hud.js update): show the report of this round's death while the player is down
  update() {
    const g = this.game, r = g.deathReport, p = g.player;
    const show = !!(r && g.mode === 'duel' && r.mode === 'duel' && r.round === g.round && p && !p.alive &&
      (g.state === 'live' || g.state === 'roundEnd'));
    if (!show) {
      if (this.el && this.report) { this.el.classList.add('hidden'); this.report = null; }
      return;
    }
    if (r === this.report) return;
    this._mount();
    this.report = r;
    renderDeath(this.el, r);
    this._place();
  }

  // touch: keep clear of the on-screen buttons (they stay live through the round-end banner)
  _place() {
    const e = this.el, st = e.style;
    st.left = st.top = st.transform = '';
    if (!document.body.classList.contains('touch') || e.classList.contains('hidden')) return;
    const r = e.getBoundingClientRect();
    const obstacles = [...document.querySelectorAll('#touch .tb:not(.hidden), #banner.show h2')]
      .map((b) => b.getBoundingClientRect()).filter((b) => b.width > 0 && b.height > 0);
    const at = fitCard({ w: innerWidth, h: innerHeight }, r.width, r.height, r.top, obstacles);
    if (!at) return;
    st.transform = 'none';
    st.left = at.x + 'px';
    st.top = at.y + 'px';
  }
}
