// The start countdown of a scored team match (Team Deathmatch and Hold; TEAM.startCountdown s). Pure apart from
// the game object countdownFrame drives; no DOM or THREE imports.
//   t0     the instant the match goes live: the host's 'start' carries it on the shared relay clock
//          (net.serverNow), startCountdown s ahead of the start; offline it is the game clock (paused = held)
//   before t0   everyone stands at the spawn: the local player is frozen but may look around (holdAtSpawn),
//               the host's bots only stand idle (bot_squad.js), nobody fires (weapons.js) or takes damage
//               (player.js, net_game.js _mpHit), and the clock, the score authority and Hold's capture tick
//               do not run (mode_tdm.js _modeClock; the clock reads min(dur, t0 + dur - now): the full time)
//   at t0  FIGHT, the beep and the spoken "Fight"
// A page that finishes loading late sees only the remaining numbers; one that arrives after t0 (a late joiner, a
// slow page, a reconnect into the running match) has no countdown and is never frozen. Practice starts at once.
import { TEAM } from './config_team.js';
import { t } from './menu_text.js';

const MS = 1000;

// t0 of a new match started at `now` (ms): the countdown ahead, or now for practice
export function matchT0(now, practice) {
  return practice ? now : now + TEAM.startCountdown * MS;
}

// the number shown at `now` for a match going live at t0: TEAM.startCountdown .. 1, then 0 from t0 on
export function countdownNumber(t0, now) {
  const ms = t0 - now;
  if (!(ms > 0)) return 0;
  return Math.min(TEAM.startCountdown, Math.ceil(ms / MS));
}

// the match object's countdown fields for a match going live at t0, seen at `now`
export function countdownFields(t0, now, practice) {
  return { counting: !practice && countdownNumber(t0, now) > 0, cd: { n: 0, intro: false, counted: false, done: false } };
}

// the clock a team match runs on (mode_tdm_score.js _tdmNow uses the same)
export function teamNow(g) {
  return g.tdm && g.tdm.online ? g.net.serverNow() : g.time * MS;
}

// bots wait and nobody fires or takes damage: practice, or the start countdown
export function teamHeld(g) {
  const T = g && g.tdm;
  return !!(T && (T.practice || T.counting));
}

// the local player at the spawn during the countdown: no movement, crouch, lean or sprint, but free to look around
// (player.js lookFree); on false both are released
export function holdAtSpawn(player, on) {
  player.frozen = !!on;
  player.lookFree = !!on;
}

// once per frame of a live team match, before anything else of the match (mode_tdm.js _modeClock). The first
// frame comes after the loading overlay has gone (main.js runs no update while deploying), so the banner, the
// numbers and "Fight" are never behind it. True while counting.
export function countdownFrame(g) {
  const T = g.tdm;
  if (!T || T.practice || !T.cd || T.cd.done) return false;
  const cd = T.cd, n = countdownNumber(T.t0, teamNow(g));
  if (!cd.intro) {
    cd.intro = true;
    cd.counted = n > 0;
    g._tdmBanner();
  }
  if (n > 0) {
    T.counting = true;
    holdAtSpawn(g.player, true);
    if (n !== cd.n) { cd.n = n; g.hud.count(String(n)); g.audio.beep(false); }
    return true;
  }
  cd.done = true;
  T.counting = false;
  if (cd.counted) {
    holdAtSpawn(g.player, false);
    g.hud.count(t('hud.fight'));
    g.audio.beep(true);
  }
  g.audio.say(t('say.fight'));
  return false;
}
