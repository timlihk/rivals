import { PRACTICE as P } from './config_practice.js';
import { NET_LIMITS } from './config_net.js';

function origin(p, e) {
  p.x = e.body.x; p.z = e.body.z; p.pitch = e.pitch; p.yaw = e.yaw;
}

export function createPractice(g) {
  const p = { done:0, pending:null, starting:false };
  origin(p, g.player);
  settlePractice(g, p);
  return p;
}

// Respect the normal minimum interval between starts, including a late join.
export function settlePractice(g, p = g.tdm?.practice) {
  if (p) p.startAt = g.time + NET_LIMITS.matchStartGapMs / 1000;
}

export function recordPractice(g) {
  const p = g.tdm.practice, e = g.player;
  if (!e.alive || g.paused) return;
  if (p.pending != null && p.pending !== e.life) {
    p.done |= P.spawn; p.pending = null;
    origin(p, e); // a spawn teleport cannot finish the movement or aim step
  }
  if (Math.hypot(e.body.x - p.x, e.body.z - p.z) >= P.travel) p.done |= P.move;
  if (e.ads >= P.ads || Math.hypot(e.pitch-p.pitch,e.yaw-p.yaw) >= P.turn) p.done |= P.aim;
}

export function progressCount(g) {
  let n = 0, done = 0;
  for (const c of g.roster.list) {
    if (c.kind === 'bot' || g.net?.recovery?.away?.has(c.id)) continue;
    n++;
    if ((c.kind === 'local' ? g.tdm.practice.done : c.practiceDone) === P.all) done++;
  }
  return done + '/' + n;
}

function active(g) {
  return g.state === 'live' && !g.paused && !g.tdm?.practice?.starting && g.tdm?.practice;
}

export function tryRespawn(g) {
  const p = active(g), e = g.player;
  if (!p || !e.alive || g.tdm.dead) return;
  p.pending = e.life;
  e.alive = false; e.hp = 0; e.deadT = 0;
  g._tdmDied(null, true); // shared countdown, picker and deployment, no death report or kill
}

export function startScoring(g) {
  const p = active(g);
  if (!p || !g.isHost || g.time < p.startAt || g._starting || g.net?.recovery?.until) return;
  p.starting = true;
  g._tdmBackToLobby();
  return g._teamStartMatch(); // a fresh id, clock, scoreboard, spawn and map reset through the normal gate
}
