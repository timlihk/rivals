// Match-end award selection (pure: no DOM, no THREE).
// Rules:
//   - Bots and humans are both eligible for main awards.
//   - No player ever gets more than MATCHEND.maxAwardsPerPlayer (2) awards.
//   - Every human player (and especially a struggling beginner with 0 kills) who received
//     no main award gets one true, positive encouraging award backed by a real fact from their match.
import { MATCHEND } from './config_matchend.js';
import { mt, detectMatchendLang } from './matchend_text.js';
import { formatAcc, formatDist, formatDuration, normalizeRow } from './matchend_stats.js';

function tieCmp(a, b) {
  return (b.dmg - a.dmg) || (a.d - b.d) || (b.k - a.k) || (a.id - b.id);
}

// Find the true leader (or a tied co-leader) who is still under the 2-award cap.
// Never awards a comparative "most/best X" title to a runner-up who was beaten on that metric.
function pickBest(rows, counts, metricFn, qualifyFn, tieFn = tieCmp) {
  let topScore = -Infinity;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!qualifyFn(r)) continue;
    const sc = metricFn(r);
    if (Number.isFinite(sc) && sc > topScore) topScore = sc;
  }
  if (!Number.isFinite(topScore)) return null;
  let best = null;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if ((counts[r.id] || 0) >= MATCHEND.maxAwardsPerPlayer) continue;
    if (!qualifyFn(r)) continue;
    const sc = metricFn(r);
    if (sc !== topScore) continue;
    if (!best || tieFn(r, best) < 0) best = r;
  }
  return best;
}

function makeAward(id, r, proof, lang, encouraging = false) {
  return {
    id,
    playerId: r.id,
    playerName: r.name,
    team: r.team,
    bot: r.bot,
    me: r.me,
    title: mt('aw_' + id, null, lang),
    proof,
    encouraging,
  };
}

function sharpProof(r, lang) {
  const acc = formatAcc(r.hits, r.shots, r.acc);
  if (r.shots > 0) return mt('proof_sharpShooter', { acc, hits: r.hits, shots: r.shots }, lang);
  return mt('proof_sharpShooterPct', { acc }, lang);
}

// Build one true, specific, positive award for a player who didn't win a main award.
function buildEncouragingAward(r, mode, lang) {
  if (r.a >= 1) {
    return makeAward('teamSpirit', r, (r.a === 1 ? mt('proof_teamSpiritAssistOne', null, lang) : mt('proof_teamSpiritAssist', { a: r.a }, lang)), lang, true);
  }
  if (mode === 'ctf' && r.cap + r.def > 0) { // CTF rows: def = flag returns (src/matchend_ctf.js)
    return makeAward('teamSpirit', r, mt('proof_teamSpiritCtf', { cap: r.cap, ret: r.def }, lang), lang, true);
  }
  if (mode === 'hold' && (r.cap + r.def > 0 || r.holdS >= 5)) {
    return makeAward('teamSpirit', r, mt('proof_teamSpiritHold', { cap: r.cap, time: formatDuration(r.holdS) }, lang), lang, true);
  }
  if (r.heads >= 1) {
    return makeAward('onTarget', r, mt('proof_onTargetHead', { heads: r.heads, hits: Math.max(r.hits, r.heads) }, lang), lang, true);
  }
  if (r.hits >= 1 && r.dmg > 0) {
    return makeAward('onTarget', r, mt('proof_onTargetHits', { hits: r.hits, dmg: r.dmg }, lang), lang, true);
  }
  if (r.dmg > 0) {
    return makeAward('teamSpirit', r, mt('proof_teamSpiritDmg', { dmg: r.dmg }, lang), lang, true);
  }
  if (r.shots >= MATCHEND.minShotsBrave) {
    return makeAward('boldFighter', r, mt('proof_boldFighter', { shots: r.shots }, lang), lang, true);
  }
  if (r.aliveS >= MATCHEND.minAliveSteady) {
    return makeAward('steadyHand', r, mt('proof_steadyHand', { time: formatDuration(r.aliveS) }, lang), lang, true);
  }
  // never a count of deaths: the award must not remind a struggling player how often they fell
  const proof = mt(r.d > 0 ? 'proof_neverGaveUpDeaths' : 'proof_neverGaveUpStay', null, lang);
  return makeAward('neverGaveUp', r, proof, lang, true);
}

