// Personal-best storage, strict validation on load, and highlight-line comparison (pure, no DOM).
import { MATCHEND } from './config_matchend.js';
import { mt, detectMatchendLang } from './matchend_text.js';
import { formatDist, formatDuration } from './matchend_stats.js';

const MODES = ['duel', 'tdm', 'hold', 'ctf', 'coop'];
const MODE_LABEL = { duel: 'modeDuel', tdm: 'modeTdm', hold: 'modeHold', ctf: 'modeCtf', coop: 'modeCoop' };
const STAT_BOUNDS = Object.freeze({
  kills: MATCHEND.pbMaxStat,
  dmg: MATCHEND.pbMaxStat,
  acc: 100,
  heads: MATCHEND.pbMaxStat,
  longest: MATCHEND.pbMaxDistM,
  bestStreak: MATCHEND.pbMaxStat,
  aliveS: MATCHEND.pbMaxTimeS,
  assists: MATCHEND.pbMaxStat,
});
const COMPARE_ORDER = ['kills', 'longest', 'bestStreak', 'dmg', 'acc', 'heads', 'assists', 'aliveS'];

const own = (o, k) => !!o && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
const validInt = (v, hi) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= hi ? v : 0);

function emptyBest() {
  return { kills: 0, dmg: 0, acc: 0, heads: 0, longest: 0, bestStreak: 0, aliveS: 0, assists: 0 };
}

function emptyBucket() {
  return { matches: 0, wins: 0, best: emptyBest() };
}

export function emptyPersonalBests() {
  return {
    v: MATCHEND.pbVersion,
    matches: 0,
    wins: 0,
    best: emptyBest(),
    byMode: Object.fromEntries(MODES.map((m) => [m, emptyBucket()])),
  };
}

function cleanBest(raw) {
  const out = emptyBest();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const k of Object.keys(STAT_BOUNDS)) {
    if (own(raw, k)) out[k] = validInt(raw[k], STAT_BOUNDS[k]);
  }
  return out;
}

function cleanBucket(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyBucket();
  const matches = own(raw, 'matches') ? validInt(raw.matches, MATCHEND.pbMaxMatches) : 0;
  const wins = Math.min(matches, own(raw, 'wins') ? validInt(raw.wins, MATCHEND.pbMaxMatches) : 0);
  return { matches, wins, best: cleanBest(own(raw, 'best') ? raw.best : null) };
}

