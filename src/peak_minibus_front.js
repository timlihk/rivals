// The front of the Peak minibus (called by minibus() in src/peak_road.js): the bowed screen band becomes a
// glazed windscreen between cream pillars with wipers, a blank destination box stands over it in the roof
// cap, indicators sit beside the round headlamps, the grille has slats, the bumper has overriders and a
// blank plate, and the door mirrors hang on arms. Drawn only: the minibus keeps its one collider box.
// No lettering, no logo, no operator livery.
import * as THREE from 'three';
import { cylGeo, place, rodGeo } from './geo.js';
import { noCast } from './peak_far.js';
import { bowGeo } from './peak_tram_body.js';

// One strip of the front bow between two angles a0 < a1 (bowGeo of src/peak_tram_body.js draws the whole bow).
function bowStrip(halfW, bulge, y0, y1, a0, a1, n = 4) {
  const pos = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n, px = -Math.cos(a) * halfW, pz = Math.sin(a) * bulge;
    pos.push(px, y0, pz, px, y1, pz);
  }
  for (let i = 0; i < n; i++) { const a = i * 2, d = a + 1, b = a + 2, c = a + 3; idx.push(a, b, c, a, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// x, y, z: body centre; L, W: body length and width. The front looks towards -x: fx = x - L / 2 is the
// apex of the bowed lower panel, and the screen band stands on a plane 0.22 m behind it.
export function minibusFront(b, P, x, y, z, L, W) {
  const fx = x - L / 2, NO = { collide: false };
  const cream = noCast(P.minibusCream), green = noCast(P.minibusGreen), dark = noCast(P.dark);
  const galv = noCast(P.galv), trim = noCast(P.trim), lamp = P.lamp, amber = noCast(P.roadYellow);
  // A strip of the bow of the panel it sits on (base = distance of that panel's plane behind fx), `proud`
  // metres in front of it.
  const bow = (mat, base, halfW, bulge, y0, y1, proud = 0, n = 8) => {
    const g = bowGeo(0, 0, 1, halfW + proud, bulge + proud, y0, y1, n);
    g.rotateY(-Math.PI / 2);
    g.translate(fx + base, 0, z);
    b.add(mat, g);
  };
  // windscreen: two bowed glass panes inside the dark band, a centre post and two corner pillars in front
  const post = Math.acos(0.035 / 0.9);
  for (const [a0, a1] of [[0, post], [Math.PI - post, Math.PI]]) {
    const pane = bowStrip(0.9, 0.182, y + 1.56, y + 2.16, a0, a1);
    pane.rotateY(-Math.PI / 2);
    pane.translate(fx + 0.22, 0, z);
    b.add(noCast(P.glass), pane);
  }
  b.box(cream, fx + 0.026, y + 1.86, z, 0.03, 0.7, 0.07, NO);
  for (const sz of [-1, 1]) {
    b.box(cream, fx + 0.17, y + 1.86, z + sz * 0.93, 0.14, 0.72, 0.09, NO);
    b.add(dark, rodGeo(fx + 0.028, y + 1.58, z + sz * 0.18, fx + 0.074, y + 1.98, z + sz * 0.62, 0.012, 5)); // wiper
  }
  // belt line carried round the nose, blank destination box standing in front of the roof cap
  bow(green, 0.2, W / 2 - 0.04, 0.2, y + 1.4, y + 1.48, 0.012);
  b.box(dark, fx + 0.03, y + 2.37, z, 0.12, 0.2, 1.3, NO);
  b.box(trim, fx - 0.036, y + 2.37, z, 0.012, 0.13, 1.16, NO);
  // headlamps in pods, indicators at the corners, slatted grille
  for (const sz of [-1, 1]) {
    b.add(dark, place(cylGeo(0.14, 0.14, 0.07, 12), fx + 0.03, y + 0.8, z + sz * 0.72, 0, 0, Math.PI / 2));
    b.add(galv, place(cylGeo(0.13, 0.13, 0.04, 12), fx - 0.005, y + 0.8, z + sz * 0.72, 0, 0, Math.PI / 2));
    b.add(lamp, place(cylGeo(0.1, 0.1, 0.05, 12), fx - 0.012, y + 0.8, z + sz * 0.72, 0, 0, Math.PI / 2));
    b.box(amber, fx + 0.075, y + 0.8, z + sz * 0.86, 0.07, 0.1, 0.14, NO);
  }
  b.box(dark, fx - 0.01, y + 0.78, z, 0.03, 0.22, 1.0, NO);
  for (let k = 0; k < 4; k++) b.box(galv, fx - 0.03, y + 0.7 + k * 0.053, z, 0.012, 0.022, 0.9, NO);
  // bumper with overriders and a blank plate, valance under it
  b.box(dark, fx - 0.03, y + 0.42, z, 0.12, 0.16, W - 0.1, NO);
  for (const sz of [-1, 1]) b.box(galv, fx - 0.095, y + 0.42, z + sz * 0.48, 0.04, 0.22, 0.07, NO);
  b.box(trim, fx - 0.094, y + 0.42, z, 0.012, 0.11, 0.42, NO);
  b.box(dark, fx + 0.02, y + 0.27, z, 0.1, 0.14, W - 0.2, NO);
  // door mirrors: housing with its glass face towards the rear, on an arm from the corner pillar
  for (const sz of [-1, 1]) {
    b.box(dark, fx + 0.12, y + 1.95, z + sz * (W / 2 + 0.2), 0.07, 0.34, 0.18, NO);
    b.box(galv, fx + 0.16, y + 1.95, z + sz * (W / 2 + 0.2), 0.012, 0.28, 0.13, NO);
    for (const yy of [2.08, 1.82]) b.add(galv, rodGeo(fx + 0.2, y + yy, z + sz * 1.0, fx + 0.13, y + yy, z + sz * (W / 2 + 0.14), 0.014, 5));
  }
}
