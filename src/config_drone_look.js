// Look of the spy drone: the paint, the texture atlas and the baked occlusion. Visual only; what
// the drone does and how big it is lives in config_specials.js.

// Texture atlas, N x N pixels, one set for the whole drone (colour, normal, roughness + metalness).
//   rect   [x, y, w, h] in pixels
//   px     pixels per metre for parts that lay the cell on by size (absent: the cell is always fitted to its part)
//   rough, metal   base finish; grain, mott, wear: strength of the fine texture, the blotches and the scratches
// Swatches are near white: the part's paint is its vertex colour. shell, batt, nade and ammo carry their print.
export const ATLAS = Object.freeze({
  N: 1024,
  cells: Object.freeze({
    shell:   { rect: [0, 0, 512, 512], rough: 0.66, metal: 0, grain: 0.30, mott: 0.11, wear: 0.5 },
    paint:   { rect: [512, 0, 256, 256], px: 1500, rough: 0.66, metal: 0, grain: 0.30, mott: 0.11, wear: 0.5 },
    carbon:  { rect: [768, 0, 256, 256], px: 1800, rough: 0.40, metal: 0, grain: 0.05, mott: 0.12, wear: 0.4 },
    poly:    { rect: [512, 256, 256, 256], px: 1500, rough: 0.74, metal: 0, grain: 0.55, mott: 0.22, wear: 0.6 },
    alu:     { rect: [768, 256, 256, 256], px: 1500, rough: 0.40, metal: 0.85, grain: 0.10, mott: 0.18, wear: 0.7 },
    steel:   { rect: [0, 512, 256, 256], px: 1500, rough: 0.62, metal: 0.55, grain: 0.28, mott: 0.30, wear: 1.0 },
    batt:    { rect: [256, 512, 256, 256], rough: 0.62, metal: 0, grain: 0.40, mott: 0.20, wear: 0.6 },
    nade:    { rect: [512, 512, 256, 128], rough: 0.62, metal: 0.05, grain: 0.35, mott: 0.30, wear: 0.9 },
    shroud:  { rect: [512, 640, 256, 128], rough: 0.62, metal: 0.55, grain: 0.25, mott: 0.30, wear: 0.9 },
    winding: { rect: [768, 512, 256, 64], rough: 0.42, metal: 0.75, grain: 0.05, mott: 0.15, wear: 0 },
    bell:    { rect: [768, 576, 256, 64], rough: 0.38, metal: 0.85, grain: 0.08, mott: 0.15, wear: 0.5 },
    brake:   { rect: [768, 640, 128, 128], rough: 0.64, metal: 0.55, grain: 0.20, mott: 0.30, wear: 0.8 },
    fins:    { rect: [896, 640, 128, 128], rough: 0.50, metal: 0.70, grain: 0.12, mott: 0.20, wear: 0.4 },
    bellTop: { rect: [0, 768, 128, 128], rough: 0.36, metal: 0.85, grain: 0.06, mott: 0.12, wear: 0.4 },
    lens:    { rect: [128, 768, 128, 128], rough: 0.08, metal: 0, grain: 0, mott: 0, wear: 0 },
    irLens:  { rect: [256, 768, 128, 128], rough: 0.14, metal: 0.55, grain: 0, mott: 0, wear: 0 },
    ammo:    { rect: [384, 768, 128, 128], rough: 0.60, metal: 0.10, grain: 0.30, mott: 0.28, wear: 0.9 },
    rubber:  { rect: [512, 768, 128, 128], px: 1500, rough: 0.90, metal: 0, grain: 0.45, mott: 0.25, wear: 0.1 },
    mark:    { rect: [640, 768, 128, 128], px: 1500, rough: 0.58, metal: 0, grain: 0.22, mott: 0.16, wear: 0.7 },
  }),
});

// Paint (sRGB). Swatch cells multiply by these; TEAM is the identification paint of blue and red.
export const PAINT = Object.freeze({
  shell: 0x8d9084, poly: 0x3d4043, carbon: 0x3d4144, alu: 0xa9adb0, aluDark: 0x4b5054, steel: 0x54585b,
  steelWorn: 0x7b8083, copper: 0xb8713f, rubber: 0x232425, white: 0xffffff, cable: 0x1a1b1c, olive: 0x50543f,
  brass: 0xc79a55, port: 0x121314,
});
export const TEAM = Object.freeze([0x1f9dff, 0xff3a26]);

// Occlusion baked into the vertex colours: rays per vertex, their length (m), the grid the parts are drawn into
// (m per cell), and the darkest shade a fully covered vertex keeps.
export const AO = Object.freeze({ rays: 24, reach: 0.055, cell: 0.004, floor: 0.36 });

// Motion-blurred rotor disc: pixels across, the blades' mean cover at the root and the tip, and the two smears
// where the shutter catches the blades (their half width in radians and strength).
export const ROTOR = Object.freeze({ N: 128, root: 0.60, tip: 0.36, smear: 0.42, smearWidth: 0.30, colour: 0x121415 });
