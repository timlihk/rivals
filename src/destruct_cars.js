// Kit cars as breakable objects: binds the parts of each car (src/destruct_vehicle.js) to its batched
// instances (src/vehicle_batch.js) and its collision box. A flat tyre settles the car on that corner
// (every instance of the car gets the tilted matrix; the collider stays: the drop is a few centimetres);
// a shattered window or a shot-out lamp is a bit in the per-instance damage texture (src/vehicle_dx.js).
import * as THREE from 'three';
import { carParts, classifyCarHit, glassPoint, sideSplits, tiltFor, createTiltSpring, setTiltTarget, stepTiltSpring, wreckSmokeProfile, hoodPoint } from './destruct_vehicle.js';
import { setInstanceDx, CRAZE } from './vehicle_dx.js';
import { DESTRUCT as D } from './config_world.js';
import { TILE } from './fx_atlas.js';

const _m = new THREE.Matrix4(), _t = new THREE.Matrix4(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _d = new THREE.Vector3();
const _sv = new THREE.Vector3(), _sp = new THREE.Vector3();
const _smokeCol = new THREE.Color(...D.wreckSmoke.smokeColor);
const _emberCol = new THREE.Color(...D.wreckSmoke.emberColor);
const _po = { pos: _sp, vel: _sv, color: _smokeCol, life: 1, size0: 0.4, size1: 2, alpha: 0.6, additive: false, gravity: 0, drag: 1, rot: undefined, rotVel: 0, fadeIn: 0.15, floor: undefined, tile: TILE.billow, stretch: 0, frames: 0, wind: 1, open: 1, warm: 0, warmDur: 0.45 };
const key2 = (x, z) => Math.round(x * 100) + ',' + Math.round(z * 100);

export class Cars {
  // vehicles: the batch's vehicle records (group.userData.vehicles); colliders: physics.solids
  constructor(vehicles, colliders) {
    this.cars = [];
    this.byCol = new Map();
    this._active = new Set();
    this._smoking = [];
    const byPos = new Map();
    for (const c of colliders) byPos.set(key2((c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2), c);
    for (const v of vehicles || []) {
      if (!v.spec || !v.spec.glass || !v.matrix || !v.matrix.isMatrix4) continue;
      const col = byPos.get(key2(v.x, v.z));
      const car = { v, col, base: v.matrix.clone(), inv: v.matrix.clone().invert(), parts: carParts(v.spec, v.vr || {}), flats: new Set(), bits: 0, char: 0,
        splits: sideSplits(v.spec), ids: [], spring: createTiltSpring(), smoke: null };
      this.cars.push(car);
      if (col) { this.byCol.set(col, car); col.vehicle = true; }
    }
  }

  // object defs for destruct_state.js, appended after the panes and props: { kind, box (world), car, part }
  defs(first = 0) {
    const out = [];
    for (const car of this.cars) {
      car.ids = [];
      for (const part of car.parts) {
        car.ids.push(first + out.length);
        out.push({ kind: part.kind, box: this._worldBox(car, part.box), car, part });
      }
    }
    return out;
  }
  _worldBox(car, b) {
    const o = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
    for (const x of [b.minX, b.maxX]) for (const y of [b.minY, b.maxY]) for (const z of [b.minZ, b.maxZ]) {
      _p.set(x, y, z).applyMatrix4(car.base);
      o.minX = Math.min(o.minX, _p.x); o.minY = Math.min(o.minY, _p.y); o.minZ = Math.min(o.minZ, _p.z);
      o.maxX = Math.max(o.maxX, _p.x); o.maxY = Math.max(o.maxY, _p.y); o.maxZ = Math.max(o.maxZ, _p.z);
    }
    return o;
  }

  // the part key a hit on car collider `col` at world point p (face normal n) went into, or null
  partAt(col, p, n) {
    const car = this.byCol.get(col);
    if (!car) return null;
    _p.set(p.x, p.y, p.z).applyMatrix4(car.inv);
    _d.set(n.x, n.y, n.z).transformDirection(car.inv);
    const key = classifyCarHit(car.v.spec, _p.x, _p.y, _p.z, _d.x, _d.y, _d.z);
    return key ? { car, key } : null;
  }
  // world point on the window glass for a crack, from a hit on the box at p moving along dir
  glassAt(car, key, p, dir) {
    _p.set(p.x, p.y, p.z).applyMatrix4(car.inv);
    _d.set(dir.x, dir.y, dir.z).transformDirection(car.inv);
    const g = glassPoint(car.v.spec, key, _p, _d);
    return new THREE.Vector3(g.x, g.y, g.z).applyMatrix4(car.base);
  }
  // the outward normal of a car window (world), for the crack decal
  glassNormal(car, key) {
    const s = car.v.spec, t = Math.tan(s.tumble || 0.4);
    if (key === 'ws') _d.set(0.55, 0.83, 0); else if (key === 'rs') _d.set(-0.6, 0.8, 0);
    else _d.set(0, t * 0.9, key.endsWith('R') ? 1 : -1);
    return _d.normalize().transformDirection(car.base).clone();
  }

  // apply a part's new level
  setPart(car, part, level, silent = false) {
    if (part.kind === 'tyre') {
      if (level > 0) car.flats.add(part.corner); else car.flats.delete(part.corner);
      if (car.v.setTyreFlat) car.v.setTyreFlat(part.corner, level > 0 ? 1 : 0);
      const tgt = tiltFor(car.v.spec, car.flats, D.tyreDrop);
      setTiltTarget(car.spring, tgt, silent, D.tyreSpring);
      if (car.spring.active) this._active.add(car);
      else this._applyTilt(car, car.spring);
      return;
    }
    // a window: level 1 crazes it (a web of fractures), level 2 knocks it out; a lamp: level 1 is out
    const bit = part.kind === 'vglass' && level === 1 ? 1 << (part.bit + CRAZE) : 1 << part.bit;
    car.bits = level > 0 ? car.bits | bit : car.bits & ~bit;
    this._bits(car);
  }
  // a wrecked car's body charred (0 clean .. 1 black: src/destruct_wreck.js), in the damage textures
  setChar(car, k) {
    if (car.char === k) return;
    car.char = k;
    this._bits(car);
  }
  startWreckSmoke(car, silent = false, quality = 'high') {
    const W = D.wreckSmoke;
    const cap = W.maxCars[quality] ?? W.maxCars.high;
    if (!(cap > 0)) return;
    const h = hoodPoint(car.v.spec, W);
    const pos = new THREE.Vector3(h.x, h.y, h.z).applyMatrix4(car.base);
    if (!car.smoke) {
      car.smoke = { age: silent ? W.totalDur * W.lateStartFrac : 0, accSmoke: 0, accEmber: 0, pos };
      this._smoking.push(car);
    } else {
      car.smoke.age = silent ? W.totalDur * W.lateStartFrac : 0;
      car.smoke.pos.copy(pos);
    }
    this._active.add(car);
    while (this._smoking.length > cap) {
      const old = this._smoking.shift();
      if (old && old !== car) {
        old.smoke = null;
        if (!old.spring.active) this._active.delete(old);
      }
    }
  }
  update(dt, fx) {
    if (!this._active.size || !(dt > 0)) return;
    const W = D.wreckSmoke;
    const q = fx?.quality || 'high';
    const smokeRate = W.smokeRate[q] ?? W.smokeRate.high;
    const emberRate = W.emberRate[q] ?? W.emberRate.high;
    const particles = fx?.particles;
    for (const car of this._active) {
      if (car.spring.active) {
        stepTiltSpring(car.spring, dt, D.tyreSpring);
        this._applyTilt(car, car.spring);
      }
      const sm = car.smoke;
      if (sm && particles) {
        sm.age += dt;
        const prof = wreckSmokeProfile(sm.age, W);
        if (!prof.active) {
          car.smoke = null;
          const idx = this._smoking.indexOf(car);
          if (idx >= 0) this._smoking.splice(idx, 1);
        } else {
          const room = !particles.normal || particles.normal.n < particles.normal.limit * W.poolReserve;
          if (room) {
            const wind = fx.sourceWind ? fx.sourceWind(sm.pos) : 1;
            const open = fx.sourceOpen ? fx.sourceOpen(sm.pos) : 1;
            sm.accSmoke += smokeRate * prof.smokeScale * dt;
            while (sm.accSmoke >= 1) {
              sm.accSmoke -= 1;
              _sp.set(sm.pos.x + (Math.random() - 0.5) * W.smokeSpread, sm.pos.y, sm.pos.z + (Math.random() - 0.5) * W.smokeSpread);
              _sv.set((Math.random() - 0.5) * 0.5, W.smokeRise[0] + Math.random() * W.smokeRise[1], (Math.random() - 0.5) * 0.5);
              _po.color = _smokeCol;
              _po.tile = Math.random() < 0.5 ? TILE.billow : TILE.vapour;
              _po.additive = false;
              _po.life = W.smokeLife[0] + Math.random() * W.smokeLife[1];
              _po.size0 = W.smokeSize[0] * (0.85 + Math.random() * 0.3);
              _po.size1 = W.smokeSize[1] * (0.8 + Math.random() * 0.4);
              _po.alpha = W.smokeAlpha * prof.alphaScale;
              _po.drag = W.smokeDrag;
              _po.gravity = W.smokeBuoyancy;
              _po.rot = undefined;
              _po.rotVel = (Math.random() - 0.5) * 1.1;
              _po.fadeIn = 0.16;
              _po.wind = wind;
              _po.open = open;
              _po.warm = W.smokeWarm * prof.warmScale;
              _po.warmDur = W.smokeWarmDur;
              particles.spawn(_po);
            }
            if (emberRate > 0 && prof.emberScale > 0) {
              sm.accEmber += emberRate * prof.emberScale * dt;
              while (sm.accEmber >= 1) {
                sm.accEmber -= 1;
                _sp.set(sm.pos.x + (Math.random() - 0.5) * W.emberSpread, sm.pos.y + 0.05, sm.pos.z + (Math.random() - 0.5) * W.emberSpread);
                _sv.set((Math.random() - 0.5) * 1.1, W.emberRise[0] + Math.random() * W.emberRise[1], (Math.random() - 0.5) * 1.1);
                _po.color = _emberCol;
                _po.tile = TILE.glow;
                _po.additive = true;
                _po.life = W.emberLife[0] + Math.random() * W.emberLife[1];
                _po.size0 = W.emberSize[0];
                _po.size1 = W.emberSize[1];
                _po.alpha = 0.92;
                _po.drag = W.emberDrag;
                _po.gravity = W.emberGravity;
                _po.rot = 0;
                _po.rotVel = 0;
                _po.fadeIn = 0.03;
                _po.wind = wind * 0.6;
                _po.open = 1;
                _po.warm = 0;
                particles.spawn(_po);
              }
            }
          }
        }
      }
      if (!car.spring.active && !car.smoke) this._active.delete(car);
    }
  }
  reset() {
    this._active.clear();
    this._smoking.length = 0;
    for (const car of this.cars) {
      const dirty = car.flats.size || car.bits || car.char || car.spring.active || car.smoke;
      car.flats.clear(); car.bits = 0; car.char = 0; car.smoke = null;
      setTiltTarget(car.spring, { dy: 0, rx: 0, rz: 0 }, true, D.tyreSpring);
      if (dirty) {
        if (car.v.setTyreFlat) for (let c = 0; c < 4; c++) car.v.setTyreFlat(c, 0);
        this._applyTilt(car, car.spring); this._bits(car);
      }
    }
  }
  // Live vehicle swap (src/vehicle_real_swap.js): point each car at its new batched instances while
  // keeping every collider, network id and active damage bit / flat tyre intact.
  rebind(vehicles) {
    const next = (vehicles || []).filter((v) => v.spec && v.spec.glass && v.matrix && v.matrix.isMatrix4);
    if (next.length !== this.cars.length) return false;
    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i], v = next[i];
      car.v = v;
      car.base.copy(v.matrix);
      car.inv.copy(v.matrix).invert();
      if (car.flats.size || car.spring.active) {
        if (v.setTyreFlat) for (const c of car.flats) v.setTyreFlat(c, 1);
        this._applyTilt(car, car.spring);
      }
      if (car.smoke) {
        const h = hoodPoint(v.spec, D.wreckSmoke);
        car.smoke.pos.set(h.x, h.y, h.z).applyMatrix4(car.base);
      }
      if (car.bits || car.char) this._bits(car);
    }
    return true;
  }
  _matrix(car) {
    this._applyTilt(car, tiltFor(car.v.spec, car.flats, D.tyreDrop));
  }
  _applyTilt(car, t) {
    _t.makeRotationFromEuler(_e.set(t.rx, 0, t.rz, 'XYZ')).premultiply(_m.makeTranslation(0, t.dy, 0));
    _m.copy(car.base).multiply(_t);
    for (const { mesh, id } of car.v.ids) mesh.setMatrixAt(id, _m);
  }
  _bits(car) {
    for (const { mesh, id } of car.v.ids) setInstanceDx(mesh, id, car.bits, car.splits[0], car.splits[1], car.char);
  }
}
