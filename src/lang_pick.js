// Which language a page opens in (pure, tested in test/i18n.test.mjs): a ?lang= link wins, then the choice
// saved in local storage (anything but a known language is ignored), then the browser's languages (the first
// en-* or zh-* one decides; zh-* gives Chinese), else English.
export const LANGS = Object.freeze(['en', 'zh']);
export const LANG_STORE_KEY = 'rivals.lang';

export const isLang = (l) => typeof l === 'string' && LANGS.includes(l);

// 'zh-Hant-HK' -> 'zh', 'EN_gb' -> 'en', anything else -> null
export function langOf(tag) {
  if (typeof tag !== 'string') return null;
  const l = tag.trim().slice(0, 2).toLowerCase();
  return isLang(l) && (tag.length === 2 || /^[a-z]{2}[-_]/i.test(tag.trim())) ? l : null;
}

export function initialLang({ search = '', stored = null, navLangs = [] } = {}) {
  let q = null;
  try { q = new URLSearchParams(search).get('lang'); } catch { q = null; }
  const fromLink = langOf(q);
  if (fromLink) return fromLink;
  if (isLang(stored)) return stored;
  for (const tag of Array.isArray(navLangs) ? navLangs : []) {
    const l = langOf(tag);
    if (l) return l;
  }
  return 'en';
}
