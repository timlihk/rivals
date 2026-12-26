// What breaking looks like (pooled, one draw call each): glass (cracks, what a broken pane leaves in its frame
// and its falling pieces: src/destruct_glass_fx.js), low rubble where a crate or pallet broke (instanced
// planks), and the flying splinters and glassware shards, which go through the shared debris pool of
// src/fx.js (addDebris).
import * as THREE from 'three';
import { DESTRUCT as D, DEBRIS_MATERIALS } from './config_world.js';
import { GlassFx } from './destruct_glass_fx.js';
import { tierCap, tierValue, FX_TABLET } from './config_fx_tablet.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3();
const _v = new THREE.Vector3(), _sz = new THREE.Vector3(), _c = new THREE.Color();
const _spin = new THREE.Quaternion();
const ZAX = new THREE.Vector3(0, 0, 1), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const GLASS_COL = new THREE.Color().setRGB(...DEBRIS_MATERIALS.glass.col);
const WOOD_COL = new THREE.Color().setRGB(...DEBRIS_MATERIALS.wood.col);

const SURFACE_DEBRIS = {
  metal: 'metal', steel: 'metal', 'sheet metal': 'metal', 'steel plate': 'metal',
  concrete: 'concrete', stone: 'concrete', brick: 'concrete', asphalt: 'concrete', plaster: 'concrete', plasterboard: 'concrete', drywall: 'concrete',
  ceramic: 'ceramic', porcelain: 'ceramic', clay: 'ceramic', terracotta: 'ceramic',
  plastic: 'plastic', polymer: 'plastic', pvc: 'plastic',
  rubber: 'rubber', glass: 'glass', wood: 'wood', timber: 'wood',
};

// Choose the physical/visual debris preset for a breaking prop from its look config or collider surface.
export function resolveDebrisMaterial(look, surface = null) {
  if (look && typeof look.material === 'string' && DEBRIS_MATERIALS[look.material]) return look.material;
  if (look && look.shards) return 'glass';
  if (look && look.ceramic) return 'ceramic';
  if (typeof surface === 'string') {
    const key = SURFACE_DEBRIS[surface.toLowerCase()];
    if (key && DEBRIS_MATERIALS[key]) return key;
  }
  return 'wood';
}

function makeRubbleMaterial(wood) {
  const mat = new THREE.MeshStandardMaterial({
    map: wood.map || null, normalMap: wood.normalMap || null,
    color: 0xffffff, roughness: 1, metalness: 1,
  });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aRubbleMat;\nvarying vec4 vRubbleMat;\nvarying vec3 vRubbleLocal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRubbleMat = aRubbleMat;\nvRubbleLocal = transformed;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vRubbleMat;\nvarying vec3 vRubbleLocal;')
      .replace('#include <map_fragment>', [
        '#ifdef USE_MAP',
        '  vec4 sampledDiffuseColor = texture2D( map, vMapUv );',
        '  sampledDiffuseColor.rgb = mix( vec3( 1.0 ), sampledDiffuseColor.rgb, vRubbleMat.z );',
        '  diffuseColor *= sampledDiffuseColor;',
        '#endif',
        'float rubbleVar = sin( vRubbleLocal.x * 31.0 ) * cos( vRubbleLocal.z * 29.0 ) * 0.5 + sin( vRubbleLocal.y * 47.0 + vRubbleLocal.x * 19.0 ) * 0.5;',
        'diffuseColor.rgb *= 1.0 + ( 1.0 - vRubbleMat.z ) * rubbleVar * 0.12;',
      ].join('\n'))
      .replace('#include <normal_fragment_maps>', [
        '#include <normal_fragment_maps>',
        'normal = normalize( mix( nonPerturbedNormal, normal, vRubbleMat.z ) );',
      ].join('\n'))
      .replace('#include <roughnessmap_fragment>', [
        '#include <roughnessmap_fragment>',
        'roughnessFactor = clamp( vRubbleMat.x + ( 1.0 - vRubbleMat.z ) * rubbleVar * 0.08, 0.04, 1.0 );',
      ].join('\n'))
      .replace('#include <metalnessmap_fragment>', [
        '#include <metalnessmap_fragment>',
        'metalnessFactor = clamp( vRubbleMat.y, 0.0, 1.0 );',
      ].join('\n'));
  };
  mat.customProgramCacheKey = () => 'dx-rubble-mat-v1';
  return mat;
}

