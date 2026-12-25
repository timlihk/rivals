// Spent cases: pooled instanced cylinders (brass, and a plastic hull + brass head for shotgun shells) that
// tumble out of the ejection port, bounce on the floor, lie still for a while and shrink away. Each landing
// that is fast enough raises fx.emit('casing', { x, y, z, material, speed, type, first }) for the sound.
// Cases that fall onto water sink with a tiny splash instead of bouncing.
import * as THREE from 'three';
import { CASINGS as C } from './config_gunfeel.js';
import { BLAST } from './config_combat.js';
import { tierCap, FX_TABLET } from './config_fx_tablet.js';
import { materialOf } from './impact_material.js';

const MAX = Math.max(...Object.values(C.pool));
import { contactTick, resetContact, ticks, supported } from './loose_contact.js';
import { initSettle, resetSettle, beginCasingSettle, stepSettle } from './loose_settle.js';
import { CONTACT } from './config_contacts.js';
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const GROW = { value: new THREE.Vector2(0, 1) }; // metres of radius per metre of depth that make C.minPx, and the cap
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _o = new THREE.Vector3();
const _velocity = new THREE.Vector3();
const srgb = (c) => new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);

const age = (c) => (c.still ? 1 + c.rest + c.fade * 10 : 0);

function newCase() {
  return initSettle({ on: false, type: null, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, wz: 0,
    floor: 0, mat: 'concrete', water: false, rest: 0, fade: 0, still: false, bounces: 0 });
}

