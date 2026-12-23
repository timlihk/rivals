// Match-end screen checks for the multiplayer tools (src/matchend_*.js):
//   team: host + guests + bots, a late joiner mid-match; at the end every
//     page (the late joiner too) shows the same unified table and awards as the host, and the host's table is
//     its own data (score rows, stat rows st, extra rows mx) formatted, cell by cell
//     The late joiner needs a free seat: run it as --blue=2 --red=1 --bots=4 (the default 2v2 with no bots is a full room)
//   duel (tools/lan-test.mjs, after the last round): host and guest show the same table; with every round won
//     by a kill, each side's K is its round wins and its D the other's
import { formatAcc, formatDist, formatDuration, formatInt } from '../src/matchend_stats.js';

// the unified table of a screen ('#tmEnd' / '#end'): [pid, cell, cell, ...] sorted by pid, plus the awards
export const ME_VIEW = (screen) => `(() => {
  const root = document.querySelector(${JSON.stringify(screen)} + ' .me-root');
  if (!root) return null;
  const rows = [...root.querySelectorAll('tbody tr[data-pid]')].map((tr) => [Number(tr.dataset.pid), ...[...tr.cells].slice(1).map((td) => td.textContent)]);
  const awards = [...root.querySelectorAll('.me-aw')].map((a) => [a.querySelector('.me-aw-title').textContent, a.querySelector('.me-aw-who .nm').textContent, a.querySelector('.me-aw-proof').textContent]);
  return { rows: rows.sort((a, b) => a[0] - b[0]), awards };
})()`;

const HOST_DATA = `(() => { const g = __game; return { tab: g.tdm.score.tab, st: g._statRows(), mx: g._meExtraRows() || [] }; })()`;

// the cells the host must show for each id, from its own data (team / Hold columns before the Hold extras)
export function expectedTeamCells({ tab, st, mx }) {
  const s = Object.fromEntries(st.map((r) => [r[0], r])), x = Object.fromEntries(mx.map((r) => [r[0], r]));
  return Object.keys(tab).map(Number).sort((a, b) => a - b).map((id) => {
    const r = s[id] || [id, 0, 0, 0, 0], e = x[id] || [id, 0, 0, 0, 0];
    const hits = Math.min(r[3], r[2]);
    return [id, formatInt(tab[id].k), formatInt(tab[id].d), formatInt(e[1]), formatAcc(hits, r[2]), formatInt(Math.min(r[4], hits)),
      formatInt(r[1]), formatDist(e[2]), formatInt(e[3]), formatDuration(e[4])];
  });
}

async function settledViews(P, screen, waitMs = 6000) {
  const t0 = Date.now();
  let views = [];
  while (Date.now() - t0 < waitMs) {
    views = []; for (const b of P) views.push(await b.ev(ME_VIEW(screen)).catch(() => null));
    const keys = views.map((v) => JSON.stringify(v));
    if (views[0] && keys.every((k) => k === keys[0])) break;
    await new Promise((r) => setTimeout(r, 300));
  }
  return views;
}

export async function runMatchend({ setupLobby, runMatch, lateJoin, check, close, info, O }) {
  const s = await setupLobby({ blue: O.blue, red: O.red, bots: O.bots, fill: true, kills: Math.max(O.kills, 12) });
  let joiner = null;
  const m = await runMatch(s.P, 'matchend', { during: async (sec, ctx) => { if (!joiner && sec >= 6) joiner = await lateJoin(s, ctx); } });
  check(!!joiner, 'matchend: a player joined during the match');
  const P = m.ctx.P, H = P[0];
  const views = await settledViews(P, '#tmEnd');
  const host = views[0];
  check(host && host.rows.length >= 4, `matchend: the host shows the unified table (${host ? host.rows.length : 0} rows)`);
  P.forEach((b, i) => {
    const v = views[i] || { rows: [], awards: [] }, hostRow = new Map((host?.rows || []).map((r) => [r[0], JSON.stringify(r)]));
    const differ = v.rows.filter((r) => hostRow.get(r[0]) !== JSON.stringify(r)).map((r) => r[0]);
    const missing = [...hostRow.keys()].filter((id) => !v.rows.some((r) => r[0] === id));
    // a late joiner never learns the name of a bot that left before it joined (the game's own scoreboard,
    // tools/mp-test.mjs leavejoin leaves it out too): such a row may be missing, never different
    const rowsOk = !differ.length && (b === joiner ? missing.every((id) => id >= 100) : !missing.length);
    check(rowsOk, `matchend: ${b.name} shows the host's rows${b === joiner ? ' (late joiner)' : ''}${differ.length || missing.length ? ` (differ ${differ.join(',') || '-'}, missing ${missing.join(',') || '-'})` : ''}`);
    check(JSON.stringify(v.awards) === JSON.stringify(host?.awards), `matchend: ${b.name} shows the host's awards${JSON.stringify(v.awards) === JSON.stringify(host?.awards) ? '' : ': ' + JSON.stringify(v.awards).slice(0, 300)}`);
  });
  const want = expectedTeamCells(await H.ev(HOST_DATA));
  const got = (host?.rows || []).map((r) => r.slice(0, 10));
  check(JSON.stringify(got) === JSON.stringify(want), `matchend: the host's table is its score, stat and extra rows${JSON.stringify(got) === JSON.stringify(want) ? '' : ': ' + JSON.stringify({ got, want }).slice(0, 900)}`);
  const kills = want.reduce((n, r) => n + Number(r[1]), 0), deaths = want.reduce((n, r) => n + Number(r[2]), 0);
  info(`matchend: ${want.length} rows, ${kills} kills, ${deaths} deaths, awards ${host?.awards.map((a) => a[0] + ':' + a[1]).join(', ')}`);
  check(kills > 0 && deaths >= kills, `matchend: kills ${kills} <= deaths ${deaths} (self and team deaths add deaths only)`);
  for (const b of P) check(!b.errors.length, `matchend: ${b.name} no console errors${b.errors.length ? ': ' + b.errors.slice(0, 3).join(' | ') : ''}`);
  for (const b of [...P]) close(b);
}

// duel: host and guest agree; every round was a kill, so K = own round wins and D = the other's
export async function duelEndChecks(host, guest, fail, log = console.log) {
  const [h, g] = await settledViews([host, guest], '#end', 5000);
  const hs = await host.ev('__game.score'), hid = await host.ev('__game.myId'), gid = await guest.ev('__game.myId');
  log('match-end table host:', JSON.stringify(h), '| guest:', JSON.stringify(g));
  // the names are each page's own view ('You' and the other player), so the numbers and award texts are compared
  const awards = (v) => (v?.awards || []).map((a) => [a[0], a[2]]);
  if (!h || JSON.stringify(h.rows) !== JSON.stringify(g?.rows)) fail.push('match-end: host and guest tables differ');
  if (JSON.stringify(awards(h)) !== JSON.stringify(awards(g))) fail.push('match-end: host and guest awards differ');
  const row = (id) => h?.rows.find((r) => r[0] === id);
  const kd = (id) => (row(id) ? [Number(row(id)[1]), Number(row(id)[2])] : null);
  if (JSON.stringify(kd(hid)) !== JSON.stringify([hs[0], hs[1]])) fail.push(`match-end: host K/D ${kd(hid)} vs rounds ${hs}`);
  if (JSON.stringify(kd(gid)) !== JSON.stringify([hs[1], hs[0]])) fail.push(`match-end: guest K/D ${kd(gid)} vs rounds ${hs}`);
}
