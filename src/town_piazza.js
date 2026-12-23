// Paving laid in rings about the well, with a flush travertine border and
// old cast-iron access covers. No additional floor or step colliders.
import * as THREE from 'three';
import { place, cylGeo, boxGeo, rodGeo } from './geo.js';
import { makeRng } from './textures.js';
import { turnProfile } from './town_shapes.js';
import { inscription } from './town_graphics.js';
import { lightProp, registryOf } from './destruct_registry.js';
import { heavyProp } from './destruct_heavy.js';

function ring(b, mat, inner, outer, y, segments, phase = 0) {
  const p = [],
    uv = [],
    idx = [];
  for (let i = 0; i <= segments; i++) {
    const a = (Math.PI * 2 * i) / segments + phase,
      s = Math.sin(a),
      c = Math.cos(a);
    for (const r of [inner, outer]) {
      p.push(s * r, y, c * r);
      uv.push((i / segments) * (outer + inner) * Math.PI, r);
    }
    if (i < segments) {
      const j = 2 * i;
      idx.push(j, j + 1, j + 2, j + 1, j + 3, j + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  b.add(mat, g);
}
function serviceCover(b, M, x, z, r) {
  b.add(M.darkWood, place(cylGeo(r + 0.03, r + 0.03, 0.012, 32), x, 0.012, z));
  b.add(M.iron, place(cylGeo(r, r, 0.013, 32), x, 0.019, z));
  for (const k of [0.43, 0.67, 0.9])
    b.add(M.bronze, new THREE.TorusGeometry(r * k, 0.007, 4, 42).rotateX(Math.PI / 2).translate(x, 0.026, z));
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6,
      s = Math.sin(a),
      c = Math.cos(a);
    b.add(M.bronze, rodGeo(x + r * 0.28 * s, 0.027, z + r * 0.28 * c, x + r * 0.81 * s, 0.027, z + r * 0.81 * c, 0.006, 4));
  }
}
export function piazza(b, M) {
  // Rings share one strip at the wrap seam. The last row terminates at a
  // narrow dark band so the transition to the longitudinal street setts reads.
  for (let j = 0; j < 4; j++) {
    const inner = 2.41 + j * 0.75;
    ring(b, M.cobble, inner, inner + 0.75, 0.007, 120, j * 0.16);
  }
  for (const [a, d, mat] of [
    [2.45, 0.14, M.dressed],
    [4.86, 0.08, M.dressed],
    [5.22, 0.17, M.dressed],
    [5.4, 0.09, M.asphalt],
  ])
    ring(b, mat, a, a + d, 0.011, 128);
  for (const s of [-1, 1]) {
    serviceCover(b, M, s * 22.4, s * 3.45, 0.35);
    serviceCover(b, M, s * 3.79, s * 7.18, 0.22);
  }
}
// Old radially hooped cask, using the original barrel's box.
export function townBarrel(b, M, x, z, color) {
  const wine = color === 'wine',
    r = wine ? 0.315 : 0.286;
  if (wine) {
    b.add(
      M.wood,
      place(
        turnProfile(
          [
            [0.255, 0],
            [0.276, 0.08],
            [r, 0.35],
            [r, 0.54],
            [0.272, 0.83],
            [0.254, 0.88],
            [0, 0.88],
          ],
          22
        ),
        x,
        0,
        z
      )
    );
    for (const [y, rr] of [
      [0.07, 0.281],
      [0.23, 0.31],
      [0.64, 0.307],
      [0.81, 0.28],
    ])
      b.add(M.iron, place(cylGeo(rr, rr, 0.033, 22, true), x, y, z));
  } else {
    const mat = M.surface('plaster', color === 'red' ? 0x9a6f5c : 0x607373);
    b.add(
      mat,
      place(
        turnProfile(
          [
            [0.268, 0],
            [r, 0.028],
            [r, 0.85],
            [0.272, 0.879],
            [0, 0.879],
          ],
          24
        ),
        x,
        0,
        z
      )
    );
    for (const y of [0.019, 0.28, 0.58, 0.858]) b.add(M.iron, place(cylGeo(0.292, 0.292, 0.018, 24, true), x, y, z));
    b.add(M.bronze, place(cylGeo(0.028, 0.028, 0.012, 12), x + 0.15, 0.885, z));
  }
  b.collider(x - 0.29, 0, z - 0.29, x + 0.29, 0.88, z + 0.29, { surface: 'metal' });
}
// Cotton and hessian fold over the existing shipping crates. Stencils and slat
// ends read at the player's approach distance; produce stays inside the stand.
export function marketExtras(b, M, x, z, kind) {
  const out = -Math.sign(z),
    a = out > 0 ? 0 : Math.PI,
    rnd = makeRng(511 + Math.round(z * 7 + x * 13));
  const cloth = M.surface('plaster', [0xd0bba2, 0xabab93, 0xc4b18c][kind]);
  const cx = x + 0.6,
    cz = z + out * 0.459,
    w = 0.85;
  const g = new THREE.PlaneGeometry(w, 0.58, 16, 8),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i),
      v = p.getY(i),
      t = (0.29 - v) / 0.58;
    p.setXYZ(i, u, v + 0.023 * Math.sin(u * 13) * t, 0.016 * Math.cos(u * 41 + 0.7 * t) * t + 0.013 * t);
  }
  g.computeVertexNormals();
  b.add(cloth, place(g, cx, 0.604, cz, a));
  inscription(b, kind === 2 ? 'olive' : 'sacco', cx, 0.661, cz + out * 0.043, 0.52, 0.19, a);
  const xx = x - 0.93,
    zz = z + out * 0.7;
  const wicker = M.surface('timber', 0xc3aa80);
  const reg = registryOf(b), basket = () => {
    b.add(
      wicker,
      place(
        turnProfile(
          [
            [0.135, 0],
            [0.168, 0.05],
            [0.208, 0.23],
            [0.213, 0.265],
            [0.193, 0.266],
            [0.182, 0.2],
            [0.13, 0.025],
          ],
          24
        ),
        xx,
        0,
        zz
      )
    );
    for (let i = 0; i < 13; i++) {
      const y = 0.027 + 0.018 * i,
        rr = 0.155 + i * 0.0046;
      b.add(wicker, new THREE.TorusGeometry(rr, 0.008, 4, 24).rotateX(Math.PI / 2).translate(xx, y, zz));
    }
    for (let i = 0; i < 14; i++) {
      const angle = i * 0.449,
        s = Math.sin(angle),
        c = Math.cos(angle);
      b.add(M.darkWood, rodGeo(xx + 0.148 * s, 0.02, zz + 0.148 * c, xx + 0.208 * s, 0.254, zz + 0.208 * c, 0.006, 4));
    }
    const handle = new THREE.TorusGeometry(0.193, 0.012, 5, 18, Math.PI);
    b.add(wicker, place(handle, xx, 0.249, zz, 0.43));
  };
  if (reg) reg.decor('marketGoods', reg.capture(basket)); else basket();
  // Garlic plait. The heads are individually ribbed cloves on a braided stem.
  if (kind === 2)
    for (const dx of [-0.25, 0.3]) {
      const bx = x + dx,
        bz = z + out * 0.77;
      b.add(M.wood, rodGeo(bx, 2.51, bz, bx + 0.04, 1.89, bz, 0.014, 6));
      for (let j = 0; j < 11; j++) {
        const t = j / 10,
          ax = bx + (rnd() - 0.5) * 0.085 + t * 0.035,
          ay = 2.24 - t * 0.35;
        for (let k = 0; k < 5; k++) {
          const an = k * 1.257;
          b.add(
            M.dressed,
            place(
              new THREE.SphereGeometry(0.024, 7, 5).scale(1, 1.47, 1),
              ax + 0.019 * Math.cos(an),
              ay,
              bz + 0.019 * Math.sin(an)
            )
          );
        }
      }
    }
}

