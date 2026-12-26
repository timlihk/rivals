// Bullet impacts by material (recipes in IMPACT, src/config_gunfeel.js): dust puffs and dust jets, chips and
// splinters, metal sparks with a brief flash, dirt / water / flesh spray, glass glints, and a bullet-hole decal
// where the material takes one. Raises fx.emit('impact', { x, y, z, nx, ny, nz, material, big }) for AUDIO.
// Nothing allocates per impact apart from that event object.
import * as THREE from 'three';
import { IMPACT, IMPACT_SCALE, DECALS } from './config_gunfeel.js';
import { DEBRIS_MATERIALS } from './config_world.js';
import { TILE } from './fx_atlas.js';
import { tierValue, FX_TABLET } from './config_fx_tablet.js';
import { visualSeed } from './ricochet_rule.js';
import { applyRicochet } from './ricochet_fx.js';
import { IMPACT_LOOK, SPARK_LOOK, HOLE_LOOK, isLookHigh } from './fx_look.js';

const _n = new THREE.Vector3(), _t1 = new THREE.Vector3(), _t2 = new THREE.Vector3(), _v = new THREE.Vector3(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _smokeC = new THREE.Color();
const O = { pos: _p, vel: _v, color: null, life: 0, size0: 0, size1: 0, alpha: 1, additive: false, gravity: 0, drag: 0, tile: 0, stretch: 0, frames: 0, rotVel: 0, floor: undefined, wind: 0 };
const COLS = {}; // material -> { dust, chips, spray } linear colours
const WET_SPARK = new THREE.Color(7.1, 3.65, 1.17);
const FOAM = new THREE.Color(0.93, 0.96, 0.98);
const SPARK = new THREE.Color(4.2, 2.5, 0.9), FLASH = new THREE.Color(3.5, 2.6, 1.4), GLINT = new THREE.Color(2.2, 2.4, 2.6);

function lin(c) { return new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace); }
for (const [k, r] of Object.entries(IMPACT)) {
  const tone = IMPACT_LOOK[k]?.tone;
  COLS[k] = { dust: r.dust ? lin(r.dust[5]) : null, toned: r.dust && tone ? lin(r.dust[5]).multiply(new THREE.Color(...tone)) : null, chips: r.chips ? lin(r.chips[4]) : null, spray: r.spray ? lin(r.spray[3]) : null };
}

function basis(nx, ny, nz) {
  _n.set(nx, ny, nz);
  const l = _n.length();
  // A zero-length or non-finite normal (a grazing hit, a collider built without one, a stale index) would
  // leave the two tangent axes at zero, or NaN, and NaN in one attribute kills every sprite in the batch:
  // fall back to straight up, which is what a degenerate surface normal means anyway.
  if (!(l > 1e-6) || !(l < 1e6)) { _n.set(0, 1, 0); _t1.set(1, 0, 0); _t2.set(0, 0, 1); return; }
  _n.multiplyScalar(1 / l);
  if (Math.abs(_n.y) < 0.9) _t1.set(0, 1, 0).cross(_n).normalize(); else _t1.set(1, 0, 0).cross(_n).normalize();
  _t2.crossVectors(_n, _t1);
  if (_t1.lengthSq() < 1e-8 || _t2.lengthSq() < 1e-8) { _t1.set(1, 0, 0); _t2.set(0, 0, 1); }
}
// random direction around the normal: `out` along n, spread sideways, plus `up` m/s of world up
function cone(out, along, spread, up) {
  const a = Math.random() * Math.PI * 2, s = Math.random() * spread;
  return _v.copy(_n).multiplyScalar(along).addScaledVector(_t1, Math.cos(a) * s).addScaledVector(_t2, Math.sin(a) * s).setY(_v.y + up);
}
function reset(o) {
  o.additive = false; o.gravity = 0; o.drag = 0; o.tile = TILE.smoke; o.stretch = 0; o.frames = 0; o.rotVel = 0; o.floor = undefined; o.alpha = 1; o.wind = 0;
  o.rot = undefined; o.hot = false;
  return o;
}

