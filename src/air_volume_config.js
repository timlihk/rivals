// Air you can see (src/air_volume.js): the numbers of the half-resolution march, per quality tier and per map.
// Looks only: nothing here is read by the simulation, the bots or the range rules (those keep `sightFog`).
//
// Tier: steps = samples along each view ray (the sun's shadow map and the baked sky visibility are read at
// every one); blur = taps each side of the depth-aware blur. A tier without an entry has no air pass and keeps
// the per-material march of src/pier_air.js.
export const AIR_TIERS = {
  high: { steps: 24, blur: 3 }, // 24: the shade of a gantry leg or a door frame is a lane a few samples wide (AIR.beam)
  medium: { steps: 10, blur: 3 },
  tablet: { steps: 12, blur: 3 },
};

// Shared shape of the march.
export const AIR = {
  // Shares of the per-map gains below that the pass adds. The height fog (src/gi_shader.js) already carries the air lit
  // by the sky on every tier, so at full strength this pass laid the same veil over the frame a second time: on High and
  // the tablet, not on Ultra (which has the fog and sun shafts only), 10 levels of grey-blue on the mean and 7 on the
  // darkest 5 %. What is left is what the fog cannot do: beams and shade.
  skyShare: 0.12,
  sunShare: 0.5,
  bias: 0.0006,        // sun shadow-map depth bias of an air sample (shadow-map depth units)
  nearDense: 0.35,     // share of linear spacing in the sample distances (the rest is quadratic: denser near the eye)
  lobes: [0.78, 0.25, 0.55], // Henyey-Greenstein g of the forward and the broad lobe, weight of the forward one
  phaseMax: 1.15,      // cap on the phase toward the sun (keeps the disc's surround from clipping)
  nearFrom: 4, nearTo: 80, // m, over which the sun term goes from a map's `near` gain to its `far` gain
  skyReach: 0.55,      // fraction of maxDist marched on sky pixels (sun beams only: the dome already is air lit by the sky)
  zSky: 60000,         // view distance written for sky pixels (fits a half float)
  zCap: 400,           // m, depths beyond this compare as equal in the blur and the upsample
  blurTol: 0.3,        // relative depth difference at which a blur tap has no weight
  upTol: 0.015,        // relative depth difference that halves an upsample tap
  wxMax: 3,            // most a weather preset's thicker fog multiplies the air's density
  // Sun shafts: a second, forward lobe of the sun's in-scattering that only the lit samples carry, so the shade a
  // door frame, a truss or a crane throws into the air shows as dark lanes in a bright one. It is the only part of
  // the air meant to be seen as light, so it has its own gain (the veil's share above stays what it was) and:
  //   g / max    Henyey-Greenstein g of the lobe and the cap on its phase: bright toward the sun, nothing across it
  //   from / to  m from the eye over which it fades in: the air between the eye and a soldier in a fight (most are
  //              inside 25 m) stays as clear as before; the beams stand behind and beside him
  //   gain       times the map's own `sun` gain (a map may scale it again with `beam`)
  //   sunFrom / sunFull: share of the map's clear-sky sun over which the shafts fade in (none under cloud)
  beam: { g: 0.72, max: 1.5, from: 7, to: 30, gain: 3.2, sunFrom: 0.35, sunFull: 0.8 },
};

