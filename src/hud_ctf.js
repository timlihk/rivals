// Capture the Flag HUD: both flags' states under the score bar (home, taken, dropped with its
// countdown), the carrier's own strip, the announcement line and the world markers (a tag over the target when it
// is on screen, a chevron at the screen edge when it is not). DOM only; it writes a node only when its text,
// class or position changed. The model comes from src/hud_ctf_math.js; src/ctf_view.js drives it.
import { injectCtfCss } from './hud_ctf_css.js';
import { t } from './ctf_text.js';

const CALL_S = 3;
function el(d, tag, cls) { const e = d.createElement(tag); if (cls) e.className = cls; return e; }
function setText(n, s) { if (n.textContent !== s) n.textContent = s; }
function setClass(n, s) { if (n.className !== s) n.className = s; }

export class CtfHud {
  constructor(doc) {
    const d = doc || document;
    injectCtfCss(d);
    const parent = d.getElementById('hud') || d.body;
    this.root = el(d, 'div', 'ctf-hud hidden');
    this.root.id = 'ctfHud';
    const row = el(d, 'div', 'ctf-flags');
    row.id = 'ctfFlags';
    this.badges = [0, 1].map((team) => {
      const b = el(d, 'div', 'ctf-b t' + team), icon = el(d, 'i'), text = el(d, 'b');
      b.id = 'ctfFlag' + team;
      b.append(icon, text);
      row.appendChild(b);
      return { root: b, text };
    });
    this.wave = el(d, 'div', 'ctf-wave');
    this.wave.id = 'ctfWave';
    row.insertBefore(this.wave, this.badges[1].root);
    this.carry = el(d, 'div', 'ctf-carry');
    this.carry.id = 'ctfCarry';
    this.carryMain = el(d, 'span'); this.carrySub = el(d, 'small');
    this.carry.append(this.carryMain, this.carrySub);
    this.call = el(d, 'div', 'ctf-call');
    this.call.id = 'ctfCall';
    this.callT = 0;
    this.marks = [0, 1].map(() => {
      const m = el(d, 'div', 'ctf-mk hidden'), arrow = el(d, 'i'), label = el(d, 'b'), dist = el(d, 'small');
      m.append(arrow, label, dist);
      return { root: m, label, dist, key: '' };
    });
    this.root.append(row, this.carry, this.call, ...this.marks.map((m) => m.root));
    parent.appendChild(this.root);
  }

  show(on) { this.root.classList.toggle('hidden', !on); }

  // badges: [badgeOf blue, badgeOf red]
  paintBadges(badges) {
    for (let i = 0; i < 2; i++) {
      const b = badges[i], B = this.badges[i];
      setClass(B.root, 'ctf-b t' + i + ' ' + b.state);
      const s = b.state === 'taken' ? (b.you ? t('ctfYou') : t('ctfTaken')) : b.state === 'dropped' ? t('ctfDropped', { s: b.secs }) : t('ctfHome');
      setText(B.text, s);
    }
  }

  // the next respawn wave, whole seconds (everyone, players and bots, comes back on it)
  paintWave(secs) { setText(this.wave, t('ctfWave', { s: Math.max(1, Math.ceil(secs)) })); }

  paintCarry(carrying, ownHome) {
    this.carry.classList.toggle('on', !!carrying);
    if (!carrying) return;
    setText(this.carryMain, t('ctfYouHave'));
    setText(this.carrySub, ownHome ? '' : t('ctfNeedHome'));
  }

  setCall(text, tone) {
    setText(this.call, text || '');
    setClass(this.call, 'ctf-call' + (text ? ' on' : '') + (tone ? ' ' + tone : ''));
    this.callT = text ? CALL_S : 0;
  }

  tick(dt) {
    if (this.callT <= 0) return;
    this.callT -= dt;
    if (this.callT <= 0) this.setCall('', '');
  }

  // list: [{ key, label, kind, dist, place: { onScreen, x, y, angle } }] (at most two)
  paintMarkers(list) {
    for (let i = 0; i < this.marks.length; i++) {
      const M = this.marks[i], m = list[i];
      if (!m) { M.root.classList.add('hidden'); continue; }
      const p = m.place, cls = 'ctf-mk k-' + m.kind + (p.onScreen ? '' : ' edge');
      setClass(M.root, cls);
      setText(M.label, t(m.label));
      setText(M.dist, t('ctfDist', { m: Math.round(m.dist) }));
      M.root.style.left = Math.round(p.x) + 'px';
      M.root.style.top = Math.round(p.y) + 'px';
      M.root.style.setProperty('--a', (p.onScreen ? 0 : p.angle).toFixed(2) + 'rad');
    }
  }
}
