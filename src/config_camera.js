// The camera layer: what makes the final image behave like a real camera's, on top of the renderer.
//   taa      temporal anti-aliasing of the composer chain (src/taa_pass.js, src/taa_shader.js). Ultra keeps its
//            own TAA (src/render_ultra.js) and shares the jitter sequence, the cut test and the off switch.
//   tone     the filmic display transform (src/tone_curve.js): AgX-based, contrast pivoted at mid-grey, hue kept.
//   exposure auto exposure from the image (src/exposure_meter.js, src/exposure_gpu.js): metering, adaptation speeds
//            and the per-map / per-weather clamp.
//   lens     the little lens character that reads as a camera (grain by luminance, slight vignette).
// Settings: `taa` (Picture tab, default on) switches temporal AA off on every tier that has it.

// Per quality tier. on: the tier runs TAA; cheap: the tablet variant (5-tap neighbourhood, bilinear history, no
// Catmull-Rom); sharpen: unsharp amount of the final pass while TAA is on (replaces QUALITY[tier].sharpen);
// samples: MSAA of the scene target while TAA is on (TAA replaces it: copying the resolve back into a 4x HalfFloat
// target cost 2 ms at 1600 x 900 on a desktop GPU); fxaa: FXAA after the camera pass, for the weapon, which is drawn after
// the resolve; figureSharpen: the final pass's extra unsharp mask on soldier pixels (scaled by 1 - TAA.figureTag),
// as the distant-figure sharpen does under MSAA.
export const TAA_TIERS = {
  low: null,
  medium: null,
  tablet: null, // the cheap variant exists (cheap: true) but is off: see the camlayer report for its cost
  high: { cheap: false, sharpen: 0.5, samples: 0, fxaa: true, figureSharpen: 1 },
  ultra: { own: true }, // src/render_ultra.js runs its own resolve
};

// Thin wires under TAA (src/thin_wire.js): rods drawn with wireRodGeo are widened to at least this many pixels
// across and faded by the same factor, so they keep their average brightness and are hit by every jittered frame.
// ultra: widen under Ultra's own resolve too; off, so Ultra's picture and cost stay as they were.
export const WIRE = { minPx: 1.0, order: 10, fade: 0.5, ultra: false }; // order: renderOrder of wire meshes (after the opaque world); fade: extra fade of the widened part (src/thin_wire.js)

export const TAA = {
  samples: 8,            // Halton(2,3) jitter sequence length
  jitter: 1.0,           // jitter amplitude in pixels (1 = the full pixel footprint)
  feedback: 0.95,         // history weight of a static, well-reprojected pixel
  feedbackMove: 0.72,    // ... when the pixel moved `moveFull` pixels or more since the last frame
  moveFull: 14,          // px of reprojection where feedback reaches feedbackMove (a 180 deg/s turn is ~45 px)
  gamma: 1.25,            // variance-clip width (standard deviations) of a static pixel
  gammaMove: 0.75,       // ... of a fast-moving one (tighter: no smear when turning)
  depthTol: 0.04,        // relative depth slack of the disocclusion test (history depth against the current 3x3)
  reactive: 4.0,         // additive effects (tracers, sparks) raise the scene alpha above 1: history weight drops
  reactiveFloor: 0.15,   // ... to this share of the normal feedback on a fully additive pixel
  // Soldiers are skinned and carry no motion vectors: under TAA their cloth writes this scene alpha (between the
  // world's 1 and the distant-figure tag's negatives; src/soldier_team_shader.js), and where a 3x3 holds it the
  // history weight is capped and the clip box narrowed, so a running or tracked figure is not faded into the ground.
  figureTag: -3,         // negative like the distant-figure tag (src/soldier_aa.js): output maps it to 0.25, FXAA skips it
  figureFeedback: 0,     // soldiers are drawn unjittered and keep no history (FXAA takes their edges)
  figureGamma: 0.5,
  // Cut-out (alpha-tested) pixels, mostly wind-swayed leaves: tagged in the scene alpha by src/taa_materials.js
  cutoutTag: 0.75,
  cutoutFeedback: 0.8,
  cutoutGamma: 0.9,
  // mip bias of base colour and normal maps while TAA runs (the jitter resolves the detail); 0 = none. Off since
  // as a material define it gave every surface first shown in play (glass cracks and shards,
  // rubble, pickups: clones of surfaces the warm-up compiled without it) a new program, linked mid-fight
  // (2-5 per match, 130-380 ms frames, tools/smooth-programs.mjs --taa=on); with 0 none.
  lodBias: 0,
  materialScan: 60,      // frames between scene walks for materials streamed in under TAA
  cutMove: 2.5,          // m: a camera jump of this much in one frame is a cut (respawn, spectate): history reset
  cutTurn: 0.5,          // cosine: a turn past this in one frame is a cut
};

