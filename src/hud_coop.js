// Co-op Survival HUD: the wave strip in place of the team score bar, the leader's health, the
// card of a fallen player, the bar of whoever lifts one up, the last-chance count and the markers. DOM only; a node
// is written only when its text, class or position changed. src/coop_view.js makes the model.
import { injectCoopCss } from './hud_coop_css.js';
import { el, setText } from './hud_dom.js';
import { t } from './menu_text.js';

const MARKS = 5;
const cls = (n, s) => { if (n.className !== s) n.className = s; };
const width = (n, f) => { const w = Math.round(Math.min(1, Math.max(0, f)) * 100) + '%'; if (n.style.width !== w) n.style.width = w; };

export class CoopHud {
  constructor(doc = document) {
    injectCoopCss(doc);
    this.root = el('div', 'cp-hud hidden');
    this.root.id = 'coopHud';
    const top = el('div', 'cp-top'), line = el('div', 'cp-line'), sub = el('div', 'cp-sub');
    top.id = 'coopTop';
    this.wave = el('b'); this.kind = el('span'); this.left = el('span'); this.score = el('span'); this.best = el('span');
    this.wave.id = 'coopWave'; this.left.id = 'coopLeft';
    line.append(this.wave, this.kind); sub.append(this.left, this.score, this.best);
    this.boss = el('div', 'cp-boss hidden'); this.bossFill = el('i'); this.boss.append(this.bossFill);
    this.bcn = el('div', 'cp-bcn hidden'); this.bcn.id = 'coopBeacon'; this.bcnFill = el('i'); this.bcnText = el('em'); this.bcn.append(this.bcnFill, this.bcnText);
    top.append(line, sub, this.boss, this.bcn);
    this.top = top;
    this.last = el('div', 'cp-last hidden');
    this.card = el('div', 'cp-down hidden'); this.card.id = 'coopDown';
    this.cardT = el('b'); this.cardS = el('span');
    const bar = el('div', 'cp-bar'); this.barFill = el('i'); bar.append(this.barFill);
    this.card.append(this.cardT, this.cardS, bar);
    this.marks = Array.from({ length: MARKS }, () => {
      const m = el('div', 'cp-mk hidden'), label = el('b'), dist = el('small');
      m.append(el('i'), label, dist);
      return { root: m, label, dist };
    });
    this.root.append(top, this.last, this.card, ...this.marks.map((m) => m.root));
    (doc.getElementById('hud') || doc.body).appendChild(this.root);
  }

  show(on) { this.root.classList.toggle('hidden', !on); document.body.classList.toggle('coop-on', !!on); }

  // m: { wave, kind, left, score, best, boss: 0..1 | -1, last: text | '', beacon: null | { charge 0..1, on, text }, won }
  paintTop(m) {
    setText(this.wave, m.wave); setText(this.kind, m.kind); setText(this.left, m.left); setText(this.score, m.score); setText(this.best, m.best);
    this.boss.classList.toggle('hidden', !(m.boss >= 0));
    if (m.boss >= 0) width(this.bossFill, m.boss);
    const b = m.boss >= 0 ? null : m.beacon;
    cls(this.bcn, 'cp-bcn' + (b ? (b.on ? ' on' : '') : ' hidden'));
    if (b) { width(this.bcnFill, b.charge); setText(this.bcnText, b.text); }
    cls(this.top, 'cp-top' + (m.won ? ' won' : ''));
    this.last.classList.toggle('hidden', !m.last);
    if (m.last) setText(this.last, m.last);
  }

  // c: { title, sub, prog: 0..1, help } or null
  paintCard(c) {
    cls(this.card, 'cp-down' + (c ? '' : ' hidden') + (c && c.help ? ' help' : ''));
    if (!c) return;
    setText(this.cardT, c.title); setText(this.cardS, c.sub || '');
    width(this.barFill, c.prog);
  }

  // list: [{ label, kind, dist, place }]
  paintMarkers(list) {
    this.marks.forEach((M, i) => {
      const m = list[i];
      if (!m) { M.root.classList.add('hidden'); return; }
      const p = m.place;
      cls(M.root, 'cp-mk k-' + m.kind + (p.onScreen ? '' : ' edge'));
      setText(M.label, m.label); setText(M.dist, t('coop.dist', { m: Math.round(m.dist) }));
      M.root.style.left = Math.round(p.x) + 'px'; M.root.style.top = Math.round(p.y) + 'px';
      M.root.style.setProperty('--a', (p.onScreen ? 0 : p.angle).toFixed(2) + 'rad');
    });
  }
}
