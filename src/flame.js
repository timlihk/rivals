// SCORCHER flamethrower in the world: the visible stream (shared by the player, the AI and the other LAN
// player's puppet) and one tick of damage. The stream is cut short by the first wall along the aim, and
// damage needs a clear line from the nozzle to the target's head, chest or hips (flame_math.js).
import * as THREE from 'three';
import { EFFECTS } from './config.js';
import { flameExposure, flameTick } from './flame_math.js';
import { FLAME_STREAM as S, FLAME_JET } from './fx_look.js';
import { TILE } from './fx_atlas.js';

const _hit = {}, _v = new THREE.Vector3(), _w = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3();
const _o = new THREE.Vector3(), _c = new THREE.Color();
const PTS = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const DEG = Math.PI / 180;
const COL = { hot: new THREE.Color(4.2, 2.3, 0.7), tip: new THREE.Color(3.2, 1.1, 0.25), smoke: new THREE.Color(0.16, 0.14, 0.13), lick: new THREE.Color(3.6, 1.6, 0.4), pilot: new THREE.Color(0.9, 1.5, 4.5) };
const TONE = new THREE.Color(...S.tone), SOOT = new THREE.Color(...S.smoke.color);
const TARGET_PAD = 0.3; // m, body radius added to the cone
const BURN_SOUND_GAP = 0.3; // s between hurt sounds while burning

// Distance the stream travels from origin along dir before a wall (at most the range).
export function flameLength(game, origin, dir, def) {
  const r = def.flame.range;
  return game.physics.raycast(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, r, _hit) ? _hit.t : r;
}

