// The one text lookup of the game. Every table is { en: {key: text}, zh: {key: text} }; all
// tables share one key space. t(key, vars) answers in the current language, falls back to English for a key
// the language lacks, and to the key itself when nobody has it. {name} placeholders are filled from vars.
// The language changes live: setLang() re-labels every element marked with data-t (see tx / relabel) and
// calls the onLang listeners, which rebuild what they drew from text.
import { initialLang, LANGS, LANG_STORE_KEY, isLang } from './lang_pick.js';

const ALL = { en: {}, zh: {} };
const listeners = new Set();
const pending = []; // tables given as a function, built at the first lookup (they read game data)
let lang = null;

function merge(table) {
  for (const l of LANGS) {
    const src = table && table[l];
    if (!src) continue;
    for (const k of Object.keys(src)) if (!(k in ALL[l])) ALL[l][k] = src[k];
  }
}

// every table, with the pending ones built in
function tables() {
  while (pending.length) merge(pending.shift()());
  return ALL;
}

// add a table, or a function returning one (built on first use, so data modules may still be loading);
// a key registered twice keeps the first text (the parity test reports duplicates)
export function registerText(table) {
  if (typeof table === 'function') pending.push(table); else merge(table);
}

export const textTables = () => tables();

function pageLang() {
  if (typeof document === 'undefined' || typeof location === 'undefined') return 'en';
  let stored = null;
  try { stored = localStorage.getItem(LANG_STORE_KEY); } catch { /* storage denied */ }
  const nav = typeof navigator !== 'undefined' ? (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language]) : [];
  return initialLang({ search: location.search, stored, navLangs: nav });
}

export function getLang() {
  if (!lang) { lang = pageLang(); markDocument(); }
  return lang;
}

export function t(key, vars) {
  const l = getLang();
  const T = tables();
  let s = T[l][key] ?? T.en[key] ?? key;
  if (vars) for (const k of Object.keys(vars)) s = s.split('{' + k + '}').join(String(vars[k]));
  return s;
}

// true when the current language has its own text for key (data with English built in uses this)
export const hasText = (key) => Object.hasOwn(tables()[getLang()], key);

// a word in a named language ('' when that language has no text for it)
export const tIn = (l, key) => (tables()[l] && tables()[l][key]) || '';

function markDocument() {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const root = document.documentElement;
  root.lang = lang === 'zh' ? 'zh-Hans' : 'en';
  root.classList?.toggle('lang-zh', lang === 'zh');
}

// switch language; save: remember it for the next visit (a ?lang= link does not save)
export function setLang(l, { save = false } = {}) {
  const next = isLang(l) ? l : 'en';
  if (save) { try { localStorage.setItem(LANG_STORE_KEY, next); } catch { /* storage denied */ } }
  if (next === lang) return;
  lang = next;
  markDocument();
  if (typeof document !== 'undefined') relabel(document);
  for (const fn of [...listeners]) { try { fn(next); } catch (e) { reportListenerError(e); } }
}

// a listener that throws must not stop the others; the error still reaches the console's error stream
function reportListenerError(e) { setTimeout(() => { throw e; }); }

export function onLang(fn) { listeners.add(fn); return () => listeners.delete(fn); }

// set an element's text from a key and remember the key, so a language switch re-labels it
export function tx(el, key, vars) {
  if (!el) return el;
  el.textContent = t(key, vars);
  if (typeof el.setAttribute !== 'function') return el; // a bare node (test stubs): text only
  el.setAttribute('data-t', key);
  if (vars) el.setAttribute('data-tv', JSON.stringify(vars)); else if (el.removeAttribute) el.removeAttribute('data-tv');
  return el;
}

// the same for an attribute: aria-label, placeholder or title
const ATTRS = { aria: 'aria-label', ph: 'placeholder', title: 'title' };
export function tAttr(el, which, key) {
  if (!el || !ATTRS[which] || typeof el.setAttribute !== 'function') return el;
  el.setAttribute('data-t-' + which, key);
  el.setAttribute(ATTRS[which], t(key));
  return el;
}

// the attribute form for HTML templates: `<span ${dt('key')}>${t('key')}</span>`
export const dt = (key) => 'data-t="' + key + '"';

// the test tools read and switch the language through this
if (typeof window !== 'undefined') window.__i18n = { t, getLang, setLang: (l) => setLang(l) };

function varsOf(el) {
  const v = el.getAttribute('data-tv');
  if (!v) return undefined;
  try { return JSON.parse(v); } catch { return undefined; }
}

export function relabel(root) {
  if (!root || !root.querySelectorAll) return;
  if (root.nodeType === 9 && Object.hasOwn(tables().en, 'pageTitle')) root.title = t('pageTitle');
  for (const el of root.querySelectorAll('[data-t]')) el.textContent = t(el.getAttribute('data-t'), varsOf(el));
  for (const [which, attr] of Object.entries(ATTRS)) {
    for (const el of root.querySelectorAll('[data-t-' + which + ']')) el.setAttribute(attr, t(el.getAttribute('data-t-' + which)));
  }
}
