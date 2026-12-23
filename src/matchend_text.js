// The match-end screen's words through the game's one text lookup (src/i18n.js). The table is
// src/text_matchend.js (keys 'me.<key>'); mt(key) adds the prefix. The language is the page's (getLang), unless
// a caller names one or a test forces one (setMatchendLang).
import { t, tIn, getLang } from './menu_text.js';
import { isLang } from './lang_pick.js';
import { MATCHEND_I18N } from './text_matchend.js';

const PREFIX = 'me.';
const strip = (table) => Object.freeze(Object.fromEntries(Object.entries(table).map(([k, v]) => [k.slice(PREFIX.length), v])));

// the same table without the prefix, per language (tests read it)
export const MATCHEND_TEXT = Object.freeze({ en: strip(MATCHEND_I18N.en), zh: strip(MATCHEND_I18N.zh) });

let forcedLang = null;

export function setMatchendLang(l) {
  forcedLang = isLang(l) ? l : null;
}

export function detectMatchendLang() {
  return forcedLang || getLang();
}

const fill = (s, vars) => {
  let out = s;
  if (vars) for (const k of Object.keys(vars)) out = out.split('{' + k + '}').join(String(vars[k]));
  return out;
};

export function mt(key, vars, lang) {
  const k = PREFIX + key, l = isLang(lang) ? lang : forcedLang;
  if (!l) return t(k, vars);
  return fill(tIn(l, k) || tIn('en', k) || key, vars);
}
