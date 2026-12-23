// ARC CASTER lightning: a jagged, flickering bolt from the gun that snaps to the nearest enemy that is
// inside its narrow cone and range with a clear line (head, chest or hips), otherwise it crackles out to
// the first wall or its full range. One damage tick per def.interval, no falloff. The bolt is drawn with
// a small pool of additive boxes per shooter (two passes: a white-hot core and a wide blue glow).
import * as THREE from 'three';
import { SPECIAL_FX } from './config.js';
import { arcSnap, jaggedBolt } from './beam_math.js';

const ZAX = new THREE.Vector3(0, 0, 1);
const CORE = new THREE.Color(2.4, 2.8, 4.0), GLOW = new THREE.Color(0.35, 0.6, 1.6), SPARK = new THREE.Color(1.8, 2.4, 4);
const PTS = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _e = new THREE.Vector3(), _v = new THREE.Vector3(), _hit = {};
const EYE_CLEAR = 1.2; // m: the drawn arc never comes closer to the camera than this
const TARGET_PAD = 0.25;   // m of body radius added to the cone
const LIFE = 0.09;         // s a drawn bolt stays (re-drawn every tick while firing)

class Bolt {
  constructor(scene, segments) {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    this.parts = [];
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < segments; i++) {
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: pass ? GLOW : CORE, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
        m.visible = false; m.frustumCulled = false; m.userData.noAO = true;
        scene.add(m);
        this.parts.push({ m, pass });
      }
    }
    this.segments = segments; this.life = 0;
  }

  // core: points of the white-hot strand; glow: a second, independently jagged strand drawn wide and blue
  draw(core, glow, width) {
    const n = this.segments;
    for (let k = 0; k < this.parts.length; k++) {
      const { m, pass } = this.parts[k], i = k % n, pts = pass ? glow : core;
      _a.set(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]);
      _b.set(pts[i * 3 + 3], pts[i * 3 + 4], pts[i * 3 + 5]);
      const len = _a.distanceTo(_b);
      m.position.copy(_a).lerp(_b, 0.5);
      m.quaternion.setFromUnitVectors(ZAX, _v.subVectors(_b, _a).normalize());
      const w = width * (pass ? 2.2 : 1);
      m.scale.set(w, w, len + w);
      m.visible = true;
    }
    this.life = LIFE;
  }

  update(dt) {
    if (this.life <= 0) return;
    this.life -= dt;
    const k = Math.max(0, this.life / LIFE);
    for (const { m, pass } of this.parts) { m.material.opacity = (pass ? 0.55 : 1) * k; if (this.life <= 0) m.visible = false; }
  }

  hide() { this.life = 0; for (const { m } of this.parts) m.visible = false; }
}

// One bolt per shooter id, from a small pool (two made up front: the duel's player and opponent).
export class ArcBeams {
  constructor(game, def) {
    this.game = game;
    this.segments = def.arc.segments;
    this.free = [new Bolt(game.scene, this.segments), new Bolt(game.scene, this.segments)];
    this.bolts = new Map(); // shooter id -> Bolt
  }

  _bolt(id) {
    let b = this.bolts.get(id);
    if (!b) { b = this.free.pop() || new Bolt(this.game.scene, this.segments); this.bolts.set(id, b); }
    return b;
  }
  update(dt) { for (const b of this.bolts.values()) b.update(dt); }
  // a shooter left: its bolt goes back to the pool
  drop(id) { const b = this.bolts.get(id); if (b) { b.hide(); this.free.push(b); this.bolts.delete(id); } }
  // hide every bolt and give them back to the pool (shooter ids may change between rounds)
  reset() { for (const b of this.bolts.values()) { b.hide(); this.free.push(b); } this.bolts.clear(); }

  // draw one flicker of shooter `key`'s bolt (its combatant id) from muzzle to end
  draw(key, muzzle, end, def, hitTarget) {
    const g = this.game, a = def.arc, cam = g.camera.position;
    // a bolt that ends on our own body would sweep across the whole screen: stop it short of the eye
    if (cam.distanceTo(end) < EYE_CLEAR) end = _e.copy(cam).addScaledVector(_v.subVectors(muzzle, cam).normalize(), Math.min(EYE_CLEAR, cam.distanceTo(muzzle)));
    const j = a.jitter * Math.min(1, muzzle.distanceTo(end) / 6);
    this._bolt(key).draw(jaggedBolt(muzzle, end, a.segments, j), jaggedBolt(muzzle, end, a.segments, j * 1.3), SPECIAL_FX.arcWidth);
    g.fx.flash(end, 0x9fc4ff, SPECIAL_FX.arcLight * (0.6 + Math.random() * 0.6), 9, 0.08);
    if (Math.random() < 0.6) g.fx.sparks(end, _v.set(0, 1, 0), hitTarget ? 4 : 2, SPARK);
    g.fx.spawn({ pos: muzzle, life: 0.06, size0: 0.25, size1: 0.4, color: CORE, additive: true, map: g.fx.S.glow });
  }
}

// Where shooter's arc ends from origin along dir: snapped to the nearest hostile combatant inside its cone and
// range with a clear line (a bot's eye or a player's head, chest or hips), else the wall / full range.
// Returns { end, target (snapped), c (the combatant it snapped to, or null) }.
export function arcEnd(game, shooterId, origin, dir, def) {
  const phys = game.physics, clear = (p) => phys.los(origin.x, origin.y, origin.z, p.x, p.y, p.z);
  let best = null;
  if (game.state !== 'roundEnd') {
    for (const c of game.roster.targetsOf(shooterId)) {
      const v = c.ent;
      v.chest(PTS[0]);
      if (v.eye) v.eye(PTS[1]); else v.head(PTS[1]);
      PTS[2].copy(PTS[0]); PTS[2].y -= 0.35;
      const s = arcSnap(origin, dir, PTS, def.arc, clear, TARGET_PAD);
      if (s && (!best || s.t < best.t)) { best = { t: s.t, c }; _e.copy(PTS[s.i]); }
    }
  }
  if (!best) {
    const r = def.arc.range;
    const t = phys.raycast(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, r, _hit) ? _hit.t : r;
    _e.copy(origin).addScaledVector(dir, t);
  }
  return { end: _e, target: !!best, c: best ? best.c : null };
}
