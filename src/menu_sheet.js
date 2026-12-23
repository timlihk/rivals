// The start screen's side panel. createSheet(id, titleKey) builds <section class="mp" role="region"> with a
// header (title, Close) and returns { el, body, open, close, toggle }. It sits in the start screen's grid
// (.menu-frame): to the right of the tiles on wide screens, under them on narrow ones. One panel is open at a
// time; the screen around it stays usable (not a modal). The tile that opened it is marked (.open,
// aria-expanded); the same tile again, Close or Escape closes it and focus goes back to that tile.
import { tx } from './menu_text.js';

let current = null;
let onKey = null;

function closeCurrent() { if (current) current.close(); }

function wireKeys() {
  if (onKey) return;
  onKey = (e) => {
    if (e.key !== 'Escape' || !current) return;
    if (document.querySelector('.cr-veil.on, #help:not(.hidden), dialog[open]')) return; // an overlay above owns Escape
    e.preventDefault(); e.stopPropagation();
    closeCurrent();
  };
  document.addEventListener('keydown', onKey, true);
}

export function createSheet(id, titleKey, { host, behind, onOpen, onClose } = {}) {
  wireKeys();
  const frame = host || behind || document.getElementById('menu');
  const el = document.createElement('section');
  el.className = 'mp hidden'; el.id = id;
  el.setAttribute('role', 'region');
  const head = document.createElement('div');
  head.className = 'sh-head';
  const title = document.createElement('h2');
  title.id = id + 'Title'; tx(title, titleKey); title.tabIndex = -1;
  el.setAttribute('aria-labelledby', title.id);
  const x = document.createElement('button');
  x.type = 'button'; x.className = 'sh-x'; tx(x, 'closeX');
  head.append(title, x);
  const body = document.createElement('div');
  body.className = 'sh-body';
  el.append(head, body);
  frame.appendChild(el);
  // drags inside a panel stay out of the game's document-level touchmove guard (src/input.js)
  el.addEventListener('touchmove', (e) => e.stopPropagation(), { passive: true });

  let opener = null;
  const mark = (on) => {
    if (!opener || !opener.classList) return;
    opener.classList.toggle('open', on);
    if (opener.classList.contains('tile') || opener.classList.contains('util')) opener.setAttribute('aria-expanded', on ? 'true' : 'false');
  };
  const api = {
    el, body, title,
    get isOpen() { return current === api; },
    get opener() { return opener; },
    open(from) {
      if (current && current !== api) current.close(true);
      if (current === api) mark(false);
      opener = from || document.activeElement;
      current = api;
      if (opener && opener.setAttribute) opener.setAttribute('aria-controls', id);
      mark(true);
      el.classList.remove('hidden');
      frame.classList.add('has-panel'); frame.dataset.panel = id;
      if (onOpen) onOpen();
      const first = body.querySelector('[aria-pressed="true"]:not([disabled]), [aria-selected="true"]') || title;
      first.focus({ preventScroll: true });
    },
    close(quiet) {
      if (current !== api) return;
      current = null;
      el.classList.add('hidden');
      mark(false);
      if (!quiet) { frame.classList.remove('has-panel'); delete frame.dataset.panel; }
      if (onClose) onClose();
      if (!quiet && opener && opener.isConnected && opener.focus) opener.focus({ preventScroll: true });
    },
    // the opening tile tapped again closes its panel
    toggle(from) { if (current === api && opener === from) api.close(); else api.open(from); },
  };
  x.addEventListener('click', () => api.close());
  return api;
}

export function closeAllSheets() { closeCurrent(); }

// a choice button: big title, optional one-line description, aria-pressed for the chosen one
export function choice(dataKey, value, title, desc) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'opt'; b.dataset[dataKey] = value;
  const strong = document.createElement('b');
  strong.textContent = title;
  b.appendChild(strong);
  if (desc) { const s = document.createElement('small'); s.textContent = desc; b.appendChild(s); }
  b.setAttribute('aria-pressed', 'false');
  return b;
}

export function markChosen(root, dataKey, value) {
  for (const b of root.querySelectorAll('[data-' + dataKey + ']')) {
    const on = b.dataset[dataKey.replace(/-(\w)/g, (m, c) => c.toUpperCase())] === value;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
}

export function section(titleText, id) {
  const h = document.createElement('h3');
  h.className = 'sec'; h.textContent = titleText;
  if (id) h.id = id;
  return h;
}

// the same from text keys, so a language switch re-labels them (src/i18n.js tx)
export function sectionKey(key, id) { return tx(section('', id), key); }
export function choiceKey(dataKey, value, titleKey, descKey) {
  const b = choice(dataKey, value, ' ', descKey ? ' ' : '');
  tx(b.querySelector('b'), titleKey);
  if (descKey) tx(b.querySelector('small'), descKey);
  return b;
}
