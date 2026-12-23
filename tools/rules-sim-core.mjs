// Deterministic headless combat simulator core (Node only, no browser).
// Runs the real game logic (Bot, Player, Arsenal, Ballistics, Projectiles, Grenades, Gadgets, CombatPart)
// against real built maps via test/helpers/map_harness.mjs.
import '../test/helpers/map_harness.mjs';
import { Group, Scene, Vector3 } from 'three';
import { registerHooks } from 'node:module';

// Stub soldier_asset.js and document DOM hooks before importing game modules that reference them.
const noop = () => {};
const fakeEl = () => ({ style: {}, appendChild: noop, textContent: '' });
const prevDoc = globalThis.document || {};
const prevCreate = prevDoc.createElement;
globalThis.document = {
  ...prevDoc,
  createElement: (tag) => {
    const el = prevCreate ? prevCreate.call(prevDoc, tag) : {};
    if (!el.style) el.style = {};
    if (!el.appendChild) el.appendChild = noop;
    return el;
  },
  getElementById: prevDoc.getElementById || (() => fakeEl()),
  body: prevDoc.body || fakeEl(),
};

const drawing = registerHooks({
  load(url, ctx, next) {
    return url.endsWith('/src/soldier_asset.js')
      ? { format: 'module', source: 'export function withSoldierAsset() {}', shortCircuit: true }
      : next(url, ctx);
  },
});
const { Bot } = await import('../src/bot.js');
drawing.deregister();

const { MAPS, build } = await (await import('../test/helpers/map_harness.mjs')).loadMaps();
const { Roster } = await import('../src/combatants.js');
const { Squad } = await import('../src/bot_squad.js');
const { Player } = await import('../src/player.js');
const { Arsenal, WeaponState } = await import('../src/weapons.js');
const { Ballistics } = await import('../src/ballistics.js');
const { Projectiles } = await import('../src/projectiles.js');
const { Grenades } = await import('../src/grenades.js');
const { Gadgets } = await import('../src/gadgets.js');
const { CombatPart } = await import('../src/hits.js');
const { RecoilState } = await import('../src/recoil.js');
const { FeelState } = await import('../src/recoil_feel.js');
const { rayAabb } = await import('../src/ballistics_math.js');
const { crouchEaseStep } = await import('../src/crouch_view.js');
const { setMatchRules } = await import('../src/rules.js');
const { perceivedDist, hearMul, visionRange } = await import('../src/weather_rules.js');
const { ContactWorld } = await import('../src/loose_contact.js');
const { DIFFICULTY, PLAYER, WEATHER, damp } = await import('../src/config.js');
const { SERVICE_IDS } = await import('../src/config_service.js');

export const BULLET_PRIMARIES = ['ar', 'm4a1', 'ak12', 'qbz191', 'mp7', 'shotgun', 'benelli', 'sniper', 'm82', 'qbu203', 'minigun'];
export const SPECIAL_PRIMARIES = ['crossbow', 'gl', 'homing', 'flamer', 'tesla', 'freeze', 'sticky', 'disc', 'bazooka', 'plasma'];
export const ALL_PRIMARIES = [...BULLET_PRIMARIES, ...SPECIAL_PRIMARIES];
// Excluded: railgun (bot_aim.js does not fire beams), grapple/drone/shrink (utility specials without combat AI loop).
export const EXCLUDED_PRIMARIES = ['railgun', 'grapple', 'drone', 'shrink'];

const DT = 1 / 60;
const TRADE_GRACE_FRAMES = 90; // 1.5 s post-mortem projectile flight window for trade detection
const worlds = new Map();
export function getWorld(key) {
  if (!MAPS[key]) throw new Error(`Unknown map: ${key}`);
  if (!worlds.has(key)) {
    const w = build(key);
    w.contacts = new ContactWorld(w.physics.solids);
    worlds.set(key, w);
  }
  return worlds.get(key);
}

// Deterministic hash & LCG PRNG matching test/helpers/bot_sim.mjs style.
export function hashSeed(...parts) {
  let h = 2166136261 >>> 0;
  for (const p of parts) {
    const s = String(p);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
  }
  return (h || 1) >>> 0;
}

function seedRandom(seed) {
  let s = seed >>> 0;
  Math.random = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s + 0.5) / 4294967296;
  };
}

class SimBot extends Bot {
  _newModel() {
    this.model = { root: new Group(), guns: {}, update: noop, setGun: noop, muzzleWorld: (o) => this.eye(o), die: noop, revive: noop, updateDead: noop, dead: false };
  }
  _pose() {}
}

