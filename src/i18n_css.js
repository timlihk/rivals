// Styles of the language switch and the Chinese adjustments (html.lang-zh, set by src/i18n.js). Chinese needs no
// wide tracking or capitals, and the HUD's smallest labels get a floor so CJK glyphs stay legible
// (I18N_CSS.minPx).
import { injectCss } from './hud_dom.js';
import { t, onLang } from './i18n.js';

export const I18N_CSS = Object.freeze({ minPx: 12 }); // smallest CJK label in the HUD (px)

// labels drawn under minPx in English; on a Chinese page they get the floor (found by tools/zh-scan.mjs)
const SMALL = ['.kc-stats small', '.kc-none', '#tmProtect b', '.tb.fire.coach::after', '.tf-line .w',
  // Capture the Flag HUD (src/hud_ctf_css.js) and the match-end screen (src/matchend_css.js)
  '.ctf-wave', '.ctf-carry small', '.ctf-mk', '.ctf-mk small', '.ctf-b', '.me-board th', '.me-tag', '.me-aw-proof', '.me-board tr.team-band td'];

const css = () => `
.lang-row{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.lang-row>span{font-size:14px;color:var(--mtx,#c3cfd8);margin-right:4px}
.lang-row .lang-opt{flex:0 0 auto;min-height:44px;padding:6px 16px;font-size:17px;font-family:inherit;color:var(--ink,#fff);background:#ffffff0d;border:1px solid #ffffff26;border-radius:8px}
.lang-row .lang-opt:hover{background:#ffffff1c}
.lang-row .lang-opt[aria-pressed=true]{border-color:var(--you);box-shadow:inset 0 0 0 2px var(--you);background:#62d6ff1f}
.util.lang-btn span{display:inline!important}
html.lang-zh body :not(.mh-word):not(.mh-word *):not(#loading h1):not(.me-board *){letter-spacing:0.02em!important;text-transform:none!important}
html.lang-zh ${SMALL.join(', html.lang-zh ')}{font-size:${I18N_CSS.minPx}px!important}
html.lang-zh .me-board th{letter-spacing:0;padding-left:4px;padding-right:4px}
html.lang-zh .me-board td,html.lang-zh .me-board td *{letter-spacing:normal}
html.lang-zh .me-board td:not(:first-child){padding-left:4px;padding-right:4px}
html.lang-zh .tt-side small{font-size:${I18N_CSS.minPx}px;height:${I18N_CSS.minPx + 2}px;line-height:${I18N_CSS.minPx + 2}px}
`;

// words drawn by CSS (::after content): rewritten from the tables on every language switch
const WORDS = [['.tb.fire.coach', 'tb.fireCoach'], ['#tmBoard td[data-touch-preset="S"]', 'ts.standard'],
  ['#tmBoard td[data-touch-preset="A"]', 'ts.assisted'], ['#tmBoard td[data-touch-preset="P"]', 'ts.pro'],
  // the top bar's one-letter control badge: one character per language
  ['#top b[data-touch-preset="S"]', 'ts.badgeS'], ['#top b[data-touch-preset="A"]', 'ts.badgeA'], ['#top b[data-touch-preset="P"]', 'ts.badgeP']];
const quoted = (s) => '"' + String(s).replace(/[\\"]/g, '\\$&').replace(/\n/g, ' ') + '"';
export const wordsCss = () => WORDS.map(([sel, key]) => `${sel}::after{content:${quoted(t(key))}}`).join('\n');

export function injectI18nCss(doc = document) {
  injectCss('i18nCss', css(), doc);
  injectCss('i18nWords', '', doc);
  const write = () => { const st = doc.getElementById('i18nWords'); if (st) st.textContent = wordsCss(); };
  write();
  onLang(write);
}