// The display transform. AgX's log encoding and sigmoid (Blender / three.js) with: a contrast that scales stops
// round mid-grey (so mid-grey stays anchored), a look saturation, and the input hue put back after the curve so
// saturated lights and muzzle flashes do not skew toward yellow while they still go to white.
export const TONE = {
  minEv: -12.47393, maxEv: 4.026069, // AgX log2 range of scene values
  pivot: 0.18,           // mid-grey: its display value does not depend on contrast
  contrast: 1.3,         // stops round mid-grey are scaled by this before the sigmoid (1 = plain AgX)
  // The foot of the contrast: from `from` stops under mid-grey down, a further stop counts as `slope` stops plus a
  // share of the contrast that halves every `width` stops (src/tone_curve.js shadowStops). Without it a map contrast
  // of 1.45-1.57 put open shade (3.5-4.5 stops under mid-grey on dark steel, wet boards, leaves) at 5-7 stops for the
  // sigmoid, which is black: 30-75 % of a shaded view under 12/255. slope 1: the deep
  // shadows run at the curve's own slope (at 0.8 they were lighter still but lost colour: a shaded red container went milky).
  toe: { from: 1.0, width: 1.5, slope: 1.0 },
  curveK: 1.4,           // a map's film.curve above / below the default `film.curve` raises / lowers contrast by this
  curveRef: 0.22,        // the default film.curve the per-map values are relative to (RENDER.post.film.curve)
  saturation: 1.12,      // look saturation in the encoded domain (AgX alone reads a little grey)
  hueKeep: 1.0,          // 0 = AgX hue, 1 = the input hue at the output chroma
  ev: -0.25,             // global exposure trim, stops
  ultraEv: -0.12,          // extra trim (the maps' exposures were authored for three's Neutral curve)
};

// Exposure trim per map, stops, on top of the map's authored exposure: the new curve against the old one at the
// same mean screen brightness of the spawn views.
export const MAP_EV = {
  pier: -0.1, bridge: 0, port: 0, town: 0, hkcentral: 0, namwai: -0.1, oceanpark: 0.1, school: 0.2, peak: 0,
};

// Gain in front of the display transform: the same on every graded tier and on Ultra (src/post.js, src/render_passes.js).
export const displayGain = (mapId) => Math.pow(2, TONE.ev + TONE.ultraEv + (MAP_EV[mapId] ?? 0));

// Auto exposure. A centre-weighted log average of an 8 x 8 grid of the HDR frame, each cell clipped to
// [ref - shadowClip, ref + highClip] stops first so a bright sky cannot stop down a dark doorway the player aims
// into. Adapts faster toward a brighter scene than toward a darker one (the eye's light and dark adaptation).
//
// Off (image: false): what opens the exposure under cover is the sky visibility of the baked light volume round the
// eye (src/render_gi.js _adapt, RENDER.exposure), on every tier. The image meter used to replace it on High, medium and
// the tablet only, clamped per map, so the same room was up to 1.2 stops darker there than on Ultra (School's
// canteen: meter +0.5, volume +1.5). The meter still reads the frame: the sun's visibility for the lens glare is its.
export const EXPOSURE = {
  image: false,
  centre: 4,             // extra weight of the middle of the frame (gaussian, see meterWeight)
  centreWidth: 14,       // falloff of the centre weight (larger = tighter spot)
  highClip: 1.5,         // stops above the reference a cell can pull the average
  shadowClip: 4,         // stops below the reference a cell can pull the average
  strength: 0.66,        // stops of correction per stop the scene is off the map's reference
  tauBright: 0.45,       // s, time constant when the scene got brighter (stopping down)
  tauDark: 1.4,          // s, time constant when the scene got darker (opening up)
  minEv: -1.4, maxEv: 1.6, // default clamp (a map's look `meter.range` or a weather's `meterRange` replaces it)
  night: [-0.5, 1.6],    // clamp at night: lamps cannot push the street under the readability floor
  // Maps that had no meter of their own: reference mean luminance of the authored exposure (spawn views)
  // a number is the reference; an object may also cap the clamp (School's shaded courts lifted flat at +1 stop)
  refs: { school: { ref: 0.24, range: [-1.4, 0.5] }, peak: 0.16 },
};

// Lens character of the graded tiers (final pass).
export const LENS_LOOK = {
  grain: 0.022,          // amplitude of the per-pixel grain at mid-grey (display-referred)
  grainShadow: 0.25,     // share of it left at black and at white (grain peaks in the mid-tones)
  vignette: 0.12,        // corner darkening (was .33)
  ca: 0,                 // no chromatic aberration
  ghosts: false,         // lens ghosts and the sun streak of src/lens_glare.js stay off; the veil remains
};

// Local exposure (src/local_exposure.js): stops of correction per stop a region of the frame is below / above the
// frame's average, past a dead band of `dead` stops (an ordinary shadow on sunlit ground, a stop or so under the
// average, keeps its depth: what opens up is the shed seen through its door and the back of an arcade), and the most
// it may open up / stop down. edge: stops between a pixel and the blur round it over which the pixel's own level
// takes over (edgeK of it). darkFrom / darkTo: log2 of the exposed frame average over which the shadow lift fades in,
// so a night frame keeps its darkness (mid-grey 0.18 is -2.5).
// ref: by day, the exposed luminance a dark frame's regions are measured against instead of the frame's own average
// (a stop under mid-grey: a view wholly in open shade is opened toward it, a sunlit one is above it and unchanged);
// day: share of the map's clear sun over which that comes into force (under cloud and at night it is off).
export const LOCAL = { ref: 0.09, day: [0.35, 0.75], shadows: 0.6, highlights: 0.25, dead: [1.0, 0.5], maxUp: 1.5, maxDown: 0.6, edge: [1.2, 3.2], edgeK: 0.75, darkFrom: -6.5, darkTo: -4.2,
  moment: [0.4, 0.5] }; // the kill moment: share of colour taken out, corner darkening, at full slow motion
