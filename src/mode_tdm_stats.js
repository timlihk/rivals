// Team Deathmatch per-player stats for the end screen: damage, headshots and accuracy of every human and bot
// (pure maths in match_stats.js). Mixed into Game.
//   damage    the victim's owner credits the hp a hit really took to the shooter (_statHit, from game.hit)
//   shots     the shooter's owner counts them: the local player's arsenal (tdm.stats + the live counters),
//             the host's bots (_statShot from bot_aim.js, hits from game.hit, one per shot)
//   clients   send their totals to the host ('ps', cumulative) when they change, at most every STAT_EVERY s,
//             right before reporting their own death, and once more when the match ends
//   host      keeps every report; its 'end' carries the rows (st); late reports (the last shots before the end)
//             go out as one more 'sc' with st, so every client ends with the same table
import { TEAM } from './config_team.js';
import { addDamage, countShot, countHit, shotTotals, psMsg, psChanged, statRows } from './match_stats.js';

const STAT_EVERY = 1;       // s between a client's reports
const STAT_GRACE = 3;       // s after the end the host still takes reports
const STAT_RESEND = 300;    // ms the host gathers late reports before sending the rows again

// at most TEAM.scRowsMax rows (a guest refuses more, and with them the whole 'end'): after many human / bot
// replacements the combatants still in the roster keep theirs, then the newest of the others; the oldest
// leavers' rows go first. present: their ids; the scoreboard keeps leavers' rows until the next snapshot,
// so it alone cannot say who is still playing (mode_tdm_score.js _tdmSnapshot).
function fitRows(T, ids, present) {
  if (ids.length <= TEAM.scRowsMax) return ids;
  const board = new Set(Object.keys(T.score.tab).map(Number));
  const newest = [...ids].reverse(); // ids arrive oldest first (the names, then the scoreboard rows)
  const tier = (id) => (present.has(id) ? 0 : board.has(id) ? 1 : 2);
  return [0, 1, 2].flatMap((t) => newest.filter((id) => tier(id) === t)).slice(0, TEAM.scRowsMax);
}

export class TdmStatsPart {
  // game.hit on combatant c (hp0 / alive0: before the hit)
  _statHit(c, shooterId, zone, hp0, alive0) {
    const T = this.tdm, R = this.roster, e = c.ent;
    if (!T || T.over || this.state !== 'live' || !alive0 || !R.hostile(shooterId, c.id)) return;
    const s = R.get(shooterId);
    if (s && s.kind === 'bot' && R.isMine(shooterId)) T.shots = countHit(T.shots, shooterId, zone === 'head');
    // damage counts against enemies only: with friendly fire on, hurting a teammate is not DMG (nor Heavy Hitter)
    if (R.isMine(c.id) && !e.remote && R.hostile(shooterId, c.id, false)) T.dmgTo = addDamage(T.dmgTo, shooterId, hp0 - Math.max(0, e.hp), c.id);
  }

  // a shot of an AI bot run here
  _statShot(id) {
    const T = this.tdm;
    if (T && !T.over && this.state === 'live') T.shots = countShot(T.shots, id);
  }

  // the local player's totals over the whole match (the arsenal's counters start again at each life)
  _statLocal() {
    const s = this.tdm.stats, a = this.arsenal;
    return { sh: s.shots + a.shots, hi: s.hits + a.hits, hd: s.heads + a.heads };
  }

  // a client's report to the host; force: now (its death, the end), else when changed and due
  _statReport(force) {
    const T = this.tdm;
    if (!T || !T.online || this.isHost || !this.mp) return;
    const now = this.time;
    if (!force && now - T.psAt < STAT_EVERY) return;
    const m = psMsg(this._statLocal(), T.dmgTo, (this.roster?.list ?? []).map((c) => c.id));
    if (!psChanged(T.psLast, m)) return;
    T.psLast = m; T.psAt = now;
    this.net.send(m);
  }

  // host: a client's report (cleaned, sender checked: f speaks for itself)
  _onStatReport(d, f) {
    const T = this.tdm;
    if (!T || !this.isHost || (!this.roster.get(f) && !T.names.has(f))) return;
    if (T.over && performance.now() - T.over.at > STAT_GRACE * 1000) return;
    T.reports = { ...T.reports, [f]: { sh: d.sh, hi: d.hi, hd: d.hd, dm: d.dm } };
    if (!T.over || T.stResend) return;
    T.stResend = setTimeout(() => { T.stResend = null; this._statResend(T); }, STAT_RESEND);
  }

  // host, after the end: the rows again (one 'sc' with st) if late reports changed them
  _statResend(T) {
    if (this.tdm !== T || !this.isHost) return;
    const st = this._statRows();
    const mx = this._meExtraRows?.();
    if (JSON.stringify(st) === JSON.stringify(T.st) && JSON.stringify(mx) === JSON.stringify(T.mx)) return;
    T.st = st;
    T.mx = mx;
    if (T.online) this.net.send({ t: 'sc', ...this._tdmSnapshot(), st, ...(mx ? { mx } : {}) });
    this._statShow();
  }

  // the rows [id, dmg, shots, hits, heads]: built here on the host (and offline), the host's on a client
  _statRows() {
    const T = this.tdm;
    if (!this.isHost) return T.st;
    const me = this.myId, present = new Set((this.roster?.list ?? []).map((c) => c.id));
    const ids = fitRows(T, [...new Set([...T.names.keys(), ...Object.keys(T.score.tab).map(Number)])], present);
    const shots = {};
    for (const id of ids) shots[id] = id === me ? this._statLocal() : shotTotals(T.shots, id);
    return statRows({ ids, own: T.dmgTo, shots, reports: T.reports });
  }

  // a client: the host's rows (from its 'end' or a later 'sc'); the end screen shows them
  _statTake(st) {
    const T = this.tdm;
    if (!T || !st) return;
    T.st = st;
    this._statShow();
  }

  _statShow() { if (this.tdm && this.tdm.over && this.state === 'matchEnd') this._tdmEndScreen(); }
}
