// Central's look, per quality tier. Every heavy effect has a switch (0 = off) and a cheaper setting; the
// numbers are stepped down only where a measurement asked for it.
//   mirrorWidth  planar reflection of the street in the wet road, px (the target follows the aspect ratio)
//   mirrorEvery  frames between redraws of that reflection
//   mistSteps    samples of the sun-shaft march through the shadow map (src/pier_air.js)
//   interiors    1 = rooms behind the glass are ray-cast (parallax), 0 = flat tint
//   detail       1 = close-range façade and road detail (cracks, covers, drip stains), 0 = broad terms only
//   shadowReach  metres up-sun from which towers still cast into the block (0 = the play area's own casters only)
//   shadowSize   sun shadow map, px (undefined = the tier's own); the low sun stretches every texel threefold
//   extras       1 = the second lot of leaf cards, small boughs and the street dressing are drawn (meshes tagged hkExtra)
//   nearCut      metres beyond which a map cell's small dressing and fine leaf sprays are not drawn (0 = never drawn; src/hk_near.js)
//   grain        1 = the road's aggregate specks, binder mottling and sheen break-up (src/hk_surface.js), 0 = the plain sheet
//   farDetail    1 = the far field of a tower whose bays are under a pixel: striped floors and mottled panes (src/hk_cladding.js), 0 = one tone
//   highDetail   1 = close structural detail: stair handrails and balusters, footbridge soffit ribs and lights, arcade beams (hkHigh meshes), 0 = hidden
//   life         1 = birds, vent steam and banners (src/hk_life.js)
//   aoScale / aoSamples / bloomScale: the post chain's settings for this map (null = the tier's own)
const full = Object.freeze({ nearCut: 95, life: 1, extras: 1, shadowSize: 2048, shadowReach: 520, mirrorWidth: 640, mirrorEvery: 2, mirrorMips: 1, wetTaps: 3, ripples: 1, lens: 2, mistSteps: 8, interiors: 1, detail: 1, grain: 1, farDetail: 1, highDetail: 1, aoScale: 0.44, aoSamples: 8, bloomScale: 0.7 });
// iPad tier, measured at 1180x820 dpr 2: the reflection redrawn every other frame and the
// tier's own AO and bloom budget instead of the map's richer one took about 1.4 ms each off the frame.
const tablet = Object.freeze({ ...full, nearCut: 60, shadowSize: undefined, mirrorWidth: 512, mirrorEvery: 2, mirrorMips: 0, wetTaps: 1, ripples: 0, lens: 1, mistSteps: 4, grain: 0, farDetail: 0, highDetail: 0, aoScale: undefined, aoSamples: 6, bloomScale: undefined });
const reduced = Object.freeze({ nearCut: 40, life: 1, extras: 0, shadowReach: 260, mirrorWidth: 384, mirrorEvery: 2, mirrorMips: 0, wetTaps: 1, ripples: 0, lens: 0, mistSteps: 4, interiors: 1, detail: 1, grain: 1, farDetail: 1, highDetail: 0, aoScale: 0.3, aoSamples: 6, bloomScale: 0.35 });
const basic = Object.freeze({ nearCut: 0, life: 0, extras: 0, shadowReach: 0, mirrorWidth: 0, mirrorEvery: 1, mirrorMips: 0, wetTaps: 0, ripples: 0, lens: 0, mistSteps: 0, interiors: 0, detail: 0, grain: 0, farDetail: 0, highDetail: 0 });
const ultra = Object.freeze({ ...full, mistSteps: 0, aoScale: undefined, aoSamples: undefined, bloomScale: undefined });
// Measurement switches; empty in play.
export const centralTune = {};
export function centralEffects(tier) {
  const base = tier === 'high' ? full : tier === 'tablet' ? tablet : tier === 'ultra' ? ultra : tier === 'medium' ? reduced : basic;
  for (const k in centralTune) return { ...base, ...centralTune };
  return base;
}
