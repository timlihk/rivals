// First-person muzzle flash and spent cases.
// Flash: per-weapon style (FLASH / GUNS in src/config_gunfeel.js): a soft core with two or three irregular
// gas lobes across the muzzle (a ring for energy guns), one or two tongues along the barrel, horizontal brake
// jets (sniper), cylinder-gap jets (revolver); every shot draws new lobe angles, lengths and widths, and the
// flash shows for 2-3 rendered frames, swelling and dimming. Aiming folds the lobes below the sight line and drops the barrel
// tongues. A faint wisp of smoke rises from the muzzle for a moment after it (same atlas, same program). Its light sits directly
// in the view-model scene. Its visibility is fixed by the quality preset before prewarming.
// Shots only change its intensity, so firing keeps the compiled light count stable.
// Cases: thrown from the gun's ejection port into the world (src/fx_casings.js), where they bounce and rest.
import * as THREE from 'three';
import { FLASH, GUNS, SHOT_PRESENT } from './config_gunfeel.js';
import { MUZZLE_LIGHT, WORLD_FLASH, muzzleEnvelope, uniformMuzzleTier, muzzleViewPeak } from './muzzle_light.js';
import { TILE, ATLAS } from './fx_atlas.js';
import { motionScreenFlashMul } from './access_motion.js';

const _o = new THREE.Vector3(), _v = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _f = new THREE.Vector3();
// Sample variations at load. Reading this small table avoids V8 allocating boxed
// random results in the shape loop on every automatic shot.
const VARIATION = Float32Array.from({ length: 256 }, () => Math.random());
const DEFAULT_EJECT = [2.6, 1.6, 0.4];
const LEGACY = { 0.3: 'launcher', 0.2: 'shotgun', 0.16: 'magnum', 0.18: 'rail' }; // old fire(size) callers
// Shape of the flash relative to the style's size s: core (soft glow), lobes (count 2-3, length and width
// ranges, angular jitter in radians), barrel tongues (at most `tongues`, length scale), aiming (lobe and core
// shrink at full aim), wisp (seconds, rise m/s, brightness per unit of the style's smoke, its size in s).
export const FLASH_SHAPE = {
  core: [0.36, 0.54], lobes: [2, 3], lobeLen: [0.30, 0.80], lobeW: [0.16, 0.34], jitter: 1.25,
  tongues: 2, tongueLen: 0.64, aimShrink: 0.4, aimCore: 0.3,
  halo: [0.34, 0.48], gain: 0.66, lightBoost: 1.55,
  wisp: { seconds: 0.55, rise: 0.20, drift: 0.06, glow: 0.09, size: [0.30, 0.86], aimDim: 0.8 },
};

// a unit plane showing one atlas tile; jet 'z': lying along -z (the barrel); 'x': upright, out along +x
function tilePlane(tile, jet) {
  const g = new THREE.PlaneGeometry(1, 1), uv = g.attributes.uv;
  const cx = tile % ATLAS.cols, cy = ATLAS.rows - 1 - Math.floor(tile / ATLAS.cols);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (cx + uv.getX(i)) / ATLAS.cols, (cy + uv.getY(i)) / ATLAS.rows);
  if (jet === 'z') { g.rotateX(-Math.PI / 2); g.translate(0, 0, -0.5); }
  if (jet === 'x') { g.rotateZ(-Math.PI / 2); g.translate(0.5, 0, 0); }
  return g;
}

