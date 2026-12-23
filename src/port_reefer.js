// Reefer machinery on the blind end of a white box: a flat front plate over the corrugation with a condenser
// grille, the fan guard, a control box and the power socket. It all sits in the 3.6 cm between the corrugated end
// wall and the corner posts' outer face, so the box keeps its collider exactly.
import { boxGeo, cylGeo } from './geo.js';
import { CONT } from './props_container.js';

// Pieces in the container's local frame (length along x, doors at +x, blind end at -x): [geometry, kind].
export function reeferParts(len) {
  const H = CONT.H, W = CONT.W, x0 = -len / 2, parts = [];
  const at = (g, x, y, z, kind) => { g.translate(x, y, z); parts.push([g, kind]); };
  at(boxGeo(0.012, H - 0.36, W - 0.3), x0 + 0.028, H / 2, 0, 'plate');
  for (let i = 0; i < 9; i++) at(boxGeo(0.01, 0.025, 1.0), x0 + 0.017, 0.55 + i * 0.07, -0.42, 'dark'); // condenser grille
  const fan = cylGeo(0.3, 0.3, 0.012, 16); fan.rotateZ(Math.PI / 2);
  at(fan, x0 + 0.016, 1.55, -0.45, 'steel');
  for (const a of [0, 1]) at(boxGeo(0.008, a ? 0.6 : 0.03, a ? 0.03 : 0.6), x0 + 0.009, 1.55, -0.45, 'steel'); // guard cross
  at(boxGeo(0.02, 0.42, 0.34), x0 + 0.014, 1.25, 0.55, 'plate'); // control box
  at(boxGeo(0.008, 0.12, 0.18), x0 + 0.005, 1.32, 0.55, 'dark'); // display
  at(boxGeo(0.02, 0.1, 0.1), x0 + 0.014, 0.42, 0.78, 'dark'); // power socket
  return parts;
}

// Adds the reefer face of a box placed like props_container.js container() at (cx, y0, cz).
export function reeferFace(b, M, cx, cz, o) {
  const mats = { plate: M.paint(0.78, 0.79, 0.77), dark: M.paint(0.07, 0.08, 0.08), steel: M.steel };
  for (const [g, kind] of reeferParts(o.len)) {
    if (o.axis === 'z') g.rotateY(Math.PI / 2);
    g.translate(cx, o.y || 0, cz);
    b.add(mats[kind], g);
  }
}
