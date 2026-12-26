// Captions of the team callouts: "NAME: line", a radio mark for lines heard over the radio, at most
// VOICE_CAPTION.maxLines at once, each for VOICE_CAPTION.holdSecs (a CSS fade, so a caption left when the match
// stops still goes; tick() removes the faded rows). Text is set with textContent only.
//   new Captions(doc): show(name, text, radio, now), tick(now), clear()
// The first-match controls prompt (#coachCard, src/hud_coach.js) hangs under the top bar too: while it is up the
// captions step out of its way (captionShift), so both can be read.
import { VOICE_CAPTION } from './config_voice.js';

const CSS = `#voCap{position:fixed;left:50%;top:13%;transform:translateX(-50%);z-index:30;pointer-events:none;
display:flex;flex-direction:column;align-items:center;gap:4px;font:600 15px/1.25 system-ui,sans-serif;max-width:min(92vw,560px)}
#voCap div{background:rgba(8,14,22,.62);color:#e9f1f7;padding:4px 10px;border-radius:6px;text-shadow:0 1px 2px #000;
white-space:nowrap;animation:voFade var(--vo-hold) linear forwards;overflow:hidden;text-overflow:ellipsis;max-width:100%}
#voCap b{color:#8cc8ff;margin-right:6px}
#voCap .r::before{content:'';display:inline-block;width:3px;height:9px;margin-right:6px;border-left:3px solid #8cc8ff;
border-right:3px solid #8cc8ff;opacity:.8;vertical-align:-1px}
@keyframes voFade{0%,88%{opacity:1}100%{opacity:0}}
@media (max-width:700px){#voCap{top:18%;font-size:13px}}
#pause:not(.hidden)~#voCap,#help:not(.hidden)~#voCap,#end:not(.hidden)~#voCap{visibility:hidden}`; // a line must not cover Resume / Quit, nor the results

export const COACH_GAP = 8;      // px kept between a caption and the controls prompt
const COACH_EVERY = 0.2;         // s between two looks at where the prompt is

/**
 * How far (px, down is positive) the caption block moves so it does not cover the controls prompt.
 * cap: the block's rect where it would sit by itself; card: the prompt's rect, or null when none is shown.
 * Below the prompt when that still ends in the upper 60 % of the screen, else above it.
 */
export function captionShift(cap, card, viewH, gap = COACH_GAP) {
  if (!cap || !card || !(cap.bottom > cap.top) || !(card.bottom > card.top)) return 0;
  if (card.right <= cap.left || card.left >= cap.right) return 0;
  if (card.bottom + gap <= cap.top || card.top - gap >= cap.bottom) return 0;
  const down = card.bottom + gap - cap.top;
  if (cap.bottom + down <= viewH * 0.6) return Math.round(down);
  return Math.round(card.top - gap - cap.bottom);
}

export class Captions {
  constructor(doc = typeof document === 'undefined' ? null : document, cfg = VOICE_CAPTION) {
    this.doc = doc; this.cfg = cfg;
    this.el = null; this.items = [];
    this._shift = 0; this._lookAt = -Infinity;
  }

  // move clear of the controls prompt (measured at most every COACH_EVERY seconds while a caption is up)
  _dodge(now, force) {
    const doc = this.doc;
    if (!this.el || !doc.getElementById || !this.el.getBoundingClientRect) return;
    if (!force && now - this._lookAt < COACH_EVERY && now >= this._lookAt) return;
    this._lookAt = now;
    const coach = doc.getElementById('coach'), card = coach && !coach.classList.contains('hidden') ? doc.getElementById('coachCard') : null;
    let shift = 0;
    if (card) {
      const r = this.el.getBoundingClientRect(), c = card.getBoundingClientRect();
      const cap = { left: r.left, right: r.right, top: r.top - this._shift, bottom: r.bottom - this._shift };
      shift = captionShift(cap, c, (doc.defaultView && doc.defaultView.innerHeight) || 0);
    }
    if (shift !== this._shift) { this._shift = shift; this.el.style.marginTop = shift ? shift + 'px' : ''; }
  }

  _mount() {
    if (this.el || !this.doc || !this.doc.body) return !!this.el;
    const st = this.doc.createElement('style');
    st.textContent = CSS;
    this.doc.head.appendChild(st);
    this.el = this.doc.createElement('div');
    this.el.id = 'voCap';
    this.el.setAttribute('aria-live', 'polite');
    this.el.style.setProperty('--vo-hold', this.cfg.holdSecs + 's'); // fades by itself, even if the game stops ticking
    this.doc.body.appendChild(this.el);
    return true;
  }

  show(name, text, radio, now) {
    if (!this._mount()) return;
    const row = this.doc.createElement('div');
    if (radio) row.className = 'r';
    const b = this.doc.createElement('b');
    b.textContent = name;
    row.appendChild(b);
    row.appendChild(this.doc.createTextNode(text));
    this.el.appendChild(row);
    this.items.push({ row, until: now + this.cfg.holdSecs });
    while (this.items.length > this.cfg.maxLines) this.items.shift().row.remove();
    this._dodge(now, true);
  }

  tick(now) {
    if (!this.items.length) return;
    this._dodge(now, false);
    const keep = this.items.filter((it) => now < it.until);
    for (const it of this.items) if (!keep.includes(it)) it.row.remove();
    this.items = keep;
  }

  clear() { for (const it of this.items) it.row.remove(); this.items = []; }
}