// Pick match awards from normalized (or raw) rows.
// opts: { mode: 'duel'|'tdm'|'hold'|'ctf', localId, lang }
export function pickAwards(rawRows, opts = {}) {
  const lang = opts.lang || detectMatchendLang();
  const mode = opts.mode || 'tdm';
  const localId = opts.localId;
  const rows = (Array.isArray(rawRows) ? rawRows : []).map(normalizeRow).filter(Boolean);
  if (!rows.length) return { awards: [], byPlayer: {} };

  const counts = {};
  const awards = [];
  const grant = (aw) => {
    if (!aw) return false;
    if ((counts[aw.playerId] || 0) >= MATCHEND.maxAwardsPerPlayer) return false;
    counts[aw.playerId] = (counts[aw.playerId] || 0) + 1;
    awards.push(aw);
    return true;
  };

  // 1. Sharpest Shooter (accuracy; prefers players who fired >= minShotsAccuracy)
  const hasMinShots = rows.some((r) => r.shots >= MATCHEND.minShotsAccuracy && r.acc != null && r.acc > 0);
  const sharp = pickBest(
    rows, counts,
    (r) => (r.acc != null ? r.acc : -1),
    (r) => (r.acc != null && r.acc > 0 && (hasMinShots ? r.shots >= MATCHEND.minShotsAccuracy : (r.shots >= 1 || r.acc > 0))),
    (a, b) => (b.hits - a.hits) || tieCmp(a, b),
  );
  if (sharp) grant(makeAward('sharpShooter', sharp, sharpProof(sharp, lang), lang));

  // 2. Most Helpful (assists in team/Hold modes)
  if (mode !== 'duel') {
    const helper = pickBest(rows, counts, (r) => r.a, (r) => r.a >= 1);
    if (helper) {
      const proof = helper.a === 1 ? mt('proof_mostHelpfulOne', null, lang) : mt('proof_mostHelpful', { a: helper.a }, lang);
      grant(makeAward('mostHelpful', helper, proof, lang));
    }
  }

  // 3. Point Keeper (Hold objective hero)
  if (mode === 'hold') {
    const objScore = (r) => r.cap * 30 + r.def * 20 + r.holdS;
    const keeper = pickBest(rows, counts, objScore, (r) => (r.cap + r.def >= MATCHEND.minHoldScore) || r.holdS >= 10);
    if (keeper) {
      grant(makeAward('pointKeeper', keeper, mt('proof_pointKeeper', {
        cap: keeper.cap, def: keeper.def, time: formatDuration(keeper.holdS),
      }, lang), lang));
    }
  }

  // 3b. Flag Runner (Capture the Flag: def = returns, holdS = carrier kills, src/matchend_ctf.js)
  if (mode === 'ctf') {
    const runner = pickBest(rows, counts, (r) => r.cap * 30 + r.def * 15 + r.holdS * 10, (r) => r.cap + r.def + r.holdS >= MATCHEND.minFlagScore);
    if (runner) grant(makeAward('flagRunner', runner, mt('proof_flagRunner', { cap: runner.cap, ret: runner.def, ck: runner.holdS }, lang), lang));
  }

  // 4. Longest Shot
  const hasLong = rows.some((r) => r.longest >= MATCHEND.minLongShotM);
  const sniper = pickBest(
    rows, counts,
    (r) => r.longest,
    (r) => r.longest >= (hasLong ? MATCHEND.minLongShotM : 1),
  );
  if (sniper) grant(makeAward('longestShot', sniper, mt('proof_longestShot', { dist: formatDist(sniper.longest, lang) }, lang), lang));

  // 5. Survivor (longest time alive, ties favor fewer deaths)
  const survivor = pickBest(
    rows, counts,
    (r) => r.aliveS,
    (r) => r.aliveS >= MATCHEND.minAliveS,
    (a, b) => (a.d - b.d) || tieCmp(a, b),
  );
  if (survivor) grant(makeAward('survivor', survivor, mt('proof_survivor', { time: formatDuration(survivor.aliveS) }, lang), lang));

  // 6. Hot Streak
  const streak = pickBest(rows, counts, (r) => r.bestStreak, (r) => r.bestStreak >= MATCHEND.minStreak);
  if (streak) grant(makeAward('hotStreak', streak, mt('proof_hotStreak', { streak: streak.bestStreak }, lang), lang));

  // 7. Heavy Hitter (most damage)
  const heavy = pickBest(rows, counts, (r) => r.dmg, (r) => r.dmg > 0);
  if (heavy) grant(makeAward('heavyHitter', heavy, mt('proof_heavyHitter', { dmg: heavy.dmg }, lang), lang));

  // 8. Deadeye (most headshots)
  const deadeye = pickBest(rows, counts, (r) => r.heads, (r) => r.heads >= MATCHEND.minHeadshots);
  if (deadeye) grant(makeAward('headhunter', deadeye, mt('proof_headhunter', { heads: deadeye.heads }, lang), lang));

  // Trim main awards to display budget before encouraging pass, keeping local player's awards safe
  let display = awards.slice(0, MATCHEND.maxDisplayAwards);

  // Encouraging pass: ensure every human player with 0 awards gets a true positive award.
  // Deterministic id order (independent of localId) so every player in multiplayer sees the exact same awards.
  const humans = rows.filter((r) => !r.bot).sort((a, b) => a.id - b.id);
  for (let i = 0; i < humans.length; i++) {
    const h = humans[i];
    if (display.some((a) => a.playerId === h.id)) continue;
    const enc = buildEncouragingAward(h, mode, lang);
    if (display.length < MATCHEND.maxDisplayAwards) {
      display = [...display, enc];
    } else {
      // Replace the last bot non-encouraging award first, else the last non-encouraging award
      let idx = -1;
      for (let j = display.length - 1; j >= 0; j--) {
        if (display[j].bot && !display[j].encouraging) { idx = j; break; }
      }
      if (idx < 0) {
        for (let j = display.length - 1; j >= 0; j--) {
          if (!display[j].encouraging) { idx = j; break; }
        }
      }
      if (idx >= 0) {
        display = [...display.slice(0, idx), enc, ...display.slice(idx + 1)];
      } else {
        display = [...display, enc];
      }
    }
  }

  // Final safety cap: ensure maxAwardsPerPlayer holds across display and build byPlayer index
  const byPlayer = {};
  const finalAwards = [];
  for (let i = 0; i < display.length; i++) {
    const aw = display[i];
    const list = byPlayer[aw.playerId] || [];
    if (list.length >= MATCHEND.maxAwardsPerPlayer) continue;
    byPlayer[aw.playerId] = [...list, aw];
    finalAwards.push(aw);
  }
  return { awards: finalAwards, byPlayer };
}
