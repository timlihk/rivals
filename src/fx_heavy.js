// Heavier effects built on fx.js: the layered rocket explosion (flash, fireball, flame-lit smoke, rising
// dust column, rolling dark billows, dust ring, glowing embers, material-accurate debris), the launcher
// back-blast and the lingering vapour trails of high-velocity rounds. Building craters and ground scorch
// live in src/damage*.js. Particle counts follow ROCKET_BLAST.tiers so tablets stay within budget.
import * as THREE from 'three';
import { impactFinish } from './impact_material.js';
import { EFFECTS } from './config.js';
import { IMPACT } from './config_gunfeel.js';
import { ROCKET_BLAST as R, DEBRIS_LOOK, debrisTint } from './fx_look.js';
import { blastFront } from './fx_blast_front.js';
import { TILE } from './fx_atlas.js';
import { visualSeed } from './ricochet_rule.js';
import { BLAST_LIGHT } from './config_lighting.js';
import { blastLightPeak } from './muzzle_light.js';
import { motionExplosionFlashMul } from './access_motion.js';

const ZAX = new THREE.Vector3(0, 0, 1);
const _p = new THREE.Vector3(), _v = new THREE.Vector3(), _n = new THREE.Vector3(), _f = new THREE.Vector3();
const _centre = new THREE.Vector3(), _s = new THREE.Vector3();
const C = {
  core: new THREE.Color(...R.core), fire: new THREE.Color(...R.fire), lit: new THREE.Color(...R.lit),
  smoke: new THREE.Color(...R.smoke), ash: new THREE.Color(...R.ash), dust: new THREE.Color(...R.dust),
  ember: new THREE.Color(...R.ember), debris: new THREE.Color(...R.debris), blast: new THREE.Color(...R.blast),
};
const _dustCol = new THREE.Color(), _tint = new THREE.Color(), _rgb = [0, 0, 0];
const _o = { pos: _p, vel: _v };
let state = 1;
function rand() {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state / 4294967296;
}
const srnd = (a) => (rand() - 0.5) * a;
const rnd = (a) => (Math.random() - 0.5) * a;

function rocketTier(q) {
  const t = R.tiers;
  if (q === 'low' || q === 'tablet' || q === 'medium' || q === 'high' || q === 'ultra') return t[q];
  return t.tablet;
}

function puff(fx, tile, color, life, size0, size1, alpha, drag, gravity, additive, wind, open, fadeIn = 0, warm = 0, warmDur = R.warmDur, floor = undefined, stretch = 0, hold = 0) {
  _o.stretch = stretch; _o.hot = stretch > 0; _o.hold = hold;
  _o.tile = tile; _o.color = color; _o.life = life; _o.size0 = size0; _o.size1 = size1;
  _o.alpha = alpha; _o.drag = drag; _o.gravity = gravity; _o.additive = additive;
  _o.wind = wind; _o.open = open; _o.fadeIn = fadeIn; _o.floor = floor;
  _o.warm = additive ? 0 : warm; _o.warmDur = warmDur;
  _o.rot = rand() * Math.PI * 2; _o.rotVel = srnd(2.2);
  if (fx.particles) fx.particles.spawn(_o);
  else if (fx.spawn) fx.spawn(_o);
}

