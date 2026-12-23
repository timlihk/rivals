// Linear target scales. A zero budget disables that pass. Ultra supplies its own AO,
// bloom and volumetrics. Mirror sizes are independent of the main render target.
//   lamps   downlights evaluated in the surface shaders (0 = none)
//   bounce  light returned from the sunlit boards onto uprights (0 = off)
//   detail  1 = close-range paint terms (dents, scores)
//   wetTaps mirror samples on the wet apron (1 = one blurred tap); ripples: rain rings near the eye
//   lens    camera artefacts of the final pass (veiling glare, flare, dirt): 0 off, 1 glare only, 2 all
const look = { lamps: 8, bounce: 1, detail: 1, wetTaps: 3, ripples: 1, lens: 2 };
const full = Object.freeze({ ...look, mirrorWidth: 576, mistSteps: 8, aoScale: .44, aoSamples: 8, bloomScale: .55 });
const reduced = Object.freeze({ lamps: 4, bounce: 1, detail: 0, mirrorWidth: 320, mistSteps: 4, aoScale: .30, aoSamples: 6, bloomScale: .35 });
const basic = Object.freeze({ lamps: 0, bounce: 1, detail: 0, mirrorWidth: 0, mistSteps: 0 });
const ultra = Object.freeze({ ...basic, ...look, mirrorWidth: full.mirrorWidth });
// Rain puddles only need the silhouettes of nearby actors. Keep their target below the basin budget.
export const puddleWidth = 288;
const tablet = Object.freeze({ ...full, wetTaps: 1, ripples: 0, lens: 1 });
export function pierEffects(tier) {
  if (tier === 'high') return full;
  if (tier === 'tablet') return tablet;
  if (tier === 'ultra') return ultra;
  if (tier === 'medium') return reduced;
  return basic;
}
