// Post-processing chain on a HalfFloat HDR target (MSAA where the preset asks for it):
// world -> screen-space AO (reduced resolution, multiplied in) -> first-person weapon -> HDR bloom pyramid
// -> camera response and display-linear grade -> sRGB -> FXAA (presets without MSAA) -> lens and grain.
// Presets live in src/config_render.js (QUALITY); passes in src/render_passes.js. The ultra preset replaces the
// chain with its own frame (src/render_ultra.js); its render targets exist only while it is selected.
//
// Two pixel ratios, because a retina tablet needs both:
//   canvas  the backing store the browser composites (native resolution up to the preset's canvasPx)
//   chain   what the scene and the post passes actually shade (the preset's chainPx, times the dynamic
//           render scale). The final pass upsamples the chain into the canvas and sharpens it.
// Desktop dynamic resolution (setWorldScale, src/upscale_pass.js): below scale 1 only the world, its AO, the air
// and the TAA are drawn smaller, into the lower-left corner of their own full-size targets (src/world_rect.js: a
// level step moves viewports and uniforms, it allocates and compiles nothing), and upscaled into the chain; the
// weapon and every later pass keep the chain size.
import { pierEffects } from './config_pier.js';
import { centralEffects } from './hk_tiers.js';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { QUALITY, RENDER, FIGURE_AA, shadowFitSize, shadowCadence } from './config_render.js';
import { pixelRatioForBudget } from './render_scale.js';
import { ViewmodelPass, ScaledGTAOPass, ScaledBloomPass, FinalShader, gtaoTargets, bloomTargets, releaseTargets,
  CameraBloomPass, CameraShader, setCamera } from './render_passes.js';
import { createUltra } from './render_ultra.js';
import { installShadowCull } from './render_shadow.js';
import { normalCells } from './render_normal_cells.js';
import { figureMode, figurePixelScale, figurePost, setFigureTaa } from './soldier_aa.js';
import { taaMaterials } from './taa_materials.js';
import { worldMipBias } from './world_mip.js';
import { applyVmShadow } from './viewmodel_hd.js';
import { compileAsyncCapped, prewarmChunks } from './load_warm.js';
import { gpuExposure } from './exposure_gpu.js';
import { createMeter } from './exposure_meter.js';
import { lensFrame } from './lens_glare.js';
import { mapLook, lensTier } from './map_look.js';
import { AirVolumePass, withSceneDepth } from './air_volume.js';
import { ReflectCapturePass } from './reflect_capture.js';
import { GI_FLAGS, refreshHooked } from './gi_shader.js';
import { TemporalAAPass } from './taa_pass.js';
import { WorldUpscale } from './upscale_pass.js';
import { installRectResolve } from './rect_resolve.js';
import { parseScaleParam } from './dynres_math.js';
import { DYNRES } from './config_dynres.js';
import { wireU, wirePxFor } from './thin_wire.js';
import { TAA, TAA_TIERS, WIRE, LENS_LOOK, EXPOSURE, displayGain } from './config_camera.js';
import { mapContrast } from './tone_curve.js';
import { photoAo, photoTrim } from './config_photo.js';

export { QUALITY };

const TONE = { aces: THREE.ACESFilmicToneMapping, agx: THREE.AgXToneMapping, neutral: THREE.NeutralToneMapping };

