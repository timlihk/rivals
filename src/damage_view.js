// Draws the building damage marks (src/damage.js store): one instanced quad per mark, all in one draw call,
// shaded by src/damage_shader.js. The quad lies on its face a hair out (DAMAGE.marks.lift plus a polygon offset),
// spans the mark's drawn area (clipped to the face) and takes the scene's lights and shadows. Nothing is drawn
// while there is no mark. A graphics tier draws the newest DAMAGE.marks.show[tier] marks; a mark that leaves the
// set (evicted over the cap, or past the tier's count) fades out over DAMAGE.marks.fade seconds.
import * as THREE from 'three';
import { DAMAGE } from './config_damage.js';
import { FRAMES } from './damage_marks.js';
import { tierCap } from './config_fx_tablet.js';
import { withAO } from './materials.js';
import { maskFor } from './damage_skin.js';
import { litByMap } from './struct_light.js';
import { MASK_N, MASK_TILES, MASK_SIZE, DMG_VERT_HEAD, DMG_VERT_BODY, DMG_VERT_PULL, DMG_FRAG_HEAD, DMG_FRAG_MAP, DMG_FRAG_ROUGH, DMG_FRAG_METAL, DMG_FRAG_NORMAL, DMG_FRAG_AO, DMG_LIT_OPEN, DMG_FRAG_UNLIT } from './damage_shader.js';

const MAX = Math.max(...Object.values(DAMAGE.marks.show));
const LITE = new Set(['low', 'tablet']);
const _m = new THREE.Matrix4(), _u = new THREE.Vector3(), _v = new THREE.Vector3(), _n = new THREE.Vector3(), _p = new THREE.Vector3();
const keyOf = (m) => `${m.x},${m.y},${m.z},${m.f},${m.k},${m.s},${m.seed},${m.r}`;

// The marks' material: a world material (src/materials.js withAO: baked sky visibility, wetness, and the GI hook
// src/match_prep.js chains onto the scene) whose surface comes from src/damage_shader.js.
export function damageMaterial() {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 1, metalness: 0, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });
  mat.name = 'building damage';
  const bump = { value: DAMAGE.marks.bump }, mask = { value: null };
  mat.userData.dmgMask = mask;   // the coverage-mask atlas (DamageView)
  mat.userData.dmgBump = bump;
  withAO(mat, 'dmg', (sh) => {
    sh.uniforms.uDmgBump = bump;
    sh.uniforms.uDmgMask = mask;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + DMG_VERT_HEAD)
      .replace('#include <begin_vertex>', DMG_VERT_BODY)
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + DMG_VERT_PULL)
      // the world position of an instanced quad goes through its instance matrix
      .replace('vWPosAO = (modelMatrix * vec4(transformed, 1.0)).xyz;', 'vWPosAO = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + DMG_FRAG_HEAD)
      .replace('#include <map_fragment>', DMG_FRAG_MAP)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + DMG_FRAG_ROUGH)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + DMG_FRAG_METAL)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + DMG_FRAG_NORMAL)
      .replace('#include <lights_fragment_begin>', DMG_LIT_OPEN + '#include <lights_fragment_begin>')
      .replace('#include <aomap_fragment>', DMG_FRAG_UNLIT + '#include <aomap_fragment>\n' + DMG_FRAG_AO);
  });
  mat.userData.noAO = true;
  return litByMap(mat); // (the map's own lamp and room light: src/struct_light.js)
}

