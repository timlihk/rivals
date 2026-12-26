// A short pressure flash, rising dust column, clearer billowing smoke and material-accurate
// debris scatter share the two sprite batches and pooled debris. The supporting collider supplies
// the ejecta. Building craters and ground scorch live in src/damage*.js.
import * as THREE from 'three';
import { TILE } from './fx_atlas.js';
import { impactFinish } from './impact_material.js';
import { IMPACT } from './config_gunfeel.js';
import { visualSeed } from './ricochet_rule.js';
import { BLAST_LOOK, FRAG_BLAST as B, isLookHigh, DEBRIS_LOOK, debrisTint } from './fx_look.js';
import { blastFront } from './fx_blast_front.js';
import { BLAST_LIGHT } from './config_lighting.js';
import { blastLightPeak } from './muzzle_light.js';
import { motionExplosionFlashMul } from './access_motion.js';

const centre = new THREE.Vector3(), p = new THREE.Vector3(), v = new THREE.Vector3(), s = new THREE.Vector3();
const core = new THREE.Color(...B.core), fire = new THREE.Color(...B.fire), halo = new THREE.Color(...B.halo), ember = new THREE.Color(...B.ember);
const soot = new THREE.Color(...B.soot), ash = new THREE.Color(...B.ash), hotAsh = new THREE.Color(...B.hotAsh);
const dust = new THREE.Color(), tint = new THREE.Color(), _rgb = [0, 0, 0];
const o = { pos: p, vel: v };
let state = 1;
function rand() {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state / 4294967296;
}
function tierCounts(q) {
  const t = B.tiers;
  if (q === 'low' || q === 'tablet' || q === 'medium' || q === 'high' || q === 'ultra') return t[q];
  return t.tablet;
}
function puff(fx, tile, color, life, start, end, alpha, drag, gravity, additive = false, delay = 0, warm = 0, warmDur = B.warmOuterDur, stretch = 0, hold = 0) {
  o.tile = tile; o.color = color; o.life = life; o.size0 = start; o.size1 = end; o.alpha = alpha;
  o.drag = drag; o.gravity = gravity; o.additive = additive; o.fadeIn = delay;
  o.warm = additive ? 0 : warm; o.warmDur = warmDur;
  o.stretch = stretch; o.hot = stretch > 0; o.hold = hold;
  o.rot = rand() * Math.PI * 2; o.rotVel = (rand() - 0.5) * 1.2;
  fx.particles.spawn(o);
}

