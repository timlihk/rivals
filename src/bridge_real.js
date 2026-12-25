// Iron Bridge: its own copy of the material library, every surface a scan-layered copy (src/scan_layer.js, the
// layers of src/port_real.js). Painted steel takes scanned paint wear and rust in place of the library photo's
// repeating streaks; the carriageway, the concrete and the river banks take a scan in place of the photo under
// their own tint, grime, tide band and decals. Tinted copies (src/material_tint.js) and the desktop-only copies
// (src/bridge_tier.js) share the layered material's hooks, so they are layered too.
import { scanCopy, scanLayer, layerable } from './scan_layer.js';
import { plateLayer, photoLayer } from './port_real.js';
import { liteTier } from './props_port.js';
import { BRIDGE_RUST, BRIDGE_WATER } from './bridge_real_config.js';
import { waterMaterial } from './water_layer.js';

const libraries = new WeakMap();
export function bridgeMaterials(base) {
  if (!layerable(base)) return base;
  const lite = liteTier(), key = lite ? 'lite' : 'full', made = libraries.get(base) || {}; // tablet and low: plain tiling
  if (made[key]) return made[key];
  const plate = plateLayer({ plate: 'bgsteel', rust: 'bgrust', share: BRIDGE_RUST.share.toFixed(2), tag: 'bgplate', wear: BRIDGE_RUST.wear, lite });
  const steel = (m) => scanLayer(scanCopy(m), plate);
  const paints = new Map();
  const paint = (r, g, b, o = {}) => {
    const key = [r, g, b, o.rough || 0].join(',');
    if (!paints.has(key)) paints.set(key, steel(base.paint(r, g, b, o)));
    return paints.get(key);
  };
  const M = Object.assign(Object.create(base), {
    paint, steel: steel(base.steel), rail: steel(base.rail),
    wall: scanLayer(scanCopy(base.wall), photoLayer('bgconc', { lite })),
    asphalt: scanLayer(scanCopy(base.asphalt), photoLayer('bgroad', { hex: true, relief: 0.45, lite })),
    water: waterMaterial(base, BRIDGE_WATER, { lite, tag: 'bgwater' }),
    sand: scanLayer(scanCopy(base.sand), photoLayer('bgbank', { hex: true, lite })),
  });
  libraries.set(base, { ...made, [key]: M });
  return M;
}
