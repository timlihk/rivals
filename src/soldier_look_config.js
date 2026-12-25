// Tunables of the soldier's face, skin, eyes, goggles and kit colours (soldier_face.js bakes the atlas,
// soldier_look.js gives each soldier his variant, soldier_look_shader.js shades them).
// Pixel values are in the source sheets' own pixels (head 512, body 1024) unless a comment says otherwise.

// Eyeballs: the two skinned eye meshes share one small island of the head sheet (centre, radius). They are moved
// to a patch of their own in the atlas, `zoom` times larger, and painted there (soldier_face.js eyeTexel).
export const EYE = {
  bones: /_[LR]Eye$/, weight: 0.5,
  centre: [135, 477.4], radius: 32, zoom: 3,
  iris: 8.6, pupil: 3.1, limbal: 1.3,
  sclera: [0.55, 0.52, 0.50], rim: [0.42, 0.25, 0.22], // white of the eye; the blood-shot part under the lids
  irisOuter: [0.14, 0.08, 0.04], irisInner: [0.31, 0.19, 0.08], ring: [0.06, 0.04, 0.03],
  glint: { at: [0.6, -4.3], r: 1.7, k: 0.8 }, // the sky's reflection, painted (the lit one comes from the shader)
  rough: 0.07, glass: 0.4, // glass: its share of the lens's extra reflection (a white of the eye must not glow)
  lid: 0.5, // brightness left at the top of the patch, under the upper lid
};

// Goggle lens on the head sheet: a rounded box with the nose notch cut out, dark tinted glass.
export const LENS = {
  box: [113, 387, 273, 429], corner: 11, notch: { x: 192, y: 403, half: 5, slope: 0.8 },
  tint: [0.045, 0.05, 0.055], keep: 0.22, rough: 0.06, gasket: 0.085,
};

// Skin: where it is on the head sheet (the head island without the mouth interior), how the colour sheet is
// sharpened and broken up, its roughness (oilier on the bright high points) and the relief taken from it.
export const SKIN = {
  island: { vMax: 0.66, mouth: [0.19, 0.575], dark: [0.07, 0.15] }, // dark: sRGB value range over which hair gives way to skin
  sharpen: 0.5, pores: 0.05, mottle: 0.035,
  rough: 0.52, roughNoise: 0.12, oil: 0.10,
  relief: 1.8,
};

// The men: head 0 is the scanned face of assets/soldier.glb; the others come from assets/soldier_faces.webp (built
// by tools/soldier-faces.py: the head islands of five more avatars of the same library, which share the head's
// topology and sheet layout), `cols` tiles of `tile` pixels a row. Each has a 512 px slot of its own in the atlas
// (`slots`: its corner, in full-size atlas pixels); a soldier's head island reads the slot of his head number.
export const HEADS = {
  file: 'soldier_faces.webp', tile: [512, 344], cols: 3,
  slots: [[1536, 1024], [0, 1536], [512, 1536], [1024, 1536], [1536, 1536]],
};

// Face bones (src/soldier_face_rig.js). blink: lid travel (m, upper and lower), closing and opening times and the
// gap between blinks (s), rest = 1/s a fallen man's eyes close. mouth: jaw drop (m) when hit, closing at mouthRate
// 1/s; slack: share of it on a fallen man.
export const FACE = {
  blink: { top: 0.0085, low: 0.002, close: 0.07, open: 0.13, gap: [1.8, 5.5], rest: 5 },
  mouth: 0.006, slack: 0.5, mouthRate: 7,
};

// The goggles on the helmet: the parts of the head's primitive above this bind height (m) that are not the head
// island. Some men go without them (src/soldier_look.js outfitOf).
export const GOGGLES = { above: 1.72 };

// What differs from man to man besides his face (the ordinary soldier only; the co-op kinds keep their kit).
// vest: the second colour of the load-bearing vest (thread colour, share over the scan), worn by every other man;
// helmet: a plain olive cover instead of the camouflage one; gloves: the dark pair (albedo scale) worn by the men
// of the odd cloth shades.
export const OUTFIT = { vest: [0.10, 0.125, 0.07, 0.88], helmet: [0.10, 0.115, 0.065, 0.9], gloves: 0.34 };

