// Replication of the host's AI bots: what a bot fires goes out like a human's shots, with s = the bot's id,
// so every other client draws it from the bot's puppet (net_game.js _mpFire, net_special.js). Hits are
// still decided here (the host owns the bot): a bot's bullet on a remote human becomes a 'hit' (bot.js).
//   botFire(bot, def, muzzle, ends)   'fire' with the end points of each pellet (null outside online play)
//   botShot(game, ownerId, msg)       queue a projectile / grenade message if ownerId is an AI bot owned here
// Charges ('stk' / 'stkb') and explosions ('boom' / 'pboom') already go out for every owner this client owns.
const r2 = (v) => Math.round(v * 100) / 100;
export const v2 = (v) => [r2(v.x), r2(v.y), r2(v.z)];

// is this an AI bot of this client, in an online match? (its shots must be sent)
export function sendsFor(game, id) {
  if (!game.mp) return false;
  const c = game.roster.get(id);
  return !!c && c.kind === 'bot' && c.owner === game.roster.me;
}

export function botFire(bot, def, muzzle, ends) {
  if (sendsFor(bot.game, bot.id)) bot.game.net.send({ t: 'fire', w: def.id, m: v2(muzzle), e: ends || [], s: bot.id });
}

export function botShot(game, ownerId, msg) {
  if (sendsFor(game, ownerId)) game.net.send(msg);
}
