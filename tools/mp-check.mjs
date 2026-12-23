// Analysis for tools/mp-test.mjs (pure: works on the page dumps of tools/mp-page.mjs). Each check returns
// { ok, text } lines; mp-test prints them as PASS / FAIL.
const pct = (a, q) => (a.length ? a[Math.min(a.length - 1, Math.floor(q * a.length))] : NaN);
const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : '-');

// roster as everyone should agree on it: [id, name, team, bot|human]
export const rosterKey = (roster) => JSON.stringify(roster.map((r) => [r.id, r.name, r.team, r.kind === 'bot' ? 'bot' : 'human']));
export const lobbyKey = (L) => JSON.stringify({ m: L.members.map((m) => [m.id, m.n, m.team]), b: L.bots.map((b) => [b.id, b.n, b.team]), size: L.size, fill: L.fill, map: L.map, rules: L.rules });

// Owner truth, keyed by the transmitted relay timestamp for acceptance, or by page wall time for legacy diagnostics.
function truths(recs, wire) {
  const out = {};
  if (wire) {
    for (const samples of Object.values(wire)) for (const [id, ...sample] of samples)
      (out[id] ||= []).push(sample);
  } else for (const rows of Object.values(recs)) for (const row of rows) for (let i = 1; i < row.length; i++) {
    const [id, x, z, a, life, mine] = row[i];
    if (mine) (out[id] = out[id] || []).push([row[0], x, z, a, life]);
  }
  for (const k of Object.keys(out)) out[k].sort((p, q) => p[0] - q[0]);
  return out;
}

// times around which a comparison means nothing: deaths, respawns, teleports (the autopilot's placing)
function cutsOf(S) {
  const cuts = [];
  for (let i = 1; i < S.length; i++) {
    const a = S[i - 1], b = S[i];
    if (a[3] !== b[3] || a[4] !== b[4] || Math.hypot(b[1] - a[1], b[2] - a[2]) > 3) cuts.push(b[0]);
  }
  return cuts;
}

function lookup(S) {
  let i = 0;
  return (t) => {
    if (!S || !S.length || t < S[0][0] || t > S[S.length - 1][0]) return null;
    while (i > 0 && S[i][0] > t) i--;
    while (i < S.length - 2 && S[i + 1][0] < t) i++;
    const a = S[i], b = S[i + 1];
    if (!b || b[0] - a[0] > 150 || !a[3] || !b[3] || a[4] !== b[4]) return null;
    const k = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
    return { life: a[4], x: a[1] + (b[1] - a[1]) * k, z: a[2] + (b[2] - a[2]) * k, v: Math.hypot(b[1] - a[1], b[2] - a[2]) / Math.max(1e-3, (b[0] - a[0]) / 1000) };
  };
}