// The flash planes share one additive atlas and have no depth writes. Bake their local
// transforms only on a shot, then draw the visible triangles in one two-sided pass.
class FlashSprite extends THREE.Mesh {
  constructor(parts, material) {
    const g = new THREE.BufferGeometry();
    const vertices = parts.length * parts[0].geometry.index.count;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vertices * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vertices * 2), 2).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    super(g, material);
    this.parts = parts;
    this.frustumCulled = false;
    this.renderOrder = 10;
  }

  compose() {
    const g = this.geometry, dst = g.attributes;
    let count = 0;
    for (const part of this.parts) {
      if (!part.visible) continue;
      part.updateMatrix();
      const { attributes, index } = part.geometry;
      for (let i = 0; i < index.count; i++) {
        const vertex = index.getX(i);
        _v.fromBufferAttribute(attributes.position, vertex).applyMatrix4(part.matrix);
        dst.position.setXYZ(count, _v.x, _v.y, _v.z);
        dst.uv.setXY(count, attributes.uv.getX(vertex), attributes.uv.getY(vertex));
        count++;
      }
    }
    g.setDrawRange(0, count);
    dst.position.needsUpdate = true;
    dst.uv.needsUpdate = true;
  }
}

export class MuzzleFlash {
  constructor(game) {
    this.game = game;
    const map = game.fx && game.fx.atlas ? game.fx.atlas : game.S.flash;
    const fm = new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide, fog: false, toneMapped: false });
    fm.forceSinglePass = true;
    this.mat = fm;
    this.stars = [tilePlane(TILE.glow), tilePlane(TILE.glow), tilePlane(TILE.ring)];
    const jet = tilePlane(TILE.flame, 'z'), out = tilePlane(TILE.flame, 'x');
    const halo = tilePlane(TILE.vapour);
    this.group = new THREE.Group();
    this.group.userData.vmKeep = true; // survives the hd rebuild of the gun it is attached to (viewmodel_hd.js)
    this.front = new THREE.Mesh(this.stars[0], fm);
    this.halo = new THREE.Mesh(halo, fm); // soft, irregular gas cloud behind the hot core
    this.lobes = [0, 1, 2].map(() => new THREE.Mesh(out, fm)); // gas lobes across the muzzle face
    this.jets = [0, 1, 2, 3].map((i) => { const j = new THREE.Mesh(jet, fm); j.rotation.z = (i * Math.PI) / 4; return j; });
    this.side = [0, 1].map(() => new THREE.Mesh(out, fm)); // muzzle brake: out to the left and right
    this.gap = [0, 1].map(() => new THREE.Mesh(out, fm));  // revolver cylinder gap
    this.sprite = new FlashSprite([this.halo, this.front, ...this.lobes, ...this.jets, ...this.side, ...this.gap], fm);
    this.group.add(this.sprite);
    this.group.visible = false;
    // Smoke wisp: its own additive material (a colour, not a program) and sprite, outliving the flash.
    this.wispMat = fm.clone();
    this.wispPart = new THREE.Mesh(tilePlane(TILE.wisp), this.wispMat);
    this.wisp = new FlashSprite([this.wispPart], this.wispMat);
    this.wispGroup = new THREE.Group();
    this.wispGroup.userData.vmKeep = true;
    this.wispGroup.add(this.wisp);
    this.wispGroup.visible = false;
    this.wispAge = Infinity; this.wispK = 0;
    // Full, medium and tablet use the point. Low feeds the pulse into the existing probe uniform.
    this.light = new THREE.PointLight(0xffa860, 0, 2.2, 2);
    this.light.name = 'vm-muzzle';
    this.light.visible = !uniformMuzzleTier(game.qualityLevel);
    if (game.vmScene) game.vmScene.add(this.light);
    this.age = Infinity;
    this.duration = MUZZLE_LIGHT.seconds;
    this.variation = 0;
    this.frames = 0; this.shown = 0; this.peak = 0;
    this.bornDraw = null; this.lastDraw = null; this.spriteAge = 0; this.lightHold = 0;
    this.lastColor = null;
    this.model = null;
  }

  _drawn() {
    const d = this.game?.drawn;
    return Number.isFinite(d) ? d : null;
  }

  attach(model) {
    this.model = model;
    model.group.add(this.group);
    this.group.position.copy(model.muzzle);
    model.group.add(this.wispGroup);
    this.wispGroup.position.copy(model.muzzle);
    this.wispGroup.visible = false; this.wispAge = Infinity;
    this.modelCol = model.flashCol || null;
    this.lastColor = null;
  }

  _sample() {
    this.variation = (this.variation + 1) & (VARIATION.length - 1);
    return VARIATION[this.variation];
  }

  // id: weapon id (style from GUNS / FLASH); a number is an old caller's size
  fire(id) {
    const style = typeof id === 'number' ? FLASH[LEGACY[id] || 'rifle'] : (GUNS[id] && GUNS[id].flash ? FLASH[GUNS[id].flash] : null);
    if (!style) return;
    const fc = this.modelCol && (this.modelCol[0] + this.modelCol[1] + this.modelCol[2]) > 0 ? this.modelCol : style.col;
    const pier = this.game.mapKey === 'pier';
    if (fc !== this.lastColor || pier !== this.lastPier) {
      this.lastPier = pier;
      this.mat.color.setRGB(fc[0], fc[1], fc[2]).multiplyScalar((pier ? WORLD_FLASH.pierSprite : 1) * FLASH_SHAPE.gain);
      this.light.color.setRGB(Math.min(1, fc[0] / 2.6), Math.min(1, fc[1] / 2.6), Math.min(1, fc[2] / 2.6));
      this.lastColor = fc;
    }
    this.frames = style.frames[0] + Math.floor(this._sample() * (style.frames[1] - style.frames[0] + 1));
    this.shown = 0;
    const d = this._drawn();
    this.bornDraw = d;
    this.lastDraw = d;
    this.spriteAge = 0;
    this.lightHold = 0;
    this.group.visible = true;
    this._shape(style);
    this.sprite.compose();
    this.sprite.scale.setScalar(1); this.mat.opacity = 1;
    this._startWisp(style);
    this.age = 0;
    this.justFired = true;
    this.duration = style === FLASH.suppressed ? MUZZLE_LIGHT.suppressedSeconds : MUZZLE_LIGHT.seconds;
    this.peak = muzzleViewPeak(style.vmLight * FLASH_SHAPE.lightBoost * (pier ? WORLD_FLASH.pierView : 1), this.game?.renderer?.toneMappingExposure);
    this.peak *= motionScreenFlashMul(this.game?.settings);
    this.light.intensity = this.peak;
    this._placeLight();
  }

  _aim() {
    const a = this.game?.arsenal?.ads;
    return Number.isFinite(a) ? Math.min(1, Math.max(0, a)) : 0;
  }

  _range(r) { return r[0] + this._sample() * (r[1] - r[0]); }

  // Two or three gas lobes at irregular angles across the muzzle face; aiming folds them below the sight.
  _lobes(st, s, aim) {
    const F = FLASH_SHAPE, n = st.ring || !(st.jets > 0) ? 0 : (this._sample() < 0.5 ? F.lobes[0] : F.lobes[1]);
    const base = this._sample() * Math.PI * 2, shrink = 1 - F.aimShrink * aim;
    for (let i = 0; i < this.lobes.length; i++) {
      const l = this.lobes[i];
      l.visible = i < n;
      if (!l.visible) continue;
      let a = base + (i * Math.PI * 2) / n + (this._sample() - 0.5) * F.jitter;
      if (aim > 0.5 && Math.sin(a) > 0) a = -a; // keep the gas off the sight line and the target
      l.rotation.set(0, 0, a);
      l.scale.set(s * this._range(F.lobeLen) * shrink, s * this._range(F.lobeW), 1);
      l.position.set(0, 0, -s * 0.12);
    }
  }

  _shape(st) {
    const F = FLASH_SHAPE, aim = this._aim();
    const s = st.size * (0.75 + this._sample() * 0.5);
    const c = st.ring ? 1 : this._range(F.core) * (1 - F.aimCore * aim);
    this.front.geometry = st.ring ? this.stars[2] : this.stars[0];
    this.front.scale.set(s * c * (0.80 + this._sample() * 0.38), s * c * (0.80 + this._sample() * 0.38), s);
    this.front.rotation.z = this._sample() * Math.PI * 2;
    this.front.position.z = -s * 0.15;
    // A larger, dimmer billow behind the core breaks the round halo into an irregular cloud.
    const hs = st.ring ? 0 : s * this._range(F.halo) * (1 - F.aimCore * aim);
    this._lobes(st, s, aim);
    this.halo.visible = hs > 0.001;
    if (this.halo.visible) {
      this.halo.scale.set(hs * (1.35 + this._sample() * 0.3), hs * (0.95 + this._sample() * 0.3), 1);
      this.halo.rotation.z = this._sample() * Math.PI * 2;
      this.halo.position.set((this._sample() - 0.5) * s * 0.18, (this._sample() - 0.5) * s * 0.14, -s * 0.26);
    }
    const n = st.jets > 0 && aim <= 0.5 ? Math.min(st.jetN, 1 + (this._sample() < 0.5 ? 1 : 0), F.tongues) : 0;
    const spin = this._sample() * Math.PI;
    for (let i = 0; i < this.jets.length; i++) {
      const j = this.jets[i];
      j.visible = i < n;
      if (!j.visible) continue;
      const len = s * st.jets * F.tongueLen * (0.8 + this._sample() * 0.6), w = s * (0.36 + this._sample() * 0.22);
      j.scale.set(w, 1, len);
      j.rotation.x = (this._sample()-.5)*.24;
      j.rotation.y = (this._sample()-.5)*.26;
      j.rotation.z = spin + (i * Math.PI) / Math.max(1, n);
    }
    for (let i = 0; i < 2; i++) {
      const b = this.side[i], len = (st.side || 0) * (0.8 + this._sample() * 0.4);
      b.visible = len > 0;
      if (b.visible) { b.scale.set(i ? -len : len, s * 0.35, 1); b.position.set(0, 0, -0.01); }
      const gp = this.gap[i], gl = (st.gap || 0) * (0.7 + this._sample() * 0.5);
      gp.visible = gl > 0 && !!this.model && !!this.model.port;
      if (gp.visible) {
        gp.scale.set(i ? -gl : gl, gl * 0.35, 1);
        gp.position.set(0, this.model.port.y - this.model.muzzle.y, this.model.port.z - this.model.muzzle.z - 0.03);
      }
    }
  }

  _placeLight() {
    const g = this.group;
    g.updateWorldMatrix(true, false);
    this.light.position.setFromMatrixPosition(g.matrixWorld);
  }

  // The wisp starts at the muzzle, a little above the bore, and is moved and faded by _wispFrame.
  _startWisp(st) {
    const W = FLASH_SHAPE.wisp, k = (st.smoke || 0) * W.glow * (1 - W.aimDim * this._aim());
    this.wispK = k;
    this.wispGroup.visible = k > 0;
    if (!(k > 0)) { this.wispAge = Infinity; return; }
    const s = st.size * (0.8 + this._sample() * 0.4);
    this.wispPart.scale.set(s * W.size[0] * (this._sample() < 0.5 ? -1 : 1), s * W.size[1], 1);
    this.wispPart.rotation.set(0, 0, (this._sample() - 0.5) * 0.5);
    this.wispPart.position.set(0, s * W.size[1] * 0.45, -s * 0.3);
    this.wisp.compose();
    this.wisp.position.set(0, 0, 0);
    this.wispAge = 0;
    this._wispFrame(0);
  }

  _wispFrame(step) {
    if (this.wispAge >= Infinity) return;
    const W = FLASH_SHAPE.wisp;
    this.wispAge += step;
    if (this.wispAge >= W.seconds) { this.wispGroup.visible = false; this.wispAge = Infinity; return; }
    const u = this.wispAge / W.seconds, fade = Math.sin(Math.PI * Math.min(1, u * 1.6 + 0.1)) * (1 - u);
    this.wisp.position.set(0, W.rise * this.wispAge, -W.drift * this.wispAge);
    this.wispMat.color.setScalar(this.wispK * fade);
  }

  // per frame (after the gun pose): count rendered frames, fade the light
  update(dt) {
    const step = dt > 0 && Number.isFinite(dt) ? Math.min(dt, 0.1) : 0;
    if (!this.justFired) this._wispFrame(step);
    const d = this._drawn();
    const fresh = this.justFired;
    if (this.frames > 0 && !fresh) {
      this.spriteAge += step;
      if (d !== null && this.lastDraw !== null) {
        if (d !== this.lastDraw) { this.shown++; this.lastDraw = d; }
      } else {
        this.shown++;
      }
      if (this.shown >= this.frames || (this.shown > 0 && this.spriteAge >= SHOT_PRESENT.flashVisible) || this.spriteAge >= SHOT_PRESENT.maxHold) {
        this.group.visible = false;
        this.frames = 0;
      } else if (this.shown > 0) {
        this.mat.opacity = SHOT_PRESENT.fade ** this.shown;
        this.sprite.scale.setScalar(1 + SHOT_PRESENT.swell * this.shown);
      }
    }
    this.justFired = false;
    if (this.age >= this.duration) return;
    if (!fresh) {
      if (d !== null && this.bornDraw !== null && d === this.bornDraw) {
        this.lightHold += step;
        if (this.lightHold >= SHOT_PRESENT.maxHold) this.age = this.duration;
      } else {
        this.age += step;
      }
    }
    this.light.intensity = this.peak * muzzleEnvelope(this.age, this.duration);
    if (this.light.visible) this._placeLight();
  }
}