// Parse and strictly validate stored personal bests (JSON string or object). Never throws.
export function validatePersonalBests(raw) {
  let obj = raw;
  if (typeof raw === 'string') {
    if (!raw || raw.length > 32768) return emptyPersonalBests();
    try { obj = JSON.parse(raw); } catch { return emptyPersonalBests(); }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return emptyPersonalBests();
  if (!own(obj, 'v') || obj.v !== MATCHEND.pbVersion) return emptyPersonalBests();
  const matches = own(obj, 'matches') ? validInt(obj.matches, MATCHEND.pbMaxMatches) : 0;
  const wins = Math.min(matches, own(obj, 'wins') ? validInt(obj.wins, MATCHEND.pbMaxMatches) : 0);
  const byModeRaw = own(obj, 'byMode') && obj.byMode && typeof obj.byMode === 'object' && !Array.isArray(obj.byMode) ? obj.byMode : {};
  const byMode = {};
  for (const m of MODES) byMode[m] = cleanBucket(own(byModeRaw, m) ? byModeRaw[m] : null);
  return {
    v: MATCHEND.pbVersion,
    matches,
    wins,
    best: cleanBest(own(obj, 'best') ? obj.best : null),
    byMode,
  };
}

function defaultStorage() {
  try { return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null; } catch { return null; }
}

export function loadPersonalBests(storage = defaultStorage()) {
  if (!storage || typeof storage.getItem !== 'function') return emptyPersonalBests();
  try {
    return validatePersonalBests(storage.getItem(MATCHEND.pbStorageKey));
  } catch {
    return emptyPersonalBests();
  }
}

export function savePersonalBests(pb, storage = defaultStorage()) {
  if (!storage || typeof storage.setItem !== 'function') return false;
  try {
    const clean = validatePersonalBests(pb);
    storage.setItem(MATCHEND.pbStorageKey, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

const capped = (key, v) => Math.min(MATCHEND.pbMatchCap[key], validInt(Math.round(Number(v) || 0), STAT_BOUNDS[key]));

function matchAcc(s) {
  const shots = validInt(Math.round(Number(s?.shots) || 0), MATCHEND.pbMaxStat);
  const hits = Math.min(shots, validInt(Math.round(Number(s?.hits) || 0), MATCHEND.pbMaxStat));
  return shots >= MATCHEND.pbMinShotsAcc ? Math.round((hits / shots) * 100) : 0;
}

// this match's values, each capped to what one honest match can reach (MATCHEND.pbMatchCap)
function extractMatchBest(s) {
  return {
    kills: capped('kills', s?.k ?? s?.kills),
    dmg: capped('dmg', s?.dmg ?? s?.damage),
    acc: validInt(matchAcc(s), 100),
    heads: capped('heads', s?.heads ?? s?.headshots),
    longest: capped('longest', s?.longest),
    bestStreak: capped('bestStreak', s?.bestStreak),
    aliveS: capped('aliveS', s?.aliveS),
    assists: capped('assists', s?.a ?? s?.assists),
  };
}

function mergeBest(prev, cur) {
  const out = {};
  for (const k of Object.keys(STAT_BOUNDS)) out[k] = Math.max(prev[k] || 0, cur[k] || 0);
  return out;
}

function fmtStatVal(key, val, lang) {
  if (key === 'acc') return val + '%';
  if (key === 'longest') return formatDist(val, lang);
  if (key === 'aliveS') return formatDuration(val);
  return String(val);
}

function modeName(mode, lang) {
  return mt(MODE_LABEL[mode] || 'modeTdm', null, lang);
}

// Compare this match against previous personal bests (pure, immutable) and build a localized highlight line.
export function evaluatePersonalBest(prevPbRaw, matchStats, opts = {}) {
  const prevPb = validatePersonalBests(prevPbRaw);
  const mode = MODES.includes(opts.mode) ? opts.mode : 'tdm';
  const lang = opts.lang || detectMatchendLang();
  const won = !!opts.won;
  const cur = extractMatchBest(matchStats || {});
  const modePrev = prevPb.byMode[mode];
  const isFirst = modePrev.matches === 0;

  const nextBucket = {
    matches: Math.min(MATCHEND.pbMaxMatches, modePrev.matches + 1),
    wins: Math.min(MATCHEND.pbMaxMatches, modePrev.wins + (won ? 1 : 0)),
    best: mergeBest(modePrev.best, cur),
  };
  const nextPb = {
    v: MATCHEND.pbVersion,
    matches: Math.min(MATCHEND.pbMaxMatches, prevPb.matches + 1),
    wins: Math.min(MATCHEND.pbMaxMatches, prevPb.wins + (won ? 1 : 0)),
    best: mergeBest(prevPb.best, cur),
    byMode: { ...prevPb.byMode, [mode]: nextBucket },
  };

  const keys = mode === 'duel' ? COMPARE_ORDER.filter((k) => k !== 'assists') : COMPARE_ORDER;
  const records = [];
  const tied = [];
  if (!isFirst) {
    for (const key of keys) {
      const val = cur[key], prev = modePrev.best[key] || 0;
      if (val > 0 && val > prev) records.push({ key, value: val, prev, delta: val - prev });
      else if (val > 0 && val === prev) tied.push({ key, value: val });
    }
  }

  const sep = lang === 'zh' ? ' · ' : ' · ';
  const mLabel = modeName(mode, lang);
  let highlight;

  if (isFirst) {
    const bits = [];
    for (const key of ['kills', 'dmg', 'acc', 'longest', 'aliveS']) {
      if (cur[key] > 0 && bits.length < 2) {
        bits.push(mt('pbItemTied', { label: mt('stat_' + key, null, lang), val: fmtStatVal(key, cur[key], lang) }, lang));
      }
    }
    const summary = bits.length ? bits.join(sep) : mt('pbFirstFallback', null, lang);
    highlight = {
      kind: 'first',
      badge: mt('pbBadgeFirst', null, lang),
      text: mt('pbFirstText', { mode: mLabel, summary }, lang),
    };
  } else if (records.length > 0) {
    const items = records.slice(0, 2).map((r) => mt('pbItemNew', {
      label: mt('stat_' + r.key, null, lang),
      val: fmtStatVal(r.key, r.value, lang),
      prev: fmtStatVal(r.key, r.prev, lang),
    }, lang)).join(sep);
    highlight = {
      kind: 'new_pb',
      badge: mt('pbBadgeNew', null, lang),
      text: mt('pbNewText', { items }, lang),
    };
  } else if (tied.length > 0) {
    const items = tied.slice(0, 2).map((r) => mt('pbItemTied', {
      label: mt('stat_' + r.key, null, lang),
      val: fmtStatVal(r.key, r.value, lang),
    }, lang)).join(sep);
    highlight = {
      kind: 'tied_pb',
      badge: mt('pbBadgeTied', null, lang),
      text: mt('pbTiedText', { mode: mLabel, items }, lang),
    };
  } else {
    // Pick up to 2 stats where the player came closest to their personal best (or had positive activity)
    const ranked = keys
      .map((k) => ({ key: k, val: cur[k], best: modePrev.best[k] || 0 }))
      .filter((x) => x.best > 0 && x.val > 0)
      .sort((a, b) => (b.val / b.best) - (a.val / a.best));
    const picks = ranked.slice(0, 2);
    const items = picks.length
      ? picks.map((x) => mt('pbItemVsBest', {
          label: mt('stat_' + x.key, null, lang),
          val: fmtStatVal(x.key, x.val, lang),
          best: fmtStatVal(x.key, x.best, lang),
        }, lang)).join(sep)
      : mt('pbFirstFallback', null, lang);
    highlight = {
      kind: 'progress',
      badge: mt('pbBadgeProgress', null, lang),
      text: mt('pbProgressText', { mode: mLabel, n: nextBucket.matches, items }, lang),
    };
  }

  return { nextPb, records, tied, isFirst, highlight };
}
