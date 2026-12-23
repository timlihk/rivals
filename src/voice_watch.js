// What the squad talks about, read from the live game a few times a second (src/callouts.js calls poll()).
// Team-mates' own actions and state, on every machine, from what the network already carries:
//   a reload starting (a bot's gun, a puppet's reload flag), hp dropping or falling low, a drone going up,
//   a frag leaving a team-mate's hand.
// Perception, only where the bots' senses run (the host, or solo): an enemy grenade or an enemy drone a bot
//   can see (a line of sight within range) or hear (a drone close by); src/callouts.js forwards these as 'vo'.
import { VOICE } from './config_voice.js';
import { dronePose } from './specials_play_net.js';

const droneOf = (g, id) => (g.specials ? dronePose(g.specials, id) : null);
const _a = { x: 0, y: 0, z: 0 }, _b = { x: 0, y: 0, z: 0 };

function reloading(ent) {
  if (ent.remote) return !!ent.reloading;
  const st = ent.weapons && ent.current ? ent.weapons[ent.current] : null;
  return !!(st && st.reloading);
}

// a human team-mate (the local player or a remote one) within m of the body b
function humanNear(game, team, b, m) {
  for (const c of game.roster.list) {
    const e = c.ent;
    if (c.team !== team || c.kind === 'bot' || !e || !e.alive || !e.body) continue;
    if (Math.hypot(e.body.x - b.x, e.body.z - b.z) <= m) return true;
  }
  return false;
}

// one team-mate's state changes since the last poll -> raise(kind, id, pos, extra)
function watchMate(w, game, c, raise) {
  const e = c.ent, b = e.body, rec = w.mates.get(c.id) || { life: -1, hp: 100, rl: false, drone: false };
  const rl = reloading(e), hp = Number.isFinite(e.hp) ? e.hp : 100, drone = !!droneOf(game, c.id);
  if (rec.life === e.life && e.alive) {
    if (rl && !rec.rl) raise('reload', c.id, null, { cover: c.kind === 'bot' && humanNear(game, c.team, b, VOICE.coverMateM) });
    if (hp <= VOICE.lowHp && rec.hp > VOICE.lowHp) raise('lowHp', c.id, null);
    else if (rec.hp - hp >= VOICE.hurtMin) raise('hurt', c.id, null);
    if (drone && !rec.drone) raise('droneUp', c.id, null);
  }
  w.mates.set(c.id, { life: e.life, hp, rl, drone });
}

// frags that left a team-mate's hand since the last poll
function watchNades(w, game, team, raise) {
  const list = game.nades && game.nades.list;
  if (!list) return;
  for (const n of list) {
    if (n.holder || n.def || w.nades.has(n)) continue;
    w.nades.add(n);
    const c = game.roster.get(n.owner);
    if (c && c.team === team && c.kind !== 'local') raise('nadeOut', c.id, null);
  }
}

function sees(game, bot, p, m) {
  const b = bot.body, d = Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z);
  if (d > m) return false;
  _a.x = b.x; _a.y = b.y + 1.6; _a.z = b.z; _b.x = p.x; _b.y = p.y + 0.2; _b.z = p.z;
  return !game.physics || !game.physics.losVec || game.physics.losVec(_a, _b);
}

// host perception: every bot this machine runs, of either team -> perceive(kind, bot, pos)
function watchSenses(w, game, perceive) {
  const R = game.roster, nades = (game.nades && game.nades.list) || [];
  for (const c of R.list) {
    const bot = c.ent;
    if (c.kind !== 'bot' || !bot || bot.remote || !bot.alive || !bot.senses || !bot.body) continue;
    for (const n of nades) {
      const seen = w.warned.get(n);
      if (n.holder || (seen && seen.has(c.team)) || !R.hostile(c.id, n.owner, false)) continue;
      if (!sees(game, bot, n.pos, VOICE.nadeLookM)) continue;
      w.warned.set(n, new Set([...(seen || []), c.team]));
      perceive('nadeWarn', bot, n.pos);
    }
    for (const f of R.list) {
      if (!R.hostile(c.id, f.id, false)) continue;
      const pose = droneOf(game, f.id), key = c.team + ':' + f.id;
      if (!pose) { w.air.delete(key); continue; }
      if (w.air.has(key)) continue;
      const b = bot.body, near = Math.hypot(pose.x - b.x, pose.y - b.y, pose.z - b.z) <= VOICE.airHearM;
      if (!near && !sees(game, bot, pose, VOICE.airLookM)) continue;
      w.air.add(key);
      perceive('air', bot, pose);
    }
  }
}

export function createWatch() {
  return { mates: new Map(), nades: new WeakSet(), warned: new WeakMap(), air: new Set(), acc: 0 };
}

// at VOICE.pollHz: team is the listener's team; raise for own-team lines, perceive for host perception
export function poll(w, game, dt, team, raise, perceive) {
  w.acc += dt;
  if (w.acc < 1 / VOICE.pollHz) return false;
  w.acc = 0;
  for (const c of game.roster.list) {
    if (c.team !== team || c.kind === 'local' || !c.ent || !c.ent.body) continue;
    watchMate(w, game, c, raise);
  }
  watchNades(w, game, team, raise);
  if (game.isHost) watchSenses(w, game, perceive);
  return true;
}