// Per map (keyed like the look tables: src/pier_sky.js DAYLIGHT, src/hk_sky.js, src/namwai_sky.js, src/school_fx.js).
//   sigma     extinction per metre at the height y0
//   y0, scaleH, floor: density = floor + (1 - floor) * exp(-(y - y0) / scaleH)
//   maxDist   m marched; beyond it geometry fades analytically toward the horizon colour at `farHaze` of sigma
//   sun       gain on the sun's in-scattering (the physical value is 1); near / far: its gain close to the eye and far off
//             (School: near 0.3, its sun-side veil bleached a soldier at ~15 m; the other maps showed no visible
//             bleaching inside 25 m and keep 1.0)
//   amb       sky light scattered into the air, as a multiple of the fog (horizon) colour; ambTint colours it
//   shade     share of that sky light that still reaches air the sun does not (1 = shade is as hazy as sun)
//   indoor    extra density where the baked volume says the sky is hidden (dust under a roof); indoorAmb: sky light left there
//   beam      optional gain on the map's sun shafts (AIR.beam; 1 when absent)
//   horizon   gain on the horizon colour far geometry melts into (the fog colour, tinted by ambTint)
export const AIR_LOOKS = {
  // sea haze under a low sun: a warm veil into the light, blue-grey air between the stacks away from it
  // beam 0.75: the sun stands low in the deck's long axis, the full shafts veiled the far stacks
  pier: { sigma: 0.0075, y0: 0, scaleH: 6, floor: 0.3, maxDist: 150, farHaze: 0.5, sun: 0.27, near: 1.0, far: 0.7, beam: 0.75,
    amb: 0.9, ambTint: [0.9, 1, 1.12], shade: 0.55, indoor: 4, indoorAmb: 0.3, horizon: 0.9 },
  // wide river bridge: crisp river air with open cross-sightlines
  bridge: { sigma: 0.0062, y0: 0, scaleH: 10, floor: 0.32, maxDist: 160, farHaze: 0.42, sun: 0.25, near: 1.0, far: 0.7,
    amb: 0.82, ambTint: [0.92, 1, 1.10], shade: 0.58, indoor: 3, indoorAmb: 0.3, horizon: 0.9 },
  // container port mole: harbour air across the quays and dust under the cargo shed roof
  port: { sigma: 0.0068, y0: 0, scaleH: 8, floor: 0.32, maxDist: 160, farHaze: 0.45, sun: 0.26, near: 1.0, far: 0.7,
    amb: 0.85, ambTint: [0.90, 1, 1.12], shade: 0.56, indoor: 3.5, indoorAmb: 0.32, horizon: 0.9 },
  // warm dust hanging in the streets
  town: { sigma: 0.009, y0: 0, scaleH: 7, floor: 0.3, maxDist: 150, farHaze: 0.5, sun: 0.26, near: 1.0, far: 0.7,
    amb: 0.85, ambTint: [1.02, 1, 0.97], shade: 0.6, indoor: 4, indoorAmb: 0.3, horizon: 0.9 },
  // humid street canyon: tall air (the towers fade upward too); the sun stands in the street's axis, so its gain is low
  hkcentral: { sigma: 0.007, y0: 0, scaleH: 14, floor: 0.4, maxDist: 170, farHaze: 0.55, sun: 0.12, near: 1.0, far: 0.6,
    amb: 0.8, ambTint: [0.9, 1, 1.1], shade: 0.55, indoor: 3, indoorAmb: 0.3, horizon: 0.9 },
  // humid afternoon, high sun: a cool, even veil
  namwai: { sigma: 0.008, y0: 0, scaleH: 12, floor: 0.35, maxDist: 160, farHaze: 0.55, sun: 0.25, near: 1.0, far: 0.8,
    amb: 0.72, ambTint: [0.9, 1, 1.1], shade: 0.6, indoor: 3, indoorAmb: 0.3, horizon: 0.92 },
  // after a shower on the hillside: thinner air, the far slope keeps its shape
  school: { sigma: 0.0058, y0: 0, scaleH: 10, floor: 0.35, maxDist: 160, farHaze: 0.22, sun: 0.25, near: 0.3, far: 0.7,
    amb: 0.68, ambTint: [0.88, 1, 1.12], shade: 0.6, indoor: 3, indoorAmb: 0.3, horizon: 0.8 },
  // sea air over a headland in late light: thin, so the far terraces and the water keep their shape
  oceanpark: { sigma: 0.0062, y0: 0, scaleH: 12, floor: 0.35, maxDist: 170, farHaze: 0.4, sun: 0.24, near: 1.0, far: 0.7,
    amb: 0.8, ambTint: [0.9, 1, 1.12], shade: 0.58, indoor: 3, indoorAmb: 0.3, horizon: 0.9 },
  // Victoria Peak ridge: crisp high-elevation air looking down across Central, Victoria Harbour & Kowloon
  // (round 7: march 180 -> 110 m and farHaze 0.18 -> 0.03: the veil over everything below the lookout lifted the
  // city's blacks to mid grey; the backdrop's own haze, PEAK_HAZE in src/peak_hill_config.js, carries the distance)
  peak: { sigma: 0.0019, y0: 0, scaleH: 18, floor: 0.25, maxDist: 110, farHaze: 0.03, sun: 0.30, near: 1.0, far: 0.60,
    amb: 0.76, ambTint: [0.9, 1, 1.14], shade: 0.56, indoor: 1.6, indoorAmb: 0.46, horizon: 0.88 },
};
