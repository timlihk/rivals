// Tunables for world surfaces: surface-detail presets (src/surface_detail.js), extra photo tiles,
// ground blends, water and lit windows (src/materials_world.js).
export const SURFACE = {
  // macro: tone variation, grime: wall-foot band, streak: vertical streaks, dust: on upward faces,
  // anti: anti-tiling (only for textures with no regular pattern); wide: tone drift over several metres for the
  // regular ones, which repeat visibly without it; sheen: roughness drift in patches on floors; rust: streaks and
  // the foot band turn to rust on painted steel; tier: the foot band repeats at this height (m; one container)
  presets: {
    ground: { macro: 1, grime: 0, dust: 0, streak: 0, anti: true, sheen: 1 },
    groundPattern: { macro: 0.8, grime: 0, dust: 0, streak: 0, anti: false, wide: 0.8, sheen: 0.7 },
    wall: { macro: 0.7, grime: 1, dust: 0.5, streak: 1, anti: true },
    masonry: { macro: 0.6, grime: 1, dust: 0.5, streak: 0.8, anti: false, wide: 1 },
    metal: { macro: 0.5, grime: 0.6, dust: 0.6, streak: 1, anti: true, rust: 0.6 },
    corrugated: { macro: 0.5, grime: 0.8, dust: 0.6, streak: 1, anti: false, rust: 1, tier: 2.59 },
    timber: { macro: 0.5, grime: 0.6, dust: 0.4, streak: 0.4, anti: false },
    roof: { macro: 0.7, grime: 0, dust: 0, streak: 0.5, anti: false },
  },
  // Contact patches under small props (src/contact_blobs.js). Sizes in metres. A box qualifies up to maxSide wide
  // and from minHeight tall; thin long ones (fence panels) are left out. reach: how far the box may hang above /
  // sink below its support. core / wide: darkening right at the foot (within coreW) and over the padded halo.
  contact: {
    max: 1500, maxSide: 2.6, minSide: 0.1, minHeight: 0.12, thin: 0.12, thinLong: 0.6, reach: [0.05, 0.25],
    pad: [0.16, 0.5], padK: 0.4, core: 0.40, coreW: 0.10, wide: 0.36, withAO: 0.5, lift: 0.012, fade: [32, 55],
  },
  windowGlow: ['0.25', '0.45'], // lit-window emission at night: base + random extra per window (GLSL floats)
  roofTint: [0.66, 0.5, 0.44], // multiplier on the clay roof tiles (sRGB)
  water: { color: [0.03, 0.085, 0.1], roughness: 0.06, metalness: 0.15, normal: 0.55 },
  // Procedural shoreline contact (REALGEO Item 11): animated meniscus/foam collar on water and glossy dark
  // wet tidal band on quay walls, pilings, hulls, fountain rims, nullah channels and lagoon rims (0 extra samplers).
  shoreline: {
    tideBandH: 1.05, tideAlgaeH: 0.48, tideDark: 0.62, tideRough: 0.18, tideSaltH: 0.14, tideSaltK: 0.24,
    portWaterY: -2.1, portQuayZ: 46.8, portQuayX: 74.0, portShipZ: 65.0, portShipX: 18.0, portShipHalf: [84.0, 12.0],
    bridgeWaterY: -14.0, bridgePierX: 22.0, bridgePierHalf: [1.7, 14.6], bridgeBankX: 41.2,
    meniscusW: 0.42, foamW: 1.85, meniscusK: 0.72, foamK: 0.54, foamRough: 0.72,
    pierWaterY: -1.6, pierMeniscusW: 0.36, pierMeniscusK: 0.68, pierPileStep: 6.0, pierPileR: 0.22, pierHullTideH: 0.95,
    fountainInnerR: 2.176, fountainPedR: 0.60, fountainMeniscusW: 0.16, fountainMeniscusK: 0.60, fountainTideH: 0.13,
    nullahBankFoamW: 0.28, nullahBankFoamK: 0.60, nullahTideH: 0.42,
    lagoonWaterY: 18.57, lagoonMeniscusW: 0.40, lagoonMeniscusK: 0.82, lagoonTideH: 0.38,
  },
  // Low-sun light-leak & gable/eave gap seals (REALGEO Item 2): visual-only subterranean wall skirts and
  // roof/gable closure strips so low sun never slips under walls or through hut/shed roofs (0 collider change).
  lightSeal: {
    skirt: 0.45, overlap: 0.04, inset: 0.002, wallPlinthH: 0.05, wallPlinthOut: 0,
    hutPitch: 0.42, hutEaveH: 0.16, hutRidgeW: 0.24, hutRidgeH: 0.14, hutGableOver: 0.04,
    pierGableOver: 0.002, pierGableRise: 0.64,
    shedEaveH: 0.28, shedRidgeW: 0.62, shedRidgeH: 0.26, shedGableOver: 0.06,
  },
};
