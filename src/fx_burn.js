// Fuel burning where the flame-thrower's stream landed: a few patches of low flame (photographed fire from the
// blast sheet, src/fx_fireball.js) with dark smoke rolling off them, then pale smoke from the hot ground once the
// flames are out, and soot left on the floor. Looks only: it does not burn anyone, so both sides of an online
// match need not agree on it. Pooled; a patch that is fed again burns on instead of stacking a second one.
import * as THREE from 'three';
import { GROUND_FIRE as G } from './fx_look.js';
import { TILE, sootTexture } from './fx_atlas.js';
import { BurnFlames } from './fx_burn_flames.js';

const _p = new THREE.Vector3(), _v = new THREE.Vector3(), _soot = new THREE.Vector3();
const TONE = new THREE.Color(...G.tone), DARK = new THREE.Color(...G.dark), PALE = new THREE.Color(...G.pale);
const tier = (table, q) => (table[q] === undefined ? table.tablet : table[q]);
let book = 0;

export class BurnPatches {
  constructor(fx) {
    this.fx = fx;
    this.list = Array.from({ length: G.pool.ultra }, () => ({ on: false, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, fuel: 0, after: 0, acc: 0, sacc: 0, age: 0, open: 1, wind: 1, seed: 0 }));
    this.flames = new BurnFlames(G.pool.ultra);
    this._strength = (b) => (b.fuel > 0 ? Math.min(1, b.fuel / G.dieDown) * Math.min(1, b.age / G.catch) : 0);
  }

  get live() { let n = 0; for (const b of this.list) if (b.on) n++; return n; }

  // fuel landed at p on a surface with normal n
  feed(p, n) {
    if (!Number.isFinite(p.x + p.y + p.z)) return null;
    const cap = tier(G.pool, this.fx.quality);
    let free = null, old = null;
    for (let i = 0; i < cap; i++) {
      const b = this.list[i];
      if (b.on && (b.x - p.x) ** 2 + (b.y - p.y) ** 2 + (b.z - p.z) ** 2 < G.merge * G.merge) { b.fuel = Math.min(G.burn, b.fuel + G.perHit); b.after = G.smoulder; return b; }
      if (!b.on) free = free || b; else if (!old || b.fuel + b.after < old.fuel + old.after) old = b;
    }
    const b = free || old;
    if (!b) return null;
    const fresh = true;
    b.on = true; b.x = p.x; b.y = p.y; b.z = p.z; b.nx = n.nx || 0; b.ny = n.ny === undefined ? 1 : n.ny; b.nz = n.nz || 0;
    b.fuel = G.perHit * 2; b.after = G.smoulder; b.acc = 1; b.sacc = 0; b.age = 0; b.seed = Math.random() * 40;
    b.open = this.fx.sourceOpen ? this.fx.sourceOpen(p) : 1; b.wind = this.fx.sourceWind ? this.fx.sourceWind(p) : 1;
    if (fresh && b.ny > 0.6 && this.fx.scorchFloor) this.fx.scorchFloor(p, this.fx.blastFloor(p), G.scorch * (0.8 + Math.random() * 0.4));
    // on a wall the fire leaves its soot too: a smear where the fuel struck, taller than wide once the flames have climbed
    else if (fresh && b.ny <= 0.6 && this.fx.decal && Math.hypot(b.nx, b.nz) > 0.3) this.fx.decal(_soot.set(p.x, p.y + G.flames.wall.soot[1], p.z), b.nx, b.ny, b.nz, G.flames.wall.soot[0] * (0.8 + Math.random() * 0.4), this.smear || (this.smear = sootTexture(true)));
    return b;
  }

  update(dt, camera = null) {
    this.flames.update(dt, this.list, this._strength, camera);
    // with a camera the flames are the drawn tongues; without one (tests) the old photographed cards stand in
    const step = dt > 0 ? Math.min(dt, 0.1) : 0, fx = this.fx, balls = !camera && fx.fireballs && fx.fireballs.ready ? fx.fireballs : null, cards = !camera;
    const rate = tier(G.rate, fx.quality);
    for (const b of this.list) {
      if (!b.on) continue;
      b.age += step;
      if (b.fuel > 0) {
        b.fuel -= step;
        const k = Math.min(1, b.fuel / G.dieDown); // the flames shrink as the fuel runs out
        b.acc = cards ? b.acc + step * rate * (0.35 + 0.65 * k) : 0;
        while (cards && b.acc >= 1) {
          b.acc -= 1;
          const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * G.radius, size = (G.size[0] + Math.random() * G.size[1]) * (0.45 + 0.55 * k);
          // on a wall the fire clings and climbs; on the ground it spreads flat
          _p.set(b.x + Math.cos(a) * r * (1 - Math.abs(b.nx)) + b.nx * 0.12, b.y + size * 0.22 + (b.ny < 0.6 ? Math.random() * 0.5 : 0), b.z + Math.sin(a) * r * (1 - Math.abs(b.nz)) + b.nz * 0.12);
          _v.set((Math.random() - 0.5) * 0.3, G.rise * (0.7 + Math.random() * 0.6), (Math.random() - 0.5) * 0.3);
          const life = G.life[0] + Math.random() * G.life[1];
          if (balls) balls.spawn({ kind: book++ & 1, pos: _p, vel: _v, life, drag: 0.6, flame: life * 0.9, size0: size * 0.55, size1: size, rot: (Math.random() - 0.5) * 0.5,
            spin: (Math.random() - 0.5) * 0.6, flip: Math.random() < 0.5 ? -1 : 1, start: G.frames[0], cut: G.frames[1], end: G.frames[2], heat: G.heat, alpha: 1, open: b.open, floor: b.ny > 0.6 ? b.y : undefined, color: TONE });
          else fx.spawn({ pos: _p, vel: _v, life, size0: size * 0.4, size1: size * 0.8, color: _c.set(3.2, 1.3, 0.3), additive: true, map: fx.S.smoke });
        }
        b.sacc += step * G.darkRate;
        while (b.sacc >= 1) { b.sacc -= 1; this._smoke(b, DARK, G.darkAlpha, 1.1); }
      } else if (b.after > 0) {
        b.after -= step;
        b.sacc += step * G.paleRate * Math.min(1, b.after / (G.smoulder * 0.6));
        while (b.sacc >= 1) { b.sacc -= 1; this._smoke(b, PALE, G.paleAlpha, 0.7); }
      } else b.on = false;
    }
  }

  _smoke(b, color, alpha, rise) {
    const fx = this.fx, a = Math.random() * Math.PI * 2, r = Math.random() * G.radius * 0.8;
    _p.set(b.x + Math.cos(a) * r, b.y + 0.25 + Math.random() * 0.3, b.z + Math.sin(a) * r);
    _v.set((Math.random() - 0.5) * 0.3, rise * (0.7 + Math.random() * 0.6), (Math.random() - 0.5) * 0.3);
    fx.particles.spawn({ pos: _p, vel: _v, life: G.smokeLife[0] + Math.random() * G.smokeLife[1], size0: G.smokeSize[0], size1: G.smokeSize[1] * (0.8 + Math.random() * 0.5), color, alpha,
      drag: 0.9, gravity: G.buoyancy, tile: Math.random() < 0.5 ? TILE.billow : TILE.vapour, fadeIn: 0.25, hold: 0.2, rotVel: (Math.random() - 0.5) * 0.6, wind: b.wind, open: b.open });
  }

  clear() { for (const b of this.list) b.on = false; this.flames.update(0, this.list, this._strength, null); }
}
const _c = new THREE.Color();