// Deterministic streams for replicated breaks: seeded from the state change every client receives (object
// id, level, round), so two machines that apply the same 'dx' message throw their shards and splinters to
// exactly the same places. Math.random here made one shattered window look different on the two screens.
const RUBBLE_SALT = 0x51ed; // decorrelates the planks left behind from the splinters thrown out
const FALLBACK_SEED = 0x9e3779b9;
export function dxSeed(id, level, epoch) {
  let s = (Math.imul(id | 0, 2654435761) ^ Math.imul(level | 0, 40503) ^ Math.imul(epoch | 0, 2246822519)) >>> 0;
  s = (s ^ (s >>> 15)) >>> 0;
  return s === 0 ? FALLBACK_SEED : s;
}
export function makeRnd(seed) {
  let r = (seed >>> 0) || FALLBACK_SEED;
  return () => { r = (Math.imul(r, 1664525) + 1013904223) >>> 0; return r / 4294967296; };
}

// The debris tier of a graphics preset: multiplies the shard count per pane and the plank count per crate.
// A preset with no entry in DESTRUCT.debrisTier must never fall through to the full (ultra) burst.
function debrisTier(q) { return tierValue(D.debrisTier, q, FX_TABLET.debris.tier, false); }

// the frame shards are laid out in: a pane def (u along, v up, n out), an old thin axis, or null (a cloud)
// (an axis-aligned pane keeps the layout it always had, so a replay throws the same pieces)
const AXIS_FRAMES = { x: { u: [0, 0, 1], v: [0, 1, 0], n: [1, 0, 0] }, z: { u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1] } };
function frameOf(a) {
  if (!a) return null;
  if (typeof a === 'string') return AXIS_FRAMES[a] || null;
  if (a.axis) return AXIS_FRAMES[a.axis] || null;
  return a.u && a.v && a.n ? a : null;
}

function instanced(geo, mat, n, name) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
  m.name = name; m.count = 0; m.frustumCulled = false; m.userData.noAO = true;
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return m;
}