export function createPost(renderer, scene, camera, vmScene, vmCamera, lighting) {
  const P = RENDER.post;
  let samples = 4;
  let pr = 1;        // chain pixel ratio (CSS px -> shaded px)
  let canvasPr = 1;  // canvas pixel ratio (CSS px -> backing-store px)
  let scale = 1;     // dynamic render scale, RENDER.scale.min .. 1
  let worldScale = 1; // desktop: the world's share of the chain (src/config_dynres.js DYNRES.levels)
  let worldSized = false; // the world passes run in the world's rect
  let worldWanted = () => false; // main.js: whether the dynamic world may run (setting on, desktop preset)
  const URLP = parseScaleParam(globalThis.location?.search); // ?scale= / ?up=plain / ?rcas= (tests, measurement)
  const up = new WorldUpscale();
  if (URLP.rcas !== null) up.setSharpness(URLP.rcas);
  if (URLP.denoise !== null) up.setDenoise(URLP.denoise);
  if (URLP.kernel) up.kernel = URLP.kernel;
  if (URLP.edge) up.edge = URLP.edge;
  if (URLP.aa) up.aa = URLP.aa;
  if (URLP.fig !== null) up.setFigureSharpness(URLP.fig);
  let mipOn = 0, mipScan = 0; // the world mip bias in force (src/world_mip.js), frames since the last scan
  let W = 2, H = 2;
  let profile = null;
  let quality = 'high';
  let shadowEvery = 1, frame = 0;
  let sunPasses = 0; // world sun shadow map redraws so far
  let propRoot = () => null; // the map's world group: the only place the small-prop cull looks
  renderer.toneMapping = TONE[P.toneMapping] ?? THREE.NeutralToneMapping;
  // Two chain targets. The scene target holds the HDR frame: world, AO and weapon draw into it, so it
  // carries the depth buffer and the MSAA samples. The display target only ever receives full-screen passes
  // from the camera pass onward, so it has no depth buffer and no
  // samples, and on the touch presets it is 8-bit (RENDER.post.displayU8): its values are display-referred
  // sRGB already. composer.readBuffer is kept on the scene target outside composer.render (pinScene).
  let displayU8 = false;
  // Later passes sample colour. GTAO has its own depth, and the weapon clears depth before drawing.
  const mkScene = () => withSceneDepth(new THREE.WebGLRenderTarget(W * pr, H * pr, { type: THREE.HalfFloatType, samples, resolveDepthBuffer: false })); // + depth texture (air pass)
  const mkDisplay = () => new THREE.WebGLRenderTarget(W * pr, H * pr, { type: displayU8 ? THREE.UnsignedByteType : THREE.HalfFloatType, depthBuffer: false });
  const composer = new EffectComposer(renderer, mkScene());
  const setDisplay = () => {
    composer.renderTarget2.dispose();
    composer.renderTarget2 = mkDisplay();
    composer.renderTarget2.texture.name = 'post.display';
    composer.renderTarget1.texture.name = 'post.scene';
    composer.readBuffer = composer.renderTarget1;
    composer.writeBuffer = composer.renderTarget2;
  };
  setDisplay();
  const pinScene = () => { if (composer.readBuffer !== composer.renderTarget1) composer.swapBuffers(); };
  composer.setPixelRatio(pr);

  const worldPass = new RenderPass(scene, camera);
  const gtao = new ScaledGTAOPass(scene, camera, W * pr, H * pr, 0.5);
  const AO = photoAo(); // strength and reach of the screen-space occlusion (src/config_photo.js)
  gtao.updateGtaoMaterial({ radius: AO.radius, distanceExponent: 1.4, thickness: 1.2, scale: 1.25, samples: 12, distanceFallOff: 1.0, screenSpaceRadius: false });
  gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, radiusExponent: 1.2, rings: 2, samples: 12 });
  gtao.blendIntensity = AO.strength;
  gtao.depthNormals = !!RENDER.post.aoDepthNormals;
  const air = new AirVolumePass(scene, camera, lighting); // air and haze in every direction (src/air_volume.js)
  const taa = new TemporalAAPass(camera); // temporal AA of the world (src/taa_pass.js): high, before the weapon
  const reflect = new ReflectCapturePass(camera); // last frame's world for screen-space reflections (src/reflect_capture.js)
  { // the materials trace only inside the chain's own world draw (never a mirror's, a probe's or the weapon's)
    const draw = worldPass.render.bind(worldPass);
    worldPass.render = (...a) => { reflect.begin(); try { draw(...a); } finally { reflect.end(); } };
  }
  // the tier's reflections: its capture pass, the scene depth it reads and the materials' programs
  const applyReflect = (name) => {
    const on = !!reflect.configure((QUALITY[name] || QUALITY.high).ultra ? null : name), want = on ? name : null;
    air.needDepth = on || (gtao.enabled && gtao.depthNormals); // the AO reads the scene depth too
    if (GI_FLAGS.reflect !== want) { GI_FLAGS.reflect = want; refreshHooked(scene, vmScene); }
  };
  let taaSetting = true; // the `taa` setting's default (src/main.js DEFAULTS): High runs TAA unless ?taa=off asks for MSAA
  let taaScan = 0; // frames since the last walk of the scene's materials under TAA
  const vmPass = new ViewmodelPass(vmScene, vmCamera);
  vmPass.whole = new URLSearchParams(globalThis.location?.search).get('vmrect') === '0'; // A/B: the weapon over the whole target
  const B = P.bloom;
  // ?cam=0 constructs the old chain for an A/B measurement, with its original per-tier budgets.
  const cameraOn = new URLSearchParams(globalThis.location?.search).get('cam') !== '0';
  const bloom = cameraOn ? new CameraBloomPass() : new ScaledBloomPass(new THREE.Vector2(W, H), B.strength, B.radius, B.threshold);
  let lastTime = 0, lensLevel = 0;
  const output = cameraOn ? new ShaderPass(CameraShader) : new OutputPass();
  const fxaa = new ShaderPass(FXAAShader);
  const final = new ShaderPass(FinalShader);
  const meter = createMeter(renderer, bloom, gpuExposure(renderer, bloom, output, final));
  const maskFigure = figurePost(output, fxaa);
  const fu = final.material.uniforms;
  if (lighting.grade) fu.grade.value = lighting.grade; // per-map white balance (shared with sky.js / weather)
  fu.dither.value = P.dither;
  const ultra = createUltra(renderer, scene, camera, vmScene, vmCamera, lighting, final);
  const shadowCull = installShadowCull(scene);
  // three builds a new WebGLShadowMap when the WebGL context is restored, so the wrapper is put back then
  function installPostShadowHook() {
    const hooked = renderer.shadowMap;
    if (!hooked || hooked.postShadowHook) return;
    const drawShadows = hooked.render.bind(hooked);
    hooked.render = function (lights, sc, cam) {
      const sm = renderer.shadowMap;
      if (sc !== scene || !lights.length || !sm.enabled || (!sm.autoUpdate && !sm.needsUpdate)) return drawShadows(lights, sc, cam);
      sunPasses++;
      shadowCull.prepare();
      const proxies = propRoot()?.userData.passProxies;
      if (proxies) for (const mesh of proxies) mesh.visible = true;
      try { drawShadows(lights, sc, cam); }
      finally {
        if (proxies) for (const mesh of proxies) mesh.visible = false;
        shadowCull.finish();
      }
    };
    hooked.postShadowHook = true;
  }
  installPostShadowHook();
  renderer.domElement?.addEventListener?.('webglcontextrestored', installPostShadowHook);
  composer.addPass(worldPass);
  composer.addPass(gtao);
  composer.addPass(air);
  composer.addPass(taa);
  composer.addPass(reflect);
  composer.addPass(vmPass);
  composer.addPass(bloom);
  composer.addPass(output);
  composer.addPass(fxaa);
  composer.addPass(final);

  // Touch profiles shade a capped number of pixels and keep the canvas at native resolution; a desktop
  // keeps the historical behaviour (canvas at CSS pixels, chain at the device ratio).
  const touchProfile = () => !!profile && profile.cls !== 'desktop';
  // the world drawn below the chain size and upscaled: a desktop preset of DYNRES.tiers, not ultra
  const worldOn = () => worldScale < 1 - 1e-6 && !touchProfile() && DYNRES.tiers.includes(quality) && !(QUALITY[quality] || QUALITY.high).ultra;
  const applyRatios = () => {
    const q = QUALITY[quality] || QUALITY.high, dpr = window.devicePixelRatio || 1;
    figurePixelScale.value = touchProfile() ? 1 / scale : worldOn() ? 1 / worldScale : 1;
    if (touchProfile()) {
      canvasPr = pixelRatioForBudget(W, H, dpr, q.canvasPx, q.pr);
      pr = Math.min(canvasPr, pixelRatioForBudget(W, H, dpr, q.chainPx, q.pr)) * scale;
    } else {
      canvasPr = 1;
      pr = pixelRatioForBudget(W, H, dpr, q.chainPx, q.pr) * scale;
    }
    renderer.setPixelRatio(canvasPr);
  };

  // A pass that is off on this preset holds no GPU memory: its targets are released here and three
  // allocates them again on their next use. Under ultra the whole composer chain is idle.
  const releaseIdle = (q) => {
    if (!gtao.enabled || q.ultra) releaseTargets(gtaoTargets(gtao));
    if (!q.bloom || q.ultra) releaseTargets(bloomTargets(bloom));
    if (q.ultra) releaseTargets([composer.renderTarget1, composer.renderTarget2]);
  };

  // Temporal AA for the tier and the setting (config_camera.js TAA_TIERS; ultra runs its own, same switch).
  const taaWanted = (name) => { const q = QUALITY[name] || QUALITY.high, t = TAA_TIERS[name]; return taaSetting && !!t && !t.own && !q.ultra; };
  // MSAA of the scene target: the tier's, or the TAA tier's own while the resolve runs
  const sceneSamples = (name) => (taaWanted(name) ? TAA_TIERS[name].samples ?? (QUALITY[name] || QUALITY.high).samples : (QUALITY[name] || QUALITY.high).samples);
  const applyTaa = () => {
    const q = QUALITY[quality] || QUALITY.high, t = TAA_TIERS[quality];
    const on = taaWanted(quality);
    taa.setOn(on, !!t?.cheap);
    setFigureTaa(on); // soldiers tag their pixels for the resolve
    taaMaterials(scene, on); // cut-outs without alpha-to-coverage, sharper mips (src/taa_materials.js)
    taaScan = 0;
    air.keepDepth = on;
    ultra.taa = true; // ultra's own resolve stays on whatever the setting (src/render_ultra.js)
    fu.sharpen.value = on ? t.sharpen ?? 0 : q.sharpen || 0;
    fxaa.enabled = on ? !!t.fxaa : q.aa === 'fxaa'; // under TAA: only for the weapon, drawn after the resolve
  };

  // the distant-figure mask follows the scene target's MSAA, not the tier's (src/soldier_aa.js)
  const figureFor = (name) => {
    // under TAA soldiers take the MSAA figure path (pad, FXAA mask, sharpen): they keep no history (taa_shader.js)
    const figure = taaWanted(name) ? { on: true, msaa: true, sharpen: FIGURE_AA.msaaSharpen } : figureMode(name, { ...(QUALITY[name] || QUALITY.high), samples: sceneSamples(name) });
    maskFigure(figure.on, figure.msaa);
    fu.figureSharpen.value = taaWanted(name) ? TAA_TIERS[name].figureSharpen ?? 0 : figure.sharpen;
  };

  // the presets and profile the world scale can run on (desktop, DYNRES.tiers, not ultra)
  const worldCapable = () => !touchProfile() && DYNRES.tiers.includes(quality) && !(QUALITY[quality] || QUALITY.high).ultra;
  // The upscale's chain-sized targets, created and put on the GPU now (loading, a settings change, a resize), so
  // that the first step in play finds them ready. Released when the dynamic world cannot run.
  const reserveWorld = () => {
    if (!(worldWanted() || worldScale < 1 - 1e-6) || !worldCapable()) { if (!worldSized) up.free(); return false; }
    if (up.reserve(W * pr, H * pr)) for (const t of [up.mid, up.lowAA]) if (t) renderer.initRenderTarget?.(t);
    return true;
  };
  // Point the world passes at the world's rect while worldOn, at their whole targets otherwise. The targets keep
  // the chain size (composer.setSize gives it to them): nothing is allocated here unless the upscale's own targets
  // were never reserved (a forced ?scale= or a step before any warm-up).
  const applyWorld = () => {
    const on = worldOn();
    figurePixelScale.value = touchProfile() ? 1 / scale : on ? 1 / worldScale : 1;
    if (on) {
      reserveWorld();
      const rect = up.setRect(worldScale);
      gtao.setWorldRect(rect); air.setWorldRect(rect); taa.setWorldRect(rect);
    } else if (worldSized) {
      gtao.setWorldRect(null); air.setWorldRect(null); taa.setWorldRect(null);
    }
    worldSized = on;
  };
  const worldPasses = [worldPass, gtao, air, taa];
  // world, AO, air and TAA into the scene target's corner (its viewport), then the upscale over the whole scene
  // target. The target bound before is bound again after: composer.render (next) restores whatever is bound when
  // it starts at its own end, so a target left bound here would stay bound after every later frame.
  // Under MSAA the air composite does not blend into the scene target (a second pass over the whole multisampled
  // target): it writes the finished small world into the upscale's source (src/air_volume.js redirect), and the
  // scene target's resolves cover only the rect (src/rect_resolve.js).
  const rectResolve = installRectResolve(renderer.getContext?.());
  vmPass.resolve = rectResolve; // the weapon pass resolves only its own rectangle
  const renderWorld = () => {
    const target = composer.readBuffer, prev = renderer.getRenderTarget();
    const finish = target.samples > 0 && air.active ? up.finishTarget : null;
    try {
      target.viewport.set(0, 0, up.w, up.h);
      if (finish) { finish.viewport.set(0, 0, up.w, up.h); air.redirect = finish; }
      if (rectResolve) { rectResolve.rect = [up.w, up.h]; rectResolve.full = [target.width, target.height]; }
      try { for (const p of worldPasses) if (p.enabled) p.render(renderer, null, target, 0, false); }
      finally {
        target.viewport.set(0, 0, target.width, target.height); air.redirect = null; if (rectResolve) rectResolve.rect = null;
        if (finish) finish.viewport.set(0, 0, finish.width, finish.height);
      }
      up.render(renderer, target, finish || target);
    } finally { renderer.setRenderTarget(prev); }
  };

  const api = {
    composer, gtao, bloom, final, fxaa, ultra, meter, air, taa, reflect, upscale: up,
    get taaOn() { return taa.enabled; },
    // the `taa` setting (Picture tab): off switches temporal AA off on every tier
    setTaa(v) {
      const want = v !== false;
      if (want === taaSetting) return;
      taaSetting = want;
      const n = sceneSamples(quality);
      if (n !== samples) { samples = n; composer.reset(mkScene()); setDisplay(); api.resize(W, H); }
      figureFor(quality);
      applyTaa();
      air.configure(QUALITY[quality]?.ultra ? null : quality, composer.renderTarget1);
    },
    resetHistory() { taa.resetHistory(); ultra.resetHistory(); },
    get metering() { return meter.state.on && EXPOSURE.image; }, // false: the light volume's eye adaptation runs (src/render_gi.js)
    get quality() { return quality; },
    get scale() { return scale; },
    get worldScale() { return worldScale; },
    get worldActive() { return worldOn(); },
    // main.js: whether the dynamic world may run (a function of the setting and the profile, or a boolean). Asked
    // whenever targets could be reserved; calling this applies it now: on reserves the upscale's targets (a calm
    // moment: loading, a settings change), off brings the world back to full size and releases them.
    setWorldWanted(v) {
      worldWanted = typeof v === 'function' ? v : () => !!v;
      if (!worldWanted() && worldScale < 1 && URLP.scale === null) { worldScale = 1; applyWorld(); }
      reserveWorld();
    },
    get worldReserved() { return up.reserved; },
    // ?scale= on the URL: the scale is fixed for tests and measurement, the controllers stand down
    get scaleLocked() { return URLP.scale !== null; },
    // the sun shadow cadence: drawn frames between world shadow map redraws, and the redraws so far
    get shadowEvery() { return shadowEvery; },
    get sunPasses() { return sunPasses; },
    // true when the frame about to be drawn redraws the sun's shadow map on its cadence: a map's own cadenced
    // redraw (Central's road mirror, src/hk_mirror.js) takes another frame (src/redraw_phase.js)
    get shadowDue() { return shadowEvery > 1 && frame % shadowEvery === 0; },
    // what is shaded and what is composited, for the debug overlay and the memory / cost probes
    ratios() {
      const cw = Math.round(W * canvasPr), ch = Math.round(H * canvasPr);
      const world = worldOn() ? { worldScale, worldW: up.w, worldH: up.h } : { worldScale: 1, worldW: Math.round(W * pr), worldH: Math.round(H * pr) };
      return { canvasPr, chainPr: pr, scale, cssW: W, cssH: H, canvasW: cw, canvasH: ch, chainW: Math.round(W * pr), chainH: Math.round(H * pr), canvasPx: cw * ch, chainPx: Math.round(W * pr) * Math.round(H * pr), ...world };
    },
    setPropRoot(fn) {
      propRoot = typeof fn === 'function' ? fn : () => null;
      gtao.showNormalCells = (hide, show) => propRoot()?.userData.showNormalCells?.(hide, show);
    },
    setProfile(p) {
      profile = p;
      if (URLP.scale !== null) { if (touchProfile() || URLP.plain) scale = URLP.scale; else worldScale = URLP.scale; }
      applyRatios(); api.resize(W, H);
    },
    resize(w, h) {
      W = w; H = h;
      applyRatios();
      renderer.setSize(w, h, false);
      composer.setPixelRatio(pr);
      composer.setSize(w, h);
      ultra.setSize(w * pr, h * pr);
      fxaa.material.uniforms.resolution.value.set(1 / (w * pr), 1 / (h * pr));
      fu.texel.value.set(1 / (w * pr), 1 / (h * pr));
      if (up.reserved) reserveWorld(); // a new chain size: the upscale's targets follow (a resize may allocate)
      applyWorld();
    },
    // dynamic resolution (src/render_scale.js): the chain shrinks, the canvas and the HUD do not
    setScale(s) {
      if (!(s > 0) || Math.abs(s - scale) < 1e-3) return;
      scale = s;
      api.resize(W, H);
    },
    // desktop dynamic resolution (main.js _dynRes): only the world passes change size; the canvas, the chain
    // targets and every pass from the weapon on stay as they are (no canvas resize, no flash)
    // the map the world scale runs on (its sharpen table, src/config_dynres.js UPSCALE.byMap); set before a step
    setWorldMap(key) {
      const k = key || null;
      if (k === up.map) return;
      up.map = k;
      if (worldSized) applyWorld(); // the sharpen of the current level follows the new map's table
    },
    setWorldScale(s) {
      const v = s > 0 ? Math.min(1, s) : 1;
      if (Math.abs(v - worldScale) < 1e-4) return;
      worldScale = v;
      applyWorld();
    },
    setQuality(name, opts = {}) {
      const q = QUALITY[name] || QUALITY.high;
      quality = name;
      const cfg = mapLook(lighting);
      const effects = lighting.daylight ? pierEffects(name) : lighting.look === 'hkcentral' && centralEffects(name); // a map look's post budget
      gtao.enabled = effects?.aoScale != null ? effects.aoScale > 0 : q.ao;
      const detailed = lighting.daylight && (name === 'high' || name === 'tablet');
      fu.harbour.value = (lighting.harbour || lighting.lookCfg?.toe) ? 1 : 0; // Pier, or a generated-sky look with a toe (not Old Town's daylight)
      gtao.setScale(effects?.aoScale ?? q.aoScale);
      gtao.sunLight = lighting.sun; gtao.sunAmbient = cfg?.aoAmbient || 0;
      const aoSamples = effects?.aoSamples ?? q.aoSamples;
      gtao.updateGtaoMaterial({ samples: aoSamples });
      gtao.updatePdMaterial({ samples: aoSamples });
      bloom.enabled = effects?.bloomScale != null ? effects.bloomScale > 0 : q.bloom;
      bloom.scale = effects?.bloomScale ?? q.bloomScale ?? 1;
      fxaa.enabled = q.aa === 'fxaa';
      figureFor(name);
      fu.grain.value = q.lens ? P.grain * (cfg?.grain ?? 1) : 0;
      fu.ca.value = q.lens ? P.ca * (cfg?.ca ?? 1) : 0;
      fu.vignette.value = P.vignette;
      fu.curve.value = cfg?.curve ?? P.curve;
      fu.toeK.value = cfg?.toe ?? 1;
      lensLevel = (cfg?.glare && (effects ? effects.lens : lensTier(name))) || 0; // a map without its own budget (Nam Wai) by tier
      { // the ultra frame's display transform: the same curve and trims (src/config_camera.js)
        const uf = ultra.materials.final.uniforms;
        uf.uGain.value = displayGain(lighting.mapId);
        uf.uContrast.value = mapContrast((cfg?.film?.curve ?? P.film.curve) + photoTrim(lighting.mapId).curve);
      }
      if (cameraOn) {
        setCamera(output, fu, bloom, cfg, name, lighting.mapId);
        if (name === 'tablet' && lensLevel) lensLevel = 2;
      }
      applyTaa();
      taa.resetHistory();
      shadowEvery = shadowCadence(name, detailed);
      renderer.shadowMap.needsUpdate = true; // the size or the cadence may have changed
      const u8 = !!(RENDER.post.displayU8 && touchProfile() && RENDER.post.displayU8.includes(name));
      if (sceneSamples(name) !== samples) { samples = sceneSamples(name); displayU8 = u8; composer.reset(mkScene()); setDisplay(); }
      else if (u8 !== displayU8) { displayU8 = u8; setDisplay(); }
      ultra.enable(!!q.ultra);
      applyReflect(name);
      releaseIdle(q);
      air.configure(q.ultra ? null : name, composer.renderTarget1);
      if (detailed) lighting.setShadowSize(...shadowFitSize(lighting.daylight.shadowFit?.size, name));
      else lighting.setShadowSize(q.shadow);
      // the view-model sun's self-shadow: off (and its map freed) on the cheap presets. With the world sun on a
      // cadence the shadow flags are off between its redraws, so the weapon's map must be pose-gated (it asks for
      // its own redraws) or it is never drawn: the tablet on a daylight map keeps its own 512 map, gated.
      applyVmShadow(detailed && name === 'high' ? 'high' : name, shadowEvery > 1);
      lighting.setSkyDetail(q.sky);
      api.resize(W, H);
      if (opts?.prewarm !== false) api.prewarm();
    },
    // Compile the materials that are on screen while the loading state is up, so the first
    // look at a new mesh is not a shader stall in the middle of a fight.
    // The composer draws both scenes into its scene target, so the programs are compiled for a render target
    // (linear output, no tone mapping); compiled for the screen they would be other programs, never used.
    // The flush hands the work to the driver now, so it can compile while the page builds what comes next.
    prewarm() {
      shadowCull.invalidate();
      if (!touchProfile() && DYNRES.tiers.includes(quality)) up.warm(renderer); // the upscale's three programs
      if (reserveWorld()) air.warmCopy(renderer, up.finishTarget); // the air composite's variant for a small world
      const target = ultra.on ? ultra.worldTarget() : composer.renderTarget1;
      const prev = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(target);
        renderer.compile(scene, camera);
        renderer.compile(vmScene, vmCamera);
        renderer.shadowMap.needsUpdate = true;
      } catch { /* the context compiles again on the next real frame */ }
      finally { renderer.setRenderTarget(prev); }
      renderer.getContext().flush();
    },
    // Start compiling the world's programs in the background (KHR_parallel_shader_compile), for the
    // loading screen: the driver links while the page goes on building weapon hands, soldiers and audio.
    prewarmAsync(deadlineMs = 5000, onProgress = null) {
      shadowCull.invalidate();
      const target = ultra.on ? ultra.worldTarget() : composer.renderTarget1;
      return prewarmChunks(renderer, scene, camera, target, { deadlineMs, onProgress });
    },
    async warmFrame(deadlineMs = 3000, withVariants) {
      shadowCull.invalidate();
      const target = ultra.on ? ultra.worldTarget() : composer.renderTarget1;
      const tCompile0 = performance.now();
      if (!touchProfile() && DYNRES.tiers.includes(quality)) up.warm(renderer); // the upscale's three programs
      if (reserveWorld()) air.warmCopy(renderer, up.finishTarget);
      await compileAsyncCapped(renderer, scene, camera, target, Math.round(deadlineMs * 0.55));
      await compileAsyncCapped(renderer, vmScene, vmCamera, target, Math.round(deadlineMs * 0.25));
      const compileMs = performance.now() - tCompile0;
      const keepFrame = frame, keepLast = lastTime;
      frame = 0;
      renderer.shadowMap.needsUpdate = true;
      const tDraw0 = performance.now();
      try {
        if (withVariants) withVariants(() => api.render(0));
        else api.render(0);
      }
      finally {
        meter.reset?.();
        frame = keepFrame;
        lastTime = keepLast;
      }
      const drawMs = performance.now() - tDraw0;
      return { compileMs, drawMs };
    },
    render(time) {
      fu.time.value = time;
      const cull = quality === 'low' ? RENDER.shadow.propCullLow : quality === 'tablet' ? RENDER.shadow.propCullTablet : 0;
      shadowCull.props(camera, cull, propRoot(), RENDER.scene.cull[quality] || 0); // + the scene clutter, at its own distance
      // shadow cadence: a tablet redraws the sun's shadow map every other frame
      if (shadowEvery > 1) {
        renderer.shadowMap.autoUpdate = false;
        if (frame % shadowEvery === 0) renderer.shadowMap.needsUpdate = true;
      } else renderer.shadowMap.autoUpdate = true;
      frame++;
      // thin wires widen to a pixel only where TAA resolves them (src/thin_wire.js); the MSAA frame keeps their real width
      wireU.uWirePx.value = ultra.on ? wirePxFor(camera, ultra.worldTarget()?.height, ultra.taa && WIRE.ultra) : wirePxFor(camera, taa.h, taa.enabled);
      if (ultra.on) { ultra.govern(time); ultra.render(); return; }
      // Batch static world cells for the AO normal pass (same normals, fewer draw calls) on every map,
      // not only Central. Done once per world after the map's static passes exist (main batches them first).
      if (gtao.enabled && !gtao.depthNormals) {
        const world = propRoot();
        if (world && world.parent && !world.userData.showNormalCells) world.userData.showNormalCells = normalCells(world);
      }
      pinScene();
      // image-metered maps: the reading scales the exposure for this frame only (the weather sets the base each frame)
      const dt = Math.min(0.1, Math.max(0, time - lastTime)); lastTime = time;
      const base = renderer.toneMappingExposure;
      renderer.toneMappingExposure = base * meter.frame(camera, lighting, dt);
      lensFrame(fu, lensLevel, meter.state, lighting, camera, bloom);
      if (fu.graded.value) fu.lens.value.y = 0; // the pyramid now lights dirt, including away from the sun
      if (fu.graded.value && !LENS_LOOK.ghosts) fu.lens.value.x = 0; // camera layer: no ghosts or sun streak, the veil stays
      const foldAo = air.active && gtao.enabled;
      gtao.deferBlend = foldAo;
      air.setAo(foldAo ? gtao.pdRenderTarget.texture : null, gtao.blendIntensity, foldAo ? gtao.rectUniforms : null);
      const low = worldSized && worldOn();
      air.sunFrac = ultra.sunFrac;
      air.begin(composer.renderTarget1);
      if (taa.enabled && ++taaScan >= TAA.materialScan) { taaScan = 0; taaMaterials(scene, true); } // streamed-in meshes
      const mipWant = low && !taa.enabled && URLP.mipb ? URLP.mipb : 0;
      if (mipWant !== mipOn || (mipWant && ++mipScan >= TAA.materialScan)) { mipScan = 0; mipOn = mipWant; worldMipBias(scene, mipWant); }
      reflect.jitter = taa.enabled;
      reflect.depthK = low ? [up.w / composer.renderTarget1.width, up.h / composer.renderTarget1.height] : null;
      taa.begin();
      const on = low ? worldPasses.map((p) => p.enabled) : null;
      try {
        if (low) {
          renderWorld();
          for (const p of worldPasses) p.enabled = false; // the composer goes on from the weapon
        }
        composer.render();
      } finally {
        if (on) worldPasses.forEach((p, i) => { p.enabled = on[i]; });
        taa.end();
      }
      renderer.toneMappingExposure = base;
      meter.sample(lighting, dt);
      pinScene();
    },
  };
  return api;
}
