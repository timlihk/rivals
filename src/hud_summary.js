// End-of-match summary: your line, the medals you earned and the MVP. Team play keeps the top
// three of each side on the model (the table above this strip already draws them). Hold adds the
// points score and each player's captures, defends and time on point.
// Names are written with textContent. Nothing is stored.
import { MEDAL_LABEL, MEDAL_PRIORITY } from './medal_rules.js';
import { el } from './hud_dom.js';
import { injectSummaryCss } from './hud_summary_css.js';
import { t, hasText } from './menu_text.js';
import { shownName } from './name_text.js';
import { medalLabel } from './text_data.js';

const teamName = (team) => t(team === 0 ? 'team.blue' : 'team.red');

// null when no shots were fired, so the screen can show a dash instead of 0%.
// Hits above the shot count clamp to 1 (a flame can tick more than once per shot).
export function accuracyRatio(hits, shots) {
  const s = Number(shots);
  if (!(s > 0)) return null;
  const h = Number(hits);
  const n = Number.isFinite(h) && h > 0 ? h : 0;
  return Math.min(1, n / s);
}

export function formatAccuracy(ratio) {
  if (ratio == null || !Number.isFinite(ratio)) return '\u2014';
  return Math.round(ratio * 100) + '%';
}

export function formatMetres(m) {
  if (!(Number(m) > 0)) return '\u2014';
  return Math.round(Number(m)) + ' m';
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function scoreOf(row) {
  return Number.isFinite(row.score) ? row.score : num(row.k);
}

function unitOf(row, fallback) {
  return row.unit || fallback || 'kills';
}

// "1 kill" and "1 round"; every other count keeps the plural word the caller passed. The text table has
// sum.u.kill / sum.u.kills / sum.u.round ... ("{n} 次击杀"); an unknown unit is written as is.
function countWord(n, word) {
  if (Number(n) === 1 && typeof word === 'string' && word.endsWith('s')) return word.slice(0, -1);
  return word;
}
const countText = (n, unit) => {
  const w = countWord(n, unit);
  return hasText('sum.u.' + w) ? t('sum.u.' + w, { n }) : n + ' ' + w;
};

// Highest score. Ties break by damage dealt, then fewer deaths, then the lower id.
// One row is always chosen when the list is not empty, so a full tie still has one MVP.
export function pickMvp(rows, unit = 'kills') {
  const list = (rows || []).filter((r) => r && Number.isFinite(Number(r.id)));
  if (!list.length) return { id: 0, name: '', reason: t('sum.noScore'), score: 0 };
  const ranked = list.slice().sort((a, b) => {
    const ds = scoreOf(b) - scoreOf(a);
    if (ds) return ds;
    const dd = num(b.dmg) - num(a.dmg);
    if (dd) return dd;
    const deaths = num(a.d) - num(b.d);
    if (deaths) return deaths;
    return Number(a.id) - Number(b.id);
  });
  const best = ranked[0];
  const sc = scoreOf(best);
  const count = countText(sc, unitOf(best, unit));
  const sameScore = list.filter((r) => r !== best && scoreOf(r) === sc);
  let reason;
  if (!sameScore.length) reason = t('sum.highest', { count });
  else {
    const sameDmg = sameScore.filter((r) => num(r.dmg) === num(best.dmg));
    if (sameDmg.length < sameScore.length) reason = t('sum.tiedDmg', { count });
    else {
      const sameDeaths = sameDmg.filter((r) => num(r.d) === num(best.d));
      reason = t(sameDeaths.length < sameDmg.length ? 'sum.tiedDeaths' : 'sum.tied', { count });
    }
  }
  return { id: Number(best.id), name: shownName(best.name), reason, score: sc };
}

// Top three of one team. Same order as the MVP: score, damage, fewer deaths, lower id.
export function topThree(rows, team) {
  return (rows || [])
    .filter((r) => r && r.team === team)
    .slice()
    .sort((a, b) => {
      const ds = scoreOf(b) - scoreOf(a);
      if (ds) return ds;
      const dd = num(b.dmg) - num(a.dmg);
      if (dd) return dd;
      const deaths = num(a.d) - num(b.d);
      if (deaths) return deaths;
      return Number(a.id) - Number(b.id);
    })
    .slice(0, 3)
    .map((r) => ({ id: Number(r.id), name: shownName(r.name), k: num(r.k), d: num(r.d) }));
}

export function medalChips(counts) {
  const out = [];
  const bag = counts || {};
  for (let i = 0; i < MEDAL_PRIORITY.length; i++) {
    const id = MEDAL_PRIORITY[i];
    const n = bag[id];
    if (n > 0) out.push({ id, label: MEDAL_LABEL[id] ? medalLabel(id) : id, count: n });
  }
  return out;
}

// snap is the local client's own tally (null if the banner was never mounted).
// rows are the scoreboard rows the end screen already has.
export function buildSummary({ snap, rows, myId, unit } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const me = list.find((r) => r && r.id === myId) || null;
  const shots = snap ? num(snap.shots) : (me && num(me.acc) > 0 ? 1 : 0);
  const hits = snap ? num(snap.hits) : (me && num(me.acc) > 0 ? num(me.acc) : 0);
  const ratio = accuracyRatio(hits, shots);
  const damage = me && Number.isFinite(me.dmg) ? Math.round(me.dmg) : Math.round(num(snap && snap.dealt));
  const headshots = snap ? num(snap.heads) : (me && Number.isFinite(me.heads) ? me.heads : 0);
  const you = {
    name: me && me.name ? shownName(me.name, true) : t('hudYou'),
    kills: snap ? num(snap.kills) : num(me && me.k),
    deaths: snap ? num(snap.deaths) : num(me && me.d),
    damage,
    accuracy: ratio,
    accuracyText: formatAccuracy(ratio),
    headshots,
    longest: snap ? num(snap.longest) : 0,
    longestText: formatMetres(snap && snap.longest),
    bestStreak: snap ? num(snap.bestStreak) : 0,
  };
  const teamed = list.some((r) => r && (r.team === 0 || r.team === 1));
  return {
    you,
    medals: medalChips(snap && snap.medals),
    mvp: pickMvp(list, unit || 'kills'),
    teams: teamed ? [0, 1].map((team) => ({ team, name: teamName(team), rows: topThree(list, team) })) : null,
  };
}

function formatHoldTime(sec) {
  const n = Math.max(0, Math.floor(num(sec)));
  const m = Math.floor(n / 60);
  const r = n % 60;
  return m + ':' + (r < 10 ? '0' : '') + r;
}

export function teamSummary(game, o) {
  const medals = game && game.hud && game.hud.medals;
  const snap = medals && medals.snapshot ? medals.snapshot() : null;
  const base = buildSummary({ snap, rows: o && o.rows, myId: game && game.myId, unit: 'kills' });
  if (!game || game.mode !== 'hold') return { ...base, showMvp: false };
  const rows = Array.isArray(o && o.rows) ? o.rows : [];
  const me = rows.find((r) => r && r.id === game.myId) || null;
  const sc = Array.isArray(o && o.score) ? o.score : [0, 0];
  return {
    ...base,
    hold: true,
    showMvp: false,
    points: [num(sc[0]), num(sc[1])],
    you: {
      ...base.you,
      captures: me ? num(me.cap) : 0,
      defends: me ? num(me.def) : 0,
      time: me ? num(me.time) : 0,
      timeText: formatHoldTime(me && me.time),
    },
    players: rows.filter((r) => r).map((r) => ({
      name: shownName(r.name),
      team: r.team,
      cap: num(r.cap),
      def: num(r.def),
      time: num(r.time),
      timeText: formatHoldTime(r.time),
    })),
  };
}

function stat(value, label) {
  const cell = el('div');
  cell.append(el('b', null, String(value)), el('small', null, label));
  return cell;
}

// What the strip draws. The team end screen already has the star line under the score, so a second
// MVP line is not one of these blocks. The per-player capture list is not one either: those numbers
// are columns on the scoreboard above this strip.
export function summaryBlocks(model) {
  if (!model) return [];
  const blocks = ['stats', 'medals'];
  if (model.hold) blocks.unshift('points');
  if (model.showMvp !== false) blocks.push('mvp');
  return blocks;
}

function medalRow(model) {
  const medals = el('div', 'kc-medals');
  const chips = model.medals || [];
  if (!chips.length) medals.append(el('span', 'kc-none', t('sum.noMedals')));
  else for (let i = 0; i < chips.length; i++) {
    const c = chips[i];
    medals.append(el('span', 'kc-chip', c.label + ' \u00d7' + c.count));
  }
  return medals;
}

function mvpLine(model) {
  const mvp = model.mvp || { name: '', reason: '' };
  const mvpEl = el('div', 'kc-mvp');
  if (mvp.name) mvpEl.append(el('b', null, 'MVP ' + mvp.name), document.createTextNode(' \u00b7 ' + mvp.reason));
  return mvpEl;
}

function renderHold(root, model) {
  const y = model.you || {};
  const sc = model.points || [0, 0];
  const head = el('div', 'kc-hold-score');
  head.append(el('b', null, sc[0] + ' \u2013 ' + sc[1]), el('small', null, t('sum.points')));
  const stats = el('div', 'kc-stats');
  stats.append(
    stat(y.captures || 0, t('sum.captures')),
    stat(y.defends || 0, t('sum.defends')),
    stat(y.timeText || '0:00', t('sum.onPoint')),
    stat(y.kills || 0, t('sum.kills')),
    stat(y.deaths || 0, t('sum.deaths')),
  );
  root.append(head, stats, medalRow(model));
}

// Replace the strip's children. Safe to call on every end-screen refresh.
// The per-team top-three list is not drawn: the table above this strip already shows it.
export function renderSummary(root, model) {
  if (!root) return;
  root.replaceChildren();
  if (!model) return;
  if (model.hold) { renderHold(root, model); return; }
  const y = model.you || {};
  const stats = el('div', 'kc-stats');
  stats.append(
    stat(y.kills || 0, t('sum.kills')),
    stat(y.deaths || 0, t('sum.deaths')),
    stat(y.damage || 0, t('sum.damage')),
    stat(y.accuracyText || '\u2014', t('sum.accuracy')),
    stat(y.headshots || 0, t('sum.heads')),
    stat(y.longestText || '\u2014', t('sum.longest')),
    stat(y.bestStreak || 0, t('sum.streak')),
  );
  const blocks = summaryBlocks(model);
  const parts = [stats, medalRow(model)];
  if (blocks.includes('mvp')) parts.push(mvpLine(model));
  root.append(...parts);
}

// Insert the strip immediately before the existing button row. The buttons are not touched.
export function mountSummary(parent, before) {
  injectSummaryCss(parent && parent.ownerDocument);
  const root = el('div', 'kc-sum');
  if (before && before.parentNode === parent) parent.insertBefore(root, before);
  else if (parent) parent.appendChild(root);
  return {
    root,
    set(model) { renderSummary(root, model); },
  };
}