export class DamageView {
  constructor(game) {
    this.game = game;
    const geo = new THREE.PlaneGeometry(1, 1);
    this.rect = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2 * 4), 4);
    this.info = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2 * 4), 4);
    this.fade = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 1);
    for (const a of [this.rect, this.info, this.fade]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aDmgRect', this.rect);
    geo.setAttribute('aDmgInfo', this.info);
    geo.setAttribute('aDmgFade', this.fade);
    this.mat = damageMaterial();
    // coverage masks (src/damage_skin.js maskFor), one square per instance slot; 255 everywhere without a skin
    this.maskData = new Uint8Array(MASK_SIZE * MASK_SIZE);
    this.maskTex = new THREE.DataTexture(this.maskData, MASK_SIZE, MASK_SIZE, THREE.RedFormat, THREE.UnsignedByteType);
    this.maskTex.magFilter = this.maskTex.minFilter = THREE.LinearFilter;
    this.maskTex.needsUpdate = true;
    this.mat.userData.dmgMask.value = this.maskTex;
    this.skin = null; this.masks = new Map(); this.slots = [];
    this.mesh = new THREE.InstancedMesh(geo, this.mat, MAX * 2); // live marks, then the fading ones
    this.mesh.name = 'building damage';
    this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.castShadow = false;
    this.mesh.userData.noAO = true;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0; this.mesh.visible = false;
    if (game.scene) game.scene.add(this.mesh);
    this.shown = new Map(); // key -> record drawn now
    this.fading = [];       // { rec, t }
    this.dirty = false; this.version = -1;
    this.tier = null;
  }
  // the tier first: its shader variant has to exist before the load-time compile, not at the first crater
  onMap(skin = null) { this._tier(); this.skin = skin; this.masks = new Map(); this.slots = []; this.reset(); }
  reset() {
    this.shown = new Map(); this.fading = []; this.dirty = false; this.version = -1;
    this.mesh.count = 0; this.mesh.visible = false;
  }
  setWarmVisible(on) {
    if (on) { this.mesh.visible = true; this.mesh.count = 1; this._write(0, { x: 0, y: -1e4, z: 0, f: 2, r: 0.1, c: 0, k: 0, seed: 0, u0: 0, u1: 0, v0: 0, v1: 0 }, 0); this._flag(); }
    else this._rebuild(null);
  }
  _tier() {
    const q = this.game.qualityLevel || 'high';
    if (q !== this.tier) {
      this.tier = q;
      const lite = LITE.has(q);
      if (!!this.mat.defines?.DMG_LITE !== lite) { this.mat.defines = lite ? { DMG_LITE: 1 } : {}; this.mat.needsUpdate = true; }
    }
    return tierCap(DAMAGE.marks.show, q, DAMAGE.marks.show.tablet);
  }

  update(dt, store) {
    const cap = this._tier();
    if (store && (this.dirty || store.version !== this.version || cap !== this.cap)) { this.cap = cap; this._rebuild(store); }
    if (!this.fading.length) return;
    this.fading = this.fading.map((f) => ({ rec: f.rec, t: f.t - dt })).filter((f) => f.t > 0);
    this._rebuild(null);
  }
  // live marks (the newest `cap` of the store), then the fading ones
  _rebuild(store) {
    if (store) {
      const live = store.list.slice(Math.max(0, store.list.length - this.cap));
      const next = new Map(live.map((m) => [keyOf(m), m]));
      const gone = [...this.shown].filter(([k]) => !next.has(k)).map(([, m]) => ({ rec: m, t: DAMAGE.marks.fade }));
      this.fading = this.fading.concat(gone).slice(-MAX);
      this.shown = next;
      store.takeEvicted();
      this.version = store.version; this.dirty = false;
    }
    let i = 0;
    for (const m of this.shown.values()) this._write(i++, m, 1);
    for (const f of this.fading) this._write(i++, f.rec, f.t / DAMAGE.marks.fade);
    this.mesh.count = i;
    this.mesh.visible = i > 0;
    this._flag();
  }
  _write(i, m, fade) {
    const F = FRAMES[m.f], lift = DAMAGE.marks.lift;
    _u.fromArray(F.u); _v.fromArray(F.v); _n.fromArray(F.n);
    _p.set(m.x + _n.x * lift, m.y + _n.y * lift, m.z + _n.z * lift);
    _m.makeBasis(_u, _v, _n).setPosition(_p);
    this.mesh.setMatrixAt(i, _m);
    this._mask(i, m);
    this.rect.setXYZW(i, m.u0, m.v0, m.u1, m.v1);
    this.info.setXYZW(i, m.r, m.c, m.k, m.seed);
    this.fade.setX(i, fade);
  }
  // the coverage mask of record m into slot i (computed once per record, copied only when the slot changes)
  _mask(i, m) {
    const k = keyOf(m);
    if (this.slots[i] === k) return;
    this.slots[i] = k;
    let mk = this.masks.get(k);
    if (!mk) { mk = this._cut(m, maskFor(this.skin, m)); this.masks.set(k, mk); if (this.masks.size > 4 * MASK_TILES * MASK_TILES) this.masks.delete(this.masks.keys().next().value); }
    const x0 = (i % MASK_TILES) * MASK_N, y0 = Math.floor(i / MASK_TILES) * MASK_N;
    for (let r = 0; r < MASK_N; r++) this.maskData.set(mk.subarray(r * MASK_N, (r + 1) * MASK_N), (y0 + r) * MASK_SIZE + x0);
    this.maskTex.needsUpdate = true;
  }
  // cells of a mark that lie where the wall is gone (this.cutout(x, y, z): src/struct.js) draw nothing
  _cut(m, mk) {
    if (!this.cutout) return mk;
    const F = FRAMES[m.f], n = MASK_N;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if (!mk[j * n + i]) continue;
      const u = m.u0 + (i + 0.5) / n * (m.u1 - m.u0), v = m.v0 + (j + 0.5) / n * (m.v1 - m.v0);
      if (this.cutout(m.x + F.u[0] * u + F.v[0] * v, m.y + F.u[1] * u + F.v[1] * v, m.z + F.u[2] * u + F.v[2] * v)) mk[j * n + i] = 0;
    }
    return mk;
  }
  _flag() {
    this.mesh.instanceMatrix.needsUpdate = true;
    this.rect.needsUpdate = this.info.needsUpdate = this.fade.needsUpdate = true;
  }
}
