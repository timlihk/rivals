// The host's AI bots and the streak rewards (simple rules):
//   using: a sentry goes down in front of the bot a moment after it is earned; the small reward becomes an air strike
//     on an enemy the bot saw recently, at least STREAK_BOTS.strikeMin away and with no team-mate under the line,
//     else a supply crate when the bot is hurt or has held it for a while;
//   answering: a bot inside an air-strike warning runs out sideways; a bot that sees an enemy sentry (and is not busy
//     with a visible enemy, or is the sentry's target) shoots at it in short bursts; a bot walks to a team crate it
//     has not taken and takes it.
import * as T from 'three';
import { WEAPONS } from './config.js';
import { STREAK_BOTS as B, STRIKE, SENTRY } from './config_streaks.js';
import { request } from './streaks_host.js';
import { inDanger, fleePoint, lastShellAt } from './streaks_strike.js';
import { canTake, landed } from './streaks_crate.js';
import { sentrySpot, floorAt, seesSpot } from './streaks_place.js';
import { rowOf } from './streaks_rules.js';
import { rankOf } from './bot_specials.js';
import { botFire } from './net_bot.js';

const _e = new T.Vector3(), _m = new T.Vector3(), _t = new T.Vector3();
const rand = (a, b) => a + Math.random() * (b - a);

function memo(sk, bot) {
  let m = sk.botMemo.get(bot.id);
  if (!m) { m = { think: Math.random() * B.think, useAt: 0, answer: 0, held: null }; sk.botMemo.set(bot.id, m); }
  return m;
}

function mateUnder(sk, bot, s) {
  return sk.g.roster.list.some((c) => c.team === bot.team && c.ent?.alive && inDanger(s, c.ent.body.x, c.ent.body.z));
}

function tryStrike(sk, bot) {
  const tr = bot.senses?.focus, m = tr?.mem;
  if (!m || !m.valid || sk.g.time - m.seenT > B.strikeMemory) return false;
  const b = bot.body, d = Math.hypot(m.x - b.x, m.z - b.z);
  if (d < B.strikeMin || d > STRIKE.range - 5) return false;
  const y = floorAt(sk.g.physics, m.x, m.y, m.z) ?? m.y, yaw = Math.atan2(-(m.x - b.x), -(m.z - b.z));
  const s = { x: m.x, y, z: m.z, yaw };
  if (mateUnder(sk, bot, s) || inDanger(s, b.x, b.z, STRIKE.dangerPad + 2)) return false;
  if (!seesSpot(sk.g.physics, bot.eye(_e), { x: m.x, y: y + 0.3, z: m.z })) return false;
  return request(sk, bot.id, { k: 'strike', p: [m.x, y, m.z], y: yaw }) === 'ok';
}

function useRewards(sk, bot, m) {
  const row = rowOf(sk.S, bot.id);
  if (!row.t3 && !row.t5) { m.held = null; return; }
  if (m.held === null) { m.held = sk.g.time; m.useAt = sk.g.time + rand(B.useDelay[0], B.useDelay[1]); }
  if (sk.g.time < m.useAt) return;
  if (row.t5) {
    const at = sentrySpot(sk.g.physics, bot.body, bot.yaw);
    if (at.ok && request(sk, bot.id, { k: 'sentry', y: bot.yaw }) === 'ok') return;
  }
  if (!row.t3 || tryStrike(sk, bot)) return;
  if (bot.hp < B.crateHp || sk.g.time - m.held > B.crateAfter) request(sk, bot.id, { k: 'crate' });
}

function flee(sk, bot, now) {
  for (const s of sk.S.strikes) {
    if (now >= lastShellAt(s) || !inDanger(s, bot.body.x, bot.body.z)) continue;
    const p = fleePoint(s, bot.body.x, bot.body.z, 1.5);
    bot.escapeX = p.x; bot.escapeZ = p.z;
    bot.escapeUntil = sk.g.time + Math.min(3, (lastShellAt(s) - now) / 1000 + 0.3);
    bot.pathWant = bot.path = null;
    return true;
  }
  return false;
}

function seekCrate(sk, bot) {
  const b = bot.body;
  for (const c of sk.S.crates) {
    if (c.team !== bot.team || !landed(c) || c.used.includes(bot.id)) continue;
    const d = Math.hypot(c.x - b.x, c.z - b.z);
    if (d > B.crateSeek) continue;
    if (canTake(c, { id: bot.id, team: bot.team, x: b.x, y: b.y, z: b.z })) { request(sk, bot.id, { k: 'take', i: c.id }); return true; }
    if (bot.senses?.visible || !sk.g.physics.los(b.x, b.y + 1, b.z, c.x, c.y + 0.4, c.z)) continue;
    bot.escapeX = c.x; bot.escapeZ = c.z; bot.escapeUntil = sk.g.time + 0.5; bot.pathWant = bot.path = null;
    return true;
  }
  return false;
}

// a short burst at an enemy sentry: the bot turns to it, its rounds are drawn (and sent) as its gun's
function answerSentry(sk, bot, m) {
  if (sk.g.time < m.answer) return;
  const b = bot.body, eye = bot.eye(_e);
  for (const s of sk.S.turrets) {
    if (s.team === bot.team) continue;
    _t.set(s.x, s.y + SENTRY.sphereY, s.z);
    if (eye.distanceTo(_t) > B.answerRange || (bot.senses?.visible && s.tgt !== bot.id)) continue;
    if (!sk.g.physics.los(eye.x, eye.y, eye.z, _t.x, _t.y, _t.z)) continue;
    m.answer = sk.g.time + B.answerEvery;
    bot.yaw = Math.atan2(-(_t.x - b.x), -(_t.z - b.z));
    const def = WEAPONS[bot.current] || WEAPONS.ar, muzzle = bot.model?.muzzleWorld ? bot.model.muzzleWorld(_m) : _m.copy(eye);
    const p = B.answerHit[rankOf(bot)] ?? B.answerHit.VETERAN, ends = [];
    let dmg = 0;
    for (let i = 0; i < B.answerRounds; i++) {
      const on = Math.random() < p, j = on ? 0.15 : 1.2;
      const end = [_t.x + (Math.random() - 0.5) * j, _t.y + (Math.random() - 0.5) * j, _t.z + (Math.random() - 0.5) * j];
      ends.push(end);
      sk.g.fx?.tracer?.(muzzle, _e.set(end[0], end[1], end[2]), 0.012, 0.07);
      if (on) dmg += (def.dmg || 20) * sk.g.roster.dmgMul(bot.id);
    }
    bot.recoil = 1;
    sk.g.audio?.gunshot?.(def.id, sk.g.distTo(b.x, b.z), sk.g.panTo(b.x, b.z), b);
    botFire(bot, def, muzzle, ends.slice(0, def.pellets || 1));
    if (dmg > 0) request(sk, bot.id, { k: 'hurt', o: s.owner, s: bot.id, dmg, w: def.id });
    return;
  }
}

export function botsThink(sk, dt, now) {
  const R = sk.g.roster;
  for (const c of R.list) {
    const bot = c.ent;
    if (c.kind !== 'bot' || !bot || bot.remote || !bot.alive || !R.isMine(c.id)) continue;
    const m = memo(sk, bot);
    if (flee(sk, bot, now)) continue;
    m.think -= dt;
    if (m.think > 0) continue;
    m.think = B.think;
    useRewards(sk, bot, m);
    seekCrate(sk, bot) || answerSentry(sk, bot, m);
  }
}