function dust(fx, P, r, col, k, floor, look) {
  const [count, s0, s1, life, alpha] = r;
  const mul = look?.dust ?? 1, sz = look?.size ?? 1, lf = look?.life ?? 1, al = look?.alpha ?? 1;
  const n = Math.max(1, Math.round(count * k * mul));
  for (let i = 0; i < n; i++) {
    reset(O); O.color = col; O.tile = i%2 ? TILE.billow : TILE.vapour;
    _p.copy(P).addScaledVector(_n, look ? 0.055 : 0.04);
    cone(_v, 0.35 + Math.random() * 1.6, 0.9, 0.24);
    _p.addScaledVector(_v,.014+i*.004);
    O.life = life * lf * (0.7 + Math.random() * 0.6);
    O.size0 = s0 * k * Math.sqrt(sz); O.size1 = s1 * sz * (0.7 + Math.random() * 0.6) * Math.sqrt(k);
    O.alpha = Math.min(0.92, alpha * al); O.drag = 2.6; O.rotVel = (Math.random() - 0.5) * 2; O.floor = floor; O.wind = 0.6;
    fx.particles.spawn(O);
  }
  // High tier only: a few larger, slower billows carried off the surface along the normal so the
  // impact reads as a plume at 8 m instead of one soft disc on the face.
  if (look?.extra) {
    for (let i = 0; i < look.extra; i++) {
      reset(O); O.color = col; O.tile = i%2 ? TILE.billow : TILE.puff;
      _p.copy(P).addScaledVector(_n, 0.1 + i * 0.035);
      cone(_v, 0.9 + Math.random() * 1.4, 0.55, 0.42);
      _p.addScaledVector(_t1, (Math.random() - 0.5) * 0.24).addScaledVector(_t2, (Math.random() - 0.5) * 0.24);
      _p.addScaledVector(_v, 0.035 + i * 0.015);
      O.life = life * lf * (1.15 + Math.random() * 0.5);
      O.size0 = s0 * k * 1.0; O.size1 = s1 * sz * (1.2 + Math.random() * 0.5) * Math.sqrt(k);
      O.alpha = Math.min(0.86, alpha * al * 0.92); O.drag = 2.1; O.rot = Math.random() * 6.28; O.rotVel = (Math.random() - 0.5) * 1.3;
      O.floor = floor; O.wind = 0.75; O.fadeIn = 0.02;
      fx.particles.spawn(O);
    }
  }
}

function streaks(fx, P, count, speed, life, col, additive, gravity, size, stretch, spread, up, floor, tile=TILE.streak) {
  for (let i = 0; i < count; i++) {
    reset(O); O.color = col; O.tile = tile; O.additive = additive;
    _p.copy(P).addScaledVector(_n, 0.02);
    const S = SPARK_LOOK, fast = additive ? S.speed[0] + S.speed[1] * Math.random() ** S.skew : 0.4 + Math.random() * 0.8;
    cone(_v, speed * fast, speed * spread * (additive ? 0.35 + 0.65 * fast : 1), up * Math.random());
    const sm = 0.65 + Math.random() * 0.7;
    O.life = life * (additive ? S.life[0] + S.life[1] * Math.random() ** S.lifeSkew : 0.6 + Math.random() * 0.7); O.size0 = size * sm; O.size1 = size * 0.4 * sm; O.gravity = gravity; O.floor=floor; O.hot=additive && col!==GLINT; O.stretch = stretch * (0.55 + Math.random() * 0.9); O.drag = 0.6;
    fx.particles.spawn(O);
  }
}

function ring(fx, P, col, k) {
  reset(O); O.tile=TILE.ripple; O.color=col;
  _p.copy(P); _p.y+=.009; _v.set(0,0,0);
  O.life=.72; O.size0=.07; O.size1=1.12*Math.sqrt(k);
  O.alpha=.81; O.rot=0;
  fx.particles.spawn(O);
  // a second, slower ring follows the first out
  O.life=1.25; O.size0=.05; O.size1=1.9*Math.sqrt(k); O.alpha=.55; O.fadeIn=.12;
  fx.particles.spawn(O); O.fadeIn=0;
}