// Spent case(s) from the ejection port: gun-space port point -> screen -> world, thrown right / up / back.
// kind: CASINGS type; the port comes from the model, else GUNS[id].port.
export function ejectBrass(game, model, player, kind, n = 1, id = null) {
  const fx = game.fx;
  if (!fx || !fx.casings) return;
  const cam = game.camera, g = id ? GUNS[id] : null;
  if (model.port) _o.copy(model.port);
  else if (g && g.port) _o.fromArray(g.port);
  else _o.copy(model.muzzle);
  model.group.updateWorldMatrix(true, false);
  _o.applyMatrix4(model.group.matrixWorld).project(game.vmCamera);
  _o.z = 0.5;
  _o.unproject(cam);
  _f.subVectors(_o, cam.position).normalize();
  _o.copy(cam.position).addScaledVector(_f, 0.5);
  _r.set(1, 0, 0).applyQuaternion(cam.quaternion);
  _u.set(0, 1, 0).applyQuaternion(cam.quaternion);
  _f.set(0, 0, -1).applyQuaternion(cam.quaternion);
  const e = g && g.eject ? g.eject : DEFAULT_EJECT;
  for (let i = 0; i < n; i++) {
    if (kind === 'magnum') {
      // emptied cylinder: the cases slide out of the chambers and drop
      _v.copy(_u).multiplyScalar(-1.2 - Math.random() * 0.8).addScaledVector(_r, (Math.random() - 0.5) * 0.8).addScaledVector(_f, (Math.random() - 0.5) * 0.4);
    } else {
      _v.copy(_r).multiplyScalar(e[0] * (0.85 + Math.random() * 0.35)).addScaledVector(_u, e[1] * (0.85 + Math.random() * 0.35)).addScaledVector(_f, -e[2] + (Math.random() - 0.5) * 0.5);
    }
    _v.x += player.body.vx; _v.y += player.body.vy * 0.5; _v.z += player.body.vz;
    fx.casings.eject(kind, _o, _v);
  }
}
