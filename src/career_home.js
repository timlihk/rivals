// The career on the start screen: a small button with the rank and the stars that opens the sticker
// book in the start screen's side panel. mountCareer(game, { sheetOpts, ui }) -> the CareerTracker (or null when off).
// Under the start screen's summary line it names the goal the next match will have (CAREER.nextOnHome), and the book
// gets the practice yard's drills under the stickers.
import { CAREER } from './config_career.js';
import { CareerTracker } from './career_track.js';
import { rankBadge, renderBook } from './career_view.js';
import { injectCareerCss } from './career_css.js';
import { createSheet } from './menu_sheet.js';
import { t, onLang } from './menu_text.js';
import { nextGoal } from './career_goals.js';
import { goalText } from './career_text.js';
import { DRILL_IDS, drillProgress } from './practice_yard.js';
import { el, injectCss } from './hud_dom.js';

const CSS = `
#careerNext { display: block; margin-top: 4px; font-size: 15px; color: #ffe27a; }
#careerNext b { margin-right: 8px; font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: #ffd34d; }
#careerNext b::before { content: '\\2605'; margin-right: 5px; }
`;

// the goal of the next match, by the mode the start screen has chosen (the open lobby's mode in a team battle)
function nextLine(game, tracker) {
  const goal = nextGoal(tracker.career, game.settings?.mode, game.lobby?.mode), text = goalText(goal, { have: 0, need: goal.need });
  const line = el('span'), head = el('b', null, t('career.nextGoal'));
  line.id = 'careerNext';
  line.append(head, document.createTextNode(text.text));
  return line;
}

// The summary line (#menuSub) is rewritten as plain text whenever a choice changes (src/menu_home.js): the goal
// line is put back under it each time, so it always fits the mode just chosen.
function keepNextLine(game, tracker) {
  const sub = document.getElementById('menuSub');
  if (!sub || typeof MutationObserver === 'undefined') return () => {};
  let busy = false;
  const put = () => {
    if (busy) return;
    busy = true;
    sub.querySelector('#careerNext')?.remove();
    if (sub.textContent) sub.append(nextLine(game, tracker));
    busy = false;
  };
  const watch = new MutationObserver(() => { if (!sub.querySelector('#careerNext')) put(); });
  watch.observe(sub, { childList: true });
  put();
  return () => { watch.disconnect(); put(); watch.observe(sub, { childList: true }); };
}

// the practice yard's drills in the book: the ones done and the ones to try
function renderDrills(root, career) {
  const have = DRILL_IDS.filter((id) => career.drills[id]).length, grid = el('div', 'cb-grid');
  grid.id = 'careerDrills';
  for (const id of DRILL_IDS) {
    const got = !!career.drills[id], it = el('div', 'cb-st' + (got ? ' have' : ''));
    it.dataset.id = id;
    it.style.setProperty('--sc', '#7dff9a');
    it.append(el('b', null, t('yard.d.' + id, { need: drillProgress(id).need })), el('span', null, t(got ? 'career.book.have' : 'career.book.drillTodo')));
    grid.append(it);
  }
  const foot = root.querySelector('.cb-foot'), sec = el('div', 'cb-sec', t('career.book.practice', { have, all: DRILL_IDS.length }));
  if (foot) foot.before(sec, grid); else root.append(sec, grid);
}

export function mountCareer(game, { sheetOpts, ui } = {}) {
  if (!CAREER.on) return null;
  const tracker = new CareerTracker(game);
  const nav = typeof document !== 'undefined' && document.getElementById('menuUtil');
  if (!nav) return tracker;
  injectCareerCss(document);
  injectCss('careerHomeCss', CSS);
  const book = () => { renderBook(sheet.body, tracker.career); renderDrills(sheet.body, tracker.career); };
  const sheet = createSheet('sheetCareer', 'career.title', { ...sheetOpts, onOpen: book });
  const next = CAREER.nextOnHome ? keepNextLine(game, tracker) : () => {};
  const btn = Object.assign(document.createElement('button'), { type: 'button', className: 'util', id: 'careerBtn' });
  const paint = () => {
    const rank = tracker.rank(), name = t('career.rank.' + rank.id), num = document.createElement('b'), label = document.createElement('span');
    num.textContent = String(tracker.career.stars); label.textContent = name;
    btn.replaceChildren(rankBadge(rank.index), num, label);
    btn.setAttribute('aria-label', t('career.open', { rank: name, n: tracker.career.stars }));
    if (sheet.isOpen) book();
    next();
  };
  btn.addEventListener('click', () => { if (ui) ui(); sheet.toggle(btn); });
  nav.prepend(btn);
  tracker.onChange(paint);
  onLang(paint);
  paint();
  return tracker;
}
