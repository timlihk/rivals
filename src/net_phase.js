// Whether this page's online match is running, for the relay's seat hold (net.js syncPhase, server.js onPhase).
// Running: a duel from the load after Start through countdown, rounds and round ends; a team match from its load
// until its end screen. Not running: the duel room before Start, the team lobby, any end screen.
const DUEL_RUNNING = new Set(['countdown', 'live', 'roundEnd']);

export function matchRunning(g) {
  if (!g || (!g.mp && !g.teamCtx)) return false;
  if (g.tdm) return !g.tdm.over;
  if (g._tdmLoading || g.deploying) return true;
  return DUEL_RUNNING.has(g.state);
}
