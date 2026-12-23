// The career drawn: the block on the match-end screen and the sticker book of the start screen.
// DOM only; every word goes in with textContent.
import { CAREER } from './config_career.js';
import { rankOf, STICKERS } from './career_rules.js';
import { injectCareerCss } from './career_css.js';
import { el } from './hud_dom.js';
import { t } from './menu_text.js';

const STICKER_HUES = ['#ffd34d', '#7dff9a', '#62d6ff', '#ff8fd0', '#b08cff', '#ff9d5c'];
const TILT = [-1.2, 0.8, -0.5, 1.1, 0.4, -0.9];
const rankName = (id) => t('career.rank.' + id);
const NEW_SHOWN = 3; // new stickers named on the end screen

export function rankBadge(index) {
  const b = el('span', 'cr-badge cr-r' + index);
  b.append(el('i', null, String(index + 1)));
  b.setAttribute('aria-hidden', 'true');
  return b;
}

const chip = (cls, text, n) => { const c = el('span', 'cr-chip' + (cls ? ' ' + cls : ''), text); if (n) c.append(el('b', null, '+' + n)); return c; };

// m: what CareerTracker.finish returned
export function buildCareerBlock(m, doc = document) {
  if (!m || !m.career) return null;
  injectCareerCss(doc);
  const { rank, before, gained, career } = m;
  const box = el('div', 'me-career' + (m.rankUp ? ' up' : ''));
  const row = el('div', 'cr-row'), main = el('div', 'cr-main'), name = el('div', 'cr-name');
  name.append(el('span', null, rankName(rank.id)));
  if (m.rankUp) name.append(el('span', 'cr-up', t('career.rankUp')));
  name.append(el('small', null, rank.last ? t('career.top') : t('career.next', { n: rank.next - career.stars, rank: rankName(rank.nextId) })));
  const bar = el('div', 'cr-bar'), fill = el('i');
  // the bar starts where the match began (or empty after a rank up) and runs to where it ended
  fill.style.width = Math.round((m.rankUp ? 0 : before.frac) * 100) + '%';
  bar.append(fill);
  const grow = () => { fill.style.width = Math.round(rank.frac * 100) + '%'; };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(grow)); else grow();
  main.append(name, bar);
  const gain = el('div', 'cr-gain', '+' + gained.total);
  gain.setAttribute('aria-label', t('career.block') + ' +' + gained.total);
  row.append(rankBadge(rank.index), main, gain);
  const chips = el('div', 'cr-chips');
  for (const p of gained.parts) chips.append(chip(p.id === 'goal' ? 'goal' : '', p.id === 'goal' ? t('career.goalDone') + ' · ' + m.goal.text.text : t('career.p.' + p.id), p.n));
  if (m.goal && !m.goal.done) chips.append(chip('miss', t('career.goalMiss') + ' · ' + m.goal.text.text));
  // a first match can bring many at once: the first few by name, the rest as a count (the book has them all)
  for (const id of m.stickers.slice(0, NEW_SHOWN)) chips.append(chip('new', t('career.newSticker') + ' · ' + t('career.s.' + id)));
  if (m.stickers.length > NEW_SHOWN) chips.append(chip('new', t('career.moreStickers', { n: m.stickers.length - NEW_SHOWN })));
  box.append(row, chips);
  return box;
}

// the sticker book: the rank ladder and every sticker (the ones still to earn say how)
export function renderBook(root, career) {
  injectCareerCss(root.ownerDocument);
  const rank = rankOf(career.stars), have = STICKERS.filter((s) => career.stickers[s.id]).length;
  const top = el('div', 'cb-top'), main = el('div', 'cr-main'), name = el('div', 'cr-name');
  name.append(el('span', null, rankName(rank.id)), el('small', null, t('career.stars', { n: career.stars })));
  const bar = el('div', 'cr-bar'), fill = el('i');
  fill.style.width = Math.round(rank.frac * 100) + '%';
  bar.append(fill);
  main.append(name, bar, el('small', null, rank.last ? t('career.top') : t('career.next', { n: rank.next - career.stars, rank: rankName(rank.nextId) })));
  top.append(rankBadge(rank.index), main);
  const ranks = el('div', 'cb-ranks');
  CAREER.ranks.forEach((r, i) => {
    const it = el('div', 'cb-rank' + (i <= rank.index ? ' have' : '') + (i === rank.index ? ' now' : ''));
    it.append(rankBadge(i), el('span', null, rankName(r.id)), el('small', null, '\u2605 ' + r.at));
    ranks.append(it);
  });
  const grid = el('div', 'cb-grid');
  grid.id = 'careerStickers';
  STICKERS.forEach((s, i) => {
    const got = !!career.stickers[s.id], it = el('div', 'cb-st' + (got ? ' have' : ''));
    it.dataset.id = s.id;
    it.style.setProperty('--sc', STICKER_HUES[i % STICKER_HUES.length]);
    it.style.setProperty('--tilt', TILT[i % TILT.length] + 'deg');
    it.append(el('b', null, t('career.s.' + s.id)), el('span', null, got ? t('career.book.have') : t('career.h.' + s.id)));
    it.setAttribute('aria-label', t('career.s.' + s.id) + ': ' + t(got ? 'career.book.have' : 'career.book.todo') + '. ' + t('career.h.' + s.id));
    grid.append(it);
  });
  root.replaceChildren(top, el('div', 'cb-sec', t('career.book.ranks')), ranks, el('div', 'cb-sec', t('career.book.stickers', { have, all: STICKERS.length })), grid,
    el('div', 'cb-foot', t('career.book.matches', { n: career.matches }) + ' · ' + t('career.book.keep')));
}
