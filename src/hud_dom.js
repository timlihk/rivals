// Small DOM helpers shared by the team lobby and team HUD views. Text is always set with textContent:
// names and anything else that came from another player never go through innerHTML.
import { TEAM } from './config_team.js';

// team tunables with fallbacks, in case a key is missing from src/config_team.js
const TEAM_DEFAULTS = {
  maxPlayers: 8, maxTeam: 4, killOptions: [15, 25, 40], minOptions: [5, 8, 12], tagMax: 7, tagDist: 60, tagHz: 30,
  feedLines: 5, feedTime: 5, narrowMaps: [], narrowMaxTeam: 2, nameMax: 12, capOptions: [4, 6, 8],
};
export const T = Object.freeze({ ...TEAM_DEFAULTS, ...(TEAM || {}) });

export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = String(text);
  return e;
}

export function button(cls, text, id) {
  const b = el('button', cls, text);
  b.type = 'button';
  if (id) b.id = id;
  return b;
}

// write only when the text changed (keeps layout and selection stable)
export function setText(node, text) {
  const s = text == null ? '' : String(text);
  if (node.textContent !== s) node.textContent = s;
}

export function setAttr(node, name, value) {
  const s = String(value);
  if (node.getAttribute(name) !== s) node.setAttribute(name, s);
}

export function setDisabled(node, off) { if (node.disabled !== !!off) node.disabled = !!off; }
export function setHidden(node, hide) { node.classList.toggle('hidden', !!hide); }

// options: [{ value, label, disabled }]; rebuilt only when the list changed, never while the select is open
export function fillSelect(sel, options) {
  const key = JSON.stringify(options);
  if (sel.dataset.key === key) return;
  if (document.activeElement === sel && sel.dataset.key) return;
  sel.dataset.key = key;
  sel.replaceChildren(...options.map((o) => {
    const opt = el('option', null, o.label);
    opt.value = String(o.value);
    opt.disabled = !!o.disabled;
    return opt;
  }));
}

// set a select / input value unless the user is in it right now
export function setValue(node, v) {
  const s = v == null ? '' : String(v);
  if (document.activeElement === node) return;
  if (node.value !== s) node.value = s;
}

export function setChecked(node, on) {
  if (document.activeElement === node) return;
  if (node.checked !== !!on) node.checked = !!on;
}

// typing in a text box must not move the player or trigger game keys
export function stopKeys(input, onEnter) {
  input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && onEnter) onEnter(); });
  input.addEventListener('keyup', (e) => e.stopPropagation());
}

// inject a style block once per document
export function injectCss(id, css, doc = document) {
  if (doc.getElementById(id)) return;
  const st = doc.createElement('style');
  st.id = id;
  st.textContent = css;
  doc.head.appendChild(st);
}

// call a callback if it exists; a missing or throwing hook never breaks the view
export function call(fn, ...args) {
  if (typeof fn !== 'function') return undefined;
  try { return fn(...args); } catch (e) { console.error('team UI callback failed:', e); return undefined; }
}

// Status strings of the duel LAN panel carry a little markup ('<b>Code AB12</b> &middot; ...'). Rebuild it
// as DOM: <b>...</b> becomes a <b> element, a few named / numeric entities are decoded, anything else stays
// literal text. Same visible text as innerHTML, but nothing in the string can create other elements.
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', mdash: '—', ndash: '–', hellip: '…', times: '×' };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, k) => {
  if (k[0] !== '#') return Object.prototype.hasOwnProperty.call(ENT, k) ? ENT[k] : m;
  const n = k[1] === 'x' || k[1] === 'X' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
  return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
});
export function setSimpleMarkup(node, str) {
  const s = str == null ? '' : String(str);
  if (node.dataset.src === s) return;
  node.dataset.src = s;
  let bold = false;
  const parts = [];
  for (const piece of s.split(/(<\/?b>)/i)) {
    if (/^<b>$/i.test(piece)) { bold = true; continue; }
    if (/^<\/b>$/i.test(piece)) { bold = false; continue; }
    if (!piece) continue;
    const text = decode(piece);
    parts.push(bold ? el('b', null, text) : document.createTextNode(text));
  }
  node.replaceChildren(...parts);
}
