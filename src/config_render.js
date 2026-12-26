import { EXPOSURE } from './config_camera.js';
import { withOverrides, overrideParam } from './quality_override.js';

// Rendering tunables: quality presets for the post chain, the baked indirect-light volume (GI), eye
// adaptation and atmosphere. Lighting / post-processing only; gameplay numbers stay in config.js.

// Per quality level. samples: MSAA on the HDR target; ao: screen-space AO (GTAO), its resolution
// scale and sample count; bloom; shadow: sun shadow map size; shadowEvery: frames between shadow map
// redraws; pr: max pixel ratio; aa: 'fxaa' | 'smaa' | null (MSAA);
// sky: visible sky texture width; gi: baked indirect light (0 off, 1 visibility only, 2 + bounce);
// fogSun: sun in-scattering in the fog; lens: chromatic aberration / grain.
// Screen profiles (src/device_profile.js) and desktop presets read:
//   chainPx: most pixels the render chain may shade (0 = none; desktop and tablet presets cap shaded pixels)
//   canvasPx: most pixels the canvas backing store may have (0 = none; desktop keeps CSS resolution)
//   aniso: anisotropy of the photo textures; tex: texture resolution tier (0.5 = half-size albedo /
//   normal / ARM sets); sharpen: unsharp amount of the final pass, which also does the upscale.
// ultra: the deferred-lite frame of src/render_ultra.js (TAA, cascades, SSAO on indirect light, SSR, light
// shafts, threshold-free bloom) instead of the composer chain; its own tunables are RENDER.ultra.
//
// The tablet preset is the one tuned for an iPad: about 2 megapixels shaded with the post chain on an
// A16-class GPU, no MSAA resolve, no screen-space AO (the baked indirect-light volume carries it), a
// 1024 shadow map redrawn every third frame, half-size photo textures, up to 2.0 MP shaded. Dynamic resolution
// (src/render_scale.js) moves the scale inside [RENDER.scale.min, 1]; older iPads fall to 'low'.
const QUALITY_BASE = {
  low: { label: 'LOW', samples: 0, ao: false, aoScale: 0.5, aoSamples: 8, bloom: false, shadow: 1024, shadowEvery: 3, pr: 2, aa: 'fxaa', sky: 4096, gi: 1, lens: false, chainPx: 1.0e6, canvasPx: 1.6e6, aniso: 2, tex: 0.5, sharpen: 0.25 },
  tablet: { label: 'TABLET', bloomScale: 0.35, samples: 0, ao: false, aoScale: 0.5, aoSamples: 8, bloom: true, shadow: 1024, shadowEvery: 3, pr: 2, aa: 'fxaa', sky: 4096, gi: 2, lens: false, chainPx: 2.0e6, canvasPx: 3.0e6, aniso: 4, tex: 0.5, sharpen: 0.35 },
  medium: { label: 'MEDIUM', samples: 0, ao: false, aoScale: 0.5, aoSamples: 8, bloom: true, shadow: 2048, shadowEvery: 1, pr: 1, aa: 'fxaa', sky: 4096, gi: 2, lens: true, chainPx: 2.6e6, canvasPx: 0, aniso: 8, tex: 1, sharpen: 0 },
  high: { label: 'HIGH', samples: 4, ao: true, aoScale: 0.5, aoSamples: 12, bloom: true, shadow: 4096, shadowEvery: 2, pr: 1.5, aa: null, sky: 8192, gi: 2, lens: true, chainPx: 3.7e6, canvasPx: 0, aniso: 8, tex: 1, sharpen: 0, softSun: true },
  ultra: { label: 'ULTRA', samples: 0, ao: false, aoScale: 0.5, aoSamples: 12, bloom: false, shadow: 4096, shadowEvery: 1, pr: 1.5, aa: null, sky: 8192, gi: 2, lens: false, chainPx: 3.7e6, canvasPx: 0, aniso: 8, tex: 1, sharpen: 0, ultra: true },
};
// ?qx= changes single fields for a measurement (src/quality_override.js); without it this is the table above
export const QUALITY = withOverrides(QUALITY_BASE, overrideParam('qx'));

