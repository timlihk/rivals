// The language switch. Each language is named in itself ("English", "简体中文"), so a player who
// cannot read the current one still finds their own. langPicker(): the two-button row at the top of the
// Settings block (start screen and pause card). langButton(): the small start-screen button that names the
// other language. A press switches at once (src/i18n.js setLang re-labels the page) and is remembered.
import { getLang, setLang, onLang, t } from './menu_text.js';
import { LANGS } from './lang_pick.js';

export const LANG_NAME = Object.freeze({ en: 'English', zh: '简体中文' });
const GLOBE = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9.5"/>'
  + '<path d="M2.5 12h19M12 2.5c3 3.2 3 15.8 0 19M12 2.5c-3 3.2-3 15.8 0 19"/></svg>';

function choose(l) { setLang(l, { save: true }); }

export function langPicker() {
  const row = document.createElement('div');
  row.className = 'lang-row';
  row.setAttribute('role', 'group');
  const label = document.createElement('span');
  row.appendChild(label);
  const btns = LANGS.map((l) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'opt lang-opt'; b.dataset.lang = l;
    b.lang = l === 'zh' ? 'zh-Hans' : 'en';
    b.setAttribute('translate', 'no');
    b.textContent = LANG_NAME[l];
    b.addEventListener('click', () => choose(l));
    row.appendChild(b);
    return b;
  });
  const sync = () => {
    label.textContent = t('language');
    row.setAttribute('aria-label', t('language'));
    for (const b of btns) b.setAttribute('aria-pressed', b.dataset.lang === getLang() ? 'true' : 'false');
  };
  onLang(sync);
  sync();
  return row;
}

// the start screen's button: globe + the other language's own name ("简体中文" on the English screen)
export function langButton(b) {
  const sync = () => {
    const other = getLang() === 'zh' ? 'en' : 'zh';
    b.innerHTML = GLOBE + '<span></span>';
    b.lastChild.textContent = LANG_NAME[other];
    b.lastChild.lang = other === 'zh' ? 'zh-Hans' : 'en';
    b.dataset.lang = other;
    b.setAttribute('translate', 'no');
    b.setAttribute('aria-label', t('language') + ': ' + LANG_NAME[other]);
  };
  b.addEventListener('click', () => choose(b.dataset.lang));
  onLang(sync);
  sync();
  return b;
}
