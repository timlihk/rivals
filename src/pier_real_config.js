// Harbour Pier scanned surfaces. Pure data: no THREE, no DOM. Registered in src/real_maps.js; sampled by the
// pier's own material bodies (src/pier_apron.js, src/pier_finish.js, src/pier_surface.js, src/pier_boxpaint.js)
// through the snippets of src/pier_real_glsl.js, bound per family by src/pier_materials.js.
// Until a pack arrives (and always under ?real=0, on low and in the single-file build) every family draws its
// procedural look. Collision, navigation and the light never depend on a scan.

// Pack layout per tier, in load order: what the match starts on, then the steel around it.
export const PIER_REAL_GROUPS = Object.freeze({
  deck: ['prdeck', 'prwood', 'prwall'],
  steel: ['prbox', 'prrust', 'prhull'],
});

// Per surface: tile (m the scan covers), mean (linear colour the scan's albedo is brought to; [1, 1, 1] makes it
// a detail ratio over the family's own colour), hue (share of the scan's own hue kept), normal strength,
// roughness range (ORH green mapped into it), parallax depth (m; the pier uses none).
// prbox is a real container side: seven pressed flutes across its 1.94 m.
export const PIER_SURFACES = Object.freeze({
  prdeck: { tile: 3.0, mean: [1, 1, 1], hue: 0, normal: 0.9, rough: [0.55, 0.95], depth: 0 },
  prwood: { tile: 1.5, mean: [1, 1, 1], hue: 0, normal: 0.8, rough: [0.6, 0.95], depth: 0 },
  prwall: { tile: 3.0, mean: [1, 1, 1], hue: 0.2, normal: 0.9, rough: [0.6, 0.95], depth: 0 },
  prbox: { tile: 1.94, mean: [1, 1, 1], hue: 0, normal: 1.0, rough: [0.3, 0.75], depth: 0 },
  prrust: { tile: 2.0, mean: [0.107, 0.075, 0.058], hue: 1, normal: 0.7, rough: [0.55, 0.98], depth: 0 },
  prhull: { tile: 1.5, mean: [1, 1, 1], hue: 0, normal: 0.8, rough: [0.35, 0.85], depth: 0 },
});

// Which scans each pier family samples (src/pier_materials.js `bodies`).
export const PIER_REAL_FAMILY = Object.freeze({
  deck: ['prdeck'],
  timber: ['prwood'],
  crate: ['prwood'],
  mineral: ['prwall'],
  paint: ['prhull', 'prrust'],
  corr: ['prbox', 'prrust'],
  stack: ['prbox', 'prrust'],
});

// Tuning of the snippets. flutes: pressed flutes across the container scan; deckPitch: flute pitch (m) of the
// deck boxes' own sheet (src/props_container.js); phase: where the scan's first flute starts, in flutes.
export const PIER_BOX = Object.freeze({ flutes: 7, deckPitch: 0.25, phase: 0.05, wear: 0.85 });

// Painted steel: the scans' relief fades out between these on-screen footprints (metres of surface a pixel,
// summed over both screen axes): about 12 m to 30 m away at 900 lines.
export const PIER_RELIEF_FADE = Object.freeze([0.02, 0.05]);