// pos: blast centre; normal: {x,y,z} of the surface it went off against (null = ground / mid-air)
export function bigExplosion(fx, pos, normal) {
  _centre.copy(pos);
  state = visualSeed(1, _centre.x, _centre.y, _centre.z, normal ? normal.x : 0, normal ? normal.y : 1, normal ? normal.z : 0);
  const support = fx.blastFloor(_centre);
  const floor = support ? support.maxY : _centre.y;
  const mat = support ? impactFinish(support.surface, support, 1) : 'concrete';
  const recipe = IMPACT[mat] || IMPACT.concrete;
  const counts = rocketTier(fx.quality);
  const wind = fx.sourceWind(_centre);
  const open = fx.sourceOpen ? fx.sourceOpen(_centre) : 1;
  const dustRGB = recipe.dust?.[5] || R.dust, chipRGB = recipe.chips?.[4] || R.debris;
  _dustCol.setRGB(dustRGB[0], dustRGB[1], dustRGB[2], THREE.SRGBColorSpace).multiplyScalar(R.dustMul);

  _n.set(normal ? normal.x : 0, normal ? normal.y : 1, normal ? normal.z : 0);
  const exp = fx.game?.renderer?.toneMappingExposure;
  const flashOn = motionExplosionFlashMul(fx.game?.settings) > 0;
  if (flashOn) {
    fx.flash(_v.copy(_centre).addScaledVector(_n, 0.8), BLAST_LIGHT.bigColor, blastLightPeak(BLAST_LIGHT.bigPeak, exp), BLAST_LIGHT.bigDist, BLAST_LIGHT.bigLife, false, BLAST_LIGHT.prio);
    // White-hot core, then fireball pushing out from the surface
    _p.copy(_centre); _v.set(0, 0, 0);
    for (let i = 0; i < counts.core; i++) {
      puff(fx, TILE.glow, C.core, 0.12 + i * 0.03, 1.2 + i * 0.6, 4.0 + i * 1.2, 1, 0, 0, true, 0, 1);
    }
  }
  blastFront(fx, _centre, { recipe: R, counts, dust: _dustCol, floor: support ? floor : undefined, flashOn, open, rand, normal: _n });
  for (let i = 0; i < counts.fire; i++) {
    _v.set(srnd(R.fireSpeed), rand() * R.fireUp, srnd(R.fireSpeed)).addScaledVector(_n, R.fireNorm);
    _p.copy(_centre).addScaledVector(_v, 0.03);
    puff(fx, i % 3 === 0 ? TILE.flame : i % 2 ? TILE.vapour : TILE.billow, C.fire,
      R.fireLife[0] + rand() * R.fireLife[1], R.fireSize[0], R.fireSize[1], 0.9, R.fireDrag, 0, true, 0, 1);
  }

  // Flame-lit inner billows, then the taller dark-and-ash rolling smoke column (sun-shaded billow/vapour tiles)
  for (let i = 0; i < counts.lit; i++) {
    _v.set(srnd(R.litSpeed), R.litUp[0] + rand() * R.litUp[1], srnd(R.litSpeed)).addScaledVector(_n, R.litNorm);
    _p.copy(_centre).addScaledVector(_v, 0.04);
    puff(fx, i % 2 ? TILE.billow : TILE.vapour, C.lit, R.litLife[0] + rand() * R.litLife[1],
      R.litSize[0], R.litSize[1], R.litAlpha, R.litDrag, -0.2, false, wind, open, 0.04, R.warmLit, R.warmDur);
  }
  for (let i = 0; i < counts.smoke; i++) {
    _v.set(srnd(R.smokeSpeed), R.smokeUp[0] + rand() * R.smokeUp[1], srnd(R.smokeSpeed)).addScaledVector(_n, R.smokeNorm);
    _p.copy(_centre).addScaledVector(_v, 0.05);
    puff(fx, i % 2 ? TILE.billow : TILE.vapour, i % 3 === 0 ? C.ash : C.smoke,
      R.smokeLife[0] + rand() * R.smokeLife[1], R.smokeSize[0], R.smokeSize[1] + rand() * R.smokeSize[2],
      R.smokeAlpha, R.smokeDrag, R.smokeGrav, false, wind, open, 0.10, R.warmSmoke, R.warmDur, undefined, 0, R.smokeHold);
  }

  // Rising dust column stem climbing vertically out of the impact point
  for (let i = 0; i < counts.column; i++) {
    const a = rand() * Math.PI * 2, sp = R.colSpeed[0] + rand() * R.colSpeed[1];
    const frac = i / Math.max(1, counts.column - 1);
    _v.set(Math.cos(a) * sp, R.colUp[0] + frac * R.colUp[1] + rand() * 1.2, Math.sin(a) * sp);
    _p.set(_centre.x + Math.cos(a) * (0.15 + rand() * 0.55), floor + 0.2 + frac * 0.8, _centre.z + Math.sin(a) * (0.15 + rand() * 0.55));
    puff(fx, i % 2 ? TILE.billow : TILE.vapour, _dustCol, R.colLife[0] + rand() * R.colLife[1],
      R.colSize[0] + rand() * R.colSize[1], R.colSize[2] + rand() * R.colSize[3],
      R.colAlpha, R.colDrag, R.colGrav, false, wind, open, 0.04, R.warmSmoke, R.warmDur, undefined, 0, R.colHold);
  }

  // Lingering haze over the spot: wide thin veils that fade in as the burst clears and drift with the wind
  _tint.copy(_dustCol).lerp(C.ash, 0.5);
  for (let i = 0; support && i < counts.haze; i++) {
    const a = rand() * Math.PI * 2, r = 0.8 + rand() * R.hazeSpread;
    _v.set(Math.cos(a) * 0.45, 0.12 + rand() * 0.2, Math.sin(a) * 0.45);
    _p.set(_centre.x + Math.cos(a) * r, floor + 1.0 + rand() * 1.4, _centre.z + Math.sin(a) * r);
    puff(fx, i % 2 ? TILE.vapour : TILE.billow, _tint, R.hazeLife[0] + rand() * R.hazeLife[1], R.hazeSize[0],
      R.hazeSize[1] + rand() * R.hazeSize[2], R.hazeAlpha, 0.25, -0.03, false, wind, open, R.hazeFadeIn, 0, R.warmDur, undefined, 0, R.hazeHold);
  }

  // Expanding ground shock-dust ring (depth-softened against the ground and nearby walls)
  for (let i = 0; support && i < counts.ring; i++) {
    const a = (i / counts.ring) * Math.PI * 2 + rand() * 0.3, sp = R.ringSpeed[0] + rand() * R.ringSpeed[1];
    _p.set(_centre.x, floor + 0.3, _centre.z);
    _v.set(Math.cos(a) * sp, R.ringUp[0] + rand() * R.ringUp[1], Math.sin(a) * sp);
    puff(fx, i % 2 ? TILE.vapour : TILE.billow, _dustCol, R.ringLife[0] + rand() * R.ringLife[1],
      R.ringSize[0], R.ringSize[1], R.ringAlpha, R.ringDrag, R.ringGrav, false, wind, open, 0, R.warmSmoke, R.warmDur);
  }

  if (support && mat === 'metal') fx.sparks(_centre, _n, counts.sparks, C.ember);
  for (let i = 0; i < counts.embers; i++) {
    _v.set(srnd(R.emberSpeed), R.emberUp[0] + rand() * R.emberUp[1], srnd(R.emberSpeed)).addScaledVector(_n, R.emberNorm);
    _p.copy(_centre);
    puff(fx, TILE.streak, C.ember, R.emberLife[0] + rand() * R.emberLife[1], R.emberSize[0], R.emberSize[1], 1, 0, R.emberGrav, true, 0, 1, 0, 0, R.warmDur, floor, R.emberStretch);
  }

  // Heavier material-accurate debris scatter
  for (let i = 0; i < counts.debris; i++) {
    const lowArc = i % 3 === 0 ? 0.5 : 1.0;
    _v.set(srnd(R.debrisSpeed), (R.debrisUp[0] + rand() * R.debrisUp[1]) * lowArc, srnd(R.debrisSpeed)).addScaledVector(_n, R.debrisNorm);
    const sz = R.debrisSize[0] + rand() * R.debrisSize[1];
    if (mat === 'wood') _s.set(sz * 0.3, sz * 0.22, sz * 2.4);
    else _s.set(sz, sz * (mat === 'metal' || mat === 'glass' ? 0.16 : DEBRIS_LOOK.flat[0] + rand() * DEBRIS_LOOK.flat[1]), sz * (0.55 + rand() * 0.8));
    _tint.setRGB(...debrisTint(chipRGB, dustRGB, rand(), rand(), _rgb), THREE.SRGBColorSpace);
    fx.addDebris(_centre, _v, _s, _tint, R.debrisLife[0] + rand() * R.debrisLife[1], floor, rand, true, mat); // every piece an irregular chip: the boxes read as dark flat squares against the sky
  }
  // the wide soot; the crater inside it is building damage (src/damage.js)
  if (normal && Math.abs(normal.y) < 0.6) fx.decal(_centre, normal.x, normal.y, normal.z, R.scorch * 0.6, fx.soot || fx.D.scorch);
  fx.scorchFloor(_centre, support, R.scorch);
}