// The load-bearing vest: every island of the uniform sheet inside this box of the sheet (u0, v0, u1, v1).
export const VEST = { box: [286 / 1024, 112 / 1024, 738 / 1024, 740 / 1024], material: 'sm002_body' };

// Kit colours by kind (the order is the wire-free index stored per vertex). cloth / vest / helmet: linear colour
// of a mid-value thread and the share of it over the scan (0 = the scan as it is); dye: share of the far team
// dye this kind's torso takes (a dark armour stays dark at range, the helmet and bands carry the team).
const scan = [0, 0, 0, 0];
export const KIT = {
  kinds: ['soldier', 'rusher', 'marksman', 'pilot', 'leader', 'heavy'],
  looks: {
    soldier: { cloth: scan, vest: [0.185, 0.16, 0.095, 0.86], helmet: scan, dye: 1 },
    rusher: { cloth: [0.40, 0.31, 0.19, 0.9], vest: [0.36, 0.28, 0.17, 0.9], helmet: [0.085, 0.062, 0.042, 0.92], dye: 0.8 },
    marksman: { cloth: [0.07, 0.115, 0.045, 0.92], vest: [0.055, 0.085, 0.04, 0.92], helmet: [0.06, 0.10, 0.04, 0.92], dye: 0.45 },
    pilot: { cloth: [0.055, 0.06, 0.066, 0.92], vest: [0.075, 0.08, 0.085, 0.92], helmet: [0.56, 0.56, 0.53, 0.94], dye: 0.5 },
    leader: { cloth: [0.022, 0.023, 0.027, 0.95], vest: [0.30, 0.235, 0.14, 0.92], helmet: [0.30, 0.235, 0.14, 0.92], dye: 0.4 },
    heavy: { cloth: [0.15, 0.155, 0.16, 0.9], vest: [0.018, 0.019, 0.022, 0.96], helmet: [0.018, 0.019, 0.022, 0.96], dye: 0.3 },
  },
  shade: [0.3, 2.2], // thread colour x (a + b x the scan's own value): the scan's folds and seams stay
  spread: 0.24, // per-soldier brightness spread of the cloth (0.24 = 0.88 .. 1.12)
};

// Glass (eyes, goggle lens): extra share of the map's reflection and of the sun's highlight over the 4 % a
// plain dielectric returns, so a lens and an eye catch the light at match distances.
export const GLASS = { env: 2.6, sun: 6 };

// The scarf's share is 0: filmed at 5 m from the front it could not be told from the collar, so nobody wears it.
// Carried kit (src/soldier_kit.js): the share of ordinary soldiers who carry each piece, the pieces of the co-op
// kinds (bits in the order of PIECES: pack 1, radio 2, scarf 4, knee pads 8, belt kit 16; by index in KIT.kinds),
// sizes and places in the bind pose (m; x to his left, y to his back, z up), and the patch's colours (sRGB).
export const KIT_GEAR = {
  share: { pack: 0.45, radio: 0.3, scarf: 0, knee: 0.5, belt: 0.5 },
  kinds: [0, 24, 1, 0, 18, 9],
  pack: { size: [0.29, 0.15, 0.36], z: 1.2, sink: 0.035, taper: 0.14 },
  radio: { size: [0.075, 0.05, 0.16], x: 0.13, z: 1.3, whip: [0.035, 0.05, 0.44], whipR: 0.006 },
  scarf: { ring: 0.1, tube: 0.05, scale: [1.2, 1.3, 0.9], at: [0, -0.02, 1.565] },
  knee: { size: [0.062, 0.04, 0.085] },
  belt: { size: [0.21, 0.1, 0.13], z: 0.955 },
  dump: { size: [0.055, 0.13, 0.17], z: 0.8 },
  colours: { pack: [0.36, 0.33, 0.22], pouch: [0.3, 0.29, 0.2], strap: [0.2, 0.19, 0.14], buckle: [0.06, 0.06, 0.06],
    scarf: [0.6, 0.54, 0.4], scarfDark: [0.22, 0.21, 0.17], pad: [0.09, 0.09, 0.09], whip: [0.04, 0.04, 0.04] },
};
