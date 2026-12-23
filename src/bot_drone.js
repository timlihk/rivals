// Pilot the same drone reducer as the local player. Fly toward a remembered
// contact, then use the drone camera's obstructable sight ray to identify it.
import { AI_SPECIALS as T, DRONE } from './config_specials.js';
import { createDrone, droneStep } from './special_drone.js';
import { fragSafe, matesOf } from './bot_team.js';
import { botBomb } from './dronebomb_bot.js';
import { diveMeets } from './specials_play_drone.js';
import { droneTune } from './drone_rules.js';

const input = {}, eye = { x: 0, y: 0, z: 0 };

export function scoutContact(bot) {
  const s = bot.senses, m = s.mem, now = bot.game.time;
  if (!m.valid || m.reached || s.visible || m.age(now) > T.scoutAge ||
      now - s.hurtT < T.droneSafeTime || !bot.body.onGround) return false;
  if (now - bot.scoutStart < T.droneRepeat) return false;
  if (bot.game.specials && !bot.game.specials.stock.canLaunch(bot.id)) return false; // no drone left this match
  const mates = matesOf(bot);
  for (let i = 0; i < mates.n; i++) {
    if (now - mates[i].ent.scoutStart < T.droneTeamGap) return false;
  }
  const dx = m.x - bot.body.x, dz = m.z - bot.body.z, d2 = dx*dx + dz*dz;
  return d2 >= T.scoutMin ** 2 && d2 < DRONE.maxRange ** 2;
}

export function launchScout(bot) {
  const m = bot.senses.mem;
  bot.scoutX = m.x; bot.scoutY = m.y; bot.scoutZ = m.z;
  bot.scoutStart = bot.game.time;
  bot.scoutTick = 0;
  bot.piloting = true;
  bot.scoutDropAt = Infinity;
  flyScout(bot, 0, true);
}

// killed at the controls: the drone drops out of the sky (as the player's does) and the recall cooldown runs
export function groundScout(bot) {
  if (!bot.piloting) return;
  bot.piloting = false;
  const g = bot.game, sp = g.specials;
  if (sp) { sp.stock.death(bot.id, sp.slot(bot).drone.phase); sp.slot(bot).drone = createDrone(droneTune(g)); }
  bot.droneReady = g.time + droneTune(g).drone.recallCooldown;
}

// the dive is the finisher: a weakened target, or (classic) nothing left in the belt. A sortie's dive hits harder
// with the grenade aboard, and an empty belt is no reason to throw one of few drones away: it flies home.
export function finisher(g, id, drone) {
  const c = g.roster && g.roster.get(id), hp = c && c.ent ? c.ent.hp : Infinity, B = droneTune(g).bot;
  if (B) return hp <= (drone.bomb && drone.bomb.left > 0 ? B.finishHp : B.finishSpentHp);
  return hp <= T.droneFinishHp || !(drone.gun && drone.gun.ammo > 0);
}

// the strike is spent: the grenade fell a moment ago, and nothing is left in the belt or nobody is in view
export function struck(drone, sinceDrop, B) {
  return sinceDrop >= B.strikeWait && (!(drone.gun.ammo > 0) || !drone.lookId);
}

export function flyScout(bot, dt, deploy = false) {
  bot.scoutTick += dt;
  if (!deploy && bot.scoutTick < T.droneTick) return;
  const g = bot.game, sp = g.specials, slot = sp.slot(bot), drone = slot.drone;
  const b = bot.body, age = g.time - bot.scoutStart, tune = droneTune(g), B = tune.bot;
  const pos = deploy ? b : drone.pos;
  const dx = bot.scoutX - pos.x, dz = bot.scoutZ - pos.z;
  const yaw = Math.atan2(-dx, -dz);
  input.lookYaw = yaw + (drone.lookId ? 0 : T.scanArc * Math.sin(age * T.scanRate));
  input.lookPitch = Math.atan2(bot.scoutY + bot.body.h / 2 - pos.y, Math.sqrt(dx*dx+dz*dz));
  input.pilot = b;
  eye.x = b.x; eye.y = b.y + b.h; eye.z = b.z;
  input.eye = eye;
  input.tune = tune;
  input.deploy = deploy;
  input.stickY = 1;
  input.up = pos.y < Math.max(eye.y,bot.scoutY) + T.droneHeight ? 1 : 0;
  input.floorY = sp._floor(pos.x,pos.y,pos.z);
  input.sweep = sp._sweep;
  input.unstick = sp._unstick;
  input.damage = slot.droneDamage || 0;
  slot.droneDamage = 0;
  input.recall = !deploy && (age >= (B ? B.maxFlight : T.droneMax) || (B && struck(drone, g.time - bot.scoutDropAt, B)) || !sp.allowed(bot) || bot.senses.visible || bot.senses.hurtT > bot.scoutStart);
  const hit = !deploy && drone.phase === 'flying' ? sp._markTarget(pos,input.lookYaw,input.lookPitch,bot.id) : null;
  input.target = hit;
  input.empty = !sp.stock.canLaunch(bot.id);
  const seen = !!hit && drone.lookId === hit.id; // one tick of sight first: no shots at a flicker
  input.dive = seen && hit.dist <= T.diveRange && drone.lookT + bot.scoutTick >= DRONE.markTime &&
    finisher(g, hit.id, drone) && fragSafe(bot,hit.x,hit.y,hit.z);
  input.trigger = seen && !input.dive && hit.dist <= T.droneGunRange;
  // a sortie crosses open ground fast, and slows down once it sees somebody
  input.boost = !!(B && !hit && drone.phase === 'flying' && dx * dx + dz * dz > B.boostFrom ** 2);
  input.prox = diveMeets(sp, bot.id, drone, bot.scoutTick, tune.drone.diveProx);
  botBomb(bot, drone, hit, seen && !input.dive, input); // the drone's grenade (src/dronebomb_bot.js)
  const next = droneStep(drone,input,bot.scoutTick);
  slot.drone = next;
  bot.scoutTick = 0;
  if (hit) { bot.scoutX = hit.x; bot.scoutY = hit.y - b.h / 2; bot.scoutZ = hit.z; }
  if (next.present) sp._keepPose(bot.id,next.pos);
  if (next.events.length) {
    if (next.events.some((e) => e.type === 'drop')) bot.scoutDropAt = g.time;
    sp.stock.spend(bot.id, next.events);
    sp._droneEvents(next.events,bot.id);
    for (const event of next.events) if (event.type === 'marked' && hit)
      bot.senses.inform(hit.id,hit.x,bot.scoutY,hit.z,1,0);
  }
  if (!next.present) {
    bot.piloting = false;
    // Device cooldown is longer than the reducer cooldown. Preserve its time
    // even while this bot is using its rifle and no flight ticks are needed.
    bot.droneReady = g.time + next.cooldown;
    bot.switchCd = 0; bot.brain.thinkT = 0;
  }
}