export class DxVisuals {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    this.group.name = 'destruct';
    game.scene.add(this.group);
    this.glass = new GlassFx(game, this.group); // cracks, remnants and falling pieces (src/destruct_glass_fx.js)
    this.rubble = null;
  }
  // kept for the tools and tests that look at the pools
  get cracks() { return this.glass.cracks; }
  get panes() { return this.glass.room; }

  // per map: room for every pane (two faces each) and the rubble of every breakable prop
  onMap(nPanes, nProps, defs = []) {
    if (this.rubble) { this.group.remove(this.rubble); this.rubble.geometry.dispose(); this.rubble.material.dispose(); this.rubble.dispose(); }
    const M = this.game.M || {}, wood = M.wood || {};
    const cap = Math.max(1, nProps * D.rubblePerProp);
    const rgeo = new THREE.BoxGeometry(1, 1, 1);
    const rmatAttr = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    rmatAttr.setUsage(THREE.DynamicDrawUsage);
    rgeo.setAttribute('aRubbleMat', rmatAttr);
    this.rubbleMat = rmatAttr;
    const rmat = makeRubbleMaterial(wood);
    this.rubble = instanced(rgeo, rmat, cap, 'rubble');
    this.rubble.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    this.rubble.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.rubble.castShadow = false; this.rubble.receiveShadow = true;
    this.group.add(this.rubble);
    this.glass.onMap(nPanes, defs);
    this.reset();
  }

  setWarmVisible(on) {
    if (!on) { this.reset(); return; }
    this.glass.warm(true);
    if (this.rubble) {
      this.rubble.visible = true;
      this.rubble.count = Math.max(1, this.rubble.count);
      this.rubble.setMatrixAt(0, ZERO);
      this.rubble.instanceMatrix.needsUpdate = true;
    }
  }

  reset() {
    // nothing broken: nothing drawn (no draw calls until the first hit)
    this.glass.reset();
    if (this.rubble) { this.rubble.count = 0; this.rubble.visible = false; }
  }
  update(dt) { this.glass.update(dt); }

  // glass: see src/destruct_glass_fx.js
  crack(id, pos, n, size, spin, bounds = null) { return this.glass.crack(id, pos, n, size, spin, bounds); }
  clearCracks(id) { this.glass.clearCracks(id); }
  shatterPane(def, faces, id = -1, p = null) { this.glass.shatter(def, faces, id, p); }
  remnant(def, id = -1, p = null) { this.glass.shatter(def, null, id, p); }
  isPane(solid) { return this.glass.isPane(solid); }
  glassHit(solid, pos, n) { return this.glass.hit(solid, pos, n); }
  glassVeiled(pos) { return this.glass.veiled(pos); }
  blastAt(pos, radius) { this.glass.blastAt(pos, radius); }

  _available(fx) {
    // the tablet has its own debris budget; a preset with no entry in the table must never buy the high one
    return Math.max(0, tierCap(D.flyingLimit, this.game.qualityLevel, FX_TABLET.debris.flyingLimit) - fx.debris.length);
  }

  // glass shards bursting from a pane (centre c, the pane def (its frame u / v / n) or a thin axis 'x' | 'z',
  // or null: a small cloud around c),
  // most of them carried along the bullet's direction (dir, may be null). seed: see dxSeed; two clients
  // with the same message and the same budget lay the same pieces in the same places.
  shards(c, axis, w, h, dir, seed = 0, contact = null, opts = null) {
    // a pane falls as its own pieces, and tempered glass as cubes (src/destruct_glass_fx.js)
    if (axis && axis.c && axis.w && axis.u) { this.glass.burst(axis, dir, seed, contact); return; }
    if (opts && opts.tempered) { this.glass.cloud(c, w, h, dir, seed); return; }
    const fx = this.game.fx;
    if (!fx || !fx.addDebris) return;
    const F = frameOf(axis);
    const rnd = makeRnd(seed);
    const tier = debrisTier(this.game.qualityLevel);
    const k = Math.min(this._available(fx), Math.max(1, Math.round(tier * Math.min(D.shardsMax, Math.max(4, w*h*D.shards)))));
    if (!k) return;
    const floor = this._floor(contact || c);
    const spin = makeRnd(seed ^ RUBBLE_SALT);
    const hw = w * 0.5, hh = h * 0.5;
    const clamp = (v, lim) => Math.max(-lim, Math.min(lim, v));
    const clusterN = contact ? Math.max(1, Math.round(k / 3)) : 0;
    const loc = (p, E) => (p.x - c.x) * E[0] + (p.y - c.y) * E[1] + (p.z - c.z) * E[2];
    const hu = contact ? clamp(F ? loc(contact, F.u) : contact.x - c.x, hw) : 0;
    const hv = contact ? clamp(F ? loc(contact, F.v) : contact.y - c.y, hh) : 0;
    const hz = contact && !F ? clamp(contact.z - c.z, hw) : 0;
    for (let i = 0; i < k; i++) {
      let u, v, uz = 0;
      if (i < clusterN) {
        const ang = rnd() * Math.PI * 2, rad = (0.12 + rnd() * 0.18) * Math.sqrt(rnd());
        u = clamp(hu + Math.cos(ang) * rad, hw);
        v = clamp(hv + Math.sin(ang) * rad, hh);
        if (!F) uz = clamp(hz + (rnd() - 0.5) * 0.24, hw);
      } else {
        u = (rnd() - 0.5) * w; v = (rnd() - 0.5) * h;
        if (!F) uz = (rnd() - 0.5) * w;
      }
      if (F) _p.set(c.x + F.u[0] * u + F.v[0] * v, c.y + F.u[1] * u + F.v[1] * v, c.z + F.u[2] * u + F.v[2] * v);
      else _p.set(c.x + u, c.y + v, c.z + uz);
      const along = rnd() < 0.7 ? 1 : -0.4, sp = 1 + rnd() * 3;
      const ox = dir ? dir.x : F ? F.n[0] : 0, oy = dir ? dir.y : F ? F.n[1] : 0, oz = dir ? dir.z : F ? F.n[2] : 0;
      _v.set(ox * along * sp + (rnd() - 0.5) * 1.5, oy * along * sp + rnd() * 1.5, oz * along * sp + (rnd() - 0.5) * 1.5);
      const s = 0.04 + rnd() * 0.11;
      _c.copy(GLASS_COL).multiplyScalar(0.85 + rnd() * 0.35);
      fx.addDebris(_p, _v, _sz.set(s, 0.006, s * (0.5 + rnd())), _c, D.glassLife[0] + rnd() * D.glassLife[1], floor, spin, true, 'glass');
    }
  }

  // flying debris and resting ground rubble matched to the broken prop's material preset
  breakProp(box, seed, dir, silent = false, look = null, surface = null) {
    const fx = this.game.fx, cx = (box.minX + box.maxX) / 2, cz = (box.minZ + box.maxZ) / 2, w = box.maxX - box.minX, d = box.maxZ - box.minZ;
    const hgt = box.maxY - box.minY, floor = box.minY;
    const mat = resolveDebrisMaterial(look, surface);
    const preset = DEBRIS_MATERIALS[mat] || DEBRIS_MATERIALS.wood;
    const baseCol = (look && look.col) || preset.col;
    if (!silent && fx && fx.addDebris) {
      const rnd = makeRnd(seed), spin = makeRnd(seed ^ RUBBLE_SALT);
      const n = Math.min(this._available(fx), Math.ceil(D.planks * debrisTier(this.game.qualityLevel)));
      const lifeCfg = preset.life || D.woodLife;
      for (let i = 0; i < n; i++) {
        _p.set(cx + (rnd() - 0.5) * w, floor + rnd() * hgt, cz + (rnd() - 0.5) * d);
        _v.set((rnd() - 0.5) * 4 + (dir ? dir.x * 2 : 0), 1.5 + rnd() * 3, (rnd() - 0.5) * 4 + (dir ? dir.z * 2 : 0));
        if (baseCol) _c.setRGB(baseCol[0], baseCol[1], baseCol[2]); else _c.copy(WOOD_COL);
        _c.multiplyScalar(0.82 + rnd() * 0.38);
        if (preset.shape === 'shard') _sz.set(0.05 + rnd() * 0.09, 0.012 + rnd() * 0.014, 0.04 + rnd() * 0.08);
        else if (preset.shape === 'panel') _sz.set(0.11 + rnd() * 0.18, 0.012 + rnd() * 0.01, 0.08 + rnd() * 0.14);
        else if (preset.shape === 'chunk') _sz.set(0.06 + rnd() * 0.10, 0.045 + rnd() * 0.065, 0.055 + rnd() * 0.09);
        else if (preset.shape === 'shell') _sz.set(0.09 + rnd() * 0.14, 0.014 + rnd() * 0.012, 0.07 + rnd() * 0.12);
        else if (look && look.bits) _sz.set(0.05 + rnd() * 0.1, 0.03 + rnd() * 0.06, 0.05 + rnd() * 0.1);
        else if (i % 3 === 0) _sz.set(0.5 + rnd() * 0.4, 0.02 + rnd() * 0.02, 0.06 + rnd() * 0.06);
        else _sz.set(0.06 + rnd() * 0.12, 0.02 + rnd() * 0.02, 0.06 + rnd() * 0.06);
        fx.addDebris(_p, _v, _sz, _c, lifeCfg[0] + rnd() * lifeCfg[1], floor, spin, !!preset.chip, mat);
      }
    }
    if (!this.rubble || mat === 'glass' || (look && look.rubble === false)) return;
    // its own stream, so the remains do not depend on how many splinters this client's pool could afford
    const rnd = makeRnd(dxSeed(seed, 1, RUBBLE_SALT));
    const count = Math.min(D.rubblePerProp, preset.rubbleCount ?? D.rubblePerProp);
    const span = Math.max(0.25, Math.min(w, d));
    const rCol = (look && look.col) || preset.rubbleCol || baseCol;
    const lenR = preset.rubbleLen || DEBRIS_MATERIALS.wood.rubbleLen;
    const thR = preset.rubbleTh || DEBRIS_MATERIALS.wood.rubbleTh;
    const wdR = preset.rubbleWd || DEBRIS_MATERIALS.wood.rubbleWd;
    const tilt = preset.tilt ?? 0.25;
    const isPlank = preset.shape === 'plank';
    const matAttr = this.rubbleMat;
    let wrote = false;
    for (let i = 0; i < count && this.rubble.count < this.rubble.instanceMatrix.count; i++) {
      const len = isPlank ? span * (lenR[0] + rnd() * lenR[1]) : Math.min(span * 0.9, lenR[0] + rnd() * lenR[1]);
      const th = thR[0] + rnd() * thR[1];
      const wd = isPlank ? wdR[0] + rnd() * wdR[1] : Math.min(span * 0.85, wdR[0] + rnd() * wdR[1]);
      _p.set(cx + (rnd() - 0.5) * w * 1.1, floor + th / 2 + i * (isPlank ? 0.012 : 0.008), cz + (rnd() - 0.5) * d * 1.1);
      _q.setFromAxisAngle(_n.set(0, 1, 0), rnd() * Math.PI * 2);
      _q.multiply(_spin.setFromAxisAngle(_n.set(1, 0, 0), (rnd() - 0.5) * tilt));
      const idx = this.rubble.count++;
      this.rubble.visible = true;
      this.rubble.setMatrixAt(idx, _m.compose(_p, _q, _s.set(len, th, wd)));
      if (this.rubble.setColorAt) {
        const shade = 0.86 + rnd() * 0.28;
        _c.setRGB(rCol[0] * shade, rCol[1] * shade, rCol[2] * shade);
        this.rubble.setColorAt(idx, _c);
      }
      if (matAttr) matAttr.setXYZW(idx, preset.roughness, preset.metalness, preset.grain ?? 0, preset.glint ?? 0);
      wrote = true;
    }
    if (!wrote) return;
    this.rubble.instanceMatrix.needsUpdate = true;
    if (this.rubble.instanceColor) this.rubble.instanceColor.needsUpdate = true;
    if (matAttr) matAttr.needsUpdate = true;
  }

  _floor(p) {
    const ph = this.game.physics;
    return ph ? ph.groundY(p.x, p.y, p.z) : 0;
  }
}