// launcher back-blast: a hot puff right behind the tube and a grey cloud a couple of metres back
export function backBlast(fx, at, dir) {
  _v.copy(at).addScaledVector(dir, -0.6);
  fx.spawn({ pos: _v, life: 0.1, size0: 0.8, size1: 1.8, color: C.fire, additive: true, map: fx.S.glow });
  for (let i = 0; i < 9; i++) {
    const k = Math.random();
    const p = at.clone().addScaledVector(dir, -0.6 - k * EFFECTS.backBlast);
    const v = dir.clone().multiplyScalar(-4 - Math.random() * 6).add(new THREE.Vector3(rnd(2.5), Math.random() * 1.5, rnd(2.5)));
    fx.spawn({ pos: p, vel: v, life: 0.9 + Math.random() * 0.7, size0: 0.4, size1: 2.2 + k, color: C.blast, alpha: 0.45, drag: 2.6, map: fx.S.smoke, rotVel: rnd(2) });
  }
}

// Thin white trails that hang in the air along a bullet's real (dropping) path, then fade and spread.
export class VaporTrails {
  constructor(scene) {
    this.items = [];
    const geo = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < EFFECTS.vaporPool; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xa9b6c4, transparent: true, opacity: 0, depthWrite: false, fog: true });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false; mesh.frustumCulled = false; mesh.userData.noAO = true;
      scene.add(mesh);
      this.items.push({ mesh, life: 0, len: 1 });
    }
  }

  // fromMuzzle: the first streak leaves the barrel; start it a little way out so it does not fill the view
  add(from, to, fromMuzzle = false) {
    if (fromMuzzle) from = _f.copy(from).lerp(to, Math.min(0.5, EFFECTS.vaporSkip / Math.max(1e-3, from.distanceTo(to))));
    const len = from.distanceTo(to);
    if (len < 0.3) return;
    let t = this.items[0];
    for (const c of this.items) { if (c.life <= 0) { t = c; break; } if (c.life < t.life) t = c; }
    t.mesh.position.copy(from).lerp(to, 0.5);
    t.mesh.quaternion.setFromUnitVectors(ZAX, _v.subVectors(to, from).normalize());
    t.len = len; t.life = EFFECTS.vaporLife;
    t.mesh.visible = true;
  }

  update(dt) {
    for (const t of this.items) {
      if (t.life <= 0) continue;
      t.life -= dt;
      if (t.life <= 0) { t.mesh.visible = false; continue; }
      const k = t.life / EFFECTS.vaporLife, w = EFFECTS.vaporWidth * (1 + (1 - k) * 2.5);
      t.mesh.scale.set(w, w, t.len);
      t.mesh.material.opacity = 0.5 * k * k;
    }
  }

  reset() { for (const t of this.items) { t.life = 0; t.mesh.visible = false; } }
}
