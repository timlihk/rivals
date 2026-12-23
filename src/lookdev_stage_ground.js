// Stage `ground`: a 40 m strip of every ground and deck material (the shared library's floors plus any ground-class
// material of the chosen map), side by side, with a few boxes on each strip casting shadows. `sun` looks into the
// sun (sun in frame, grazing light, reflections), `back` has it behind the camera; `strip:<name>` are close-ups.
import { addGround, neutralMaterial, matchAttributes } from './lookdev_world.js';
import { harvestMaterials } from './lookdev_harvest.js';
import { sunCams } from './lookdev_cam.js';
import { boxGeo } from './geo.js';

const SUN_FOV = 75, CLOSE = { x: 1, look: 4.5, y: 1.5, dz: 2.2 }; // close-ups sit in the box-free span x 0.5..5.9
const LEN = 40, W = 2.6, GAP = 0.3, THICK = 0.03, MAX_STRIPS = 14, EYE = 1.7;
const LIBRARY = ['M.floor', 'M.asphalt', 'M.planks', 'M.tread', 'M.sand', 'M.gravel', 'M.cobble', 'M.stone', 'M.brick'];
const BOXES = [[-14, 1], [-3, 2], [9, 1.2], [15, 0.6]]; // [x, size] per strip, shifted along each strip

function pickStrips(ctx) {
  const { list } = harvestMaterials(ctx.game, ctx.mapKey);
  const byName = new Map(list.map((e) => [e.name, e]));
  const lib = LIBRARY.map((n) => byName.get(n)).filter(Boolean);
  const extra = list.filter((e) => e.cls === 'ground' && !LIBRARY.includes(e.name));
  // Give the active map's deck the first strip; a long library of shared
  // floors would otherwise displace it from the gallery entirely.
  if (ctx.mapKey === 'town') {
    const paving = ['town/setts','town/flags','town/ashlar'].map(name=>byName.get(name)).filter(Boolean);
    return [...paving,...lib,...extra.filter(e=>!paving.includes(e))].slice(0,MAX_STRIPS);
  }
  const deck = ctx.mapKey === 'pier' && byName.get('Pier deck');
  return (deck ? [deck, ...lib, ...extra.filter(e => e !== deck)] : [...lib, ...extra]).slice(0, MAX_STRIPS);
}

export const stage = {
  name: 'ground',
  world(ctx, b) {
    addGround(b);
    const strips = pickStrips(ctx), n = strips.length;
    ctx.strips = strips.map((e, i) => ({ e, z: ((n - 1) / 2 - i) * (W + GAP) }));
    for (const [i, s] of ctx.strips.entries()) {
      const g = boxGeo(LEN, THICK, W, 0, 0, THICK / 2, s.z);
      g.translate(0, THICK / 2, s.z);
      b.add(s.e.mat, matchAttributes(g, s.e.attrs));
      for (const [x, size] of BOXES) {
        const bx = x + ((i * 3.7) % 5) - 2.5;
        b.box(neutralMaterial(), bx, THICK + size / 2, s.z, size, size, size);
      }
    }
  },
  setup(ctx) {
    for (const s of ctx.strips) ctx.ui.label(s.e.name + (s.e.placeholder ? ' (not loaded on ' + ctx.mapKey + ')' : ''), s.e.source + ' | ' + s.e.cls, [-LEN / 2 + 1.5, 0.35, s.z], 24);
  },
  cams(ctx) {
    const L = ctx.game.lighting, sun = L.sunDir.toArray();
    const sc = sunCams(sun, [0, 0, 0], 26, EYE, SUN_FOV);
    const span = ctx.strips.length * (W + GAP);
    const close = ctx.strips.map((s) => ({ id: 'strip:' + s.e.name.replace(/^M\./, ''), pos: [CLOSE.x, CLOSE.y, s.z + CLOSE.dz], look: [CLOSE.look, 0, s.z], fov: 45, note: s.e.source }));
    return [
      { id: 'sun', ...sc.sun, fov: SUN_FOV, labels: false, note: 'into the sun' },
      { id: 'back', ...sc.back, fov: 50, labels: false, note: 'sun behind the camera' },
      { id: 'top', pos: [-LEN / 2 - 6, span * 0.55 + 4, span * 0.55 + 4], look: [0, 0, 0], fov: 50, note: 'all strips' },
      ...close,
    ];
  },
  info: (ctx) => ({ strips: ctx.strips.map((s) => s.e.name), placeholders: ctx.strips.filter((s) => s.e.placeholder).map((s) => s.e.name), sunDir: ctx.game.lighting.sunDir.toArray().map((v) => +v.toFixed(3)) }),
  list: (ctx) => ctx.strips.map((s) => s.e.name),
};
