// Weapon pictures for the loadout picker and the HUD, rendered at runtime from the real weapon models
// (WEAPON_BUILDERS) so they always match the game. Uses the game's own renderer: each model is drawn
// into a small multisampled HDR render target with a key light + hemisphere fill + the scene's
// environment map (the same light layout as the view-model scene, so the compiled shaders are reused),
// then a composite pass tone-maps it like the game, adds a soft light halo for contrast on the dark
// menu, and the pixels become a PNG data URL. One model per frame (after the frame is drawn), so the
// menu never hitches; nothing is kept on the GPU afterwards and no second WebGL context is created.
import * as THREE from 'three';
import { WEAPON_BUILDERS, buildGrenade } from './models.js';
import { WEAPONS } from './config.js';
import { groupSpans, fitFrame } from './thumb_math.js';

export const THUMB_W = 384, THUMB_H = 160, THUMB_ASPECT = THUMB_W / THUMB_H;

// three's readRenderTargetPixelsAsync (r170) binds a WebGL2 PIXEL_PACK_BUFFER for the download and deletes
// it without unbinding it. On some drivers (seen on an iPad) the deleted buffer stays bound to the pack
// target, and the next readPixels into a plain array fails with INVALID_OPERATION - every picture after the
// first comes back blank. Unbind after every read, on success, failure and a lost context alike (a lost
// context has nothing left to restore, and a WebGL1 context has no pack target at all).
export function unbindPixelPack(renderer) {
  const gl = renderer && typeof renderer.getContext === 'function' ? renderer.getContext() : null;
  if (!gl || gl.PIXEL_PACK_BUFFER === undefined) return;
  if (typeof gl.isContextLost === 'function' && gl.isContextLost()) return;
  try { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); } catch (e) { /* the binding is gone with the context */ }
}
const SS = 2;            // supersampling of the HDR pass (on top of MSAA)
const PAD = 0.08;        // empty margin around the long side, share of the span
const MAX_ZOOM = 1.6;    // a model is magnified at most this much relative to the largest of its group
// Model turn per picture: [yaw, tilt] in rad. Yaw turns the muzzle slightly towards the viewer, tilt shows
// a little of the top. The crossbow's limbs and the grenade read better from further round.
const VIEW = { default: [-0.32, 0.2], crossbow: [-0.62, 0.42], frag: [-0.6, 0.5], knife: [-0.15, 0.1], sticky: [-0.5, 0.3] };
const EXPOSURE = 1.55; // brighter than the game: dark guns on a dark menu
const LIFT = 0.30;     // how far the darks are opened in the picture (0 = as lit): black furniture keeps its shape
const HALO = [0.70, 0.84, 0.94, 0.62]; // rgb + strength of the light rim drawn just outside the silhouette

const TONE_FN = {
  [THREE.ACESFilmicToneMapping]: 'ACESFilmicToneMapping', [THREE.AgXToneMapping]: 'AgXToneMapping',
  [THREE.NeutralToneMapping]: 'NeutralToneMapping', [THREE.ReinhardToneMapping]: 'ReinhardToneMapping',
  [THREE.CineonToneMapping]: 'CineonToneMapping',
};

import { SERVICE_IDS, REAL_BUILTIN, realAsset, realBase } from './config_service.js';
import { serviceSource } from './weapon_service_source.js';

const serviceIcons = Object.fromEntries([...SERVICE_IDS, ...Object.keys(REAL_BUILTIN)].map(id => [id, async M => {
  const session = globalThis.__game?.__packSession;
  if (session) await session.whenSettled('weapons');
  const asset = await serviceSource()?.(realAsset(id), 'lod');
  if (!asset) return WEAPON_BUILDERS[realBase(id)](M);
  const mesh = asset.world.clone();
  mesh.geometry = mesh.geometry.clone(); // the thumbnail studio disposes its copy
  return { group: mesh };
}]));
const builders = () => ({ ...WEAPON_BUILDERS, ...serviceIcons, frag: (M) => ({ group: buildGrenade(M) }) });
// The limpet is a hand-held charge, not a gun: it gets its own scale instead of the Special group's.
const SOLO = new Set(['sticky']);
const groupOf = (id) => (SOLO.has(id) ? id : (WEAPONS[id] && WEAPONS[id].cat) || id);