// With wire samples, compare at receiver relay-now (total lag) and view.rt (interpolation accuracy).
// Without wire samples, compare the pages' wall-time records to retain the historical diagnostic.
// stall: an observer frame longer than stall.gap ms freezes that page; its samples for stall.after ms are
// left out (the page itself, not the network, was behind) unless stall is null
export function puppetStats(recs, { wire, guard = 1200, moving = 1, stall = { gap: 250, after: 3000 } } = {}) {
  const T = truths(recs, wire), look = {}, shown = {}, cuts = {};
  for (const id of Object.keys(T)) { look[id] = lookup(T[id]); shown[id] = lookup(T[id]); cuts[id] = cutsOf(T[id]); }
  const out = [];
  for (const [obs, rows] of Object.entries(recs)) {
    const acc = {}, froze = [];
    if (stall) for (let i = 1; i < rows.length; i++) if (rows[i][0] - rows[i - 1][0] > stall.gap) froze.push(rows[i][0]);
    for (const row of rows) for (let i = 1; i < row.length; i++) {
      const [id, x, z, a, life, mine, rt, delay, , server, ready, extrap] = row[i];
      const t = wire ? server : row[0];
      if (wire && !ready) continue;
      if (mine || !a || !look[id]) continue;
      if (cuts[id].some((c) => Math.abs(t - c) < guard)) continue;
      if (froze.some((f) => t >= f && t - f < stall.after)) continue;
      const s = look[id](t);
      if (!s || s.life !== life) continue;
      const A = (acc[id] = acc[id] || { all: [], mov: [], rt: [], buffered: [], underrun: [], delay: [], v: [] });
      const e = Math.hypot(x - s.x, z - s.z);
      A.all.push(e);
      if (s.v >= moving) { A.mov.push(e); A.v.push(s.v); A.delay.push(delay); }
      const r = rt && shown[id](rt);
      if (r && r.life === life && r.v >= moving) {
        const error = Math.hypot(x - r.x, z - r.z);
        A.rt.push(error);
        if (Number.isFinite(extrap)) (extrap > 0 ? A.underrun : A.buffered).push(error);
      }
    }
    for (const [id, A] of Object.entries(acc)) {
      for (const values of Object.values(A)) values.sort((p, q) => p - q);
      out.push({ obs, id: +id, stalls: froze.length, n: A.all.length, nMov: A.mov.length, nShown: A.rt.length, p95: pct(A.mov, 0.95), p50: pct(A.mov, 0.5), max: A.mov[A.mov.length - 1],
        p95all: pct(A.all, 0.95), rtP95: pct(A.rt, 0.95), delay: pct(A.delay, 0.5), speed: pct(A.v, 0.5),
        buffered95: pct(A.buffered, 0.95), underrun95: pct(A.underrun, 0.95), nUnderrun: A.underrun.length });
    }
  }
  return out;
}
export const fmtPuppet = (d) => `${d.obs}<-${d.id}${d.stalls ? ' [' + d.stalls + ' observer freezes]' : ''}: p95 ${f2(d.p95)} m (p50 ${f2(d.p50)}, max ${f2(d.max)}, n ${d.nMov}; all ${f2(d.p95all)}; vs shown time ${f2(d.rtP95)}; buffered ${f2(d.buffered95)}, underrun ${f2(d.underrun95)} m on ${d.nUnderrun} draws; delay ${Math.round(d.delay)} ms; speed ${f2(d.speed)} m/s)`;

// kills: the same multiset everywhere (clients present for the whole match), each (v, l) once, the host's score
// = enemy kills per team (suicides, falls and teamkills give nothing)
export function killChecks(dumps, hostName, whole) {
  const res = [], key = (k) => `${k.v}:${k.l}:${k.s}:${k.w}:${k.head ? 1 : 0}`;
  const H = dumps[hostName].dbg, team = {};
  for (const d of Object.values(dumps)) for (const r of d.dbg.roster) team[r.id] = r.team;
  for (const d of Object.values(dumps)) for (const [id, , t] of d.names || []) if (team[id] === undefined) team[id] = t;
  const ref = H.kills.map(key).sort();
  // a kill the host never scored because it reached the host after the host ended the match, while it reached
  // a client before the host's 'end' (the feed is cosmetic, the score is the host's): reported, not failed,
  // when it reached that client within race ms of the host's end
  const hostEnd = dumps[hostName].endAt || 0, race = 1000;
  for (const n of whole) {
    const mine = dumps[n].dbg.kills.map(key).sort(), same = JSON.stringify(mine) === JSON.stringify(ref);
    const order = JSON.stringify(dumps[n].dbg.kills.map(key)) === JSON.stringify(H.kills.map(key));
    const left = [...ref], extra = [];
    for (const k of mine) { const i = left.indexOf(k); if (i >= 0) left.splice(i, 1); else extra.push(k); }
    const at = (k) => { const [v, l] = k.split(':').map(Number), e = (dumps[n].killAt || []).find((x) => x[1] === v && x[2] === l); return e ? e[0] - hostEnd : null; };
    const late = extra.map((k) => ({ k, dt: at(k) })), races = late.filter((x) => hostEnd && x.dt !== null && Math.abs(x.dt) <= race);
    const ok = same || (!left.length && races.length === extra.length);
    res.push({ ok, text: `kills on ${n}: ${mine.length} (host ${ref.length}) same multiset ${same}, same order ${order}` +
      (extra.length ? `; not on the host: ${late.map((x) => x.k + ' reached ' + n + ' ' + x.dt + ' ms from the host\'s end').join(', ')}${ok ? ' (end-of-match race: unscored by design)' : ''}` : '') + (left.length ? `; missing here: ${left.join(', ')}` : '') });
  }
  const vl = new Set(); let dup = 0;
  for (const k of H.kills) { const x = k.v + ':' + k.l; if (vl.has(x)) dup++; vl.add(x); }
  res.push({ ok: dup === 0, text: `each (victim, life) once in the host's feed: ${dup} duplicates` });
  const sc = [0, 0], unknown = [];
  for (const k of H.kills) {
    if (!k.s || k.s === k.v) continue;
    const ts = team[k.s], tv = team[k.v];
    if (ts === undefined || tv === undefined) { unknown.push(k.s + '>' + k.v); continue; }
    if (ts !== tv) sc[ts]++;
  }
  res.push({ ok: sc[0] === H.score[0] && sc[1] === H.score[1], text: `host score ${H.score.join(':')} = enemy kills in its feed ${sc.join(':')}${unknown.length ? ' (unknown teams ' + unknown.join(',') + ')' : ''}` });
  return res;
}

