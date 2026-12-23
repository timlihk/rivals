// Draws the context action slot (src/context_slot.js): on touch the button above JUMP (input.tb.context, placed
// by src/touch_layout.js), on a keyboard a hint plate "[L] Skip" above the bottom of the HUD. Both show the same
// claim; a hold-to-confirm action fills a ring (touch) or a bar (keyboard) while it is held. Nothing is drawn
// while no feature claims the slot, so the desktop HUD is unchanged until then.
import { t } from './menu_text.js';
import { keyLabel } from './context_slot.js';
import { KEYBIND_ACTIONS } from './config_keybind.js';
import { shortKey } from './keybind_text.js';
import { CONTEXT } from './config_context.js';
import { TOUCH_TARGETS_CSS } from './touch_targets_css.js';

// 24x24 stroke icons, constants only (a claim names one; it never passes markup)
const ICONS = {
  skip: '<path d="M5 6l7 6-7 6zM12 6l7 6-7 6z"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  car: '<path d="M4 15l1.8-5h12.4L20 15v4H4zM7 19v1.5M17 19v1.5M7.5 15.2h.01M16.5 15.2h.01"/>',
  grenade: '<path d="M12 9a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11zM10.5 9V6h3v3M13.5 6l3-2"/>',
  flag: '<path d="M6 21V4M6 4h11l-2.5 4L17 12H6"/>',
};
const icon = (name) => (ICONS[name]
  ? '<svg class="ctxIcon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + ICONS[name] + '</svg>' : '');

const CSS = `
@property --ctxp { syntax: '<percentage>'; inherits: true; initial-value: 0%; }
@keyframes ctxFill { from { --ctxp: 0%; } to { --ctxp: 100%; } }
@keyframes ctxIn { from { transform: scale(.6); opacity: 0; } to { transform: none; opacity: 1; } }
.tb.context { flex-direction: column; gap: 1px; border-color: #ffd36a; color: #fff6dc; background: rgba(46,32,6,.62);
  white-space: normal; text-align: center; line-height: 1.05; text-transform: uppercase; animation: ctxIn .18s ease-out; }
.tb.context.hold { background: radial-gradient(closest-side, rgba(46,32,6,.78) 84%, transparent 86%),
  conic-gradient(#ffd36a var(--ctxp), rgba(255,211,106,.22) 0); }
.tb.context.arming { animation: ctxFill var(--ctx-hold, 700ms) linear forwards; }
.tb.context.on, .tb.context.fired { background-color: rgba(255,211,106,.42); }
.tb.context > span { font-size: 12px; max-width: 88%; overflow-wrap: anywhere; } /* one size for every label and language */
.tb.context > * { pointer-events: none; } /* the touch handler reads data-act from the element hit */
.tb.context .ctxIcon { width: 42%; height: 42%; fill: none; stroke: currentColor; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; flex: none; }
#ctxHint { position: absolute; left: 50%; bottom: 24%; transform: translateX(-50%); display: flex; align-items: center; gap: 10px;
  padding: 7px 14px 7px 8px; background: rgba(10,14,18,.72); border: 1px solid rgba(255,211,106,.7); border-radius: 6px;
  color: #fff6dc; font-size: 15px; letter-spacing: .08em; text-transform: uppercase; pointer-events: none; white-space: nowrap; }
#ctxHint[hidden], body.touch #ctxHint { display: none; }
#ctxHint kbd { min-width: 26px; padding: 3px 7px; border: 1px solid #ffd36a; border-radius: 4px; font: 700 15px/1 inherit; text-align: center; color: #ffd36a; }
#ctxHint .ctxIcon { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linejoin: round; }
#ctxHint small { font-size: 12px; opacity: .75; }
#ctxHint i { position: absolute; left: 0; bottom: 0; height: 3px; width: var(--ctxp); background: #ffd36a; }
#ctxHint.arming i { animation: ctxFill var(--ctx-hold, 700ms) linear forwards; }
#ctxHint.fired { background: rgba(80,60,10,.85); }
body.touch.specFlying #touch .tb:is(${CONTEXT.flyDisabled.map((a) => '.' + a).join(',')}) { visibility: visible; opacity: .38;
  border-style: dashed; background: rgba(10,14,18,.25); }
`;

function mountHint(doc) {
  const hint = doc.createElement('div');
  hint.id = 'ctxHint';
  hint.hidden = true;
  (doc.getElementById('hud') || doc.body).appendChild(hint);
  return hint;
}

function renderButton(b, a) {
  b.classList.toggle('hidden', !a);
  b.classList.toggle('hold', !!(a && a.holdMs));
  b.classList.remove('arming', 'fired');
  if (!a) { b.textContent = t('ctxSlot'); return; }
  b.style.setProperty('--ctx-hold', a.holdMs + 'ms');
  b.innerHTML = icon(a.icon);
  const label = b.ownerDocument.createElement('span');
  label.textContent = t(a.label);
  b.appendChild(label);
  b.setAttribute('aria-label', t(a.label));
}

// The key the player presses for a claim's default token: the bound key of the action with that default.
export function boundKeyLabel(bindings, token) {
  const act = KEYBIND_ACTIONS.find((x) => x.def === token);
  return act ? shortKey((bindings && bindings[act.id]) || act.def) : keyLabel(token);
}

function renderHint(hint, a, bindings) {
  hint.hidden = !a;
  hint.classList.remove('arming', 'fired');
  if (!a) return;
  hint.style.setProperty('--ctx-hold', a.holdMs + 'ms');
  hint.innerHTML = '<kbd></kbd>' + icon(a.icon) + '<span></span>' + (a.holdMs ? '<small></small><i></i>' : '');
  hint.querySelector('kbd').textContent = boundKeyLabel(bindings, a.key);
  hint.querySelector('span').textContent = t(a.label);
  if (a.holdMs) hint.querySelector('small').textContent = t('ctxHold');
}

/** Hook the slot of an Input to the page: the touch button (when the touch layer exists) and the keyboard hint. */
export function mountContextUi(input, doc = document) {
  const style = doc.createElement('style');
  style.textContent = CSS + TOUCH_TARGETS_CSS;
  doc.head.appendChild(style);
  const hint = mountHint(doc);
  const slot = input.context;
  let shownSig = null;
  const sync = (reason) => {
    const a = slot.active(), b = input.tb && input.tb.context;
    const sig = a ? [a.id, a.label, a.icon, a.holdMs, boundKeyLabel(input.bindings, a.key)].join('|') : '';
    if (reason === 'change' || sig !== shownSig) {
      shownSig = sig;
      renderHint(hint, a, input.bindings);
      if (b) { renderButton(b, a); input.layoutTouch(); }
    }
    const arming = slot.pressing && !!(a && a.holdMs);
    for (const el of b ? [hint, b] : [hint]) {
      el.classList.toggle('arming', arming);
      el.classList.toggle('fired', reason === 'fired' || (reason !== 'change' && slot.firedRecently));
    }
    if (b) b.classList.toggle('on', slot.pressing);
    if (reason === 'fired') setTimeout(() => sync('timer'), CONTEXT.firedMs + 20);
  };
  slot.subscribe(sync);
  sync('change');
  return { sync };
}