class SimProjectiles extends Projectiles {
  _mesh() { return new Group(); }
}

function boxRaycast(ox, oy, oz, dx, dy, dz, maxT, out) {
  if (!this.alive) return null;
  const b = this.body, r = PLAYER.radius;
  const H = PLAYER.height + (PLAYER.crouchHeight - PLAYER.height) * this.crouchT;
  const t = rayAabb(ox, oy, oz, dx, dy, dz, b.x - r, b.y, b.z - r, b.x + r, b.y + H, b.z + r);
  if (t < 0 || t > maxT) return null;
  const h = oy + dy * t - b.y, hit = out || { point: new Vector3() };
  hit.t = t;
  hit.zone = h > H - 0.3 ? 'head' : h < H * 0.45 ? 'limb' : 'body';
  hit.point.set(ox + dx * t, oy + dy * t, oz + dz * t);
  return hit;
}

function headlessArsenal(g, weapon) {
  const ars = Object.create(Arsenal.prototype);
  const states = {};
  for (const id of [weapon, 'revolver', 'knife']) states[id] = new WeaponState(id);
  Object.assign(ars, {
    game: g, states, current: weapon, heldFrag: null, readyIn: 0, switchDir: 0,
    throwT: 0, tl: { name: null }, lastShot: Object.create(null), shots: 0, hits: 0, heads: 0, dealt: 0, ads: 0,
    spreadInput: {}, recoil: new RecoilState(), feel: new FeelState(), spin: { ready: true },
  });
  ars.muzzleWorld = (out) => g.player.eyePos(out);
  ars._shotFeel = function (player, st, d) {
    this._applyRecoil(player, d);
    st.bloom = Math.min(d.bloomMax, st.bloom + d.bloom);
  };
  return ars;
}

// Same scripted controller as test/helpers/replay_sim.mjs: stand-in for a human player in --mode=humanvbot.
function scriptedController(g, p, f) {
  let best = null, bd = Infinity;
  for (const c of g.roster.list) {
    if (c.kind === 'local' || !c.ent?.alive || !g.roster.hostile(p.id, c.id)) continue;
    const d = Math.hypot(c.ent.body.x - p.body.x, c.ent.body.z - p.body.z);
    if (d < bd) { bd = d; best = c.ent; }
  }
  const strafe = Math.sin(f / 70) * 2.4;
  const yaw = best ? Math.atan2(-(best.body.x - p.body.x), -(best.body.z - p.body.z)) + Math.sin(f / 13) * 0.02 : p.yaw;
  const pitch = best ? Math.atan2(best.body.y + 1.25 - (p.body.y + PLAYER.eye), Math.max(0.1, bd)) : 0;
  const fire = !!best && (f % 50) < 14 ? 1 : 0;
  const crouch = (f % 300) > 220 ? 1 : 0;
  const ads = (f % 400) > 250 ? 1 : 0;
  return [p.spawn[0] + strafe, p.spawn[2], yaw, pitch, fire | (crouch << 1) | (ads << 2)];
}

function applyPlayerInput(p, input, dt) {
  const [x, z, yaw, pitch, flags] = input, b = p.body;
  b.vx = (x - b.x) / dt; b.vz = (z - b.z) / dt; b.x = x; b.z = z; b.onGround = true;
  p.speed = Math.hypot(b.vx, b.vz); p.yaw = yaw; p.pitch = pitch;
  p.crouching = !!(flags & 2); b.h = p.crouching ? PLAYER.crouchHeight : PLAYER.height;
  p.crouchT = damp(p.crouchT, p.crouching ? 1 : 0, 14, dt);
  p.eyeCrouch = crouchEaseStep(p.crouchEase, p.crouching ? 1 : 0, dt);
  p.ads = damp(p.ads, flags & 4 ? 1 : 0, 12, dt);
  p._sway(dt);
  return !!(flags & 1);
}

function pinBotWeapon(bot, weaponId) {
  if (!bot.weapons[weaponId]) {
    bot.weapons[weaponId] = new WeaponState(weaponId);
    bot.weaponTimers = Object.values(bot.weapons);
  }
  bot.forceGun = weaponId;
  bot.current = weaponId;
  bot.weapons[weaponId].reset();
  bot.kit = { close: weaponId, mid: weaponId, long: weaponId };
  bot.brain._weapons = noop;
  bot.brain.trySwitch = () => false;
}