// spawns: no respawn nearer than minEnemy to a living enemy while another point was clear; seen and near
// together is a failure; respawn delay from each owned death to the next spawn of that combatant
export function spawnChecks(dumps, { minEnemy = 10, respawn = 4, tol = 0.35 } = {}) {
  const res = [], first = {}, all = [];
  for (const [n, d] of Object.entries(dumps)) for (const s of d.spawns) {
    const [t, id, life, near, seen, alt] = s;
    if (first[n + id] === undefined) { first[n + id] = life; continue; }
    all.push({ n, t, id, life, near, seen, alt });
  }
  const bad = all.filter((s) => s.near !== null && s.near < minEnemy && s.alt);
  const seenNear = all.filter((s) => s.seen && s.near !== null && s.near < minEnemy);
  const nears = all.map((s) => s.near).filter((v) => v !== null);
  const minNear = nears.length ? Math.min(...nears) : null;
  res.push({ ok: !bad.length, text: `respawns: ${all.length}, nearer than ${minEnemy} m with a clear point available: ${bad.length}${bad.length ? ' ' + JSON.stringify(bad.slice(0, 4)) : ''}; min enemy distance ${minNear === null ? 'n/a (no enemy alive)' : f2(minNear) + ' m'}` });
  res.push({ ok: !seenNear.length, text: `respawns seen by an enemy: ${all.filter((s) => s.seen).length}, seen AND nearer than ${minEnemy} m: ${seenNear.length}` });
  const delays = [];
  for (const [n, d] of Object.entries(dumps)) for (const [td, id] of d.deaths) {
    const next = d.spawns.find((s) => s[1] === id && s[0] > td);
    if (next) delays.push({ n, id, dt: next[0] - td });
  }
  const off = delays.filter((x) => Math.abs(x.dt - respawn) > tol);
  const ds = delays.map((x) => x.dt).sort((a, b) => a - b);
  res.push({ ok: delays.length > 0 && !off.length, text: `respawn delay over ${delays.length} deaths: min ${f2(ds[0])} s, median ${f2(pct(ds, 0.5))} s, max ${f2(ds[ds.length - 1])} s (want ${respawn} ± ${tol})${off.length ? ' off: ' + JSON.stringify(off.slice(0, 4)) : ''}` });
  return { res, count: all.length, minNear };
}

// teammate damage: every recorded game.hit with a shooter other than the victim must be between enemies
export function hitChecks(dumps) {
  let n = 0; const bad = [];
  for (const [name, d] of Object.entries(dumps)) for (const h of d.hits) {
    const [, v, s, dmg, w, vt, st] = h;
    if (!s || s === v) continue;
    n++;
    if (vt === st || vt < 0 || st < 0) bad.push({ name, v, s, dmg, w, vt, st });
  }
  return { ok: !bad.length && n > 0, text: `game.hit calls between combatants: ${n}, between teammates or unknown: ${bad.length}${bad.length ? ' ' + JSON.stringify(bad.slice(0, 4)) : ''}` };
}

