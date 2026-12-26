// DOM renderer for the unified match-end summary (Duel, TDM, Hold, Capture the Flag).
// Names and all dynamic strings are written via textContent ONLY (never innerHTML).
// Only static SVG icons use innerHTML.
import { el } from './hud_dom.js';
import { injectMatchendCss } from './matchend_css.js';
import { mt } from './matchend_text.js';
import { formatAcc, formatDist, formatDuration, formatInt, sortBoardRows } from './matchend_stats.js';
import { buildCareerBlock } from './career_view.js';

// a player's or bot's name: the same in every language (src/hud_scoreboard.js does the same)
function nameEl(cls, name) {
  const n = el('span', cls, name);
  n.setAttribute('translate', 'no');
  return n;
}

const svg = (body) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';

const AWARD_ICON = Object.freeze({
  sharpShooter: svg('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
  mostHelpful: svg('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M16 11h6"/>'),
  pointKeeper: svg('<path d="M4 21V4l12 3-12 5"/><path d="M12 14l4 2 4-2v4a4 4 0 0 1-8 0z"/>'),
  longestShot: svg('<path d="M3 12h18"/><path d="M15 6l6 6-6 6"/>'),
  survivor: svg('<path d="M12 3l7 3v6c0 4.5-3 6.8-7 8-4-1.2-7-3.5-7-8V6z"/>'),
  hotStreak: svg('<path d="M13 2L4 14h7l-1 8 10-14h-7z"/>'),
  heavyHitter: svg('<path d="M12 2l2.4 6.6L21 9l-5 4.4 1.6 6.6L12 16.4 6.4 20 8 13.4 3 9l6.6-.4z"/>'),
  headhunter: svg('<circle cx="12" cy="10" r="6"/><path d="M9 10h6M12 7v6M7 20h10"/>'),
  teamSpirit: svg('<path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 4.6-7 9-7 9z"/>'),
  onTarget: svg('<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/>'),
  steadyHand: svg('<path d="M12 3l7 3v6c0 4.5-3 6.8-7 8-4-1.2-7-3.5-7-8V6z"/><path d="M9 12l2 2 4-4"/>'),
  boldFighter: svg('<path d="M13 2L4 14h7l-1 8 10-14h-7z"/>'),
  neverGaveUp: svg('<path d="M12 3l2.2 5.6H20l-4.6 3.6 1.8 5.8L12 15.8 6.8 18l1.8-5.8L4 8.6h5.8z"/>'),
});

const PB_ICON = Object.freeze({
  new_pb: svg('<path d="M12 2l2.6 6.2L21 9l-4.8 4.2 1.4 6.4L12 16.2 6.4 19.6l1.4-6.4L3 9l6.4-.8z"/>'),
  tied_pb: svg('<path d="M9 12l2 2 4-4"/><circle cx="12" cy="12" r="9"/>'),
  first: svg('<path d="M5 12h14"/><path d="M12 5l7 7-7 7"/>'),
  progress: svg('<path d="M4 17l5-5 4 4 7-8"/><path d="M15 8h5v5"/>'),
});

function buildHeader(model) {
  const { headline, modeLabel, sub, scoreLeft, scoreRight, leftLabel, rightLabel } = model;
  const head = el('div', 'me-head');
  const left = el('div', 'me-head-left');
  const top = el('div', 'me-head-top');
  const h = el('h2', 'me-title ' + (headline.cls || 'draw'), headline.title);
  const badge = el('span', 'me-mode', modeLabel);
  top.append(h, badge);
  left.append(top);
  if (sub) left.append(el('div', 'me-sub', sub));

  const sc = el('div', 'me-score');
  if (leftLabel) sc.append(el('small', null, leftLabel));
  sc.append(el('b', 's0', String(scoreLeft)), el('span', 'sep', model.mode === 'coop' ? '\u00b7' : '\u2013'), el('b', model.mode === 'coop' ? 's1 pts' : 's1', String(scoreRight)));
  if (rightLabel) sc.append(el('small', null, rightLabel));

  head.append(left, sc);
  return head;
}

function buildPbBanner(pb) {
  if (!pb || !pb.text) return null;
  const box = el('div', 'me-pb ' + (pb.kind || 'progress'));
  const ic = el('span', 'me-pb-ic');
  ic.innerHTML = PB_ICON[pb.kind] || PB_ICON.progress;
  box.append(ic, el('span', 'me-pb-badge', pb.badge || ''), el('span', 'me-pb-txt', pb.text));
  return box;
}

function showYouTag(name, lang) {
  const lbl = mt('you', null, lang);
  return String(name || '').trim().toLowerCase() !== lbl.toLowerCase();
}

function buildAwards(awards, lang) {
  if (!Array.isArray(awards) || !awards.length) return null;
  const frag = document.createDocumentFragment();
  frag.append(el('div', 'me-sec', mt('awardsHeading', null, lang)));
  const grid = el('div', 'me-awards' + (awards.length === 2 || awards.length === 4 ? ' cols-2' : ''));
  for (let i = 0; i < awards.length; i++) {
    const aw = awards[i];
    const card = el('div', 'me-aw' + (aw.me ? ' me' : '') + (aw.encouraging ? ' enc' : ''));
    const ic = el('div', 'me-aw-ic');
    ic.innerHTML = AWARD_ICON[aw.id] || AWARD_ICON.neverGaveUp;
    const body = el('div', 'me-aw-body');
    const title = el('div', 'me-aw-title', aw.title);
    const who = el('div', 'me-aw-who' + (aw.team === 0 ? ' t0' : aw.team === 1 ? ' t1' : ''));
    who.append(nameEl('nm', aw.playerName));
    if (aw.me && showYouTag(aw.playerName, lang)) who.append(el('span', 'me-tag you', mt('you', null, lang)));
    else if (aw.bot) who.append(el('span', 'me-tag', mt('botTag', null, lang)));
    const proof = el('div', 'me-aw-proof', aw.proof);
    body.append(title, who, proof);
    card.append(ic, body);
    grid.append(card);
  }
  frag.append(grid);
  return frag;
}

function boardColumns(mode, lang) {
  const cols = [
    { key: 'k', label: mt('colK', null, lang), hi: true },
    { key: 'd', label: mt('colD', null, lang) },
  ];
  if (mode !== 'duel') cols.push({ key: 'a', label: mt('colA', null, lang) });
  cols.push(
    { key: 'acc', label: mt('colAcc', null, lang) },
    { key: 'heads', label: mt('colHs', null, lang) },
    { key: 'dmg', label: mt('colDmg', null, lang) },
    { key: 'longest', label: mt('colLong', null, lang) },
    { key: 'bestStreak', label: mt('colStreak', null, lang) },
    { key: 'aliveS', label: mt('colAlive', null, lang) },
  );
  if (mode === 'hold') {
    cols.push(
      { key: 'cap', label: mt('colCap', null, lang) },
      { key: 'def', label: mt('colDef', null, lang) },
      { key: 'holdS', label: mt('colHoldTime', null, lang) },
    );
  }
  if (mode === 'ctf') { // src/matchend_ctf.js ctfRow: captures, returns, carrier kills
    cols.push(
      { key: 'cap', label: mt('colFlagCap', null, lang) },
      { key: 'ret', label: mt('colFlagRet', null, lang) },
      { key: 'ck', label: mt('colCarrierKill', null, lang) },
    );
  }
  return cols;
}

function formatCell(colKey, r, lang) {
  if (colKey === 'acc') return formatAcc(r.hits, r.shots, r.acc);
  if (colKey === 'longest') return formatDist(r.longest, lang);
  if (colKey === 'aliveS') return formatDuration(r.aliveS);
  if (colKey === 'holdS') return formatDuration(r.holdS);
  return formatInt(r[colKey]);
}

function buildPlayerRow(r, cols, mvpId, byPlayer, lang) {
  const tr = el('tr', r.me ? 'me' : '');
  tr.dataset.pid = String(r.id);
  const nameTd = el('td');
  nameTd.append(nameEl(null, r.name));
  if (r.me && showYouTag(r.name, lang)) nameTd.append(el('span', 'me-tag you', mt('you', null, lang)));
  if (r.bot) nameTd.append(el('span', 'me-tag', mt('botTag', null, lang)));
  if (mvpId != null && r.id === mvpId) {
    const star = el('span', 'me-mvp-star', '\u2605');
    star.title = mt('mvpTag', null, lang);
    nameTd.append(star);
  }
  const pAwards = byPlayer && byPlayer[r.id];
  if (pAwards && pAwards.length) {
    const dots = el('span', 'me-aw-dots');
    for (let i = 0; i < pAwards.length; i++) {
      const dot = el('i', 'me-aw-dot' + (pAwards[i].encouraging ? ' enc' : ''));
      dot.title = pAwards[i].title;
      dots.append(dot);
    }
    nameTd.append(dots);
  }
  tr.append(nameTd);
  for (let i = 0; i < cols.length; i++) {
    const c = cols[i];
    tr.append(el('td', c.hi ? 'num-hi' : '', formatCell(c.key, r, lang)));
  }
  return tr;
}

function buildScoreboard(model) {
  const { mode, rows, mvpId, byPlayer, lang, teamed, scoreLeft, scoreRight } = model;
  const cols = boardColumns(mode, lang);
  const wrap = el('div', 'me-board-wrap');
  const table = el('table', 'me-board' + (mode === 'hold' || mode === 'ctf' ? ' hold' : ''));
  const thead = el('thead');
  const headTr = el('tr');
  headTr.append(el('th', null, mt('colPlayer', null, lang)));
  for (let i = 0; i < cols.length; i++) headTr.append(el('th', null, cols[i].label));
  thead.append(headTr);

  const tbody = el('tbody');
  if (teamed) {
    const teams = [
      { idx: 0, mark: '\u25c6 ', label: mt('teamBlue', null, lang), sc: scoreLeft },
      { idx: 1, mark: '\u25cf ', label: mt('teamRed', null, lang), sc: scoreRight },
    ];
    if (mode === 'coop') teams.splice(0, 2, { idx: 0, mark: '\u25c6 ', label: model.teamLabel || teams[0].label, sc: '' }); // the waves have no rows
    for (let t = 0; t < teams.length; t++) {
      const side = teams[t];
      const list = sortBoardRows(rows.filter((r) => r.team === side.idx));
      const band = el('tr', 'team-band t' + side.idx);
      const td = el('td', null, side.mark + side.label + (side.sc === '' ? '' : ' (' + side.sc + ')'));
      td.colSpan = cols.length + 1;
      band.append(td);
      tbody.append(band);
      for (let i = 0; i < list.length; i++) tbody.append(buildPlayerRow(list[i], cols, mvpId, byPlayer, lang));
    }
  } else {
    const sorted = rows.slice().sort((a, b) => (b.score ?? b.k) - (a.score ?? a.k) || (b.k - a.k) || (b.dmg - a.dmg));
    for (let i = 0; i < sorted.length; i++) tbody.append(buildPlayerRow(sorted[i], cols, mvpId, byPlayer, lang));
  }

  table.append(thead, tbody);
  wrap.append(table);
  return wrap;
}

function buildMedals(medals, lang) {
  if (!Array.isArray(medals) || !medals.length) return null;
  const box = el('div', 'me-medals');
  box.append(el('span', 'me-medals-lbl', mt('medalsHeading', null, lang)));
  for (let i = 0; i < medals.length; i++) {
    const c = medals[i];
    const lbl = mt('medal_' + c.id, null, lang);
    box.append(el('span', 'me-chip', lbl + (c.count > 1 ? ' \u00d7' + c.count : '')));
  }
  return box;
}

// A room of 2 v 2 or larger: more rows than this and the screen is laid out closer (.me-many, src/matchend_css.js), so the
// title, every row and Play again fit a 1280x720 window without scrolling.
export const MANY_ROWS = 3;
export const manyRows = (model) => !!model && Array.isArray(model.rows) && model.rows.length > MANY_ROWS;

export function renderMatchendView(root, model) {
  if (!root) return;
  root.replaceChildren();
  root.classList.toggle('me-many', manyRows(model));
  if (!model) return;
  const lang = model.lang || 'en';
  root.append(buildHeader(model));
  const pb = buildPbBanner(model.pb);
  if (pb) root.append(pb);
  const career = buildCareerBlock(model.career, root.ownerDocument); // stars, rank and the match goal
  if (career) root.append(career);
  const aw = buildAwards(model.awards, lang);
  if (aw) root.append(aw);
  root.append(el('div', 'me-sec', mt('scoreboardHeading', null, lang)));
  root.append(buildScoreboard(model));
  const medals = buildMedals(model.medals, lang);
  if (medals) root.append(medals);
}

// Mount the unified summary container inside #end or #tmEnd before the action buttons.
export function mountMatchendView(screenEl, card, before) {
  if (!screenEl || !card) return null;
  injectMatchendCss(screenEl.ownerDocument);
  screenEl.classList.add('me-enhanced');
  let root = card.querySelector('.me-root');
  if (!root) {
    root = el('div', 'me-root');
    if (before && before.parentNode === card) card.insertBefore(root, before);
    else card.appendChild(root);
  }
  return {
    root,
    set(model) { renderMatchendView(root, model); },
  };
}
