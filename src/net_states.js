// Outgoing state messages (net_game.js _netTick).
//   fillState(game, out)          'st': the local player, written into out (the tick reuses one object). The
//                    duel sends every field exactly as before; team play leaves out the fields equal to their
//                    defaults (net_validate.js ST_DEFAULTS fills them back in on every receiver), wraps the yaw
//                    and drops the round.
//   fillBotStates(game, out, spare)  the entries of the host's 'S' bundle: every AI bot this client owns,
//                    same fields + i.
// Flag bits (fx): see net_special.js; 256 = spawn protection, 512 = reloading (src/net_reload.js); the next
// free bit is FX_NEXT_FREE = 1024 (config_net.js).
import { WEAPONS } from './config.js';
import { ST_DEFAULTS } from './net_validate.js';
import { encodeMove } from './move_net.js';
import { RELOAD_BIT, encodeReload } from './net_reload.js';
import { stateFx } from './net_special.js';

// Match the local HUD for fractional damage, including a living player below 1 HP.
const displayHp = hp => Math.max(0, Math.ceil(hp));
const r2 = (v) => Math.round(v * 100) / 100;
const TAU = Math.PI * 2;
const wrap = (a) => a - TAU * Math.floor((a + Math.PI) / TAU);

// Reused while wiping a message. One encode finishes before the next, so the list is not re-entered.
const _keys = [];

function wipe(out) {
  _keys.length = 0;
  for (const k in out) _keys.push(k);
  for (let i = 0; i < _keys.length; i++) delete out[_keys[i]];
  return out;
}

// Team play drops fields the receiver fills from ST_DEFAULTS. -0 === 0, so a rounded tiny speed is dropped.
function trimInto(out) {
  _keys.length = 0;
  for (const k in out) _keys.push(k);
  for (let i = 0; i < _keys.length; i++) {
    const k = _keys[i];
    if (out[k] === undefined || (k in ST_DEFAULTS && out[k] === ST_DEFAULTS[k])) delete out[k];
  }
  return out;
}

function applySpecials(g, ent, msg) {
  if (g.specials) g.specials.netFields(ent, msg); // writes into msg: no fresh object per state message
  return msg;
}

function writeBody(out, b, yaw, pitch, hp, alive, wrapped) {
  out.x = r2(b.x); out.y = r2(b.y); out.z = r2(b.z);
  out.vx = r2(b.vx); out.vy = r2(b.vy); out.vz = r2(b.vz);
  out.yaw = r2(wrapped ? wrap(yaw) : yaw);
  out.pitch = r2(pitch);
  out.g = b.onGround ? 1 : 0;
  out.hp = displayHp(hp);
  out.a = alive ? 1 : 0;
  return out;
}

// Writes the local player's 'st' into out. The net tick passes one object it reuses for every state.
export function fillState(g, out) {
  wipe(out);
  const p = g.player, b = p.body;
  out.t = 'st';
  if (g.tdm?.practice) out.pr = g.tdm.practice.done;
  const ws = g.arsenal.states?.[g.arsenal.current];
  if (ws?.reloading) out.rl = encodeReload(ws);
  out.mv = p.moveCode?.() ?? ST_DEFAULTS.mv;
  if (g.mode === 'duel') {
    writeBody(out, b, p.yaw, p.pitch, p.hp, p.alive, false);
    out.w = g.arsenal.current;
    out.r = g.round;
    out.l = p.life;
    out.fx = stateFx(g);
    out.pg = g.netSync.pingField();
    return applySpecials(g, p, out);
  }
  writeBody(out, b, p.yaw, p.pitch, p.hp, p.alive, true);
  out.w = g.arsenal.current;
  out.l = p.life;
  out.fx = stateFx(g);
  const pg = g.netSync.pingField();
  if (pg !== undefined) out.pg = pg;
  return trimInto(applySpecials(g, p, out));
}

// Writes owned AI bots into out. spare keeps records that do not fit this tick, so the next tick
// does not allocate them again.
export function fillBotStates(g, out, spare) {
  const list = g.roster.list;
  let n = 0;
  for (let i = 0; i < list.length; i++) {
    const c = list[i], bot = c.ent;
    if (c.kind !== 'bot' || c.owner !== g.roster.me || !bot || bot.remote) continue;
    const rec = out[n] || (spare && spare.pop()) || {};
    out[n] = rec;
    n++;
    wipe(rec);
    rec.i = c.id;
    const vault = bot.vaultState;
    rec.mv = encodeMove(bot.lean || 0, vault?.active ? vault.phase : 0, vault?.active ? 'vault' : '');
    writeBody(rec, bot.body, bot.yaw, bot.pitch, bot.hp, bot.alive, true);
    rec.w = bot.current;
    rec.l = bot.life;
    rec.fx = botFx(g, bot);
    if (rec.fx & RELOAD_BIT) rec.rl = encodeReload(bot.weapons[bot.current]);
    trimInto(applySpecials(g, bot, rec));
  }
  while (out.length > n) {
    const extra = out.pop();
    if (spare) spare.push(extra);
  }
  return out;
}

// the state flags of an AI bot, as stateFx gives them for the player
export function botFx(g, bot) {
  const d = WEAPONS[bot.current] || {}, l = bot.lock, ws = bot.weapons && bot.weapons[bot.current];
  return (d.spinUp && bot.spin.spin > 0.05 ? 1 : 0) | (bot.flameT > 0 ? 2 : 0) |
    (d.glint && bot.gun.tracking && bot.gun.settleT > 0.4 ? 4 : 0) | (bot.arcT > 0 ? 8 : 0) |
    (l && l.locking ? 16 : 0) | (l && l.locked ? 32 : 0) | (bot.crouching ? 64 : 0) | (bot.sliding ? 128 : 0) |
    (bot.protectedUntil > g.time ? 256 : 0) | (ws && ws.reloading ? RELOAD_BIT : 0);
}
