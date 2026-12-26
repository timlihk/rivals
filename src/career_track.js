// The career on a running page: follows the match the game is in, keeps its goal and the things only
// this page sees (a friend lifted up, a leader beaten), and settles the match once at its end.
//   update(dt)            every HUD frame: a new match picks a goal; the goal's count is shown as it moves
//   note('revive'|'boss') something of this match that no table carries
//   finish(row, o)        the end screen asks: -> the model src/career_view.js draws, or null. Safe to call again for
//                         the same match (a late table from the host): the profile is counted once.
import { CAREER } from './config_career.js';
import { applyMatch, applyDrill, rankOf } from './career_rules.js';
import { CAREER_CLASSES } from './config_career.js';
import { pickGoal, goalProgress } from './career_goals.js';
import { readCareer, writeCareer } from './career_store.js';
import { GoalHud } from './hud_goal.js';
import { goalText } from './career_text.js';

const LIVE = new Set(['countdown', 'live', 'roundEnd']);
// the first-match controls guide (src/hud_coach.js) is on screen
const coachShowing = () => { const c = typeof document !== 'undefined' && document.getElementById('coach'); return !!c && !c.classList.contains('hidden'); };

export class CareerTracker {
  constructor(game) {
    this.game = game; this.career = readCareer(); this.key = ''; this.goal = null; this.notes = { revive: 0, boss: 0, lift: 0 }; this.classes = {}; this.kills = 0; this.humans = 1;
    this.done = false; this.have = -1; this.settled = null; this.hud = null; this.listeners = new Set();
  }

  get on() { return CAREER.on; }
  onChange(fn) { this.listeners.add(fn); }

  _mode() { const g = this.game; return g.tdm ? (['hold', 'ctf', 'coop'].includes(g.mode) ? g.mode : 'tdm') : 'duel'; }
  _counts() { const g = this.game; return !!g._me && !(g.tdm && (g.tdm.practice || g.tdm.yard)) && !g.manual; } // practice is not a match
  _humans() { return Math.max(1, (this.game.roster?.list || []).filter((c) => c.kind !== 'bot').length); }
  // an enemy beaten goes to the class of the weapon in hand (the tabs of the weapon picker)
  _classKill(n) {
    const a = this.game.arsenal, cat = a?.states?.[a.current]?.def?.cat;
    if (n > 0 && CAREER_CLASSES.includes(cat)) this.classes = { ...this.classes, [cat]: (this.classes[cat] || 0) + n };
  }

  _begin(key) {
    const g = this.game, mode = this._mode();
    this.key = key; this.notes = { revive: 0, boss: 0, lift: 0 }; this.classes = {}; this.kills = 0; this.done = false; this.have = -1; this.settled = null;
    this.humans = this._humans(); // a friend in the room at the start: co-op offers the goals for two
    this.goal = pickGoal({ mode, seq: this.career.matches, bestWave: Math.max(this.career.bestWave, g.coop?.best?.wave || 0), humans: this.humans });
    if (!this.hud && typeof document !== 'undefined') this.hud = new GoalHud(document);
    this.hud?.show(goalText(this.goal, { have: 0, need: this.goal.need }), CAREER.goal.showS, false);
  }

  _live(over, row, won) {
    const g = this.game, snap = g.hud?.medals?.snapshot?.() || {}, r = row || {};
    return {
      kills: Math.max(snap.kills || 0, r.k || 0), heads: Math.max(snap.heads || 0, r.heads || 0), bestStreak: Math.max(snap.bestStreak || 0, r.bestStreak || 0),
      medals: snap.medals || {}, shots: Math.max(snap.shots || 0, r.shots || 0), hits: Math.max(snap.hits || 0, r.hits || 0),
      wave: g.coop ? g.coop.st.wave : 0, bosses: this.notes.boss, lifts: this.notes.lift, won: !!won, over: !!over,
    };
  }

  update(dt) {
    const g = this.game, key = g._me ? g._me.key : '';
    if (!this.on) return;
    if (!LIVE.has(g.state) || !this._counts()) { this.hud?.frame(dt, false); return; }
    if (key && key !== this.key) this._begin(key);
    if (!this.goal) return;
    const live = this._live(false), p = goalProgress(this.goal, live);
    if (live.kills > this.kills) this._classKill(live.kills - this.kills);
    this.kills = live.kills;
    if (p.done && !this.done) {
      this.done = true;
      this.hud?.show(goalText(this.goal, p, true), CAREER.goal.doneS, true);
      g.audio?._toUi?.(() => [784, 988, 1319].forEach((f0, i) => g.audio.tone({ f0, dur: 0.22, gain: 0.15, type: 'triangle', delay: i * 0.1 })));
    } else if (!this.done && p.have !== this.have && this.have >= 0 && p.have > 0) this.hud?.show(goalText(this.goal, p), CAREER.goal.noteS, false);
    this.have = p.have;
    this.hud?.frame(dt, g.state === 'live' || g.state === 'countdown', coachShowing());
  }

  note(kind) { if (Object.hasOwn(this.notes, kind)) this.notes = { ...this.notes, [kind]: this.notes[kind] + 1 }; }

  finish(row, { mode, won, map, humans } = {}) {
    const g = this.game, key = g._me ? g._me.key : '';
    if (!this.on || !key || !this._counts() || (g.tdm && g.tdm.practice)) return null;
    if (key !== this.key) this._begin(key); // a match that ended before a HUD frame saw it
    this.hud?.frame(0, false);
    if (!this.settled || this.settled.key !== key) this.settled = { key, before: this.career };
    const live = this._live(true, row, won), p = goalProgress(this.goal, live), r = row || {};
    if (live.kills > this.kills) { this._classKill(live.kills - this.kills); this.kills = live.kills; } // the kill that ended the match
    const run = {
      mode: mode || this._mode(), map, won: !!won, kills: live.kills, heads: live.heads, assists: r.a || 0, shots: live.shots, hits: live.hits,
      bestStreak: live.bestStreak, medals: live.medals, wave: live.wave, cleared: Math.max(0, live.wave - (won && g.coop ? 0 : 1)), revives: this.notes.revive, bosses: this.notes.boss,
      humans: Math.max(humans || 1, this.humans), goal: { id: this.goal.id, done: this.done || p.done }, classes: this.classes, lifts: this.notes.lift,
    };
    const out = applyMatch(this.settled.before, run);
    this.career = writeCareer(out.career);
    for (const fn of this.listeners) fn(this.career);
    return { ...out, goal: { ...this.goal, ...p, done: run.goal.done, text: goalText(this.goal, { ...p, have: run.goal.done ? this.goal.need : p.have }) } };
  }

  // a practice drill done in the yard (src/hud_practice.js): kept at once, no stars -> { fresh, stickers }
  drill(id) {
    const out = applyDrill(this.career, id);
    if (out.fresh) { this.career = writeCareer(out.career); for (const fn of this.listeners) fn(this.career); }
    return out;
  }

  rank() { return rankOf(this.career.stars); }
  debug() { return { career: this.career, goal: this.goal, done: this.done, have: this.have, notes: this.notes, key: this.key }; }
}
