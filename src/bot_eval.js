// Pure goal evaluators for the AI (no THREE / DOM). Each evaluator scores how much a goal is wanted
// right now from a plain context snapshot; the brain runs the best one (with a little hysteresis).
//
// ctx fields:
//   visible   - the opponent is in sight and noticed this frame
//   spotted   - the opponent has been noticed (combat awareness)
//   memValid, memSeen, memAge (s), memConf (0..1), memReached - the memory record
//   sinceSeen (s) - since anything was sensed, sinceVisible (s) - since a line of sight, sinceHurt (s)
//   hpFrac (0..1), reloading, ammoFrac (0..1 of the current magazine), suppression (0..1+)
//   inCover   - standing at a spot the remembered threat cannot see
//   huntLeft  (s of searching left), retreated - already retreated during this fight
//   far       - VETERAN / ELITE: the opponent is well beyond the range of the weapon it fights with
import { AI as A } from './config.js';
import { AI_TEAM } from './config_bot_team.js';
import { BOT_HOOKS, BOT_TUNING } from './bot_hooks.js';

export const GOALS = ['patrol', 'investigate', 'hunt', 'engage', 'cover', 'peek', 'retreat'];

const threat = (c) => c.memValid && c.memSeen && c.sinceSeen < A.threatRecent;

export const EVALUATORS = {
  patrol: () => A.evalPatrol,
  investigate: (c) => (c.memValid && !c.visible && !c.memReached ? A.evalInvestigateBase + A.evalInvestigateConf * c.memConf : 0),
  hunt: (c) => (c.memValid && c.memReached && !c.visible && c.huntLeft > 0 ? A.evalHunt : 0),
  engage: (c, D) => {
    if (c.visible && c.spotted) return A.evalEngageVis;
    // Spotted, but no line of sight for a moment: evalEngageLkp clears investigate's usual score, so a bot that has
    // just seen the enemy keeps fighting from where it stands instead of walking to the spot it left. After
    // a real sight line has been gone for loseSight s this drops to nought and investigate takes over -
    // without that cut-off a bot that keeps glimpsing the enemy shuffles between peek spots and never
    // finishes the fight (measured: a duel round that lasted 145 s against an idle opponent).
    if (c.spotted && c.memSeen && c.sinceVisible < (D && BOT_HOOKS.alertRealism ? (D.loseSight ?? A.loseSight) : A.loseSight)) return A.evalEngageLkp;
    return 0;
  },
  cover: (c, D) => {
    if (!threat(c) && !c.visible && !c.underUnseenFire && !c.underFire) return 0;
    let s = 0;
    if (c.reloading || c.ammoFrac <= 0) s = A.evalCoverReload;
    if (c.underFire && !c.inCover && c.memValid) s = Math.max(s, A.evalCoverFire);
    if (c.underUnseenFire) s = Math.max(s, A.evalCoverUnseen);
    if (BOT_HOOKS.alertRealism) {
      if (!c.inCover && c.hpFrac < (D.hurtCoverHp ?? 0.45) && c.sinceHurt < (D.hurtCoverTime ?? 2.5)) s = Math.max(s, A.evalCoverHurt);
    } else if (c.hpFrac < 0.45 && c.sinceHurt < 2.5) s = Math.max(s, 0.8);
    if (D.cover >= A.evalCoverMinSkill && !c.inCover && c.hpFrac < A.evalCoverWoundedHp && c.sinceHurt < A.evalCoverWoundedTime) s = Math.max(s, A.evalCoverWounded);
    if (D.cover >= A.evalCoverMinSkill && !c.inCover && c.visible && (c.exposedT || 0) > BOT_TUNING.exposedCoverT && (c.burstsDone || 0) >= A.evalCoverExposedBursts) s = Math.max(s, A.evalCoverExposed);
    s = Math.max(s, Math.min(1, (c.suppression - A.suppressCover) * A.evalCoverSuppressGain));
    // far out of range and not under fire: reload on the way in instead of hiding
    if (c.far && c.sinceHurt > A.evalCoverFarHurt && c.suppression < A.suppressCover) s *= A.evalCoverFarMul;
    return s * D.cover;
  },
  peek: (c) => {
    if (!c.inCover || c.visible || c.reloading || c.ammoFrac < A.evalPeekAmmo || c.suppression > A.evalPeekSuppress) return 0;
    return c.memValid && c.memAge < A.evalPeekAge ? A.evalPeekScore : 0;
  },
  retreat: (c, D) => {
    if (c.retreated || !(threat(c) || c.visible || c.underUnseenFire)) return 0;
    if (c.underFire && !D.simple && !c.inCover && c.ammoFrac <= AI_TEAM.reloadFraction) return A.evalRetreatUrgent;
    if (c.underFire && c.hpFrac < BOT_TUNING.retreatHealth && !c.inCover) return A.evalRetreatUrgent;
    return c.hpFrac * 100 < D.retreatHp ? A.evalRetreatLow : 0;
  },
};

// Score every goal into out[name] and return the best goal name. `current` keeps a small bonus so the
// bot does not flicker between two nearly equal goals.
export function chooseGoal(ctx, D, current, out, hysteresis = A.evalHysteresis) {
  let best = 'patrol', bs = -1;
  for (let i = 0; i < GOALS.length; i++) {
    const name = GOALS[i];
    let s = EVALUATORS[name](ctx, D);
    if (out) out[name] = s;
    if (name === current && s > 0) s += hysteresis;
    if (s > bs) { bs = s; best = name; }
  }
  return best;
}

// Should a VETERAN / ELITE bot close in on the opponent ('far': beyond approachFar x the range it wants to
// fight at), or climb to them ('climb': they stand climbDy m or more above it and it fights at close / mid
// range)? dist m, dy m the opponent is above the bot, pref m (AI_RANGE of its fighting weapon), roll 0..1.
// A level with advance 0 never does either. Returns 'far' | 'climb' | null.
export function approachMode(dist, dy, pref, D, roll) {
  if (!(D.advance > 0) || roll >= D.advance) return null;
  if (dist > pref * A.approachFar + 3) return 'far';
  if (dy > A.climbDy && pref < 25 && dist < 45) return 'climb';
  return null;
}
