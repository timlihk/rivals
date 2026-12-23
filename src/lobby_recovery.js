import { wireChange } from './weather_change_plan.js';
import { RULES } from './config.js';
import { wireRules } from './rules.js';
import { wireWins, lengthOfWins } from './match_length.js';

const phases = ['countdown', 'live', 'roundEnd', 'matchEnd'];
const inRange = (v, a, b) => Number.isFinite(v) && v >= a && v <= b;
const integer = (v, a, b) => Number.isInteger(v) && inRange(v, a, b);

export function held(g) {
  const r = g.net.recovery;
  return g.mp && (r.until || r.away.has(g.net.hostId) ||
    (g.mode === 'duel' && (r.away.size || g.awaitDuel)));
}

function snapshot(g, id) {
  if (g.teamCtx?.online || g.tdm) {
    g._lobbyBroadcast(id);
    if (g.tdm) {
      g._tdmSendStart(id);
      if (g.tdm.over) g.net.send({ t: 'end', mode: g.mode, win: g.tdm.over.win, sc: g._tdmSnapshot(), st: g.tdm.st }, id);
    }
  } else if (phases.includes(g.state) && g.duelSpawn) {
    const [flip, ia, ib] = g.duelSpawn;
    g.net.send({ t: 'start', id: g.mpId, map: g.mp.map, wx: g.mp.wx, ws: g.mp.ws, ...wireChange(g.mp), ...wireRules(g.mp), ...wireWins(lengthOfWins(g.mp.wn)) }, id);
    g.net.send({ t: 'duelSync', id: g.mpId, n: g.round, phase: g.state, score: [...g.score],
      clock: Math.max(0, g.roundTime), count: Math.max(0, g.countT || 0), end: Math.max(0, g.roundEndT || 0), flip, ia, ib }, id);
    g.destruct?.sendSet(id);
  } else g._verHello();
  g.net.flush();
}

export function recoveryStatus(g, s, id) {
  if (s === 'ended') {
    g.awaitDuel = false;
    g._duelPrepId = (g._duelPrepId || 0) + 1;
    g._duelPrepping = false;
    g._resolveDuelWait?.();
    g._duelGate?.abort('disconnect');
    g._teamGate?.abort('disconnect');
    g._tdmPrepId = 0; g._tdmPrepWaiting = 0;
    if (g.deploying) { g.deploying = false; g.hud?.loadingDone?.(); }
    if (g.teamCtx) g.teamLeave(id);
    else { g.mp = null; g.hostOpts = null; g.toMenu(); g.hud.setLan(id); g.hud.syncSettings?.(); g.hud.toast(id); }
    return true;
  }
  if (s === 'left' || s === 'closed') {
    g.awaitDuel = false;
    g._resolveDuelWait?.();
    g._duelGate?.abort('disconnect');
    g._teamGate?.removePeer(id);
  }
  if (!['away', 'back', 'resumed'].includes(s)) return false;
  const n = g.net;
  if (s === 'away') {
    if (!n.host && g.mode === 'duel' && phases.includes(g.state)) g.awaitDuel = true;
    const name = n.roster.find(p => p.id === id)?.n || 'Player';
    const message = id === n.me ? 'Reconnecting…' : name + ' reconnecting…';
    g.hud.toast(message, n.recovery.grace);
    if (g.teamCtx?.screen) { g.teamCtx.status = message; g._lobbyRender(); }
    // through setLan, whose cache would otherwise skip the "connected" line that follows (a stale "reconnecting…")
    else if (g.state === 'menu') g.hud.setLan(message);
    // my own socket, the host's, or a duel (the simulation holds then): let go of every control. Another
    // member's page in a team match changes nothing here: the match goes on and my held controls stay.
    if (id === n.me || id === n.hostId || g.mode === 'duel') g.input.releaseAll(); // the host away holds a team page too
    return true;
  }
  g.hud.toast('Reconnected', 1500);
  if (g.teamCtx?.screen) { g.teamCtx.status = ''; g._lobbyRender(); }
  else if (!g.teamCtx && g.state === 'menu') g._lanLobby();
  if (g.state === 'countdown') g.countdownEndsAt = performance.now() + g.countT * 1000;
  if (n.host) {
    if (s === 'resumed' && g.teamCtx) g._hostRoster();
    for (const peer of s === 'resumed' ? n.others : [id]) snapshot(g, peer);
  } else if (g.teamCtx && (s === 'resumed' || id === n.hostId)) { g.resumeTeam = true; g._teamHello(); }
  return true;
}

// The host alone can reconcile a duel after a recorded interruption. Both players retain their
// local life/position. A missed round transition uses the host's original, validated spawn pair.
export function recoveryMessage(g, d, f) {
  if (d?.t !== 'duelSync') return false;
  if (g._duelPrepping) { g._pendingDuelSync = { d, f }; return true; }
  // A rejoining guest can receive the host's start + snapshot while still in the menu.
  // startMatch then waits at round zero, with no previous live round to mark interrupted.
  const waitingForSpawn = g.state === 'countdown' && g._waitRound && g.round === 0;
  if (!g.net.host && f === g.net.hostId && g.mp && g.mode === 'duel' && (g.awaitDuel || waitingForSpawn) &&
      Number.isFinite(d.ts) && d.id === g.mpId && integer(d.n, 1, 1e6) && phases.includes(d.phase) &&
      Array.isArray(d.score) && d.score.length === 2 && d.score.every(s => integer(s, 0, RULES.winsNeeded)) &&
      inRange(d.clock, 0, 3600) && inRange(d.count, 0, 10) && inRange(d.end, 0, 10) &&
      typeof d.flip === 'boolean' && integer(d.ia, 0, (d.flip ? g.map.spawnsB : g.map.spawnsA).length - 1) &&
      integer(d.ib, 0, (d.flip ? g.map.spawnsA : g.map.spawnsB).length - 1)) {
    if (g.round !== d.n || g._waitRound) g.nextRound(d);
    g.awaitDuel = false;
    g._resolveDuelWait?.();
    g.score = [d.score[1], d.score[0]];
    g.hud.setScore(...g.score);
    g.roundTime = d.clock;
    g.countT = d.count;
    g.countdownEndsAt = performance.now() + d.count * 1000;
    g.roundEndT = d.end;
    if (d.phase === 'matchEnd' && g.state !== 'matchEnd') g.matchEnd();
    else {
      g.state = d.phase;
      g.player.frozen = d.phase !== 'live';
      g.timeScale = d.phase === 'roundEnd' ? 0.3 : 1;
    }
  }
  return true;
}
