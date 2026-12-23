// Test-only instrumentation for tools/lan-test.mjs: records, every rendered frame of both browsers, the
// local player's true position and where the opponent's avatar is drawn (wall-clock stamped, so the two
// pages can be compared at the same instant), and counts outgoing WebSocket messages per second.
// analyse() then measures how far each avatar is from the real player at the same moment.

// page side: start recording (idempotent). Message counts include everything the page sends to the relay.
export const TRACK_ON = `(() => { const g = __game; if (g.__trk) return 1;
  const T = g.__trk = { s: [], win: [], peak: 0, peakAt: '', types: {} };
  const orig = WebSocket.prototype.send;
  const count = (d) => { if (!d) return; if (d.t === 'b' && Array.isArray(d.m)) { d.m.forEach(count); return; } T.types[d.t] = (T.types[d.t] || 0) + 1; };
  WebSocket.prototype.send = function (x) {
    const now = performance.now(); T.win.push(now); while (T.win[0] < now - 1000) T.win.shift();
    if (g.state === 'live' && T.win.length > T.peak) { T.peak = T.win.length; T.peakAt = g.arsenal.current; }
    try { const m = JSON.parse(x); count(m.t === 'relay' ? m.d : m); } catch (e) {}
    return orig.call(this, x);
  };
  const loop = () => { requestAnimationFrame(loop);
    if (g.state !== 'live') return;
    const p = g.player.body, b = g.bot.body;
    const sb = g.netSync && g.netSync.buf;
    T.s.push([performance.timeOrigin + performance.now(), g.round, p.x, p.y, p.z, b.x, b.y, b.z, g.player.alive ? 1 : 0, g.bot.alive ? 1 : 0, sb && g.bot.hasView ? Math.round(sb.delay) : 0]);
    if (T.s.length > 80000) T.s.shift(); };
  requestAnimationFrame(loop); return 1; })()`;
export const TRACK_DUMP = `(() => { const T = __game.__trk; return { s: T.s, peak: T.peak, peakAt: T.peakAt, types: T.types,
  rtt: __game.netSync ? Math.round(__game.netSync.rtt) : null, delay: __game.netSync ? Math.round(__game.netSync.buf.delay) : null }; })()`;

const T = 0, R = 1, PX = 2, FX = 5, PA = 8, FA = 9;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// true position of the subject at wall time t (linear between its frames), or null
function makeLookup(S) {
  let i = 0;
  return (t, round) => {
    if (!S.length || t < S[0][T] || t > S[S.length - 1][T]) return null;
    if (S[i][T] > t) i = 0;
    while (i < S.length - 2 && S[i + 1][T] < t) i++;
    const a = S[i], b = S[i + 1];
    if (!b || a[R] !== round || b[R] !== round || b[T] - a[T] > 120 || !a[PA]) return null;
    const k = (t - a[T]) / Math.max(1e-6, b[T] - a[T]);
    return [a[PX] + (b[PX] - a[PX]) * k, a[PX + 1] + (b[PX + 1] - a[PX + 1]) * k, a[PX + 2] + (b[PX + 2] - a[PX + 2]) * k];
  };
}

const pct = (arr, q) => { if (!arr.length) return NaN; const s = arr.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const mean = (arr) => arr.length ? arr.reduce((x, y) => x + y, 0) / arr.length : NaN;

// O: observer frames (its foe columns are the drawn avatar), S: subject frames (its own true position)
export function deviation(O, S) {
  const tps = [];
  for (let i = 1; i < S.length; i++) if (S[i][R] === S[i - 1][R] && Math.hypot(S[i][PX] - S[i - 1][PX], S[i][PX + 2] - S[i - 1][PX + 2]) > 1.5) tps.push(S[i][T]);
  const nearTp = (t) => tps.some((x) => t >= x && t - x < 1200);
  const at = makeLookup(S);
  const all = [], moving = [], rows = [];
  let snaps = 0, liveSince = 0, lastRound = -1, prev = null;
  for (const o of O) {
    if (o[R] !== lastRound) { lastRound = o[R]; liveSince = o[T]; prev = null; }
    if (!o[FA] || o[T] - liveSince < 600 || nearTp(o[T])) { prev = null; continue; }
    const s = at(o[T], o[R]);
    const foe = [o[FX], o[FX + 1], o[FX + 2]];
    if (prev && o[T] - prev[0] < 40 && dist(foe, prev[1]) > 0.6) snaps++;
    prev = [o[T], foe];
    if (!s) continue;
    const s2 = at(o[T] - 50, o[R]);
    const speed = s2 ? dist(s, s2) / 0.05 : 0;
    const d = dist(foe, s);
    all.push(d);
    if (speed > 0.5) { moving.push(d); rows.push([o[T], o[R], foe]); }
  }
  // effective display delay: the lag at which the drawn path best matches the true path, and what is left
  let best = { lag: 0, m: Infinity, list: [] };
  for (let L = 0; L <= 800; L += 10) {
    const list = [];
    for (const [t, r, foe] of rows) { const s = at(t - L, r); if (s) list.push(dist(foe, s)); }
    const m = mean(list);
    if (list.length > rows.length * 0.8 && m < best.m) best = { lag: L, m, list };
  }
  return { n: all.length, mean: mean(all), p95: pct(all, 0.95), nMove: moving.length, meanMove: mean(moving), p95Move: pct(moving, 0.95),
    lag: best.lag, resid: best.m, residP95: pct(best.list, 0.95), snaps };
}

// interpolation delay per round: the most in the round's first `first` ms of drawn frames against the median
// of the whole match after each round's first `settle` ms (column 10 of the frames, 0 = nothing drawn)
export function roundDelays(O, { first = 1000, settle = 3000 } = {}) {
  const by = new Map(), steady = [];
  for (const o of O) {
    if (!o[10]) continue;
    const r = by.get(o[R]) || { t0: o[T], early: [] };
    by.set(o[R], r);
    if (o[T] - r.t0 < first) r.early.push(o[10]); else if (o[T] - r.t0 >= settle) steady.push(o[10]);
  }
  const st = pct(steady, 0.5);
  return { steady: st, rounds: [...by].map(([round, r]) => ({ round, max: Math.max(...r.early), over: Math.max(...r.early) - st })) };
}

export function fmtDev(d) {
  const f = (x) => (Number.isFinite(x) ? x.toFixed(2) : '-');
  return `all n=${d.n} mean ${f(d.mean)} p95 ${f(d.p95)} m | moving n=${d.nMove} mean ${f(d.meanMove)} p95 ${f(d.p95Move)} m | best-fit delay ${d.lag} ms, residual mean ${f(d.resid)} p95 ${f(d.residP95)} m | snaps>0.6m ${d.snaps}`;
}
