// World upscale of the desktop dynamic resolution (src/post.js setWorldScale; shaders in src/upscale_shader.js;
// tunables in src/config_dynres.js). While the world scale is below 1 the post chain draws the world, its AO,
// the air and (when on) the TAA into the lower-left w x h corner of the scene target itself (
// src/world_rect.js: no target changes size on a level step, so a step allocates nothing), then:
//   (air  scene rect -> mid rect     the air pass's composite reads the resolved frame and writes here instead of
//                                    blending into the multisampled scene target: src/air_volume.js redirect)
//   AA    mid rect -> lowAA rect     edge anti-alias of the small world (from the scene rect when nothing redirected)
//   EASU  lowAA rect -> mid          edge-adaptive upscale to the chain size (tone-mapped colour, the scene alpha)
//   RCAS  mid -> scene               contrast-adaptive sharpen, tone map undone, over the whole scene target
// and the chain goes on from the first-person weapon at full resolution. lowAA and mid are chain-sized and are
// allocated once (reserve), while the game loads or when the setting is switched on, never on a level step.
//
// Nothing is created before the first use: three's constructors draw UUIDs from Math.random, which the lookdev
// harness and the match draw seed (src/render_passes.js note), so a page that never scales keeps its random
// stream and its pixels. The objects are created under a private generator for the same reason.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UP_VERT, EASU_FS, CR_FS, RCAS_FS, AA_FS } from './upscale_shader.js';
import { sharpStops, mapSharpTable } from './dynres_math.js';
import { worldRect } from './world_rect.js';
import { UPSCALE } from './config_dynres.js';

let seed = 0x2f6b3a1d;
const localRandom = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
function quietly(fn) {
  const keep = Math.random;
  Math.random = localRandom;
  try { return fn(); } finally { Math.random = keep; }
}

const material = (name, fragmentShader, uniforms) => new THREE.ShaderMaterial({
  name, vertexShader: UP_VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false,
  blending: THREE.NoBlending,
});

export const sharpFor = (stops) => (stops === 'off' ? 0 : Math.pow(2, -Math.max(0, stops)));

export class WorldUpscale {
  constructor() {
    this.mid = null; this.quad = null; this.mats = null;
    this.w = 0; this.h = 0; this.fw = 0; this.fh = 0; // the world rect, the chain size the targets have
    this.sharp = sharpFor(sharpStops(0.7));
    this.fixedSharp = false; // true after setSharpness (?rcas=): the per-level table is then ignored
    this.nz = UPSCALE.denoise ? 1 : 0;
    this.edge = UPSCALE.edge || [0, 0]; // RCAS edge limiter (luma range lo, hi); hi 0 = off
    this.aa = UPSCALE.aa || null;       // pre-upscale edge AA [contrast floor, relative contrast, edge blend], null = off
    this.lowAA = null;
    this.map = null; // the map key: its own sharpen entries (UPSCALE.byMap)
    this.fig = sharpFor(UPSCALE.figureStops ?? 'off'); // RCAS strength on soldier pixels
    this.kernel = UPSCALE.kernel; // 'easu' | 'cr' (set before the first use)
    this.allocs = 0; // target (re)allocations, for the hitch test and the debug overlay
  }

  setSharpness(stops) { this.sharp = sharpFor(stops); this.fixedSharp = true; }
  setDenoise(on) { this.nz = on ? 1 : 0; }
  setFigureSharpness(stops) { this.fig = sharpFor(stops); }

  ensureMaterials() {
    if (this.mats) return;
    quietly(() => {
      this.mats = {
        easu: material(this.kernel === 'cr' ? 'Upscale.cr' : 'Upscale.easu', this.kernel === 'cr' ? CR_FS : EASU_FS, { tLow: { value: null }, uIn: { value: new THREE.Vector2(1, 1) } }),
        rcas: material('Upscale.rcas', RCAS_FS, { tUp: { value: null }, uSharp: { value: this.sharp }, uNz: { value: this.nz }, uEdge: { value: new THREE.Vector2(0, 0) }, uFig: { value: 0 } }),
        aa: material('Upscale.aa', AA_FS, { tLow: { value: null }, uIn: { value: new THREE.Vector2(1, 1) }, uAA: { value: new THREE.Vector3(0.05, 0.125, 0.25) } }),
      };
      this.quad = new FullScreenQuad(this.mats.easu);
    });
  }