function sinkProxy(obj) {
  return new Proxy(obj, { get: (t, k) => (k in t ? t[k] : noop) });
}

function createSimGame(W, weatherKey) {
  const zero = () => 0, loop = { set: noop };
  const wxRange = visionRange(WEATHER.rules[weatherKey] || WEATHER.rules.clear);
  const g = {
    map: W.map, nav: W.nav, physics: W.physics, frame: 0, time: 0,
    mode: 'duel', qualityLevel: 'low', state: 'live', scene: new Scene(),
    camera: { position: new Vector3() }, S: { glow: null }, botGun: 'ar',
    roster: new Roster(),
    weather: { key: weatherKey, visDist: (d) => perceivedDist(d, wxRange), hearMul: (l) => hearMul(weatherKey, l) },
    audio: sinkProxy({ loop: () => loop }),
    later: noop,
    fx: sinkProxy({ tracer: () => null, S: { glow: null, smoke: null }, water: null, contacts: W.contacts }),
    hud: sinkProxy({ medals: null }),
    D: sinkProxy({}),
    netSync: { renderTs: () => 0 },
    net: { send: noop, flush: noop, serverNow: () => 0, host: true },
    mp: null,
    input: { btnPressed: [false, false, false], btn: [false, false, false] },
    panTo: zero, distTo: zero,
    endRound: noop, onFoeKilled: noop, onPlayerHurt: noop, onPlayerDeath: noop, onOwnedDeath: noop,
    _hurtLocal: CombatPart.prototype._hurtLocal,
    _hurtBot: CombatPart.prototype._hurtBot,
    _sumTick: CombatPart.prototype._sumTick,
    _statHit: noop,
    cid: CombatPart.prototype.cid,
    arsenal: { current: 'ar', ads: 0, switchDir: 0 },
  };
  Object.defineProperty(g, 'myId', { get: () => g.roster.localId, configurable: true });
  Object.defineProperty(g, 'isHost', { get: () => true, configurable: true });
  g.squad = new Squad(g);
  g.proj = new SimProjectiles(g);
  g.nades = new Grenades(g);
  g.nades._tpl = { g40: new Group(), frag: new Group() };
  g.gadgets = new Gadgets(g);
  g.gadgets.arcs.draw = noop;
  g.gadgets.stickies.spawn = function (pos, vel, owner, def, id = 0) {
    const c = { id: id || this.nextId++, owner, def, mesh: new Group(), light: null, pos: pos.clone(), vel: vel.clone(), stuck: null, off: new Vector3(), age: 0, beepT: 0.8 };
    this.list.push(c);
    return c;
  };
  g.spawnGrenade = CombatPart.prototype.spawnGrenade;
  g.spawnProjectile = CombatPart.prototype.spawnProjectile;
  g.noise = (x, y, z, loud, id) => { for (const c of g.roster.list) if (c.ent?.hear) c.ent.hear(x, y, z, loud, id); };
  g.ballistics = new Ballistics(g);
  return g;
}

function hasActiveShotsFrom(g, ownerId) {
  for (const b of g.ballistics.pool) if (b.on && b.owner === ownerId) return true;
  for (const p of g.proj.list) if (p.owner === ownerId) return true;
  for (const n of g.nades.list) if (n.owner === ownerId) return true;
  for (const s of g.gadgets.stickies.list) if (s.owner === ownerId) return true;
  return false;
}