export function fragBurst(fx, pos) {
  centre.copy(pos); // caller can pass its own reusable vector
  state = visualSeed(0, centre.x, centre.y, centre.z, 0, 1, 0);
  const surface = fx.blastFloor(centre);
  const entry = fx.water?.cast(centre.x, centre.y, centre.z, 0, -1, 0, B.surfaceReach);
  const water = entry && (!surface || surface.maxY < centre.y - entry.start);
  const mat = water ? 'water' : impactFinish(surface?.surface, surface, 1);
  const recipe = IMPACT[mat] || IMPACT.concrete;
  const counts = tierCounts(fx.quality);
  const look = isLookHigh(fx.quality) ? BLAST_LOOK : null;
  const fS = look?.fireSize ?? 1, sS = look?.smokeSize ?? 1, rS = look?.ringSize ?? 1;
  const floor = water ? centre.y - entry.start : surface?.maxY;
  const wind = fx.sourceWind(centre);
  const open = fx.sourceOpen ? fx.sourceOpen(centre) : 1;
  const dustRGB = recipe.dust?.[5] || [0.7, 0.65, 0.59], chipRGB = recipe.chips?.[4] || [0.40, 0.38, 0.35];
  dust.setRGB(...dustRGB, THREE.SRGBColorSpace).multiplyScalar(B.dustMul);

  p.copy(centre); p.y += 0.25; v.set(0, 0, 0); o.wind = 0; o.open = 1;
  const exp = fx.game?.renderer?.toneMappingExposure;
  const flashOn = motionExplosionFlashMul(fx.game?.settings) > 0;
  if (flashOn) {
    fx.flash(p, BLAST_LIGHT.fragColor, blastLightPeak(BLAST_LIGHT.fragPeak * (look?.flash ?? 1), exp), BLAST_LIGHT.fragDist, BLAST_LIGHT.fragLife, false, BLAST_LIGHT.prio);
    // Two-layer core: a small white-hot centre inside a wider orange halo, neither blown out to a disc.
    puff(fx, TILE.glow, core, B.coreLife, B.coreSize[0], B.coreSize[1], B.coreAlpha, 0, 0, true);
    puff(fx, TILE.glow, halo, B.haloLife, B.haloSize[0], B.haloSize[1], B.haloAlpha, 0, 0, true);
  }
  blastFront(fx, centre, { recipe: B, counts, dust, floor, water, flashOn, open, rand });
  for (let i = 0; i < counts.fire; i++) {
    const angle = rand() * Math.PI * 2, speed = B.fireSpeed[0] + rand() * B.fireSpeed[1];
    v.set(Math.cos(angle) * speed, B.fireUp[0] + rand() * B.fireUp[1], Math.sin(angle) * speed);
    p.copy(centre).addScaledVector(v, 0.045);
    puff(fx, i % 3 === 0 ? TILE.flame : i % 2 ? TILE.vapour : TILE.billow, i % 4 === 0 ? core : fire,
      B.fireLife[0] + rand() * B.fireLife[1], B.fireSize[0] * fS, (B.fireSize[1] + rand() * B.fireSize[2]) * fS,
      B.fireAlpha, B.fireDrag, B.fireGrav, true, 0.015);
  }

  o.wind = wind; o.open = open;
  const smokeCount = counts.smoke + (look ? Math.round(counts.smoke * look.extraSmoke) : 0);
  for (let i = 0; i < smokeCount; i++) {
    const angle = rand() * Math.PI * 2, speed = B.smokeSpeed[0] + rand() * B.smokeSpeed[1];
    v.set(Math.cos(angle) * speed, B.smokeUp[0] + rand() * B.smokeUp[1], Math.sin(angle) * speed);
    p.copy(centre).addScaledVector(v, 0.085);
    const inner = i < 2 || (look && i < 3 && i % 2 === 1);
    const late = i >= counts.smoke;
    puff(fx, i % 2 ? TILE.billow : TILE.vapour, inner ? hotAsh : late ? soot : i % 3 ? ash : soot,
      inner ? B.innerLife[0] + rand() * B.innerLife[1] : late ? B.smokeLateLife[0] + rand() * B.smokeLateLife[1] : B.smokeLife[0] + rand() * B.smokeLife[1],
      B.smokeSize0[0] + rand() * B.smokeSize0[1], (B.smokeSize1[0] + rand() * B.smokeSize1[1]) * sS,
      late ? B.smokeLateAlpha : B.smokeAlpha, B.smokeDrag, B.smokeGrav, false, inner ? 0.025 : 0.06,
      inner ? B.warmInner : B.warmOuter, inner ? B.warmInnerDur : B.warmOuterDur, 0, inner ? 0 : B.smokeHold);
  }

  if (floor === undefined) return;
  if (water) {
    if (entry.surface) fx.impact(p.set(centre.x, floor, centre.z), 0, 1, 0, 'water', true);
    return;
  }

  // Rising dust column: dense surface-matched earth/concrete plume climbing vertically out of the blast.
  for (let i = 0; i < counts.column; i++) {
    const a = rand() * Math.PI * 2, sp = B.colSpeed[0] + rand() * B.colSpeed[1];
    const frac = i / Math.max(1, counts.column - 1);
    v.set(Math.cos(a) * sp, B.colUp[0] + frac * B.colUp[1] + rand() * 0.9, Math.sin(a) * sp);
    p.set(centre.x + Math.cos(a) * (0.1 + rand() * 0.35), floor + 0.14 + frac * 0.45, centre.z + Math.sin(a) * (0.1 + rand() * 0.35));
    puff(fx, i % 2 ? TILE.billow : TILE.vapour, dust, B.colLife[0] + rand() * B.colLife[1],
      B.colSize0[0] + rand() * B.colSize0[1], (B.colSize1[0] + rand() * B.colSize1[1]) * rS,
      B.colAlpha, B.colDrag, B.colGrav, false, 0.02, B.colWarm, B.colWarmDur, 0, B.colHold);
  }

  // Lingering haze: wide thin veils that fade in as the burst clears and drift off with the wind.
  tint.copy(dust).lerp(ash, 0.5);
  for (let i = 0; i < counts.haze; i++) {
    const a = rand() * Math.PI * 2, r = 0.5 + rand() * B.hazeSpread;
    v.set(Math.cos(a) * 0.35, 0.10 + rand() * 0.16, Math.sin(a) * 0.35);
    p.set(centre.x + Math.cos(a) * r, floor + 0.7 + rand() * 0.9, centre.z + Math.sin(a) * r);
    puff(fx, i % 2 ? TILE.vapour : TILE.billow, tint, B.hazeLife[0] + rand() * B.hazeLife[1], B.hazeSize[0],
      B.hazeSize[1] + rand() * B.hazeSize[2], B.hazeAlpha, 0.25, -0.03, false, B.hazeFadeIn, 0, B.warmOuterDur, 0, B.hazeHold);
  }

  // Expanding ground shock-dust ring (depth-softened where it meets the floor and nearby cover).
  for (let i = 0; i < counts.ring; i++) {
    const a = (i + rand() * 0.8) / counts.ring * Math.PI * 2, speed = B.ringSpeed[0] + rand() * B.ringSpeed[1];
    v.set(Math.cos(a) * speed, B.ringUp[0] + rand() * B.ringUp[1], Math.sin(a) * speed);
    p.set(centre.x, floor + 0.18, centre.z).addScaledVector(v, 0.09);
    puff(fx, i % 2 ? TILE.vapour : TILE.billow, dust, B.ringLife[0] + rand() * B.ringLife[1], B.ringSize0,
      (B.ringSize1[0] + rand() * B.ringSize1[1]) * rS, look?.dustAlpha ?? B.ringAlpha, B.ringDrag, B.ringGrav, false, 0, B.warmOuter, B.warmOuterDur);
  }

  // Material-accurate debris scatter: mix of high-arcing splinters and low wide-scattering chunks.
  const sizeR = look ? B.chipSizeHigh : B.chipSize;
  for (let i = 0; i < counts.chips; i++) {
    const a = rand() * Math.PI * 2, speed = B.chipSpeed[0] + rand() * B.chipSpeed[1];
    const lowArc = i % 3 === 0 ? 0.55 : 1.0;
    const size = sizeR[0] + rand() * sizeR[1];
    v.set(Math.cos(a) * speed, (B.chipUp[0] + rand() * B.chipUp[1]) * lowArc, Math.sin(a) * speed);
    p.set(centre.x, floor + 0.08, centre.z).addScaledVector(v, 0.025);
    if (mat === 'wood') s.set(size * 0.28, size * 0.21, size * 2.3);
    else s.set(size, size * (mat === 'metal' || mat === 'glass' ? 0.14 : DEBRIS_LOOK.flat[0] + rand() * DEBRIS_LOOK.flat[1]), size * (0.55 + rand() * 0.8));
    tint.setRGB(...debrisTint(chipRGB, dustRGB, rand(), rand(), _rgb), THREE.SRGBColorSpace);
    fx.addDebris(p, v, s, tint, B.chipLife[0] + rand() * B.chipLife[1], floor, rand, true, mat);
  }

  if (mat === 'metal') fx.sparks(centre, v.set(0, 1, 0), look ? 45 : counts.chips, fire);
  for (let i = 0; i < counts.embers; i++) {
    const a = rand() * Math.PI * 2, sp = B.emberSpeed[0] + rand() * B.emberSpeed[1];
    v.set(Math.cos(a) * sp, B.emberUp[0] + rand() * B.emberUp[1], Math.sin(a) * sp);
    p.copy(centre).addScaledVector(v, 0.03);
    puff(fx, TILE.streak, ember, B.emberLife[0] + rand() * B.emberLife[1], B.emberSize[0] + rand() * B.emberSize[1], B.emberSize[2], B.emberAlpha, B.emberDrag, B.emberGrav, true, 0, 0, B.warmOuterDur, B.emberStretch);
  }
  fx.scorchFloor(centre, surface, fx.game?.destruct?.marks ? B.scorch : B.radius); // soot around the crater of src/damage.js
}
