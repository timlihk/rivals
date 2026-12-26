// The beginner's reload cue (src/hud_rules.js reloadPrompt decides when): "RELOAD [R]" where RELOADING shows
// during the reload itself, so the two never meet; on touch the RELOAD button glows instead of a key name.
import { injectCss } from './hud_dom.js';
import { t } from './menu_text.js';
import { reloadHudKey } from './keybind_hints.js';
import { reloadPrompt } from './hud_rules.js';

const CSS = `
#reloadHint{position:absolute;left:50%;top:58%;transform:translateX(-50%);padding:4px 12px;border-radius:4px;background:rgba(7,11,16,.74);
border:1px solid rgba(255,190,90,.75);color:#ffdca6;font-size:14px;font-weight:700;letter-spacing:.2em;white-space:nowrap;opacity:0;
transition:opacity .15s;pointer-events:none;text-shadow:0 1px 3px #000}
#reloadHint.on{opacity:1}
body.touch #reloadHint{display:none}
#touch .tb.reload.ask{border-color:#ffbe5a;color:#ffdca6;box-shadow:0 0 0 3px rgba(255,190,90,.55),0 0 16px rgba(255,190,90,.8);animation:tbAsk .45s ease-in-out infinite alternate}
@keyframes tbAsk{to{box-shadow:0 0 0 3px rgba(255,190,90,.2),0 0 4px rgba(255,190,90,.3)}}
body.reduced-motion #touch .tb.reload.ask{animation:none}
`;

export class ReloadHint {
  constructor(game, doc = document) {
    this.game = game; this.state = null; this.shown = false; this.text = '';
    injectCss('hud-reload-hint-css', CSS, doc);
    const at = doc.getElementById('reload');
    this.el = doc.createElement('div');
    this.el.id = 'reloadHint';
    if (at && at.parentNode) at.parentNode.insertBefore(this.el, at.nextSibling);
  }

  /** once a frame; helpers: the rule preset shows screen helpers (Standard) */
  update(helpers) {
    const g = this.game, ar = g.arsenal, st = ar.states[ar.current], d = st.def, inp = g.input;
    const flying = !!g.specials?.feedActive?.();
    this.state = reloadPrompt(this.state, {
      now: g.time, id: d.id, ammo: st.ammo, mag: d.mag, reserve: st.reserve, reloading: st.reloading,
      trigger: !!(inp && inp.btn && inp.btn[0]), melee: !!d.melee, unlimited: !!d.unlimited, helpers,
      live: g.state === 'live' && !!g.player?.alive && !flying && !ar.pending,
    });
    const show = this.state.show;
    if (show) {
      const text = t('tb.reload') + ' ' + reloadHudKey(g.keybinds || inp?.bindings);
      if (text !== this.text) { this.text = text; this.el.textContent = text; }
    }
    if (show === this.shown) return;
    this.shown = show;
    this.el.classList.toggle('on', show);
    const tb = inp && inp.tb && inp.tb.reload;
    if (tb) tb.classList.toggle('ask', show);
  }
}