function compositeMaterial(src, toneMapping) {
  const fn = TONE_FN[toneMapping] || 'LinearToneMapping';
  return new THREE.ShaderMaterial({
    uniforms: { tSrc: { value: src }, texel: { value: new THREE.Vector2(1 / THUMB_W, 1 / THUMB_H) }, toneMappingExposure: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: [
      '#include <tonemapping_pars_fragment>',
      'uniform sampler2D tSrc; uniform vec2 texel; varying vec2 vUv;',
      'vec3 toSRGB(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }',
      'void main() {',
      '  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);', // rows come back top-down from readPixels
      '  vec4 c = texture2D(tSrc, uv);',
      '  float a = clamp(c.a, 0.0, 1.0);',
      '  vec3 col = toSRGB(' + fn + '(a > 0.001 ? c.rgb / a : vec3(0.0)));',
      '  col = mix(col, sqrt(col), ' + LIFT.toFixed(2) + ');',
      '  float ring = 0.0;',
      '  for (int i = 0; i < 12; i++) { float t = float(i) * 0.5236;',
      '    ring = max(ring, texture2D(tSrc, uv + vec2(cos(t), sin(t)) * texel * 2.2).a);',
      '    ring = max(ring, 0.5 * texture2D(tSrc, uv + vec2(cos(t + 0.26), sin(t + 0.26)) * texel * 4.5).a); }',
      '  float halo = ring * (1.0 - a) * ' + HALO[3].toFixed(3) + ';',
      '  float oa = a + halo;',
      '  vec3 rgb = (col * a + vec3(' + HALO.slice(0, 3).map((v) => v.toFixed(3)).join(',') + ') * halo) / max(oa, 1e-4);',
      '  gl_FragColor = vec4(rgb, oa);',
      '}',
    ].join('\n'),
    depthTest: false, depthWrite: false,
  });
}

// The studio: key light from the upper front-left, cool hemisphere fill, the scene's environment for
// reflections. One directional + one hemisphere light, like the view-model scene (shader reuse).
function makeStudio(env) {
  const scene = new THREE.Scene();
  const key = new THREE.DirectionalLight(0xfff4e6, 3.8);
  key.position.set(1, 1.3, 0.8);
  scene.add(key);
  scene.add(new THREE.HemisphereLight(0xdde7ff, 0x5a544c, 2.3));
  scene.environment = env || null;
  scene.environmentIntensity = 1.2;
  return scene;
}

export class WeaponThumbs {
  // game: { renderer, MM (model materials), scene (for its environment) }
  constructor(game) {
    this.game = game;
    this.urls = new Map();     // id -> data URL, or null when that picture failed
    this.listeners = new Set();
    this.state = 'idle';       // idle | running | done | failed
    this.timing = { start: 0, end: 0, worst: 0, steps: [] }; // steps: [label, ms] per frame slice
    this._gen = 0;
  }

  get(id) { return this.urls.get(id) || null; }
  onThumb(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  _emit(id) { for (const fn of this.listeners) { try { fn(id, this.get(id)); } catch (e) { /* a listener must not stop the rest */ } } }

  // Build and draw every picture, one step per frame (a step may wait for the GPU without blocking).
  // ids: weapon ids (WEAPON_BUILDERS keys or 'frag').
  start(ids) {
    if (this.state !== 'idle') return;
    this.state = 'running';
    const gen = ++this._gen;
    this.timing.start = performance.now();
    const all = builders();
    const queue = ids.filter((id) => all[id]);
    for (const id of ids) if (!all[id]) this._fail(id);
    const models = [];
    const steps = [...queue.map((id) => ['build ' + id, () => this._build(all[id], id, models)]),
      ['frame', () => { this.spans = groupSpans(models, THUMB_ASPECT, MAX_ZOOM); }],
      ['warm', () => this._warm(models)],
      ...queue.map((id) => ['draw ' + id, () => this._renderOne(models, id)])];
    const frame = (fn) => requestAnimationFrame(() => setTimeout(fn, 0)); // right after the next game frame
    const next = () => {
      if (this.game?._inMatch?.() || this.game?.deploying) { setTimeout(next, 200); return; }
      if (gen !== this._gen) { for (const m of models) this._dispose(m); return; }
      if (!steps.length) { this._finish(models); return; }
      const [label, step] = steps.shift();
      const t0 = performance.now();
      let ms = 0;
      Promise.resolve().then(() => {
        if (gen !== this._gen) return;
        const p = step();
        ms = performance.now() - t0; // main-thread time of this slice (GPU waits are not counted)
        return p;
      }).then(() => {
        if (gen !== this._gen) { for (const m of models) this._dispose(m); return; }
        this.timing.worst = Math.max(this.timing.worst, ms);
        this.timing.steps.push([label, Math.round(ms * 10) / 10]);
        frame(next);
      }, () => {
        if (gen !== this._gen) { for (const m of models) this._dispose(m); return; }
        this._abort(models, queue);
      });
    };
    try { this._setup(); } catch (e) { this._abort(models, queue); return; }
    frame(next);
  }

  // Compile every shader the pictures need without stalling (KHR_parallel_shader_compile when present).
  _warm(models) {
    const r = this.game.renderer;
    if (r.initRenderTarget) { r.initRenderTarget(this.hdr); r.initRenderTarget(this.out); } // allocate now, not on the first draw
    for (const m of models) this.studio.add(m.node);
    const done = () => { for (const m of models) this.studio.remove(m.node); };
    // programs depend on the target (tone mapping / output colour space): compile for the ones used
    const prevRT = r.getRenderTarget();
    let jobs;
    try {
      r.setRenderTarget(this.hdr);
      const a = r.compileAsync(this.studio, this.cam);
      r.setRenderTarget(this.out);
      jobs = [a, r.compileAsync(this.quadScene, this.quadCam)];
    } finally { r.setRenderTarget(prevRT); }
    return Promise.all(jobs).then(done, done);
  }

  _setup() {
    const r = this.game.renderer;
    const webgl2 = !!r.capabilities.isWebGL2;
    this.hdr = new THREE.WebGLRenderTarget(THUMB_W * SS, THUMB_H * SS, { type: THREE.HalfFloatType, samples: webgl2 ? 4 : 0 });
    this.out = new THREE.WebGLRenderTarget(THUMB_W, THUMB_H, { type: THREE.UnsignedByteType });
    this.mat = compositeMaterial(this.hdr.texture, r.toneMapping);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quad.frustumCulled = false;
    this.quadScene = new THREE.Scene();
    this.quadScene.add(this.quad);
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.studio = makeStudio(this.game.scene && this.game.scene.environment);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 10);
    this.cam.rotation.set(0, Math.PI / 2, 0); // looks along -X: screen right is -Z, where every muzzle points
    this.pixels = new Uint8Array(THUMB_W * THUMB_H * 4);
    this.canvas = document.createElement('canvas');
    this.canvas.width = THUMB_W; this.canvas.height = THUMB_H;
    this.ctx = this.canvas.getContext('2d');
  }

  // Build one model, turn it for the picture and measure its screen extent (camera looks along -X).
  async _build(builder, id, models) {
    try {
      const w = await builder(this.game.MM);
      const root = w.group || w;
      root.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; } });
      const [yaw, tilt] = VIEW[id] || VIEW.default;
      const turn = new THREE.Group(), tiltG = new THREE.Group();
      turn.rotation.y = yaw; tiltG.rotation.z = -tilt;
      turn.add(root); tiltG.add(turn);
      tiltG.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(tiltG, true);
      if (box.isEmpty()) throw new Error('empty model');
      const ext = { minX: -box.max.z, maxX: -box.min.z, minY: box.min.y, maxY: box.max.y };
      models.push({ id, group: groupOf(id), ext, depth: [box.min.x, box.max.x], node: tiltG });
    } catch (e) { this._fail(id); }
  }

  async _renderOne(models, id) {
    const m = models.find((x) => x.id === id);
    if (!m) return;
    try {
      const f = fitFrame(m.ext, THUMB_ASPECT, PAD, this.spans.get(id));
      const c = this.cam;
      c.left = -f.halfW; c.right = f.halfW; c.top = f.halfH; c.bottom = -f.halfH;
      c.position.set(m.depth[1] + 1, f.cy, -f.cx);
      c.near = 0.01; c.far = m.depth[1] - m.depth[0] + 2;
      c.updateProjectionMatrix(); c.updateMatrixWorld(true);
      this.studio.add(m.node);
      try { this._draw(); } finally { this.studio.remove(m.node); }
      this._dispose(m);
      try {
        await this.game.renderer.readRenderTargetPixelsAsync(this.out, 0, 0, THUMB_W, THUMB_H, this.pixels);
      } finally { unbindPixelPack(this.game.renderer); }
      this.urls.set(id, await this._encode());
    } catch (e) { this.urls.set(id, null); }
    this._dispose(m);
    this._emit(id);
  }

  // Draw the studio into the HDR target and composite it into the 8-bit one. Restores the renderer
  // state the game relies on.
  _draw() {
    const r = this.game.renderer;
    const prevRT = r.getRenderTarget(), prevAuto = r.autoClear, prevAlpha = r.getClearAlpha();
    const prevCol = r.getClearColor(new THREE.Color());
    try {
      r.autoClear = true;
      r.setClearColor(0x000000, 0);
      r.setRenderTarget(this.hdr);
      r.render(this.studio, this.cam);
      this.mat.uniforms.toneMappingExposure.value = r.toneMappingExposure * EXPOSURE;
      r.setRenderTarget(this.out);
      r.render(this.quadScene, this.quadCam);
    } finally {
      r.setRenderTarget(prevRT);
      r.setClearColor(prevCol, prevAlpha);
      r.autoClear = prevAuto;
    }
  }

  // Pixels -> PNG object URL (toBlob encodes off the main thread where the browser can).
  _encode() {
    let lit = 0;
    for (let i = 3; i < this.pixels.length; i += 16) if (this.pixels[i] > 200) lit++;
    if (lit < 20) throw new Error('blank picture'); // nothing drawn: fall back to the text tile
    const img = this.ctx.createImageData(THUMB_W, THUMB_H);
    img.data.set(this.pixels);
    this.ctx.putImageData(img, 0, 0);
    if (!this.canvas.toBlob || typeof URL.createObjectURL !== 'function') return this.canvas.toDataURL('image/png');
    return new Promise((resolve, reject) => this.canvas.toBlob((b) => (b ? resolve(URL.createObjectURL(b)) : reject(new Error('encode'))), 'image/png'));
  }

  restore() {
    if (this.state === 'done') return;
    this._gen++;
    unbindPixelPack(this.game.renderer);
    for (const k of ['hdr', 'out', 'mat']) if (this[k]) this[k].dispose();
    if (this.quad) this.quad.geometry.dispose();
    this.hdr = this.out = this.mat = this.quad = this.quadScene = this.studio = null;
    this.canvas = this.ctx = this.pixels = null;
    for (const [id, url] of this.urls) if (!url) this.urls.delete(id);
    this.state = 'idle';
  }

  // Geometry belongs to this copy of the model only; materials are shared with the game, keep them.
  _dispose(m) {
    if (!m.node) return;
    m.node.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    m.node = null;
  }

  _fail(id) { this.urls.set(id, null); this._emit(id); }

  _abort(models, ids) {
    for (const id of ids) if (!this.urls.has(id)) this._fail(id);
    this._finish(models, 'failed');
  }

  _finish(models, state = 'done') {
    unbindPixelPack(this.game.renderer); // an aborted or lost read can leave the pack target bound
    for (const m of models) this._dispose(m);
    for (const k of ['hdr', 'out', 'mat']) if (this[k]) this[k].dispose();
    if (this.quad) this.quad.geometry.dispose();
    this.hdr = this.out = this.mat = this.quad = this.quadScene = this.studio = null;
    this.canvas = this.ctx = this.pixels = null;
    this.timing.end = performance.now();
    this.state = state;
  }
}