// One tick of visible flame from the nozzle (muzzle) along dir. The body of the stream is gobs of photographed
// fire (the flipbook of src/fx_fireball.js) thrown down the aim: each slows in the air, swells, and burns from
// bright flame to rolling soot by the time it reaches the end, so the stream has structure, colour and smoke
// instead of a white glow. A thin additive jet marks the burning fuel at the nozzle. Without the sheet (it failed
// to load) the old additive sprites carry the whole stream.
const CORE_OVERLAP = 1.8; // core sprite size vs spacing (soft sprite texture: visible core is ~half its scale)
let book = 0; // gobs alternate between the two photographed fireballs
const tierOf = (table, q, d) => (table[q] === undefined ? d : table[q]);
export function emitFlame(game, muzzle, dir, def) {
  const fx = game.fx, f = def.flame, len = flameLength(game, muzzle, dir, def);
  const balls = fx.fireballs && fx.fireballs.ready ? fx.fireballs : null;
  _r.set(-dir.z, 0, dir.x);
  if (_r.lengthSq() < 1e-6) _r.set(1, 0, 0);
  _r.normalize();
  _u.crossVectors(_r, dir);
  const spread = Math.tan(f.cone * DEG) * 0.8;
  const jet = fx.jets || null;
  if (jet) jet.feed(muzzle, dir, f.speed, len, game.physics);
  // core: positions along the stream at (i / n)^curve of its length (only the nozzle jet when the gobs draw the rest)
  for (let i = 0; i < f.core && !jet; i++) {
    const u = (i + Math.random()) / f.core, k = Math.pow(u, f.coreCurve), d = len * k;
    if (balls && k > S.jetShare) break;
    // never smaller than the gap to the next sprite, so the core reads as one tongue, not beads
    const gap = len * (Math.pow(Math.min(1, u + 1 / f.core), f.coreCurve) - k);
    const wob = spread * d * 0.35;
    _o.copy(muzzle).addScaledVector(dir, d).addScaledVector(_r, (Math.random() - 0.5) * wob).addScaledVector(_u, (Math.random() - 0.5) * wob + d * d * 0.004);
    _c.copy(COL.hot).lerp(COL.tip, Math.min(1, k * 1.3)).multiplyScalar(1 - k * 0.45);
    let size = Math.max(f.coreNear + (f.coreFar - f.coreNear) * k, Math.min(f.coreFar * 0.6, gap * CORE_OVERLAP));
    if (balls) size = Math.min(size, S.jetSize);
    fx.spawn({ pos: _o, vel: _v.copy(dir).multiplyScalar(f.speed * 0.25), life: def.interval * 3, size0: size * 0.85, size1: size * 1.2, color: _c, alpha: balls ? 0.7 : 1, additive: true, map: fx.S.smoke, rotVel: (Math.random() - 0.5) * 8 });
  }
  if (balls) {
    const n = tierOf(S.gobs, fx.quality, 1), wide = tierOf(S.wide, fx.quality, 1), open = fx.sourceOpen ? fx.sourceOpen(muzzle) : 1;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sr = Math.sqrt(Math.random()) * spread * 0.6;
      _w.copy(dir).addScaledVector(_r, Math.cos(a) * sr).addScaledVector(_u, Math.sin(a) * sr).normalize();
      // with the jet drawn, the photographed fire starts part of the way down it (the fuel has to catch) and is
      // what peels off the stream and rolls at its end
      const from = jet ? Math.min(len * FLAME_JET.gobFrom, FLAME_JET.gobMax) * (0.6 + Math.random() * 0.8) : 0.2;
      const speed = Math.max(4, f.speed * (0.9 + Math.random() * 0.3) - S.drag * from), reach = (len - from) * S.drag / speed;
      // time to fly the reach under the drag of the fireball pool, a little longer so the tip rolls over
      const fly = reach < 0.97 ? -Math.log(1 - reach) / S.drag : S.life[1];
      const life = Math.min(S.life[1], Math.max(S.life[0], fly + S.linger));
      const end = Math.min(S.size1[2], S.size1[0] + S.size1[1] * len) * wide * (0.8 + Math.random() * 0.4);
      _o.copy(muzzle).addScaledVector(dir, from + speed * def.interval * (i / n));
      if (jet) _o.y -= 0.5 * FLAME_JET.gravity * (from / f.speed) ** 2;
      _v.copy(_w).multiplyScalar(speed); _v.y += jet ? S.rise - FLAME_JET.gravity * 0.45 : S.rise;
      balls.spawn({ kind: book++ & 1, pos: _o, vel: _v, life, drag: S.drag, flame: life * S.burn,
        size0: (jet ? S.size0Jet : S.size0) * wide, size1: end * (jet ? S.endJet : 1), rot: Math.random() * 6.28, spin: (Math.random() - 0.5) * 2.4, flip: Math.random() < 0.5 ? -1 : 1,
        start: jet ? FLAME_JET.gob.start : S.start, cut: jet ? FLAME_JET.gob.cut : S.cut, end: jet ? FLAME_JET.gob.end : S.end, heat: jet ? FLAME_JET.gob.heat : S.heat, alpha: jet ? FLAME_JET.gob.alpha : 1, open, color: TONE });
    }
  } else {
    // loose licks travelling the length of the stream
    for (let i = 0; i < f.particles; i++) {
      const a = Math.random() * Math.PI * 2, sr = Math.sqrt(Math.random()) * spread;
      _w.copy(dir).addScaledVector(_r, Math.cos(a) * sr).addScaledVector(_u, Math.sin(a) * sr).normalize();
      const speed = f.speed * (0.85 + Math.random() * 0.3), life = Math.max(0.05, len / speed);
      fx.spawn({ pos: muzzle, vel: _v.copy(_w).multiplyScalar(speed), life, size0: 0.12, size1: f.coreFar * (0.9 + Math.random() * 0.5), color: COL.tip, alpha: 0.8, additive: true, gravity: -1.5, map: fx.S.smoke, rotVel: (Math.random() - 0.5) * 6 });
    }
  }
  fx.spawn({ pos: muzzle, life: 0.05, size0: 0.1, size1: 0.22, color: COL.hot, additive: true, map: fx.S.glow });
  // black smoke rolling off the far end (the last third of the stream), lit by the sun like any other smoke
  if (Math.random() < EFFECTS.flameSmoke) {
    const K = S.smoke;
    fx.spawn({ pos: _o.copy(muzzle).addScaledVector(dir, len * (0.7 + Math.random() * 0.3)), vel: _w.copy(dir).multiplyScalar(1.5).setY(1.4), life: K.life[0] + Math.random() * K.life[1],
      size0: K.size[0], size1: K.size[1], color: SOOT, alpha: K.alpha, drag: 1.2, tile: Math.random() < 0.5 ? TILE.billow : TILE.vapour, fadeIn: 0.12, hold: K.hold, gravity: -0.5,
      wind: fx.sourceWind ? fx.sourceWind(_o) : 1, open: fx.sourceOpen ? fx.sourceOpen(_o) : 1 });
  }
  if (len < f.range && Math.random() < 0.5) {
    _o.copy(muzzle).addScaledVector(dir, len - 0.15);
    if (balls) balls.spawn({ kind: Math.random() < 0.5 ? 0 : 1, pos: _o, vel: _v.set((Math.random() - 0.5) * 1.5, 1.6, (Math.random() - 0.5) * 1.5), life: S.splash.life, flame: S.splash.life * S.burn,
      size0: S.splash.size[0], size1: S.splash.size[1], rot: Math.random() * 6.28, start: S.splash.start, end: S.end, heat: S.heat, color: TONE });
    else fx.spawn({ pos: _o, life: 0.25, size0: 0.6, size1: 1.6, color: COL.lick, additive: true, map: fx.S.smoke });
  }
  fx.flash(_o.copy(muzzle).addScaledVector(dir, Math.min(2, len * 0.5)), 0xff8a3a, EFFECTS.flameLight * (0.7 + Math.random() * 0.6), 10, 0.09);
  return len;
}

