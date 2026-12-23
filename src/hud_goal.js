// The match goal on the HUD: one line that shows at the start of a match, when its count moves and
// when it is reached, then goes away again. DOM only; it never takes a click or a touch.
import { injectCareerCss } from './career_css.js';
import { el, setText } from './hud_dom.js';

export class GoalHud {
  constructor(doc = document) {
    injectCareerCss(doc);
    this.root = el('div', 'cg-goal hidden'); this.root.id = 'goalHud';
    this.root.setAttribute('role', 'status');
    this.title = el('b'); this.text = el('span'); this.count = el('i');
    this.root.append(this.title, this.text, this.count);
    (doc.getElementById('hud') || doc.body).appendChild(this.root);
    this.left = 0;
  }

  // m: { title, text, count }
  show(m, secs, done) {
    setText(this.title, m.title); setText(this.text, m.text); setText(this.count, m.count);
    this.count.classList.toggle('hidden', !m.count);
    this.root.classList.toggle('done', !!done);
    this.left = secs;
  }

  // hold: something else has the player's eye (the first-match guide); the line waits and loses no time
  frame(dt, playing, hold = false) {
    if (!hold) this.left = playing ? Math.max(0, this.left - dt) : 0;
    this.root.classList.toggle('hidden', hold || !(this.left > 0));
  }
}
