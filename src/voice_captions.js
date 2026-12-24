// Captions of the team callouts: "NAME: line", a radio mark for lines heard over the radio, at most
// VOICE_CAPTION.maxLines at once, each for VOICE_CAPTION.holdSecs (a CSS fade, so a caption left when the match
// stops still goes; tick() removes the faded rows). Text is set with textContent only.
//   new Captions(doc): show(name, text, radio, now), tick(now), clear()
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

export class Captions {
  constructor(doc = typeof document === 'undefined' ? null : document, cfg = VOICE_CAPTION) {
    this.doc = doc; this.cfg = cfg;
    this.el = null; this.items = [];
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
  }

  tick(now) {
    if (!this.items.length) return;
    const keep = this.items.filter((it) => now < it.until);
    for (const it of this.items) if (!keep.includes(it)) it.row.remove();
    this.items = keep;
  }

  clear() { for (const it of this.items) it.row.remove(); this.items = []; }
}