// Run one deterministic round and return per-round outcome & metrics.
export function runFight({
  map = 'pier',
  rules = 'realistic',
  diff = 'normal',
  weaponA = 'ar',
  weaponB = 'ak12',
  seed = 1,
  roundIdx = 0,
  maxSec = 45,
  weather = 'clear',
  mode = 'botvbot',
  noGrenades = mode === 'botvbot',
  botDmgMulOverride = null,
  botReactMul = 1,
  botErrMul = 1,
} = {}) {
  const prevRandom = Math.random;
  try {
    const W = getWorld(map);
    const roundSeed = hashSeed(seed, map, rules, diff, weaponA, weaponB, roundIdx, weather, mode, botDmgMulOverride, botReactMul, botErrMul);
    seedRandom(roundSeed);
    const g = createSimGame(W, weather);
    setMatchRules(g, { rp: rules });
    if (Number.isFinite(botDmgMulOverride)) {
      g.matchRules = Object.freeze({ ...g.matchRules, botDmgMul: null }); // the override below wins over the preset's table
      g.roster.rules = g.matchRules;
    }

    const baseD = DIFFICULTY[diff];
    const diffB = {
      ...baseD,
      reaction: baseD.reaction * botReactMul,
      aimSigma: baseD.aimSigma * botErrMul,
      dmgMul: Number.isFinite(botDmgMulOverride) ? botDmgMulOverride : baseD.dmgMul,
      grenades: noGrenades ? 0 : baseD.grenades,
    };
    const diffA = { ...baseD, grenades: noGrenades ? 0 : baseD.grenades };

    const spA = W.map.spawnsA, spB = W.map.spawnsB;
    const swapEnds = mode === 'botvbot' && (roundIdx % 2 === 1);
    const ptA = (swapEnds ? spB : spA)[Math.floor(roundIdx / (mode === 'botvbot' ? 2 : 1)) % (swapEnds ? spB : spA).length];
    const ptB = (swapEnds ? spA : spB)[Math.floor(roundIdx / (mode === 'botvbot' ? 2 : 1)) % (swapEnds ? spA : spB).length];
    const yawA = swapEnds ? W.map.yawB : W.map.yawA;
    const yawB = swapEnds ? W.map.yawA : W.map.yawB;

    let entA, ars = null;
    if (mode === 'humanvbot') {
      const p = new Player(g);
      p.id = 1;
      p.spawn = ptA;
      g.player = p;
      g.roster.add({ id: 1, team: -1, kind: 'local', owner: 1, ent: p });
      p.reset(ptA[0], ptA[1], ptA[2], yawA);
      ars = headlessArsenal(g, weaponA);
      g.arsenal = ars;
      entA = p;
    } else {
      const dummy = new Player(g);
      dummy.reset(0, -100, 0, 0); dummy.alive = false;
      g.player = dummy;
      const botA = new SimBot(g, { team: 0, id: 100 });
      botA.raycast = boxRaycast;
      g.roster.add({ id: 100, team: 0, kind: 'bot', owner: 1, ent: botA });
      botA.reset(ptA[0], ptA[1], ptA[2], yawA, diffA);
      pinBotWeapon(botA, weaponA);
      entA = botA;
    }

    const botB = new SimBot(g, { team: 1, id: 101 });
    botB.raycast = boxRaycast;
    g.roster.add({ id: 101, team: 1, kind: 'bot', owner: 1, ent: botB });
    // Re-seed right before entity reset so lazy Three.js Sprite/BufferGeometry UUIDs never shift the fight PRNG.
    seedRandom(roundSeed);
    if (mode === 'humanvbot') entA.reset(ptA[0], ptA[1], ptA[2], yawA);
    else { entA.reset(ptA[0], ptA[1], ptA[2], yawA, diffA); pinBotWeapon(entA, weaponA); }
    botB.reset(ptB[0], ptB[1], ptB[2], yawB, diffB);
    pinBotWeapon(botB, weaponB);
    const entB = botB;

    const idA = mode === 'humanvbot' ? 1 : 100;
    const idB = 101;
    const stats = {
      shotsA: 0, shotsB: 0,
      hitsA: 0, hitsB: 0,
      firstShotFrame: null,
      firstHitFrame: null,
      firstHitOnAFrame: null,
      firstHitOnBFrame: null,
      hitDistSum: 0, hitDistCount: 0,
      killDist: null, killZone: null, killWeapon: null,
      zoneCounts: { head: 0, body: 0, limb: 0 },
      crouchZones: { head: 0, body: 0, limb: 0 },
      standZones: { head: 0, body: 0, limb: 0 },
      penHits: 0,
      dmgDealtA: 0, dmgDealtB: 0,
    };

    // Track trigger pulls / shots across bullets, projectiles, grenades, and arc/flame ticks.
    const origFire = g.ballistics.fire.bind(g.ballistics);
    let lastShotTagA = -1, lastShotTagB = -1;
    g.ballistics.fire = (o) => {
      if (o.owner === idA) {
        if (!o.shot || o.shot !== lastShotTagA) { stats.shotsA++; lastShotTagA = o.shot || (lastShotTagA - 1); }
      } else if (o.owner === idB) {
        stats.shotsB++;
      }
      if (stats.firstShotFrame === null) stats.firstShotFrame = g.frame;
      return origFire(o);
    };
    const origSpawnProj = g.proj.spawn.bind(g.proj);
    g.proj.spawn = (kind, pos, vel, def, owner, target, id) => {
      if (owner === idA) stats.shotsA++; else if (owner === idB) stats.shotsB++;
      if (stats.firstShotFrame === null) stats.firstShotFrame = g.frame;
      return origSpawnProj(kind, pos, vel, def, owner, target, id);
    };
    const origSpawnNade = g.nades.spawn.bind(g.nades);
    g.nades.spawn = (pos, vel, owner, def, id) => {
      if (def) {
        if (owner === idA) stats.shotsA++; else if (owner === idB) stats.shotsB++;
        if (stats.firstShotFrame === null) stats.firstShotFrame = g.frame;
      }
      return origSpawnNade(pos, vel, owner, def, id);
    };
    const origArcEnd = g.gadgets.arcs.draw;
    // Also count flame / arc ticks via g.hit? Better: count shots on botSpecialShot/fireFlame/fireArc if needed;
    // for g.hit, count hits & damage reliably for every weapon!
    let curBulletPens = 0;
    const origBallHit = g.ballistics._hit.bind(g.ballistics);
    g.ballistics._hit = (b, h, dx, dz) => {
      curBulletPens = b.pens || 0;
      const res = origBallHit(b, h, dx, dz);
      curBulletPens = 0;
      return res;
    };

    const baseHit = CombatPart.prototype.hit;
    g.hit = (victimId, dmg, zone, point, weaponId, shooterId, o) => {
      const vc = g.roster.get(victimId);
      const sc = g.roster.get(shooterId);
      const aliveBefore = vc?.ent?.alive;
      const dist = vc?.ent && sc?.ent ? Math.hypot(vc.ent.body.x - sc.ent.body.x, vc.ent.body.z - sc.ent.body.z) : null;
      if (aliveBefore && dmg > 0 && shooterId !== victimId) {
        if (stats.firstHitFrame === null) stats.firstHitFrame = g.frame;
        if (victimId === idA && stats.firstHitOnAFrame === null) stats.firstHitOnAFrame = g.frame;
        if (victimId === idB && stats.firstHitOnBFrame === null) stats.firstHitOnBFrame = g.frame;
        if (shooterId === idA) { stats.hitsA++; stats.dmgDealtA += dmg; }
        else if (shooterId === idB) { stats.hitsB++; stats.dmgDealtB += dmg; }
        if (dist !== null) { stats.hitDistSum += dist; stats.hitDistCount++; }
        if (zone === 'head' || zone === 'body' || zone === 'limb') {
          stats.zoneCounts[zone]++;
          const crouched = vc.ent.crouchT >= 0.5;
          (crouched ? stats.crouchZones : stats.standZones)[zone]++;
        }
        if (curBulletPens > 0) stats.penHits++;
      }
      const out = baseHit.call(g, victimId, dmg, zone, point, weaponId, shooterId, o);
      if (aliveBefore && vc?.ent && !vc.ent.alive) {
        if (stats.killDist === null && dist !== null) stats.killDist = dist;
        if (stats.killZone === null) stats.killZone = zone;
        if (stats.killWeapon === null) stats.killWeapon = weaponId;
      }
      return out;
    };

    // For flame/arc/sticky weapons where shots aren't bullets/projectiles, track shots from weapon state ammo drop.
    let prevAmmoA = mode === 'botvbot' ? entA.weapons[weaponA].ammo : ars.states[weaponA].ammo;
    let prevAmmoB = botB.weapons[weaponB].ammo;

    const maxFrames = Math.round(maxSec / DT);
    let deathFrameA = null, deathFrameB = null;
    for (let f = 0; f < maxFrames; f++) {
      g.frame = f;
      g.time += DT;
      if (mode === 'humanvbot' && entA.alive) {
        const st = ars.states[ars.current];
        st.update(DT);
        if (st.ammo <= 0 && !st.reloading) st.startReload();
        const input = scriptedController(g, entA, f);
        const shoot = applyPlayerInput(entA, input, DT);
        ars.ads = entA.ads;
        if (shoot) ars.tryFire(entA);
      }
      g.squad.update(DT);
      g.ballistics.update(DT);
      g.proj.update(DT);
      g.nades.update(DT);
      g.gadgets.update(DT);

      // Catch ammo-based shot counts for weapons like flamer / tesla / sticky that don't go through ballistics/proj.
      const ammoA = mode === 'botvbot' ? entA.weapons[weaponA].ammo : ars.states[weaponA].ammo;
      const ammoB = botB.weapons[weaponB].ammo;
      if (['flamer', 'tesla', 'sticky'].includes(weaponA) && ammoA < prevAmmoA) {
        stats.shotsA += prevAmmoA - ammoA;
        if (stats.firstShotFrame === null) stats.firstShotFrame = f;
      }
      if (['flamer', 'tesla', 'sticky'].includes(weaponB) && ammoB < prevAmmoB) {
        stats.shotsB += prevAmmoB - ammoB;
        if (stats.firstShotFrame === null) stats.firstShotFrame = f;
      }
      prevAmmoA = ammoA;
      prevAmmoB = ammoB;

      if (stats.firstShotFrame === null) {
        const sA = mode === 'humanvbot' ? ars.shots : entA.gun.shots;
        if (sA > 0 || botB.gun.shots > 0) stats.firstShotFrame = f;
      }
      if (!entA.alive && deathFrameA === null) deathFrameA = f;
      if (!entB.alive && deathFrameB === null) deathFrameB = f;
      if (!entA.alive || !entB.alive) break;
    }

    // Trade check: if one died while the other's projectiles are still in flight, let them finish.
    if ((deathFrameA !== null) !== (deathFrameB !== null)) {
      const deadId = deathFrameA !== null ? idA : idB;
      for (let t = 0; t < TRADE_GRACE_FRAMES && entA.alive !== entB.alive && hasActiveShotsFrom(g, deadId); t++) {
        g.frame++;
        g.time += DT;
        g.ballistics.update(DT);
        g.proj.update(DT);
        g.nades.update(DT);
        g.gadgets.update(DT);
        if (!entA.alive && deathFrameA === null) deathFrameA = g.frame;
        if (!entB.alive && deathFrameB === null) deathFrameB = g.frame;
      }
    }

    const shotsA = mode === 'humanvbot' ? ars.shots : entA.gun.shots;
    const shotsB = botB.gun.shots;
    const aDead = deathFrameA !== null, bDead = deathFrameB !== null;
    const bothDie = aDead && bDead;
    const winner = bothDie ? 'draw' : bDead ? 'A' : aDead ? 'B' : 'timeout';
    const endFrame = bothDie ? Math.max(deathFrameA, deathFrameB) : bDead ? deathFrameB : aDead ? deathFrameA : maxFrames;
    const roundLength = endFrame * DT;
    const timeToFirstHit = stats.firstHitFrame !== null ? stats.firstHitFrame * DT : null;
    const timeToKill = (aDead || bDead) && stats.firstHitFrame !== null ? (endFrame - stats.firstHitFrame) * DT : null;
    const firstShotToKill = (aDead || bDead) && stats.firstShotFrame !== null ? (endFrame - stats.firstShotFrame) * DT : null;
    const winnerShots = winner === 'A' ? shotsA : winner === 'B' ? shotsB : null;
    const survivalA = aDead ? deathFrameA * DT : roundLength;
    const survivalAfterFirstHitA = aDead && stats.firstHitOnAFrame !== null ? (deathFrameA - stats.firstHitOnAFrame) * DT : null;
    const timeToFirstHitTakenA = stats.firstHitOnAFrame !== null ? stats.firstHitOnAFrame * DT : null;

    void origArcEnd;
    return {
      map, rules, diff, mode, weaponA, weaponB, roundIdx,
      winner, bothDie, timedOut: !aDead && !bDead,
      roundLength,
      timeToFirstHit,
      timeToKill,
      firstShotToKill,
      shotsFiredPerKill: winnerShots,
      shotsA, shotsB,
      hitsA: stats.hitsA, hitsB: stats.hitsB,
      engagementDistance: stats.killDist ?? (stats.hitDistCount ? stats.hitDistSum / stats.hitDistCount : null),
      meanHitDistance: stats.hitDistCount ? stats.hitDistSum / stats.hitDistCount : null,
      killZone: stats.killZone,
      killWeapon: stats.killWeapon,
      zoneCounts: stats.zoneCounts,
      crouchZones: stats.crouchZones,
      standZones: stats.standZones,
      penHits: stats.penHits,
      aDead, bDead,
      survivalA,
      survivalAfterFirstHitA,
      timeToFirstHitTakenA,
    };
  } finally {
    Math.random = prevRandom;
  }
}

export const SIM_DIFFS = ['easy', 'normal', 'hard'];
export const SIM_RULES = ['standard', 'realistic'];
export const SIM_SERVICE = SERVICE_IDS;
