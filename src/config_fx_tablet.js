// Proposed caps for the 'tablet' graphics tier (an iPad-class tablet) for every
// pooled effect of the FX and destruction areas. The tier itself is not ours to add (src/config_render.js);
// this file is the data behind the design notes and the tier fallback of the modules that own the pools.
// The rule is: a tablet sits between low and medium everywhere, because it shades ~2 MPix with the post
// chain on a tiled mobile GPU, where fill rate - not draw calls - is the budget.
//   particles   PARTICLES.cap (src/config_gunfeel.js)      low 220 / medium 400   -> 300
//   decals      DECALS.cap per impact material             low  16 / medium  32   ->  24
//   casings     CASINGS.pool                               low  24 / medium  48   ->  32
//   impactScale IMPACT_SCALE.quality (recipe size)         low 0.5 / medium 0.75 -> 0.6
//   debris      DESTRUCT.flyingLimit / debrisTier          low  48 / medium  96   ->  72 / 0.35
//   cracks      DESTRUCT.crackDecals (one shared pool)     fixed 160             ->  96
//   rubble      DESTRUCT.rubblePerProp (per broken prop)   fixed 7               ->   5
//   tracers     src/fx.js tracer pool                      fixed 24              ->  16
//   wisps       barrel-heat smoke, all shooters (puffs/s)  336 at 24 hot shooters -> 40 on a tablet
//   scorch      src/fx.js scorch decal pool                fixed 16              ->   8
//   atmos       WEATHER.quality multiplier (src/config.js) low 0.35 / medium 0.6 -> 0.45
// Read today: casings, impactScale and wisps (no entry in their config, so the tablet used to fall through
// to *high*). The rest is the proposal for the owners of those config files; a config value always wins,
// see tierValue() below.
export const FX_TABLET = {
  particles: 300,
  decals: 24,
  casings: 32,
  impactScale: 0.6,
  debris: { flyingLimit: 72, tier: 0.35 },
  cracks: 96,
  rubble: 5,
  tracers: 16,
  wisps: { low: 20, tablet: 40, medium: 56, high: 90, ultra: 130 }, // puffs/s of barrel-heat smoke, all shooters
  scorch: 8,
  atmos: 0.45,
  ricoSparks: 6,   // sparks thrown along a bounce, between low (4) and medium (8)
  ricoFrame: 32,   // those sparks per frame, between low (18) and medium (52)
};

// The cap a table in the configs gives for a quality preset. A table that has no entry for the preset must
// never hand it the tier above (tablet used to read the *high* cap: 72 spent cases instead of 24-48), so:
// the table's own value, else the tablet proposal above, else the midpoint of low and medium, and only then
// the nearest tier that exists. Rounded for caps, exact for scales.
export function tierValue(table, q, tablet, round = true) {
  let v;
  if (table && table[q] !== undefined) v = table[q];
  else if (q === 'tablet') {
    const lo = table && table.low, mid = table && table.medium;
    if (typeof tablet === 'number') v = tablet;
    else if (typeof lo === 'number' && typeof mid === 'number') v = (lo + mid) / 2;
    else v = typeof mid === 'number' ? mid : lo;
  } else v = table && (table.high !== undefined ? table.high : table.medium !== undefined ? table.medium : table.low);
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) v = 0;
  return round ? Math.round(v) : v;
}

// convenience for the integer caps (pools, counts)
export const tierCap = (table, q, tablet) => tierValue(table, q, tablet, true);