// Distant-figure reconstruction. Ranges use the match lens, and padding is in metres. The tablet (FXAA) keeps the
// tagged soldier pixels out of FXAA. A preset with MSAA cannot keep them out of the resolve, which averages a
// figure a few pixels wide with itself and its surround before tone mapping: there the pad grows from the
// tablet's at near to msaaPad times it at msaaPadFar (about 1.25 times at 30 m), and the final pass gives the tagged pixels an unsharp
// mask of msaaSharpen (the tablet's whole frame gets 0.35).
export const FIGURE_AA = { near: 14, maskFar: 32, padFar: 36, padPerMetre: .00125, maxPad: .10, tag: 8, msaaPad: 1.5, msaaPadFar: 48, msaaSharpen: 1 };

// Step-down order of the automatic quality (main.js _perf): a tablet that cannot hold 60 fps goes to low.
export const QUALITY_ORDER = ['low', 'tablet', 'medium', 'high', 'ultra'];

// Texture scale per preset for the textures that do not go through the photo loader (src/texture_tier.js):
//   soldier: colour / normal / roughness atlas of the soldier body and gear (soldier_atlas.js, 2048x1536 at 1)
//   marks:   engraved weapon markings on view models and third-person guns (weapon_markings.js, 512x112 at 1)
//   propCol: colour maps of the streamed prop models (assets_props.js, mostly 512 at 1)
//   propAux: their normal / roughness / metalness maps
//   decals:  the vehicle print atlas (vehicle_decals.js, 1024x512 at 1)
//   photoOrm: occlusion / roughness / metalness maps of the photo sets, relative to their colour map
//            (assets_env.js; the colour and normal maps keep the photo tier's size)
// The tablet sizes were picked from the texel density at play distance on a 2360x1640 iPad screen (the
// numbers are in the design notes, "Tablet texture memory"). Medium and above stay at full size.
export const TEX_SCALE = {
  low: { soldier: 0.25, marks: 0.25, propCol: 0.5, propAux: 0.25, decals: 0.5, photoOrm: 0.5 },
  tablet: { soldier: 0.5, marks: 0.5, propCol: 1, propAux: 0.5, decals: 0.5, photoOrm: 0.5 },
  medium: { soldier: 1, marks: 1, propCol: 1, propAux: 1, decals: 1, photoOrm: 1 },
  high: { soldier: 1, marks: 1, propCol: 1, propAux: 1, decals: 1, photoOrm: 1 },
  ultra: { soldier: 1, marks: 1, propCol: 1, propAux: 1, decals: 1, photoOrm: 1 },
};
export function texScale(kind, level) {
  const s = TEX_SCALE[level] && TEX_SCALE[level][kind];
  return s > 0 && s <= 1 ? s : 1;
}

// Anisotropy the photo textures are uploaded with: the photo slots of src/assets_env.js and the prop
// materials of src/assets_props.js, capped by what the GPU reports.
export function photoAnisotropy(level, maxAniso) {
  const q = QUALITY[level] || QUALITY.high;
  return Math.max(1, Math.min(q.aniso || QUALITY.high.aniso, maxAniso));
}