  // The chain-sized scratch targets (edge AA, upscale), allocated only when absent or when the chain size changed
  // (a window resize, a preset change): never by a level step.
  reserve(fw, fh) {
    const FW = Math.max(1, Math.round(fw)), FH = Math.max(1, Math.round(fh));
    if (this.mid && this.lowAA && FW === this.fw && FH === this.fh) return false;
    quietly(() => {
      const mk = (name) => {
        const rt = new THREE.WebGLRenderTarget(FW, FH, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
        rt.texture.name = name;
        rt.texture.generateMipmaps = false;
        return rt;
      };
      if (!this.mid) this.mid = mk('post.world.up'); else this.mid.setSize(FW, FH);
      if (!this.lowAA) this.lowAA = mk('post.world.aa'); else this.lowAA.setSize(FW, FH);
    });
    this.fw = FW; this.fh = FH;
    this.allocs++;
    return true;
  }
  get reserved() { return !!this.mid; }
  // Where a pass that finishes the small world outside the MSAA scene target writes it (the air composite): a
  // target the upscale then reads as its source, never the one EASU writes.
  get finishTarget() { return this.aa ? this.mid : this.lowAA; }

  // The world rect for scale s of the reserved chain size; the sharpen follows the level (UPSCALE.byLevel/byMap).
  setRect(s) {
    const [w, h] = worldRect(this.fw, this.fh, s);
    if (!this.fixedSharp) this.sharp = sharpFor(sharpStops(s, mapSharpTable(this.map)));
    this.w = w; this.h = h;
    return [w, h];
  }

  // scene rect -> lowAA rect (AA) -> mid (EASU) -> scene (RCAS); `scene` is the full-size scene target, its
  // viewport back on the whole target when this runs. The render target bound before the
  // call is bound again after it: EffectComposer.render restores "the target bound before it" at its end, so a
  // target left bound here became the target every later frame ended on (post.scene, a 4x MSAA
  // target, stayed bound for the rest of the page, and every 1-pixel readPixels sync failed with INVALID_OPERATION).
  render(renderer, out, from = out) {
    this.ensureMaterials();
    const { easu, rcas } = this.mats, quad = this.quad, auto = renderer.autoClear, prev = renderer.getRenderTarget();
    renderer.autoClear = false;
    try {
      let src = from.texture;
      if (this.aa && this.lowAA) {
        const { aa } = this.mats;
        aa.uniforms.tLow.value = src; aa.uniforms.uIn.value.set(this.w, this.h); aa.uniforms.uAA.value.fromArray(this.aa);
        this.lowAA.viewport.set(0, 0, this.w, this.h);
        quad.material = aa; renderer.setRenderTarget(this.lowAA); quad.render(renderer);
        src = this.lowAA.texture;
      }
      easu.uniforms.tLow.value = src;
      easu.uniforms.uIn.value.set(this.w, this.h);
      quad.material = easu;
      this.mid.viewport.set(0, 0, this.fw, this.fh); // the whole of mid (it may be the finish target, left at the rect)
      renderer.setRenderTarget(this.mid);
      quad.render(renderer);
      rcas.uniforms.tUp.value = this.mid.texture;
      rcas.uniforms.uSharp.value = this.sharp;
      rcas.uniforms.uNz.value = this.nz;
      rcas.uniforms.uEdge.value.fromArray(this.edge);
      rcas.uniforms.uFig.value = this.fig;
      quad.material = rcas;
      renderer.setRenderTarget(out);
      quad.render(renderer);
    } finally { renderer.autoClear = auto; renderer.setRenderTarget(prev); }
  }

  // Compile the three programs during loading (a first step down mid-fight must not stall on a shader link).
  warm(renderer) {
    this.ensureMaterials();
    const prev = renderer.getRenderTarget();
    const t = quietly(() => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
    const src = quietly(() => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
    try {
      const { easu, rcas, aa } = this.mats;
      easu.uniforms.tLow.value = src.texture; easu.uniforms.uIn.value.set(4, 4);
      rcas.uniforms.tUp.value = src.texture; aa.uniforms.tLow.value = src.texture; aa.uniforms.uIn.value.set(4, 4);
      for (const m of [easu, rcas, aa]) { this.quad.material = m; renderer.setRenderTarget(t); this.quad.render(renderer); }
    } catch { /* compiled on first use instead */ }
    finally {
      renderer.setRenderTarget(prev);
      this.mats.easu.uniforms.tLow.value = null; this.mats.rcas.uniforms.tUp.value = null; this.mats.aa.uniforms.tLow.value = null;
      t.dispose(); src.dispose();
    }
  }

  free() {
    this.mid?.dispose(); this.lowAA?.dispose();
    this.mid = null; this.lowAA = null; this.w = 0; this.h = 0; this.fw = 0; this.fh = 0;
  }

  dispose() {
    this.free();
    if (this.mats) { for (const m of Object.values(this.mats)) m.dispose(); this.quad.dispose(); }
    this.mats = null; this.quad = null;
  }
}
