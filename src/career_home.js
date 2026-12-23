// The career on the start screen: a small button with the rank and the stars that opens the sticker
// book in the start screen's side panel. mountCareer(game, { sheetOpts, ui }) -> the CareerTracker (or null when off).
import { CAREER } from './config_career.js';
import { CareerTracker } from './career_track.js';
import { rankBadge, renderBook } from './career_view.js';
import { injectCareerCss } from './career_css.js';
import { createSheet } from './menu_sheet.js';
import { t, onLang } from './menu_text.js';

export function mountCareer(game, { sheetOpts, ui } = {}) {
  if (!CAREER.on) return null;
  const tracker = new CareerTracker(game);
  const nav = typeof document !== 'undefined' && document.getElementById('menuUtil');
  if (!nav) return tracker;
  injectCareerCss(document);
  const sheet = createSheet('sheetCareer', 'career.title', { ...sheetOpts, onOpen: () => renderBook(sheet.body, tracker.career) });
  const btn = Object.assign(document.createElement('button'), { type: 'button', className: 'util', id: 'careerBtn' });
  const paint = () => {
    const rank = tracker.rank(), name = t('career.rank.' + rank.id), num = document.createElement('b'), label = document.createElement('span');
    num.textContent = String(tracker.career.stars); label.textContent = name;
    btn.replaceChildren(rankBadge(rank.index), num, label);
    btn.setAttribute('aria-label', t('career.open', { rank: name, n: tracker.career.stars }));
    if (sheet.isOpen) renderBook(sheet.body, tracker.career);
  };
  btn.addEventListener('click', () => { if (ui) ui(); sheet.toggle(btn); });
  nav.prepend(btn);
  tracker.onChange(paint);
  onLang(paint);
  paint();
  return tracker;
}
