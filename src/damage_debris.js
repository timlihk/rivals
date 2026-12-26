// Rubble and dust from a blast on a building (src/damage.js): chunks of the face's material are thrown off it
// as pieces of the shared impact debris (src/fx.js addDebris: its one instanced draw, which an explosion has
// on screen anyway), fall, bounce, settle and go after a few seconds. What stays for the round is drawn by the
// floor mark itself (src/damage_shader.js: crushed stone and grit round a crater), so lying rubble costs no
// draw call of its own. Each mark's chunks come from its seed, so every client throws the same pieces; a late
// joiner gets the marks only. Dust: a few large slow puffs that hang and drift on the wind (the particle pool).
import * as THREE from 'three';
import { DAMAGE } from './config_damage.js';
import { FRAMES, className } from './damage_marks.js';
import { makeRnd } from './destruct_fx.js';
import { tierCap } from './config_fx_tablet.js';
import { TILE } from './fx_atlas.js';
import { chunkOf } from './struct_geo.js';

// damage class -> the structural class whose broken pieces it throws (metal and earth keep the plain bits)
const SOLID = { render: 'render', brick: 'brick', concrete: 'concrete', tile: 'tile', paving: 'concrete', stone: 'concrete', wood: 'wood' };

const DB = DAMAGE.debris, DU = DAMAGE.dust, B = DAMAGE.blast;
const _p = new THREE.Vector3(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _u = new THREE.Vector3();
const DUST_SALT = 0x2d5;
const PUFF = { pos: _p, vel: _v, color: null, life: 0, size0: 0, size1: 0, alpha: 1, additive: false, gravity: 0, drag: 0, tile: TILE.billow, rot: 0, rotVel: 0, fadeIn: 0.15, wind: 0 };

export class DamageDebris {
  constructor(game) { this.game = game; this.thrown = 0; }
  onMap() { this.reset(); }
  reset() { this.thrown = 0; }
  setWarmVisible() {}

  // the chunks and dust of one mark (a blast or a scorch: chips are the impact effects' business). silent: a
  // record from the host's set (a late joiner, a resend): nothing is thrown, the mark shows what lies there
  fromMark(rec, silent = false) {
    const fx = this.game.fx, q = this.game.qualityLevel || 'high', cls = className(rec.c);
    const look = DAMAGE.look[cls];
    if (!look || silent || !fx || !fx.addDebris) return;
    const power = Math.min(1.4, rec.r / (rec.f === 2 ? B.groundRadius : B.radius));
    const n = Math.round(tierCap(DB.perBlast, q, DB.perBlast.tablet) * power * (cls === 'metal' ? 0.3 : 1));
    const rnd = makeRnd(rec.seed * 2654435761 + 0x9e37), F = FRAMES[rec.f];
    const floor = rec.f === 2 ? rec.y : rec.y - 3;
    // masonry and timber leave real pieces: broken stones, bricks and plates in the wall's core colour that stay
    // as rubble (src/struct_chunks.js), not boxes in the colour of its paint
    const view = this.game.destruct?.struct?.view, solid = SOLID[cls];
    const ground = view && solid && this.game.physics?.groundY ? this.game.physics.groundY(rec.x + F.n[0] * 0.5, rec.y + 0.3, rec.z + F.n[2] * 0.5) : floor;
    if (view && solid) view.chunks.tier((t) => tierCap(t, q, t.tablet));
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * rec.r * 0.7;
      const ou = Math.cos(a) * rr, ov = Math.sin(a) * rr;
      _p.set(rec.x + F.u[0] * ou + F.v[0] * ov + F.n[0] * 0.06, rec.y + F.u[1] * ou + F.v[1] * ov + F.n[1] * 0.06, rec.z + F.u[2] * ou + F.v[2] * ov + F.n[2] * 0.06);
      const sp = DB.speed[0] + rnd() * (DB.speed[1] - DB.speed[0]), side = sp * DB.spread;
      _v.set(F.n[0] * sp, F.n[1] * sp, F.n[2] * sp);
      _v.addScaledVector(_u.fromArray(F.u), (rnd() - 0.5) * 2 * side).addScaledVector(_s.fromArray(F.v), (rnd() - 0.5) * 2 * side);
      _v.y += rnd() * DB.up;
      const k = DB.size[0] + Math.pow(rnd(), 2.2) * (DB.size[1] - DB.size[0]) * Math.min(1, power + 0.2);
      if (view && solid) {
        const [kind, half, of] = chunkOf(solid, k, rnd);
        view.chunks.throw(kind, _p, _v, half, view._colour(solid, rnd, 0.8 + rnd() * 0.35, of, null), ground, 0, rnd);
        this.thrown++;
        continue;
      }
      const size = cls === 'wood' ? new THREE.Vector3(k * 0.35, k * 0.25, k * 2.4) : cls === 'paving' || cls === 'tile' ? new THREE.Vector3(k * 1.3, k * 0.45, k) : new THREE.Vector3(k, k * (0.6 + rnd() * 0.4), k * (0.7 + rnd() * 0.5));
      fx.addDebris(_p, _v, size, this._colour(cls, look, rnd), DB.life[0] + rnd() * (DB.life[1] - DB.life[0]), floor, rnd);
      this.thrown++;
    }
    this._dust(rec, cls, power, q);
  }
  _colour(cls, look, rnd) {
    const k = 0.78 + rnd() * 0.45;
    let c = look.chunk;
    // render: plaster flakes and the brick behind them; paving: slab bits and dirt
    if (cls === 'render' && rnd() < 0.4) c = DAMAGE.look.brick.chunk;
    else if (cls === 'paving' && rnd() < 0.35) c = DAMAGE.look.ground.chunk;
    return new THREE.Color(c[0] * k, c[1] * k, c[2] * k);
  }
  _dust(rec, cls, power, q) {
    const fx = this.game.fx;
    if (!fx || !fx.particles || cls === 'metal') return;
    const n = Math.round(tierCap(DU.puffs, q, DU.puffs.tablet) * Math.min(1, power));
    const rnd = makeRnd(rec.seed ^ DUST_SALT), F = FRAMES[rec.f], col = DAMAGE.look[cls].chunk;
    const dc = new THREE.Color(0.35 + col[0] * 0.6, 0.33 + col[1] * 0.6, 0.31 + col[2] * 0.6);
    for (let i = 0; i < n; i++) {
      const out = 0.2 + rnd() * 1.4, a = rnd() * Math.PI * 2, rr = rnd() * rec.r * 1.2;
      _p.set(rec.x + F.n[0] * out + F.u[0] * Math.cos(a) * rr + F.v[0] * Math.sin(a) * rr, rec.y + F.n[1] * out + F.v[1] * Math.sin(a) * rr + 0.3, rec.z + F.n[2] * out + F.u[2] * Math.cos(a) * rr + F.v[2] * Math.sin(a) * rr);
      _v.set(F.n[0] * DU.drift * rnd() + (rnd() - 0.5) * DU.drift, DU.rise * (0.4 + rnd()), F.n[2] * DU.drift * rnd() + (rnd() - 0.5) * DU.drift);
      PUFF.color = dc; PUFF.life = DU.life[0] + rnd() * (DU.life[1] - DU.life[0]);
      PUFF.size0 = DU.size[0] * (0.6 + 0.4 * power); PUFF.size1 = DU.size[1] * (0.7 + 0.5 * power) * (0.8 + rnd() * 0.4);
      PUFF.alpha = DU.alpha * (0.6 + 0.4 * rnd()); PUFF.drag = 0.9; PUFF.wind = DU.wind; PUFF.rot = rnd() * 6.28; PUFF.rotVel = (rnd() - 0.5) * 0.3;
      PUFF.tile = i % 2 ? TILE.billow : TILE.smoke; PUFF.gravity = 0; PUFF.floor = undefined;
      fx.particles.spawn(PUFF);
    }
  }

  update() {}
}