// end screen: every row (humans and bots) shows damage and accuracy, the same table on every page, and the
// numbers are plausible (sum of damage >= SHARE x 100 hp per enemy kill; accuracy 0..100 %).
// endRows (mp-page.mjs PAGE_DUMP): [[id, name, K, D, DMG, HS, ACC], ...] as the page shows them
export function endStatChecks(dumps, { share = 0.8 } = {}) {
  const res = [], names = Object.keys(dumps), keys = names.map((n) => JSON.stringify(dumps[n].endRows || []));
  const rows = dumps[names[0]].endRows || [], tab = dumps[names[0]].tab || {};
  const num = (s) => (/^\d+$/.test(s) ? +s : NaN), pc = (s) => (/^\d+%$/.test(s) ? +s.slice(0, -1) : NaN);
  const bad = rows.filter((r) => r.length !== 7 || !Number.isFinite(num(r[4])) || !Number.isFinite(num(r[5])) || !(pc(r[6]) >= 0 && pc(r[6]) <= 100));
  res.push({ ok: rows.length > 0 && rows.length === Object.keys(tab).length && !bad.length,
    text: `end screen rows with damage and accuracy: ${rows.length - bad.length}/${rows.length} (score rows ${Object.keys(tab).length})${bad.length ? ' bad: ' + JSON.stringify(bad.slice(0, 3)) : ''}: ${rows.map((r) => `${r[1]} ${r[4]}dmg ${r[6]}`).join(', ')}` });
  res.push({ ok: keys.every((k) => k === keys[0]), text: `end screen table identical on all ${names.length} pages${keys.every((k) => k === keys[0]) ? '' : ': ' + names.map((n, i) => n + ' ' + keys[i]).join(' | ')}` });
  const kills = rows.reduce((s, r) => s + (num(r[2]) || 0), 0), dmg = rows.reduce((s, r) => s + (num(r[4]) || 0), 0);
  res.push({ ok: dmg >= share * 100 * kills && (kills > 0 ? dmg > 0 : true), text: `end screen damage ${dmg} for ${kills} kills (want >= ${share * 100} per kill)` });
  return res;
}

// interpolation delay at the start of a match: for every observer / puppet pair, the delay (and how far the
// shown time is behind the wall clock) over the first `first` ms after the puppet is first drawn, against
// the same pair's median after `steady` ms. rec rows (mp-page.mjs): [t, [id, x, z, shown, life, mine, rt, delay, target]...]
export function startDelay(recs, liveAt, { first = 1000, steady = 5000 } = {}) {
  const out = [];
  for (const [obs, rows] of Object.entries(recs)) {
    const t0 = liveAt[obs], per = {};
    if (!t0) continue;
    for (const row of rows) for (let i = 1; i < row.length; i++) {
      const [id, , , shown, , mine, rt, delay] = row[i];
      if (mine || !shown || !rt) continue;
      const P = (per[id] = per[id] || { at: row[0], early: [], behindE: [], late: [], behindL: [] });
      // The path can genuinely change between shader compilation and later play. Once a pair
      // has a measured path, score excess lag over the target justified by *those same packets*.
      if (row[i][10]) {
        P.readyAt ??= row[0];
        P.excess ??= [];
        if (row[0] - P.readyAt < first) P.excess.push(delay - row[i][8]);
      }
      if (row[0] - P.at < first) { P.early.push(delay); P.behindE.push(row[0] - rt); } else if (row[0] - t0 >= steady) { P.late.push(delay); P.behindL.push(row[0] - rt); }
    }
    for (const [id, P] of Object.entries(per)) {
      if (!P.early.length || P.late.length < 30) continue;
      const s = (a) => a.slice().sort((x, y) => x - y);
      const e = s(P.early), l = s(P.late), be = s(P.behindE), bl = s(P.behindL);
      out.push({ obs, id: +id, seenAt: P.at - t0, n: e.length, max: e[e.length - 1], p50: pct(e, 0.5), steady: pct(l, 0.5), maxExcess: P.excess?.length ? Math.max(...P.excess) : Infinity,
        behindMax: be[be.length - 1], behindSteady: pct(bl, 0.5) });
    }
  }
  return out;
}
export const fmtStart = (d) => `${d.obs}<-${d.id}: drawn ${Math.round(d.seenAt)} ms after the start; first second delay max ${Math.round(d.max)} (median ${Math.round(d.p50)}) ms vs steady ${Math.round(d.steady)} ms; behind real time max ${Math.round(d.behindMax)} vs ${Math.round(d.behindSteady)} ms`;