function chips(fx, P, r, col, k, floor, recipe, look, material) {
  const [count, min, max, speed] = r;
  const cm = look?.chips ?? 1, cs = look?.chipSize ?? 1;
  const n = Math.round(count * k * cm);
  const lifeCfg = material === 'glass' ? DEBRIS_MATERIALS.glass.impactLife : [1.2, 0.8];
  const life = lifeCfg[0] + Math.random() * lifeCfg[1];
  for (let i = 0; i < n; i++) {
    cone(_v, speed * (0.4 + Math.random()), speed * 0.8, speed * 0.4 * Math.random());
    const a = (min + Math.random() * (max - min)) * cs;
    if (recipe.splinter) _s.set(a * 0.25, a * 0.18, a * (1.5 + Math.random()));
    else if (recipe.flakes) _s.set(a, a*.13, a*(.5+Math.random()));
    else if (recipe.turf && i%3===0) _s.set(a*.32,a*.14,a*2.4);
    else _s.set(a, a * (0.5 + Math.random() * 0.5), a * (0.6 + Math.random() * 0.6));
    fx.addDebris(_p.copy(P).addScaledVector(_n, 0.01), _v, _s, col, life, floor, Math.random, true, material);
  }
}

// pos: hit point, (nx, ny, nz): surface normal, material: impact material, big: sniper-class round,
// solid: the collider hit (for the decal), decalOk: the decal may stay there,
// surface: the collider's own tag (plaster must not ricochet just because it looks like concrete),
// flight: { dx,dy,dz, speed, energy, kind, calibre, owner } when the hit came from a round. Omitted: no rule.
export function impactEffect(fx, pos, nx, ny, nz, material, big, solid, decalOk, surface, flight, skin = pos, normal = null) {
  // (a pane that collides is met at its collider, whose tag need not say glass)
  if (material !== 'glass' && solid && fx.game?.destruct?.fx?.isPane?.(solid)) material = 'glass';
  const r = IMPACT[material] || IMPACT.concrete, c = COLS[material] || COLS.concrete;
  if (!pos || !(Math.abs(pos.x) < 1e6) || !(Math.abs(pos.y) < 1e6) || !(Math.abs(pos.z) < 1e6)) return; // NaN / bogus point
  const look = isLookHigh(fx.quality) ? (IMPACT_LOOK[material] || IMPACT_LOOK.concrete) : null;
  // a tablet shades a quarter of a desktop's pixels: the recipe is cut between low (0.5) and medium (0.75)
  const depthScale = material === 'water' && flight?.waterDepth !== undefined
    ? Math.min(1, IMPACT_SCALE.film + (1 - IMPACT_SCALE.film) * flight.waterDepth / IMPACT_SCALE.splashDepth) : 1;
  const k = depthScale * (big ? IMPACT_SCALE.big : 1) * tierValue(IMPACT_SCALE.quality, fx.quality, FX_TABLET.impactScale, false);
  basis(nx, ny, nz);
  const P = skin; // stays put for the whole call (the scratch vectors here are _p / _v / _s)
  const rico = flight ? applyRicochet(fx, pos, _n.x, _n.y, _n.z, material, surface, flight, solid, big, skin) : null;
  const floor = fx.physics ? fx.physics.groundY(pos.x + nx * 0.05, pos.y + 0.05, pos.z + nz * 0.05) : -1e9;
  if (normal) basis(normal.x, normal.y, normal.z);
  const wet = fx.game?.mapKey === 'pier';
  // glass: no dust. A pane's hole and cracks are drawn on it (src/destruct_glass_fx.js); what leaves is a fine spray.
  const glass = material === 'glass';
  if (glass) { fx.game?.destruct?.fx?.glassHit?.(solid, P, _n); streaks(fx, P, Math.max(2, Math.round(7 * k)), 2.6, 0.26, c.chips || GLINT, false, 7, 0.012, 0.004, 0.9, 0.6, floor, TILE.chip); }
  // (nor does the wall close behind a pane puff its dust out through glass that still stands)
  const veiled = !glass && !!fx.game?.destruct?.fx?.glassVeiled?.(pos);
  if (!glass && !veiled && r.dust) dust(fx, P, r.dust, look && c.toned ? c.toned : c.dust, wet && (material==='metal' || material==='water') ? k*.65 : k, floor, look);
  if (look?.smoke && !veiled) {
    _smokeC.setRGB(look.smoke[0], look.smoke[1], look.smoke[2], THREE.SRGBColorSpace);
    dust(fx, P, [look.extra || 1, r.dust?.[1] ?? 0.08, (r.dust?.[2] ?? 0.4) * 1.2, (r.dust?.[3] ?? 0.5) * 1.15, 0.5], _smokeC, k, floor, null);
  }
  if (r.jet && !veiled) streaks(fx, P, Math.max(1, Math.round(r.jet[0] * k * (look?.jet ?? 1))), r.jet[1] * (look?.jet ? 1.15 : 1), r.jet[2] * (look?.jet ? 1.2 : 1), c.dust, false, 3, 0.085, 0.075, 0.22, 0);
  if (r.sparks && !(rico && rico.sparks)) streaks(fx, P, Math.round(r.sparks[0] * k * (look?.sparks ?? 1)), r.sparks[1] * (look?.sparkSpeed ?? 1), r.sparks[2] * (look?.sparks ? 1.45 : 1), wet ? WET_SPARK : SPARK, true, 12, wet ? .011 : .018, (wet ? .043 : .03) * (look?.sparkLen ?? 1), 0.8, 2, floor);
  if (r.glints) streaks(fx, P, Math.round(r.glints[0] * k * (look?.glints ?? 1)), r.glints[1], r.glints[2] * (look?.glints ? 1.35 : 1), GLINT, true, 9, 0.014, 0.012 * (look?.glintLen ?? 1), 1, 1.5);
  if (r.spray) {
    const water = material === 'water';
    if (water) _n.set(0, 1, 0);
    const up = water ? 1 : (r.kick || 0.6);
    streaks(fx, P, Math.round(r.spray[0] * k), r.spray[1], r.spray[2], c.spray, false, 9.81, water ? 0.028 : 0.022, water ? .009 : .002, water ? .73 : .70, up, water ? P.y : floor, water ? TILE.drop : TILE.chip);
  }
  // the column: white water thrown straight up, tallest in the middle, falling back on itself; a wider crown of drops round it
  if (r.column && c.spray) {
    const n = Math.max(1, Math.round(r.column[0] * k)), s = Math.sqrt(k);
    streaks(fx, P, n, r.column[1] * s, r.column[2], FOAM, false, 9.81, .075 * s, .085, .09, r.column[1] * .25, P.y, TILE.streak);
    streaks(fx, P, Math.max(1, n >> 1), r.column[1] * 0.55 * s, r.column[2] * 0.8, FOAM, false, 9.81, .11 * s, .05, .32, 0.4, P.y, TILE.streak);
  }
  if (r.ring && c.spray) ring(fx, P, c.spray, k);
  if (r.flash) {
    reset(O); O.color = FLASH; O.tile = TILE.glow; O.additive = true; O.frames = 1 + (Math.random() < 0.5 ? 1 : 0);
    _p.copy(P).addScaledVector(_n, 0.03); _v.set(0, 0, 0);
    O.life = 0.1; O.size0 = O.size1 = r.flash * (look?.flash ?? 1) * (0.7 + Math.random() * 0.6) * Math.sqrt(k);
    fx.particles.spawn(O);
  }
  if (r.light) fx.flash(_p.copy(P).addScaledVector(_n, 0.083), 0xffc789, r.light[1], r.light[2], r.light[3]);
  if (r.chips) chips(fx, P, r.chips, c.chips, wet && r.splinter ? k*1.25 : k, floor, r, look, material);
  if (decalOk && fx.holes) {
    const sz = DECALS.size[material] || DECALS.size.concrete;
    const seed = visualSeed(flight?.owner,pos.x,pos.y,pos.z,nx,ny,nz);
    const size = sz[0] + (sz[1]-sz[0]) * ((seed>>>16)/65536);
    fx.holes.add(material,P,_n.x,_n.y,_n.z,size*(HOLE_LOOK[material] || 1)*(big ? DECALS.big : 1),solid,(seed & 65535)/65536,flight);
  }
  fx.emitImpact(pos, nx, ny, nz, material, big, rico && rico.decided ? !!rico.whine : undefined);
}