// The slats, feet and recessed liner sit inside the historical cover envelopes.
export const townBin = lightProp('bin', function townBin(b, M, x, z) { // can be shot apart (src/destruct.js)
  const shell = turnProfile(
    [
      [0.195, 0],
      [0.256, 0.045],
      [0.245, 0.095],
      [0.198, 0.105],
      [0.23, 0.695],
      [0.263, 0.79],
      [0.247, 0.8],
      [0.201, 0.55],
    ],
    16
  );
  b.add(M.iron, place(shell, x, 0, z));
  for (let j = 0; j < 18; j++) {
    const a = (j * Math.PI) / 9,
      s = Math.sin(a),
      c = Math.cos(a);
    b.add(M.iron, rodGeo(x + s * 0.233, 0.075, z + c * 0.233, x + s * 0.295, 0.88, z + c * 0.295, 0.011, 4));
  }
  for (const [r, y, t] of [
    [0.243, 0.13, 0.012],
    [0.286, 0.71, 0.011],
    [0.297, 0.864, 0.02],
    [0.299, 0.912, 0.028],
  ]) {
    b.add(M.iron, new THREE.TorusGeometry(r, t, 5, 16).rotateX(Math.PI / 2).translate(x, y, z));
  }
  b.add(M.darkWood, place(cylGeo(0.217, 0.2, 0.02, 16), x, 0.52, z));
  b.collider(x - 0.3, 0, z - 0.3, x + 0.3, 0.95, z + 0.3, { surface: 'metal' });
});
export const townBench = heavyProp('bench', function townBench(b, M, x, z, axis) { // a rocket breaks it (src/destruct_heavy.js)
  const cross = axis === 'z',
    angle = cross ? Math.PI / 2 : 0;
  // Map the back to its original side on both axes.
  const pos = (u, y, v) => (cross ? [x + v, y, z - u] : [x + u, y, z + v]);
  const part = (g, m, u, y, v) => b.add(m, place(g, ...pos(u, y, v), angle));
  for (const v of [-.176,-.06,.056,.172]) {
    const seat=boxGeo(1.8,.048,.095,.008,0,0,0,true).rotateX(-v*.48);
    part(seat,M.wood,0,.435+.30*v*v,v);
  }
  for (const y of [0.655, 0.795]) part(boxGeo(1.8,.115,.045,.007,0,0,0,true).rotateX(-.17), M.wood, 0, y, -.249-(y-.64)*.17);
  for (const u of [-0.734, 0.734]) {
    for (const v of [-0.202, 0.191]) {
      b.add(M.iron, rodGeo(...pos(u, 0.049, v), ...pos(u, 0.428, v * 0.68), 0.027, 8));
      part(boxGeo(0.104, 0.042, 0.104, 0.009), M.iron, u, 0.023, v);
    }
    b.add(M.iron, rodGeo(...pos(u, 0.121, -0.19), ...pos(u, 0.851, -0.287), 0.026, 8));
    b.add(M.iron, rodGeo(...pos(u, 0.4, -0.227), ...pos(u, 0.4, 0.22), 0.024, 8));
    const curve = new THREE.CatmullRomCurve3(
      [
        [-0.25, 0.73],
        [-0.12, 0.657],
        [0.13, 0.639],
        [0.19, 0.59],
        [0.16, 0.49],
      ].map(([v, y]) => new THREE.Vector3(...pos(u, y, v)))
    );
    b.add(M.iron, new THREE.TubeGeometry(curve, 12, 0.018, 7, false));
    for (const y of [0.655, 0.795]) part(new THREE.SphereGeometry(0.014, 7, 5), M.bronze, u, y, -0.234);
  }
  b.collider(x - (cross ? 0.3 : 0.9), 0, z - (cross ? 0.9 : 0.3), x + (cross ? 0.3 : 0.9), 0.5, z + (cross ? 0.9 : 0.3), {
    surface: 'wood',
  });
});
