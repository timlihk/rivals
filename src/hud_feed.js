// Kill feed (#tmFeed, top right; top left on touch): TEAM.feedLines lines, each shown TEAM.feedTime s.
// "ADA [CARBINE] (head) IVY" with names in team colours and team shapes, your own name underlined.
// A line with only `text` is a system line ("IVY left"). Names are set with textContent.
import { WEAPONS } from './config.js';
import { feedModel } from './hud_team_format.js';
import { T, el } from './hud_dom.js';
import { t } from './menu_text.js';
import { shownName } from './name_text.js';

const FADE = 0.4; // s of fade-out at the end of a line's life

function nameEl(side) {
  const n = el('span', 'n t' + side.team + (side.me ? ' me' : ''));
  if (side.team === 0 || side.team === 1) n.appendChild(el('i', 'tm-mk ' + (side.team === 0 ? 'd' : 'c')));
  const nm = n.appendChild(el('span', null, shownName(side.name, side.me)));
  nm.setAttribute('translate', 'no');
  return n;
}

function lineEl(m) {
  if (m.kind === 'text') return el('div', 'tf-line sys', m.text);
  const line = el('div', 'tf-line' + (m.killer.me || m.victim.me ? ' mine' : ''));
  line.appendChild(nameEl(m.killer));
  if (m.tag) line.appendChild(el('span', 'w', m.tag));
  line.appendChild(el('span', 'ar', '›')); // stands in for the weapon label where the feed is narrow
  if (m.head) { const h = el('span', 'hs'); h.title = t('deathHead'); line.appendChild(h); }
  line.appendChild(nameEl(m.victim));
  return line;
}

export class KillFeed {
  constructor(parent) {
    this.el = el('div');
    this.el.id = 'tmFeed';
    parent.appendChild(this.el);
    this.lines = [];
    this.myName = '';
  }

  push(ev) {
    const m = feedModel(ev, this.myName, WEAPONS);
    if (!m) return;
    if (m.kind === 'kill') {
      if (typeof ev.killerMe === 'boolean') m.killer.me = ev.killerMe;
      if (typeof ev.victimMe === 'boolean') m.victim.me = ev.victimMe;
    }
    const node = lineEl(m);
    this.el.appendChild(node);
    this.lines = [...this.lines, { node, t: T.feedTime }];
    while (this.lines.length > T.feedLines) { this.lines[0].node.remove(); this.lines = this.lines.slice(1); }
  }

  update(dt) {
    if (!this.lines.length) return;
    this.lines = this.lines.filter((l) => {
      l.t -= dt;
      if (l.t <= 0) { l.node.remove(); return false; }
      if (l.t <= FADE) l.node.classList.add('out');
      return true;
    });
  }

  clear() { this.el.replaceChildren(); this.lines = []; }
}