// the small pilot flame at the nozzle while the flamethrower is out and not firing
export function pilotFlame(game, muzzle) {
  const fx = game.fx;
  fx.spawn({ pos: muzzle, vel: _v.set(0, 0.25, 0), life: 0.1, size0: 0.055, size1: 0.085, color: COL.pilot, additive: true, map: fx.S.glow });
  if (Math.random() < 0.5) fx.spawn({ pos: muzzle, vel: _v.set(0, 0.4, 0), life: 0.14, size0: 0.04, size1: 0.07, color: COL.tip, additive: true, map: fx.S.glow });
}

// A few licks of fire on a burning target.
export function burnAt(game, at) {
  game.fx.spawn({ pos: at, vel: _v.set((Math.random() - 0.5) * 0.6, 1.4, (Math.random() - 0.5) * 0.6), life: 0.35, size0: 0.25, size1: 0.7, color: COL.lick, additive: true, map: game.fx.S.smoke });
}

// Damage of this tick from combatant `shooter` (id) to every hostile combatant in the cone (teammates are
// not even tested with friendly fire off; a bot's eye / a player's head is the upper aim point).
// origin: eye / nozzle; dir: unit aim. Returns the distance of the nearest burn or -1.
export function flameDamage(game, shooter, origin, dir, def) {
  const phys = game.physics, R = game.roster;
  if (game.state !== 'live') return -1;
  const sc = R.get(shooter), from = sc && sc.ent ? sc.ent.body : null, mul = R.dmgMul(shooter);
  let near = -1;
  _o.copy(origin);
  for (const vc of R.targetsOf(shooter)) {
    const victim = vc.ent;
    victim.chest(PTS[0]);
    if (victim.eye) victim.eye(PTS[1]); else victim.head(PTS[1]);
    PTS[2].copy(PTS[0]); PTS[2].y -= 0.35;
    const dist = flameExposure(_o, dir, PTS, def, (p) => phys.los(_o.x, _o.y, _o.z, p.x, p.y, p.z), TARGET_PAD);
    if (dist < 0) continue;
    burnAt(game, PTS[0]);
    const dmg = flameTick(def, dist, mul);
    if (shooter === game.myId) { const ar = game.arsenal; ar.hits++; ar.dealt += dmg; }
    game.hit(vc.id, dmg, 'body', PTS[0].clone(), def.id, shooter, { flame: true, from });
    if (near < 0 || dist < near) near = dist;
  }
  return near;
}

// Flame damage to the local player: the hurt sound and big flinch only a few times a second.
export function burnPlayer(game, dmg, fromX, fromZ) {
  const loud = game.time - (game._burnSoundT || -9) > BURN_SOUND_GAP;
  if (loud) game._burnSoundT = game.time;
  game.player.damage(dmg, fromX, fromZ, !loud, true);
}
