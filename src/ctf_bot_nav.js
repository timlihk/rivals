// Where a Capture the Flag bot walks next. One nav node per call, for Brain._go.
//   ctfHop(nav, bot, x, y, z, arrive)  a leg towards (x, y, z): the target itself when close, else a hop of up to
//                                      CTF.hop m (the pathfinder gives up on 100 m runs over terraces); a bot
//                                      that made no progress since the last call gets a shorter hop, then a
//                                      wander step, so a corner costs seconds and not the match
//   defendSpot(nav, base)              a random walkable spot within CTF.defendRadius of the own base
import { CTF } from './config_ctf.js';

const SPREAD = 4; // m of scatter around a hop point, so a blocked hop is not retried identically

export function ctfHop(nav, bot, x, y, z, arrive = 1.2) {
  const b = bot.body, d = Math.hypot(b.x - x, b.z - z);
  noteProgress(bot);
  if (d <= CTF.hop) return nav.nodeAt(x, y, z, 4) || nav.randomNear(x, y, z, 0, arrive + 1.5, 6);
  const stuck = bot.ctfStuck;
  if (stuck >= 3) return nav.randomNear(b.x, b.y, b.z, CTF.hopMin, CTF.hop, 10);
  const len = Math.max(CTF.hopMin, CTF.hop / (1 + stuck * CTF.hopCut)), t = len / d;
  const hx = b.x + (x - b.x) * t, hz = b.z + (z - b.z) * t;
  // the first tries keep the bot's own ground height; a bot that is not getting on asks for the target's,
  // which is what finds the stairs up a terrace
  const hy = stuck > 0 ? y : b.y;
  const hop = nav.randomNear(hx, hy, hz, 0, SPREAD, 8);
  return hop || nav.randomNear(b.x, b.y, b.z, CTF.hopMin, CTF.hop, 10);
}

// stuck = no 0.6 m of movement over CTF.stuckWindow s (judged over time: two legs can be asked for a frame apart,
// and a moving bot compared with itself one frame ago would look stuck and be sent wandering)
function noteProgress(bot) {
  const b = bot.body, now = bot.game ? bot.game.time : 0;
  if (bot.ctfLX === undefined) { bot.ctfLX = b.x; bot.ctfLZ = b.z; bot.ctfLT = now; bot.ctfStuck = 0; return; }
  if (now - bot.ctfLT < CTF.stuckWindow) return;
  const moved = Math.hypot(b.x - bot.ctfLX, b.z - bot.ctfLZ) >= 0.6;
  bot.ctfStuck = moved ? 0 : (bot.ctfStuck || 0) + 1;
  bot.ctfLX = b.x; bot.ctfLZ = b.z; bot.ctfLT = now;
}

export function defendSpot(nav, base) {
  return nav.randomNear(base[0], base[1], base[2], 2, CTF.defendRadius, 10) || nav.nodeAt(base[0], base[1], base[2], 4);
}