const RENDER_BASE = {
  // Automatic quality (main.js _perf -> src/quality_step.js): a window of frames averaging below
  // stepFps drops one preset of QUALITY_ORDER. Only the cheap switches drop mid-match; the texture
  // tier waits for the next arena load or a round break.
  auto: { stepFps: 38, window: 3 },
  // Device profile and the dynamic-resolution controller (src/device_profile.js, src/render_scale.js).
  device: {
    phoneMaxSide: 600,        // CSS px: a touch device whose short side is below this is a phone
    // Boot GPU probe: synced cost of one frame of the tablet preset at its pixel budget. 'weak' starts
    // on the low preset; 'fast' may step up to medium from the menu. Calibrated nowhere yet: the
    // numbers are deliberately conservative and the runtime controller corrects a wrong pick.
    gpu: { weakMs: 22, fastMs: 7, frames: 6, warm: 3, bursts: 2 },
  },
  scale: {
    min: 0.55, max: 1, start: 1, step: 0.92,
    budgetMs: 1000 / 60,      // 60 Hz; a 120 Hz ProMotion display is not chased
    over: 1.08,               // a window whose mean frame interval is over budget * over steps down
    farK: 1.6,                // ... and two steps at once when it is over * farK
    costUnder: 0.6,           // only a synced cost under budget * costUnder may step the scale up
    costFresh: 4,             // s a cost reading counts: while it is under budget * costUnder, slow frame
                              // intervals are not the GPU's doing and do not step the scale down
    window: 0.5,              // s per decision window
    dropWindows: 1, raiseWindows: 4,
    costDrop: 2,              // synced costs over budget in a row before stepping down, each with a late frame
    lateK: 1.5,               // a frame interval over budget * lateK is a late frame (a missed refresh)
    coolDown: 4, maxBackoff: 8, // s before the next step up; doubles when a step up is undone
    hitchMs: 250,             // longer frames (tab switch, hitch) are ignored
    probeEvery: 1.5,          // s between synced cost measurements while playing
    // with the CPU slowed four times the scale fell to 0.55 (30% of the
    // pixels) while the GPU read about 10 ms, and a step taken for a handful of late frames was never given back.
    cpuBound: 0.75,           // a fresh cost under budget * cpuBound: slow intervals are not the GPU's, no step down
    cpuBusy: 0.75,            // a late frame whose main-thread work took budget * cpuBusy or more is the CPU's own
    okSecs: 10,               // s of windows without one late frame that prove a scale holds the frame rate
    okReturn: 8,              // s of good windows before a step back up to a proven scale (no cost reading needed);
                              // doubles when the return has to be undone within okFail s, halves when it holds
    okFail: 20,
  },
  // frame caps: normal play and the battery saver (settings); slack: share of the cap's interval a tick may be
  // short of and still be drawn (src/render_scale.js createFrameGate)
  fps: { cap: 60, saver: 30, slack: 0.22 },
  mem: {
    budgetMB: 500,            // GPU textures + render targets per map, tablet preset (assumption)
    pageBudgetMB: 1200,       // total page memory the tablet preset is designed for (assumption)
  },
  gi: {
    probeCell: 1.0,       // m, horizontal probe spacing of the irradiance volume
    probeCellY: 1.0,      // m, vertical probe spacing
    probeY0: -0.25,       // m, bottom of the probe volume (first probes 0.25 m above y = 0)
    maxLayers: 18,        // probe layers at most (18 m of height above the floor)
    voxel: 0.5,           // m, occupancy voxel used by the bake's ray march
    margin: 6,            // m beyond the play area
    rays: 48,             // Pass 1 rays per probe
    bounces: 3,           // total indirect bounces (1 direct sun + 2 GPU radiosity passes)
    bounceRays: 20,       // Pass 2 & Pass 3 rays per probe (identical shader key -> 1 bounce program compile)
    bounceRays3: 20,      // Pass 3 rays per probe
    maxDist: 26,          // m, Pass 1 ray length that reaches the sky
    bounceDist: 14,       // m, Pass 2/3 interreflection march length
    nearDist: 5.5,        // m, enclosure radius for doorway / canopy / wall-foot sky occlusion
    stepMin: 0.22,        // m, first march step (grows with distance)
    stepGrow: 0.07,       // step = stepMin + stepGrow * t
    blockedVis: 0.18,     // residual view-model reflection floor when indoors (viewmodel_light.js)
    wallFloor: 0.03,      // deep-interior residual ambient floor for world surfaces (sky-bounce carries the rest)
    downWeight: 0.20,     // weight of below-horizon env light relative to the sky in the visibility ratio
    albedo: 1.0,          // multiplier on sampled voxel surface albedos
    albedoChroma: 1.55,   // saturation preservation for coloured surface bounce
    normalOffset: 0.45,   // m, DDGI surface normal sampling bias (scaled lightly with probe cell)
    viewOffset: 0.20,     // m, DDGI view-vector sampling bias (curbs thin-wall light leaks)
    specOcc: 0.72,        // how much sky visibility darkens reflections (0..1)
    localOcc: 0.68,       // doorway/canopy/wall-foot sky occlusion strength from nearVis
    bounceK: 2.85,        // strength of the multi-bounce sun radiance
    skyBounceK: 1.85,     // strength of the multi-bounce coloured sky-lit surface bleed
    bounceEnc: 7.5,       // linear encoding scale of bounce L0 in the RGBA8 texture
    skyEnc: 2.2,          // linear encoding scale of sky-bounce L0 in Slice D
    bounceEnc1: 2,        // kept for compatibility
  },
  // The first-person weapon pass works inside the weapon's screen rectangle (src/viewmodel_rect.js): skinPad (m)
  // added around the per-bone boxes of the arms and gloves (shader displacement, cloth), pad pixels around the
  // rectangle, and above maxShare of the target the whole target is used as before.
  vmRect: { skinPad: 0.01, pad: 4, maxShare: 0.85 },
  shadow: {
    fountainCell: 16,     // m, tighter cells for the fountain's cropped reflection frustum
    casterCell: 48,       // m, Old Town's sun casters: a multiple of fountainCell (src/render_static_batches.js)
    passCell: 32,         // m, static scenery merged for depth and planar reflections
    batchCell: 64,        // m, static sun casters sharing a material and spatial cell
    batchMinTris: 8000,   // smaller meshes already draw in a single call
    batchMinRadius: 36,   // m, only split meshes that span a substantial part of the map
    followHalf: 44,       // m, large maps: half-size of the sun's shadow box, which follows the camera
    fadeFrom: 0.8,        // fraction of followHalf where the coarse baked sun shadow starts to take over
    // Tablet: scale a daylight map's high-tier shadow fit down (3072 -> 2048, 3072x1536 -> 2048x1024).
    // The high and ultra presets keep the full fit.
    tabletFitScale: 2 / 3,
    // Small static props past this distance are not drawn on the touch tiers (metres). 0 disables it.
    propCullLow: 42,
    propCullTablet: 58,
    propMin: 0.05,        // m, bounding radius range of the props that cull (src/render_propcull.js)
    propMax: 2.2,
    propLayer: 30,        // layer a culled prop is moved to; no camera renders it
    // Soft sun shadows of the presets with `softSun` (src/gi_shader.js SOFT): angle = penumbra width per metre between
    // the caster and the shadow (the sun's disc is 0.0093; sky scattering and taste make it wider), max / search in
    // shadow-map texels, slope = extra depth bias per texel of filter radius, as a share of a texel's size.
    soft: { angle: 0.016, max: 5.5, search: 5, slope: 0.6 },
  },
  exposure: {
    maxLift: 1.5,         // EV, most the eye opens up in deep shade / interiors
    strength: 0.75,       // EV of lift per EV of lost sky light
    minVis: 0.08,         // visibility floor of the exposure estimate
    up: 1.6,              // 1/s adaptation speed into the dark
    down: 3.0,            // 1/s adaptation speed back into daylight
    ahead: [1.5, 4, 8],   // m along the view ray where the volume is sampled (plus the eye)
  },
  // Exposure from the rendered image (src/exposure_meter.js), for maps whose daylight table has `meter`.
  meter: {
    grid: 8,              // readings per side (four taps each), carried in the bloom bright pass
    // metering, strength, clamp and speeds are the camera layer's (src/config_camera.js EXPOSURE)
    centre: EXPOSURE.centre, centreWidth: EXPOSURE.centreWidth, highClip: EXPOSURE.highClip, shadowClip: EXPOSURE.shadowClip,
    strength: EXPOSURE.strength,
    minEv: EXPOSURE.minEv, maxEv: EXPOSURE.maxEv, // stop down into the sun at most this much, open up in shade at most this much
    tau: EXPOSURE.tauDark, tauBright: EXPOSURE.tauBright, // s, time constants toward a darker / a brighter scene
    every: 3,             // frames between readings
    cutMove: 3, cutTurn: 0.5, // a jump of this many metres or past this cosine in one frame is a cut: the next reading is taken as is
    sunRing: 0.45,        // degrees, radius of the taps round the sun's centre
    sunLevel: 8,          // scene luminance at which a tap counts as seeing the disc
    sunTau: 0.18,         // s, how fast the glare follows the sun going behind something
  },
  fog: {
    heightRef: 2.0,       // m, height at which the fog has its preset density
    falloff: 0.045,       // 1/m, exponential thinning of the fog with height
    sunPower: 6,          // tightness of the sun's glow in the fog
    sunK: 0.55,           // strength of the sun's in-scattering (fraction of fog colour)
  },
  post: {
    toneMapping: 'filmic', // final camera pass. Neutral remains the renderer default for ultra and thumbnails.
    film: {
      // mix: Ultra's share (RENDER.ultra.bloom.mix) on every map; of a map's own `film` table only `curve` and
      // `toneMapping` are read (src/render_passes.js setCamera)
      levels: 6, scatter: .76, karis: .055, mix: .06, dirt: .12,
      streakLevel: 2, streakStart: 2.2, streak: .03, curve: .22,
    },
    exposureK: 0.9,       // multiplier on every map's exposure for the chosen tone mapper (maps were graded for ACES)
    bloom: { strength: 0.16, radius: 0.55, threshold: 1.15 },
    grain: 0.035, vignette: 0.28, ca: 0.0011,
    curve: 0.18,          // S-curve of the final pass (a map's daylight table may set its own)
    dither: 1.0,          // display-space dither amplitude in 1/255 steps (all tiers; removes banding in sky and fog)
    // AO normals rebuilt from the world pass's depth instead of drawing the scene a second time with a normal
    // material. Off: the picture did not hold (Nam Wai lost the weapon's own shadow, Central's far
    // towers their window relief). ?rx=post.aoDepthNormals:true switches it on for more work.
    aoDepthNormals: false,
    aoNoiseSeed: 1,       // fixed seed for ScaledGTAOPass Poisson-denoise texture (independent of Math.random)
    // presets whose post-tone-mapping target is 8-bit on a touch device (src/post.js; checked against banding
    // in sky gradients and dark interiors with crop pairs)
    displayU8: ['low', 'tablet'],
  },
  // Screen-space reflections of the composer tiers (src/reflect_capture.js): wet ground, water, glass, polished floors.
  //   scale      size of the captured frame relative to the chain
  //   steps      march steps along the reflected ray (+ `refine` halvings at the hit); step0 m, each `grow` times the last
  //              (high: 0.18 m to about 60 m of ray, so a crane across the yard still lands in the wet road, each step
  //              a fifth of the way so far: a longer step walks over barriers and barrels and their mirror image speckles)
  //   thickness  m of depth a thing is taken to have at 1 m of ray (grows with the ray)
  //   maxRough   surfaces rougher than this keep the environment map; the reflection fades in below it
  //   mips       blur levels a surface at maxRough reads
  //   film       strength of the rain's water film on open ground (0 / absent: none)
  // High only. A short version for the tablet (5-6 steps, a third-size capture, standing water and glass only) was
  // built and measured on 2026-12-23: 0.1-0.25 ms on a 2.0-2.2 ms frame of the tablet preset in desktop Chrome (touch
  // page, 2360x1640), for a change one has to look for in a side-by-side; it is not in the table. A tier added here
  // gets its own programs (src/gi_shader.js) and the capture pass without further wiring.
  // Tablet (2026-12-24): a short version that works only while the ground is wet (`wetOnly`): in rain open ground
  // mirrors what stands on it toward the horizon, which is the part of this a player sees without a side-by-side.
  // Dry, the capture pass does not run and the materials skip the block on a uniform, so a dry match pays nothing.
  reflect: {
    tiers: {
      high: { scale: 0.5, steps: 20, refine: 4, step0: 0.18, grow: 1.25, thickness: 0.6, maxRough: 0.5, mips: 5, strength: 1, film: 1 },
      tablet: { scale: 1 / 3, steps: 9, refine: 2, step0: 0.3, grow: 1.5, thickness: 0.9, maxRough: 0.18, mips: 4, strength: 1, film: 1, wetOnly: true },
    },
    // The rain's water film on open ground (tiers with `film`, its strength): f0 of water, the film's own roughness
    // and the capture level it reads, `up` the world-normal y over which a face counts as ground, `patch` the band of
    // the puddle noise over which the film goes from `dry` (its share on the better-drained parts) to whole, `flat`
    // how far the film's normal leaves the stone's relief for the plane.
    film: { f0: 0.02, rough: 0.1, lod: 1.2, up: [0.9, 0.99], patch: [0.34, 0.6], dry: 0.3, flat: 0.8 },
    back: [0.55, 0.9],    // cosine between the reflected ray and the way back to the eye over which a hit fades out (the screen holds no back faces)
    edge: 0.08,           // fraction of the screen over which a hit near the border fades to the environment map
    fadeFrom: 0.5,        // share of maxRough below which the reflection is at full strength (glass, water, polished floors;
                          // painted steel in between shows part of it: its ribs break a full-strength image into teeth)
    wetFrom: 0.02,        // ground wetness (src/weather.js) above which a `wetOnly` tier works
    spread: 0.05,         // per metre of ray: how fast the reflected image reaches its roughness's full blur
    jitter: 0.5,          // share of a step the per-pixel dither moves the samples by
    clamp: 8,             // brightest value the capture keeps (scene units)
    zSky: 60000,          // view distance written for the sky (fits a half float; no ray lands on it)
  },
  // The scene pass's scanned clutter (src/scene_props.js): `cell` m, the side of the squares its models are merged
  // in (one mesh a material and square, so the frustum and the sun's shadow box cull what is not near);
  // `cull` m by preset, the distance past which a square is not drawn at all (0: always drawn) and `back` the share
  // of it at which it comes back (no flicker at the line); `maxRadius` m, the largest mesh that is culled this way.
  scene: { cell: 16, cull: { tablet: 48, high: 90, ultra: 0 }, back: 0.92, maxRadius: 24 },
  // Ultra tier (src/render_ultra.js and the material side in src/gi_ultra.js).
  ultra: {
    vmDepth: 0.004,       // the view model is drawn into depth range [0, vmDepth] (no depth clear); TAA masks it by depth
    taa: {
      feedback: 0.9,      // history weight for a static, well-reprojected pixel
      feedbackMove: 0.8,  // history weight when the pixel moved several pixels since last frame
      gamma: 1.0,         // variance-clip width (standard deviations) for the world
      gammaVm: 0.6,       // tighter clip for the view model (no motion vectors: it sways and recoils)
      sharpen: 0.18,      // unsharp amount in the final pass (TAA softens a little)
      samples: 8,         // Halton(2,3) jitter sequence length
    },
    ao: {
      radius: 0.9,        // m, world-space horizon search radius
      steps: 5,           // samples per side of each slice
      slices: 2,          // slice directions per pixel (rotated every frame; TAA integrates them)
      power: 1.4,         // contrast of the result
      strength: 1.0,      // how much of it reaches indirect light (0..1)
      maxDist: 90,        // m, faded out beyond (the baked volume carries large-scale occlusion)
    },
    contact: {
      length: 0.55,       // m, ray toward the sun from each pixel
      steps: 10,
      thickness: 0.35,    // m, depth an occluder is assumed to have
      maxDist: 35,        // m, faded out beyond
      strength: 0.9,
    },
    csm: {
      size: 2048,         // near cascade shadow map
      half: 16,           // m, half-size of the near cascade box (the existing box is the far cascade)
      ahead: 0.55,        // fraction of `half` the box is pushed along the view direction
      blend: 0.78,        // fraction of the near box (from its centre) where the far cascade starts to blend in
      search: 5,          // texels, PCSS blocker search radius
      sunK: 2.5,          // penumbra growth vs the real sun's angular size (sky scattering softens it)
      minPen: 1.2,        // texels, smallest filter radius
      maxPen: 7,          // texels, widest filter radius
      bias: -0.0004, normalBias: 0.02,
    },
    ssr: {
      maxRough: 0.7,      // reflections are traced below this roughness and blend out toward it (wet asphalt ~0.65)
      steps: 14,          // march steps (+ 4 refinement)
      step0: 0.18,        // m, first step (grows by `grow`)
      grow: 1.28,
      thickness: 0.6,     // m at 1 m of ray (scales with ray length)
      mips: 5,            // blur levels of the reflected frame (roughness picks one)
      specOcc: 0.92,      // sky-visibility occlusion of env reflections where rays miss (interiors reflect walls, not sky)
    },
    shafts: {
      steps: 20,          // quarter-resolution raymarch
      maxDist: 70,        // m
      density: 0.0012,    // scattering per m at the fog's reference height, scaled by the map's fog density / 0.003
      g: 0.62,            // Henyey-Greenstein forward-scattering
      sunFrom: 0.35, sunFull: 0.8, // fraction of the clear-sky sun (weather) over which the shafts fade in
      fogMax: 2.5,        // cap on the fog-density scaling (thick fog hides shafts rather than whitening the view)
      strength: 1.0,
    },
    bloom: { levels: 6, mix: 0.06 },
    dof: { strength: 0.6, near: 0.12, far: 0.26 }, // aiming: view-model parts nearer than `far` m blur, fully at `near`
    // GPU benchmark at boot (desktop, quality 'auto'): GPU-synced frames of the menu view at high; ultra is
    // chosen when the median is at or below `highMs` (scaled to 1600x900 by pixel count). Lenient on purpose:
    // ultra costs less than high on desktop GPUs (no 4x MSAA, no second geometry pass for AO), the threshold
    // only keeps weak integrated GPUs off it, and the step-down below corrects a wrong pick in play.
    // highMs is the quiet-machine cost of the high preset scaled to 1600x900. 45 was measured while
    // the machine was loaded, so weak GPUs still cleared it and landed on ultra. 16 keeps ultra for
    // a desktop that has real headroom and leaves a 20 ms iGPU on high.
    bench: { frames: 8, warm: 6, highMs: 16 },
    // Step-down while on ultra: average frame time over `window` s above `budgetMs` disables the next feature.
    govern: { budgetMs: 17.5, window: 3, order: ['shafts', 'ssr', 'contact', 'pcss', 'ao'] },
    scaleStep: 0.85, scaleMin: 0.75,
  },
};

export const RENDER = withOverrides(RENDER_BASE, overrideParam('rx')); // ?rx=: as ?qx=, for a measurement

// Size of a daylight map's fitted sun shadow map for a preset. The high/ultra presets keep the map's own
// fit ([3072] or [3072,1536]); the tablet scales it by RENDER.shadow.tabletFitScale (2048 / 2048x1024).
export function shadowFitSize(fit, level) {
  const size = fit && fit.length ? fit : [3072];
  const k = level === 'tablet' ? (RENDER.shadow.tabletFitScale ?? 1) : 1;
  return size.length > 1 ? [Math.round(size[0] * k), Math.round(size[1] * k)] : [Math.round(size[0] * k)];
}

// Sun shadow redraw cadence for a preset: detailed daylight maps relax 1-per-frame tiers to every 2nd frame,
// without tightening a tier (tablet, low) whose own cadence is already slower.
export function shadowCadence(level, detailed = false) {
  const every = (QUALITY[level] || QUALITY.high).shadowEvery || 1;
  return detailed ? Math.max(2, every) : every;
}
