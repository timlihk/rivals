// The in-game credits sheet: a scrollable list of everything in CREDITS.md, opened from a button in the
// main menu. Text, authors, links and licences come from src/credits_data.js, which
// tools/credits-build.mjs generates from CREDITS.md, so the panel and the document cannot drift apart.
// Touch: tap the button to open, drag the list to scroll, the close button is at least 44 px; Esc also closes.
import { CREDITS, LICENCES } from './credits_data.js';
import { injectCreditsCss } from './credits_css.js';
import { tx, tAttr, hasText } from './menu_text.js';

const el = (doc, tag, cls, text) => {
  const node = doc.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = String(text);
  return node;
};

// a node labelled by a text key (follows a language switch)
const keyed = (doc, tag, cls, key) => tx(el(doc, tag, cls), key);
// a credit entry's own words: the attribution record as written in CREDITS.md, not translated
const record = (node) => { node.setAttribute('translate', 'no'); node.setAttribute('lang', 'en'); return node; };

const LINK = (doc, url, label) => {
  const a = el(doc, 'a', null, label || url.replace(/^https?:\/\//, ''));
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
};

const licenceUrl = (name) => (LICENCES.find((l) => l.name === name) || {}).url || '';

// One asset: name, then the document's own fields. Fields the document marks as unstated stay listed, so a
// gap in the credits is visible in game and not silently dropped.
function itemRow(doc, item) {
  const box = el(doc, 'div', 'cr-item');
  box.appendChild(record(el(doc, 'b', null, item.asset)));
  const dl = el(doc, 'dl');
  const field = (key, value) => {
    dl.appendChild(keyed(doc, 'dt', null, key));
    dl.appendChild(record(el(doc, 'dd', null, value)));
  };
  field('cr.files', item.files);
  field('cr.author', item.author);
  const licence = record(el(doc, 'dd'));
  const url = licenceUrl(item.licence);
  licence.appendChild(url ? LINK(doc, url, item.licence) : doc.createTextNode(item.licence));
  dl.appendChild(keyed(doc, 'dt', null, 'cr.licence'));
  dl.appendChild(licence);
  const source = record(el(doc, 'dd'));
  if (item.url) {
    source.appendChild(LINK(doc, item.url));
    // the rest of the source cell ("via Overpass API, snapshot ...") is the document's own note
    const rest = item.source.replace(item.url, '').replace(/^[\s;,()]+|[\s;,()]+$/g, '');
    if (rest) source.appendChild(doc.createTextNode(' ' + rest));
  } else {
    source.appendChild(doc.createTextNode(item.source));
  }
  dl.appendChild(keyed(doc, 'dt', null, 'cr.source'));
  dl.appendChild(source);
  field('cr.changed', item.changes);
  box.appendChild(dl);
  return box;
}

/** Builds the overlay. Returns { veil, open, close } and leaves it closed and unattached. */
export function buildCreditsPanel(doc, { onOpen } = {}) {
  const veil = el(doc, 'div', 'cr-veil');
  veil.setAttribute('role', 'dialog');
  veil.setAttribute('aria-modal', 'true');
  tAttr(veil, 'aria', 'cr.aria');
  const card = el(doc, 'div', 'cr-card');
  const head = el(doc, 'div', 'cr-head');
  head.appendChild(keyed(doc, 'h2', null, 'cr.title'));
  const closeBtn = keyed(doc, 'button', 'cr-close', 'cr.close');
  closeBtn.type = 'button';
  tAttr(closeBtn, 'aria', 'cr.closeAria');
  head.appendChild(closeBtn);
  const body = el(doc, 'div', 'cr-body');
  body.appendChild(keyed(doc, 'p', 'cr-intro', 'cr.intro'));
  for (const section of CREDITS) {
    const sec = 'cr.sec.' + section.title;
    body.appendChild(hasText(sec) ? keyed(doc, 'div', 'cr-sec', sec) : el(doc, 'div', 'cr-sec', section.title));
    for (const item of section.items) body.appendChild(itemRow(doc, item));
  }
  const foot = el(doc, 'p', 'cr-foot');
  foot.appendChild(keyed(doc, 'span', null, 'cr.licTexts'));
  LICENCES.forEach((l, i) => {
    if (i) foot.appendChild(doc.createTextNode(' · '));
    foot.appendChild(l.url ? LINK(doc, l.url, l.name) : doc.createTextNode(l.name));
  });
  body.appendChild(foot);
  card.appendChild(head);
  card.appendChild(body);
  veil.appendChild(card);

  const isOpen = () => veil.classList.contains('on');
  const close = () => veil.classList.remove('on');
  const open = () => {
    veil.classList.add('on');
    body.scrollTop = 0;
    if (closeBtn.focus) closeBtn.focus({ preventScroll: true });
    if (onOpen) onOpen();
  };
  closeBtn.addEventListener('click', close);
  // a tap on the dark area outside the sheet closes it; a drag inside the list never does
  veil.addEventListener('click', (e) => { if (e.target === veil) close(); });
  // drags inside the sheet stay out of the game's document-level touchmove guard (src/input.js)
  for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
    veil.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
  }
  doc.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) close(); });
  return { veil, open, close, body };
}

/** Adds the menu button and mounts the sheet. `host` is the menu column. */
export function mountCredits(host, opts = {}) {
  const doc = host.ownerDocument || document;
  injectCreditsCss(doc);
  const { veil, open, close, body } = buildCreditsPanel(doc, opts);
  const button = keyed(doc, 'button', 'ghost', 'cr.button');
  button.id = 'creditsBtn';
  button.type = 'button';
  tAttr(button, 'aria', 'cr.buttonAria');
  // opts.openWith(button): the start screen shows the list in its side panel instead of the overlay
  button.addEventListener('click', () => (opts.openWith ? opts.openWith(button) : open()));
  host.appendChild(button);
  (doc.body || host).appendChild(veil);
  return { button, veil, open, close, body };
}
