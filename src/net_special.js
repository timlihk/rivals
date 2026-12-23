// LAN messages of the projectile weapons and the extra state flags of the special weapons.
//   'proj' { k: kind, w: weapon id, p, v, id }  rocket / plasma bolt / crossbow bolt fired by the other player
//   'pboom' { id, p }                           their rocket / homing rocket went off at p (projectiles.js)
//   'nade' { p, v, k?: launcher weapon id, id }  frag thrown or 40 mm round fired (k absent = frag)
//   'boom' { id, p }                            their grenade went off at p (grenades.js)
//   'stk' { p, v, id } / 'stkb' { id, p }       remote charge thrown / set off at p (stickies.js)
// Every message carries the sender's clock (ts): the copy of a projectile, grenade or charge is flown forward
// by the message's age (at most NET.ffMax) so it is where the real one is; damage stays with the owner.
// s: the shooter's combatant id (the opponent when absent); copies are owned by s and keyed by (s, id).
// 'proj' tg: the combatant id a locked homing rocket chases (every copy chases that combatant; the warning shows
// only on the screen of the player it chases, gadgets.js _threat).
// State message flag field fx (stateFx): 1 = minigun barrels turning, 2 = flamethrower firing,
// 4 = scoped in with a glinting scope, 8 = lightning gun firing, 16 = homing pod locking on to you,
// 32 = locked on, 64 = crouched, 128 = sliding (crouch pose, src/bot.js _remote), 256 = spawn protection,
// 512 = reloading (src/net_reload.js; the puppet plays a reload animation from it).
// 1..512 are in use; the next free bit is FX_NEXT_FREE = 1024 (config_net.js, NET_LIMITS.fx admits it).
// The puppets show them (bot_special.js, gadgets.js warnings). An AI bot's flags: net_states.js botFx.
import * as THREE from 'three';
import { WEAPONS, GRENADE } from './config.js';
import { RELOAD_BIT } from './net_reload.js';
import { backBlast } from './fx_heavy.js';

const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const isVec = (a) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);

export function onNetSpecial(game, d, quiet = false) {
  const s = Number.isFinite(d.s) ? d.s : game.bot.id;
  if (d.t === 'boom') { game.nades.boom(s, d.id, d.p, quiet, !!d.frag); return; }
  if (d.t === 'pboom') { game.proj.boom(s, d.id, d.p, quiet); return; }
  if (d.t === 'stkb') { game.gadgets.stickies.boom(s, d.id, d.p, quiet); return; }
  // every message left spawns at p with velocity v: one without a finite position or velocity is dropped
  // (cleanMsg drops those on the wire; a direct call must not throw inside v3)
  if (!isVec(d.p) || !isVec(d.v)) return;
  const ff = game.netSync.ffSeconds(d);
  if (d.t === 'stk') {
    const p = v3(d.p), st = game.gadgets.stickies;
    st.advance(st.spawn(p, v3(d.v), s, WEAPONS.sticky, d.id), ff);
    if (quiet) return;
    game.puppet(s).shotT = game.time;
    game.audio.gunshot('sticky', game.distTo(p.x, p.z), game.panTo(p.x, p.z), p);
    return;
  }
  const p = v3(d.p), v = v3(d.v), bot = game.puppet(s);
  const def = d.t === 'proj' ? WEAPONS[d.w] : d.k ? WEAPONS[d.k] : null;
  if (d.t === 'proj') {
    if (!quiet && d.k === 'rocket') backBlast(game.fx, p, v.clone().normalize());
    game.proj.advance(game.spawnProjectile(d.k, p, v, def, s, Number.isInteger(d.tg) ? d.tg : null, d.id || 0), ff);
  } else if (d.fuse !== undefined && !def) {
    if (d.dr && !game.specials?.acceptDrop(d, s, () => onNetSpecial(game, d, quiet))) return; // a drone's grenade (src/dronebomb_play.js)
    let n = game.nades.list.find(n => n.owner === s && n.id === d.id);
    if (n && (d.held || !n.holder)) return;
    if (!n) n = game.spawnGrenade(p, v, s, null, d.id);
    if (d.dr) game.specials.bombCopy(n);
    n.fuse = d.fuse + GRENADE.remoteGrace;
    if (d.held) game.nades.hold(n, bot);
    else game.nades.release(n, p, v);
    game.nades.advance(n, ff);
    if (!quiet && (d.held || d.dr)) game.audio.pin(d.dr ? p : bot); // a drone drop clicks where the drone is
    if (!d.held && !d.dr) bot.throwT = game.time; // a drone drop: the parked body does not throw
    return;
  } else game.nades.advance(game.spawnGrenade(p, v, s, def, d.id || 0), ff);
  if (quiet) return;
  if (!def) { game.audio.pin(); bot.throwT = game.time; return; } // a frag: the puppet's throwing arm (soldier_glue.js)
  if (game.fx.shot) game.fx.shot({ id: s, weapon: def.id, muzzle: p, dir: v.clone().normalize(), vx: 0, vz: 0 }); // third-person flash / smoke
  bot.recoil = 1;
  bot.shotT = game.time;
  if (def.projectile === 'nade40') bot.drum += Math.PI / 3;
  game.audio.gunshot(def.id, game.distTo(p.x, p.z), game.panTo(p.x, p.z), p);
}

export function stateFx(game) {
  const ar = game.arsenal, d = WEAPONS[ar.current] || {}; // an unknown weapon: no flags, as botFx does
  const l = game.gadgets.lock, st = ar.states && ar.states[ar.current];
  return (d.spinUp && ar.spin.spin > 0.05 ? 1 : 0) | (ar.flameT > 0 ? 2 : 0) | (d.glint && ar.ads > 0.8 ? 4 : 0) |
    (ar.arcT > 0 ? 8 : 0) | (l.locking ? 16 : 0) | (l.locked ? 32 : 0) |
    (game.player.crouching ? 64 : 0) | (game.player.sliding ? 128 : 0) | (game.player.protectedUntil > game.time ? 256 : 0) |
    (st && st.reloading ? RELOAD_BIT : 0); // our own weapon state: a remote puppet plays the reload from it
}
