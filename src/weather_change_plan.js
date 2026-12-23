// Weather changes, the pure part (no THREE / DOM): the host's choice to a wire mode, the seeded schedule every
// player derives from the same (seed, mode, starting weather), and the blend at a moment of the match.
//   changeMode(choice, mapKey, C, wx)   'auto' | 'off' | 'mild' | 'stormy' -> wire mode 0 | 1 | 2
//   withChange(w, settings, mapKey)     a picked weather { wx, ws } plus wc (and CLEAR when "start clear")
//   cleanWc(v)                          a wire value from the network: 0 | 1 | 2, anything else 0
//   changeSchedule(seed, wc, start)     [{ t, key, trans }]: from t the weather turns to key over trans s
//   changeAt(sched, t)                  { a, b, k }: blend k 0..1 from preset a to b at match second t
import { WX_CHANGE } from './config_weather_change.js';
import { seeded } from './mathx.js';

const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
const SALT = 0x51ed2701;

export function changeMode(choice, mapKey, C = WX_CHANGE, wx = '') {
  const auto = choice === 'auto' || !own(C.wire, choice);
  if (auto && C.autoFixed.includes(wx)) return 0;
  const c = auto ? (own(C.mapDefault, mapKey) ? C.mapDefault[mapKey] : 'off') : choice;
  return C.wire[c] || 0;
}

export const cleanWc = (v) => (v === 1 || v === 2 ? v : 0);
export const cleanChoice = (v) => (WX_CHANGE.choices.includes(v) ? v : 'auto');

// The host's pick for a match: the resolved weather and seed, the change mode, and CLEAR as the start when the
// host asked for that and the weather is going to change. A weather that cannot change sends wc 0.
export function withChange(w, settings, mapKey, C = WX_CHANGE) {
  let wc = changeMode(cleanChoice(settings && settings.wxChange), mapKey, C, w.wx);
  const wx = wc && settings && settings.wxStartClear === true ? 'clear' : w.wx;
  if (!C.bases.includes(wx)) wc = 0;
  return { ...w, wx, wc };
}

const span = (rnd, [a, b]) => a + rnd() * (b - a);

function nextKey(rnd, from, plan, C) {
  const opts = (C.next[from] || []).filter((k) => plan.weight[k] > 0);
  if (!opts.length) return from;
  const total = opts.reduce((s, k) => s + plan.weight[k], 0);
  let r = rnd() * total;
  for (const k of opts) { r -= plan.weight[k]; if (r <= 0) return k; }
  return opts[opts.length - 1];
}

export function changeSchedule(seed, wc, start, C = WX_CHANGE) {
  const plan = C.plan[cleanWc(wc)];
  const out = [{ t: 0, key: start, trans: 0 }];
  if (!plan || !C.bases.includes(start)) return out;
  const rnd = seeded((seed ^ SALT) >>> 0);
  let t = span(rnd, plan.first), key = start;
  while (t < C.horizon) {
    const to = nextKey(rnd, key, plan, C);
    if (to === key) break;
    const trans = span(rnd, plan.trans);
    out.push({ t, key: to, trans });
    key = to;
    t += trans + span(rnd, plan.hold);
  }
  return out;
}

const smoother = (x) => x * x * x * (x * (x * 6 - 15) + 10);

export function changeAt(sched, t) {
  let lo = 0, hi = sched.length - 1;
  const tt = Number.isFinite(t) ? Math.max(0, t) : 0;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (sched[mid].t <= tt) lo = mid; else hi = mid - 1; }
  const s = sched[lo];
  if (lo === 0 || tt >= s.t + s.trans) return { a: s.key, b: s.key, k: 0 };
  return { a: sched[lo - 1].key, b: s.key, k: smoother((tt - s.t) / s.trans) };
}

// Ground wetness one step toward the weather's: wets quickly, dries slowly (exponential, time constants in C).
export function stepWet(now, target, dt, C = WX_CHANGE) {
  if (!(dt > 0) || !Number.isFinite(now)) return target;
  const tau = target > now ? C.wetRise : C.wetDry;
  return target + (now - target) * Math.exp(-dt / tau);
}

// The change fields of a match start message: none for fixed weather (the message stays what it always was),
// else wc and, when the host stamped one, wt (the shared-clock ms the schedule counts from).
export function wireChange(o) {
  const wc = cleanWc(o && o.wc);
  if (!wc) return {};
  return Number.isFinite(o.wt) ? { wc, wt: o.wt } : { wc };
}

// Is an incoming message's wc / wt well formed (absent counts as fine: a host on an older build)?
const isTs = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1e15;
export function validChange(d) {
  if (d.wc !== undefined && cleanWc(d.wc) !== d.wc) return false;
  return d.wt === undefined || isTs(d.wt);
}

// May a page count the schedule from the host's start time wt, given its shared clock now (ms)? Outside the
// window (a wrong clock, a hostile value) the page counts on its own match time instead.
export function usableStart(wt, now, C = WX_CHANGE) {
  return isTs(wt) && Number.isFinite(now) && wt - now <= C.wtAheadMs && now - wt <= C.wtBehindMs;
}

// The change fields read from a validated message into the match state.
export const readChange = (d) => (cleanWc(d.wc) ? { wc: d.wc, wt: isTs(d.wt) ? d.wt : undefined } : { wc: 0 });