function makeMesh(color, metal, rough) {
  // Revolved section gives the head its lip, the neck a shoulder and the mouth
  // a recessed dark interior. All brass in view still uses a single draw.
  const profile = metal ? [[0,-.5],[1,-.5],[1,-.43],[.85,-.41],[.96,-.36],
    [.91,.23],[.72,.34],[.72,.5],[.58,.5],[.56,.35],[0,.33]] :
    [[0,-.5],[1,-.5],[.96,.47],[.86,.5],[.75,.44],[.72,.34],[0,.3]];
  const geo = new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),10);
  const mat = new THREE.MeshStandardMaterial({ color, metalness: metal ? 0.9 : 0, roughness: rough, envMapIntensity: 1.16 });
  // A case is a centimetre across: past a few metres it is under a pixel and flickers out. Each one is grown about
  // its own centre, just enough to stay C.minPx thick on screen (at most C.maxGrow), and keeps a little of its own
  // colour where the surroundings it mirrors are dark, so brass on the ground still reads as brass.
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCaseGrow = GROW;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uCaseGrow;')
      .replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        '#ifdef USE_INSTANCING',
        '  float caseDepth = max(0.1, -(modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).z);',
        '  float caseR = max(1.0e-4, length(instanceMatrix[0].xyz));',
        '  transformed *= clamp(caseDepth * uCaseGrow.x / caseR, 1.0, uCaseGrow.y);',
        '#endif',
      ].join('\n'));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * ${C.glow.toFixed(3)};`);
  };
  mat.customProgramCacheKey = () => 'fx-case-grow-v1';
  const mesh = new THREE.InstancedMesh(geo, mat, MAX);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < MAX; i++) mesh.setMatrixAt(i, ZERO);
  mesh.count = 1; // the hidden first instance keeps it drawn (compiled) from the start
  mesh.frustumCulled = false;
  mesh.userData.noAO = true;
  return mesh;
}

export class Casings {
  constructor(group, fx) {
    this.fx = fx;
    this.pool = [];
    for (let i = 0; i < MAX; i++) this.pool.push(newCase());
    this.cap = tierCap(C.pool, 'high', FX_TABLET.casings);
    this.brass = makeMesh(new THREE.Color(1, 1, 1), 1, 0.28); // tinted per case type by instance colour
    this.hull = makeMesh(srgb(C.types.shell.col), 0, 0.5);
    this.brass.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3).fill(1), 3);
    this.tints = {};
    for (const [k, t] of Object.entries(C.types)) this.tints[k] = srgb(t.head || t.col);
    group.add(this.brass, this.hull);
    this.live = 0;
    this.dirty = false;
  }

  setQuality(q) { this.cap = tierCap(C.pool, q, FX_TABLET.casings); }

  // a case of `type` (CASINGS.types) at world pos with velocity vel (m/s)
  eject(type, pos, vel) {
    const t = C.types[type];
    if (!t || !(this.cap > 0) || !pos || !vel) return null;
    let k = null, old = null;
    for (let i = 0; i < this.cap; i++) {
      const c = this.pool[i];
      if (!c.on) { k = c; break; }
      if (!old || age(c) > age(old)) old = c; // the one lying longest
    }
    k = k || old;
    if (!k) return null; // no slot at this tier: drop the case rather than write through a missing one
    this.dirty = true;
    k.on = true; k.type = type; k.still = false; k.rest = 0; k.fade = 0; k.bounces = 0;
    k.x = pos.x; k.y = pos.y; k.z = pos.z; k.vx = vel.x; k.vy = vel.y; k.vz = vel.z;
    k.rx = Math.random() * 6.28; k.ry = Math.random() * 6.28; k.rz = Math.random() * 6.28;
    const sp = C.spin;
    k.wx = (Math.random() - 0.5) * sp; k.wy = (Math.random() - 0.5) * sp * 0.4; k.wz = sp * (0.6 + Math.random() * 0.6);
    k.dropLimit = pos.y - CONTACT.voidDrop; resetContact(k); resetSettle(k);
    return k;
  }

  update(dt) {
    dt = Number.isFinite(dt) ? Math.max(0, Math.min(dt, CONTACT.catchUp * CONTACT.step)) : 0;
    const cam = this.fx.game?.camera, h = this.fx.game?.renderer?.domElement?.height;
    if (cam && h > 1 && cam.fov > 1) GROW.value.set(C.minPx * 0.5 * Math.tan(cam.fov * Math.PI / 360) / (h * 0.5), C.maxGrow);
    let n = 0, moved = false;
    for (let i = 0; i < MAX; i++) {
      const k = this.pool[i];
      if (!k.on) continue;
      if (i >= this.cap) { k.on = false; moved = true; continue; }
      this._step(k, dt);
      if (k.on) n++;
      if (!k.on || !k.still || k.fade > 0 || k.settleActive) moved = true;
    }
    // resting cases do not move: rewrite the instances only when something changed
    if (moved || n !== this.live || this.dirty) this._write();
    this.live = n; this.dirty = false;
  }

  _step(k, dt) {
    const t = C.types[k.type];
    if (!t) { k.on = false; return; }
    _p.set(k.x, k.y, k.z);
    if (supported(k, this.fx.contacts, _p, t.r)) {
      if (k.settleActive && stepSettle(k, dt)) this.dirty = true;
      k.rest += dt;
      if (k.rest > C.rest) k.fade += dt / C.fade;
      if (k.fade >= 1) k.on = false;
      return;
    }
    if (k.settledPose) {
      _e.setFromQuaternion(k.q, 'YXZ');
      k.rx = _e.x; k.ry = _e.y; k.rz = _e.z;
      resetSettle(k);
    }
    _velocity.set(k.vx, k.vy, k.vz);
    for (let n = ticks(k, dt); n > 0; n--) {
      const fall = -_velocity.y;
      contactTick(k, this.fx.contacts, _p, _velocity, t.r, CONTACT.case);
      k.x = _p.x; k.y = _p.y; k.z = _p.z;
      if (C.water && k.splash) {
        this._splash(k, fall);
        if (k.deep) { k.on = false; break; }
      }
      if (k.y < k.dropLimit) { k.on = false; break; }
      if (k.contact && k.speed >= C.eventSpeed) {
        k.mat = materialOf(k.contact.surface, k.contact);
        this.fx.emitCasing(k.x, k.y, k.z, k.mat, k.speed, k.type, k.bounces++ === 0);
      }
      if (k.still) {
        _e.set(k.rx, k.ry, k.rz, 'YXZ');
        _q.setFromEuler(_e);
        beginCasingSettle(k, _q, k.wx, k.wy, k.wz, k.speed, k.ry);
        this.dirty = true;
        break;
      }
      k.wx *= k.spinKeep; k.wy *= k.spinKeep; k.wz *= k.spinKeep;
      k.rx += k.wx * CONTACT.step; k.ry += k.wy * CONTACT.step; k.rz += k.wz * CONTACT.step;
    }
    k.vx = _velocity.x; k.vy = _velocity.y; k.vz = _velocity.z;
  }

  _splash(k, speed) {
    this.fx.emitCasing(k.splashX, k.splashY, k.splashZ, 'water', speed, k.type, true);
    if (this.fx.tinySplash) this.fx.tinySplash(k.splashX, k.splashY, k.splashZ);
  }

  _write() {
    let hb = 0, hh = 0;
    for (let i = 0; i < this.cap; i++) {
      const k = this.pool[i];
      if (!k.on) continue;
      const t = C.types[k.type], s = k.fade > 0 ? Math.max(0, 1 - k.fade) : 1;
      if (k.settledPose) _q.copy(k.q);
      else { _e.set(k.rx, k.ry, k.rz, 'YXZ'); _q.setFromEuler(_e); }
      _p.set(k.x, k.y, k.z);
      if (t.head) {
        // shell: plastic hull plus a short brass head at its base
        _m.compose(_p, _q, _s.set(t.r * s, t.len * s, t.r * s));
        this.hull.setMatrixAt(hh++, _m);
        _o.set(0, -t.len * 0.42 * s, 0).applyQuaternion(_q).add(_p);
        _m.compose(_o, _q, _s.set(t.r * 1.04 * s, t.len * 0.18 * s, t.r * 1.04 * s));
        this.brass.setColorAt(hb, this.tints.shell);
        this.brass.setMatrixAt(hb++, _m);
      } else {
        _m.compose(_p, _q, _s.set(t.r * s, t.len * s, t.r * s));
        this.brass.setColorAt(hb, this.tints[k.type]);
        this.brass.setMatrixAt(hb++, _m);
      }
    }
    this._finish(this.brass, hb);
    this._finish(this.hull, hh);
  }

  _finish(mesh, n) {
    if (n === 0) mesh.setMatrixAt(0, ZERO);
    mesh.count = Math.max(1, n);
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  blast(pos, radius, scale = 1, physics = null) {
    if (!pos || !(radius > 0)) return;
    const r = radius * BLAST.casingRadiusMul, oy = pos.y + BLAST.originLift;
    let hit = false;
    for (let i = 0; i < this.cap; i++) {
      const k = this.pool[i];
      if (!k.on) continue;
      const dx = k.x - pos.x, dy = k.y - pos.y, dz = k.z - pos.z;
      const d = Math.hypot(dx, dy, dz);
      if (d >= r) continue;
      if (physics && !physics.los(pos.x, oy, pos.z, k.x, k.y + BLAST.probeLift, k.z)) continue;
      const f = (1 - d / r) * scale;
      const hl = Math.hypot(dx, dz) || 1;
      const ux = dx / hl, uz = dz / hl;
      if (k.settledPose) {
        _e.setFromQuaternion(k.q, 'YXZ');
        k.rx = _e.x; k.ry = _e.y; k.rz = _e.z;
        resetSettle(k);
      }
      resetContact(k);
      k.still = false;
      k.rest = Math.min(k.rest, C.rest * 0.5);
      k.vx += ux * BLAST.casingSpeed * f;
      k.vy += BLAST.casingLift * f;
      k.vz += uz * BLAST.casingSpeed * f;
      k.wx += (Math.random() - 0.5) * BLAST.casingSpin * f;
      k.wy += (Math.random() - 0.5) * BLAST.casingSpin * 0.5 * f;
      k.wz += (Math.random() - 0.5) * BLAST.casingSpin * f;
      hit = true;
    }
    if (hit) this.dirty = true;
  }

  clear() {
    for (const k of this.pool) k.on = false;
    this.live = 0;
    this._write();
  }
}
