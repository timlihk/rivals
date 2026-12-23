// A loading veil over everything (#tmVeil): "Getting the soldiers ready… 40%" while the soldier pool is built
// before a team match starts (src/lobby_team.js). veil(text, frac) shows / updates it, veil(null) hides it.
import { el, setText, setHidden } from './hud_dom.js';

const STYLE = 'position:fixed;inset:0;z-index:60;display:flex;flex-direction:column;align-items:center;justify-content:center;'
  + 'gap:14px;background:rgba(6,9,14,0.82);color:#e8eef6;font:600 15px/1.4 system-ui,sans-serif;letter-spacing:0.18em;text-transform:uppercase';
const BAR = 'width:min(320px,70vw);height:4px;background:rgba(255,255,255,0.15);border-radius:2px;overflow:hidden';

let root = null, label = null, fill = null;

function mount() {
  root = el('div', 'hidden');
  root.id = 'tmVeil';
  root.style.cssText = STYLE;
  label = el('div');
  const bar = el('div');
  bar.style.cssText = BAR;
  fill = el('i');
  fill.style.cssText = 'display:block;height:100%;width:0;background:#7fb2ff;transition:width .15s';
  bar.appendChild(fill);
  root.append(label, bar);
  document.body.appendChild(root);
}

export function veil(text, frac) {
  if (typeof document === 'undefined') return;
  const g = globalThis.__game;
  if (g?.hud && $('loading')) {
    if (text == null) {
      if (!g.deploying) g.hud.loadingDone();
    } else {
      $('loading').classList.remove('hidden');
      if (Number.isFinite(frac)) g.hud.loading(frac, text);
      else g.hud.loading(g.hud._loadFloor || 0, text);
    }
    if (root) setHidden(root, true);
    return;
  }
  if (!root) { if (text == null) return; mount(); }
  setHidden(root, text == null);
  if (text == null) return;
  const pct = Number.isFinite(frac) ? Math.round(Math.min(1, Math.max(0, frac)) * 100) : 0;
  setText(label, text + (pct ? '  ' + pct + '%' : ''));
  fill.style.width = pct + '%';
}

function $(id) { return document.getElementById(id); }
