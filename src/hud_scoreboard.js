// Team scoreboard (#tmBoard, hold Tab or the touch SCORE button): two columns BLUE and RED with name, K, D
// and ping; your row highlighted, bots marked, dead players dimmed, sorted by kills then fewer deaths.
// teamTable() is shared with the end screen, which adds damage / headshots / accuracy columns.
import { NET } from './config_net.js';
import { splitTeams, pingLevel, fmtClock } from './hud_team_format.js';
import { el, setHidden } from './hud_dom.js';
import { t } from './menu_text.js';
import { shownName } from './name_text.js';

const TEAM_CLS = ['blue', 'red'];
// [row field, column heading key]
const BASE = [['k', 'col.k'], ['d', 'col.d']];
const EXTRA = [['dmg', 'col.dmg'], ['heads', 'col.hs'], ['acc', 'col.acc']];
const HOLD = [['dmg', 'col.dmg'], ['cap', 'col.cap'], ['def', 'col.def'], ['time', 'col.time']];

const cell = (text, cls) => el('td', cls, text);
const fmtAcc = (v) => (Number.isFinite(v) ? Math.round(v <= 1 ? v * 100 : v) + '%' : '—');
const fmtNum = (v) => (Number.isFinite(v) ? String(Math.round(v)) : '—');
const fmtTime = (v) => {
  if (!Number.isFinite(v)) return '—';
  const n = Math.max(0, Math.floor(v));
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
};
const fmtCell = (k, r) => (k === 'acc' ? fmtAcc(r[k]) : k === 'time' ? fmtTime(r[k]) : fmtNum(r[k]));

const holdRows = (rows) => (rows || []).some((r) => r && Number.isFinite(r.cap));

// End-screen columns. Hold folds captures, defends and time in beside K / D / DMG and drops HS / ACC,
// which is what keeps the two tables inside 844x390 without a sideways scroll.
export function tableColumns(rows, opts = {}) {
  const hold = opts.hold === true || (opts.hold !== false && holdRows(rows));
  const words = (list) => list.map(([k, key]) => [k, t(key)]);
  if (hold) return { hold: true, cols: words([...BASE, ...HOLD]) };
  return { hold: false, cols: words(opts.extra ? [...BASE, ...EXTRA] : [...BASE]) };
}

function nameCell(r, mvp) {
  const td = cell(shownName(r.name, !!r.me));
  td.setAttribute('translate', 'no'); // a name is the same in every language (the BOT tag is a text node of its own span)
  if (r.bot) td.appendChild(el('span', 'bt', t('col.bot')));
  if (mvp != null && r.id === mvp) { const s = el('span', 'mvp', '★'); s.title = 'MVP'; td.appendChild(s); }
  return td;
}

function rowEl(r, cols, opts) {
  const tr = el('tr', (r.me ? 'me' : '') + (r.alive === false && !opts.end ? ' dead' : ''));
  tr.dataset.id = String(r.id);
  tr.appendChild(nameCell(r, opts.mvp));
  for (const [k] of cols) tr.appendChild(cell(fmtCell(k, r)));
  if (opts.ping) {
    const p = r.bot ? '' : Number.isFinite(r.ping) ? Math.round(r.ping) + '' : '';
    tr.appendChild(cell(p, 'pg ' + (r.bot ? '' : pingLevel(r.ping, NET.pingWarn, NET.pingBad))));
  }
  return tr;
}

// rows of one team -> <table>; opts: { extra: bool, ping: bool, mvp: id, end: bool }
export function teamTable(rows, team, opts = {}) {
  const spec = tableColumns(rows, opts);
  const cols = spec.cols;
  const table = el('table', 'tm-table ' + TEAM_CLS[team] + (spec.hold ? ' hold' : ''));
  const cg = el('colgroup');
  cg.appendChild(el('col'));
  for (const [k] of cols) cg.appendChild(el('col', k === 'time' ? 'tw' : 'c'));
  if (opts.ping) cg.appendChild(el('col', 'p'));
  const head = el('tr');
  head.appendChild(el('th', null, (team === 0 ? '◆ ' : '● ') + t(team === 0 ? 'team.blue' : 'team.red')));
  for (const [, label] of cols) head.appendChild(el('th', null, label));
  if (opts.ping) head.appendChild(el('th', null, t('col.ms')));
  const thead = el('thead'), body = el('tbody');
  thead.appendChild(head);
  for (const r of rows) body.appendChild(rowEl(r, cols, opts));
  if (!rows.length) { const tr = el('tr', 'empty'); const td = cell(t('col.none')); td.colSpan = cols.length + 2; tr.appendChild(td); body.appendChild(tr); }
  table.append(cg, thead, body);
  return table;
}

export function teamTables(rows, opts = {}) {
  const hold = opts.hold === true || holdRows(rows);
  const next = hold ? { ...opts, hold: true } : opts;
  return splitTeams(rows).map((list, team) => teamTable(list, team, next));
}

export class ScoreBoard {
  constructor(parent) {
    this.el = el('div', 'hidden');
    this.el.id = 'tmBoard';
    this.head = el('div', 'tb-head');
    this.cols = el('div', 'tb-cols');
    this.el.append(this.head, this.cols);
    parent.appendChild(this.el);
    this.key = '';
  }

  // data: { rows: [{ id, name, team, k, d, ping, bot, me, alive }], score: [b, r], clock, rules (preset label) }
  set(visible, data) {
    setHidden(this.el, !visible);
    if (!visible || !data) return;
    const key = JSON.stringify([data.rows, data.score, Math.ceil(data.clock || 0), data.rules || '']);
    if (key === this.key) return;
    this.key = key;
    const sc = Array.isArray(data.score) ? data.score : [0, 0];
    const clock = Number.isFinite(data.clock) ? fmtClock(data.clock) : '—';
    this.head.replaceChildren(el('b', 't0', fmtNum(sc[0])), el('span', null, data.rules ? clock + ' · ' + data.rules : clock), el('b', 't1', fmtNum(sc[1])));
    this.cols.replaceChildren(...teamTables(data.rows, { ping: true }));
  }

  get visible() { return !this.el.classList.contains('hidden'); }
  clear() { this.key = ''; this.set(false); }
}
