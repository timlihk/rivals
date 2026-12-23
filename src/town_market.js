// A folding produce market. The two original crates at each stand carry the
// slatted trays; fabric edges, scales and labels are all made at map build time.
import * as THREE from 'three';
import { boxGeo, rodGeo, place, cylGeo } from './geo.js';
import { makeRng } from './textures.js';
import { withAO } from './materials.js';
import { WX_UNIFORMS } from './weather_surface.js';
import { townU, detailOf } from './town_history.js';
import { turnProfile } from './town_shapes.js';
import { sack, panBalance, plainLabel } from './town_stock.js';
import { inscription } from './town_graphics.js';
import { addDripEdge } from './props_wind_fabric.js';
import { tintOf } from './town_tint.js';
import { lightDecor, registryOf } from './destruct_registry.js';

const linen = new Map(),
  provisions = new Map();
export const stripedCloth = (color) => cloth(color);
function cloth(color) {
  if (linen.has(color)) return linen.get(color);
  const mat = withAO(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.99 }), 'town-linen', (shader) => {
    Object.assign(shader.uniforms, townU);
    shader.uniforms.linenPigment = { value: new THREE.Color(color) };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 linenPigment; uniform vec2 townWet; varying vec2 clothUV;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
      float line=fract(clothUV.x*3.45);
      float band=smoothstep(.023,.034,line)*(1.-smoothstep(.46,.47,line));
      float pin=smoothstep(.50,.514,line)*(1.-smoothstep(.53,.54,line));
      vec3 flax=vec3(.69,.57,.40);
      float warp=sin(clothUV.x*1800.)*sin(clothUV.y*1560.)*(1.-smoothstep(.0006,.003,length(fwidth(clothUV))));
      float faded=wxNoise(clothUV*5.)*.08+wxNoise(clothUV*39.)*.05;
      diffuseColor.rgb=mix(flax,linenPigment,band*.87+pin*.61)*(1.+warp*.09-faded);
      float hem=smoothstep(.83,.96,cos(clothUV.y*31.4))*smoothstep(.03,.18,abs(sin(clothUV.x*91.)));
      diffuseColor.rgb*=1.-.095*hem;
      // weather: tide marks where water stood in the belly, rusty runs from the frame, sun-bleach toward the ridge
      vec2 su=clothUV*vec2(.9,1.1); float sn=wxNoise(su*1.7+3.), sm=wxNoise(su*6.+sn*2.);
      float tide=smoothstep(.05,.0,abs(sn-.56))*(.5+.5*sm);
      float pool=smoothstep(.56,.75,sn);
      float runs=smoothstep(.72,.95,wxNoise(vec2(clothUV.x*9.,clothUV.y*.8)))*smoothstep(.3,.8,sm);
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.62,.56,.46),min(1.,tide*.8+pool*.3+runs*.45));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.72,.6),.16*wxNoise(su*.8+9.))*(1.-.28*wxWet);
      totalEmissiveRadiance+=diffuseColor.rgb*townWet.y*.068;`
      );
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 clothUV; uniform float wxTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      clothUV=uv; transformed.z+=.015*sin(position.x*4.1+wxTime*1.4)*clamp(2.5-position.y,0.,.55);`
      );
    shader.uniforms.wxTime = WX_UNIFORMS.wxTime;
  });
  mat.name = 'town/striped linen';
  linen.set(color, mat);
  return mat;
}
function fabric(b, mat, width, length, position, nu, nv) {
  const g = new THREE.PlaneGeometry(1, 1, nu, nv),
    uv = g.attributes.uv,
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i),
      v = uv.getY(i);
    p.setXYZ(i, ...position(u, v));
    uv.setXY(i, u * width, v * length);
  }
  g.computeVertexNormals();
  b.add(mat, g);
}
function canopy(b, M, x, z, color, kind = 0) {
  const w = 3.52,
    d = 2.72,
    mat = cloth(color);
  const rich = detailOf(globalThis.__game?.qualityLevel) > 0.9;
  const seed = Math.abs(Math.sin(x * 1.37 + z * 0.71 + kind * 2.1)) * 6.283;
  // Eaves rest on the edge rods; the ridge stands above the transom and sags a little between the posts.
  const eave = (u) => 2.434 - 0.012 * Math.sin(Math.PI * u) + 0.005 * Math.sin(u * 7.3 + seed);
  const high = (u, v) => {
    const e = Math.abs(v * 2 - 1), s = Math.sin(u * Math.PI);
    return (
      eave(u) + 0.415 * (1 - e * e) - 0.052 * s * (1 - e) * (1 - e)
      - 0.082 * s * s * Math.sin(Math.PI * e) ** 2
      + 0.005 * Math.sin(u * 8.7 + v * 3.1 + seed) * Math.sin(Math.PI * e)
    );
  };
  const px = (u) => x + (u - 0.5) * w,
    pz = (v) => z + (v - 0.5) * d;
  fabric(b, mat, w, d, (u, v) => [px(u), high(u, v), pz(v)], rich ? 44 : 32, rich ? 13 : 10);
  // Valance round each eave: an uneven hem on soft pleats that deepen towards the bottom, no scalloped sawtooth.
  for (const v of [0, 1]) {
    const s = v * 2 - 1;
    fabric(
      b,
      mat,
      w,
      0.20,
      (u, t) => [
        px(u),
        high(u, v) - 0.002 - t * (0.176 + 0.022 * Math.sin(u * 6.1 + seed + v) + 0.010 * Math.sin(u * 13.7 + seed * 2)),
        pz(v) + s * (0.032 + 0.013 * t * Math.sin(u * 9.4 + seed * 3) + 0.006 * t * Math.sin(u * 21.3 + v * 4 + seed)),
      ],
      rich ? 64 : 40,
      4
    );
    b.add(M.darkWood, rodGeo(px(0), 2.41, pz(v), px(1), 2.41, pz(v), 0.026));
    addDripEdge(b, x, 2.25, pz(v), w);
  }
  for (const u of [0, 1]) {
    const side = u ? 1 : -1;
    fabric(
      b,
      mat,
      d,
      0.17,
      (v, t) => [
        px(u) + side * (0.032 + 0.011 * t * Math.sin(v * 7.9 + seed * 2) + 0.004 * t * Math.sin(v * 19.1 + seed)),
        high(u, v) - 0.002 - t * (0.158 + 0.020 * Math.sin(v * 5.3 + seed + u) + 0.008 * Math.sin(v * 12.1 + seed * 2)),
        pz(v),
      ],
      rich ? 36 : 20,
      4
    );
    for (const v of [0, 1]) b.add(M.wood, rodGeo(px(u), 2.44, pz(v), px(u), 2.82, z, 0.023));
  }
  b.add(M.wood, rodGeo(px(0), 2.76, z, px(1), 2.76, z, 0.032));
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const xx = x + sx * 1.54,
        zz = z + sz * 1.14;
      b.add(M.darkWood, place(cylGeo(0.035, 0.048, 2.45, 9), xx, 1.225, zz));
      b.add(M.iron,rodGeo(xx,1.91,zz,xx,2.40,zz-sz*.43,.018));
      b.add(M.bronze,place(cylGeo(.058,.058,.07,9),xx,1.94,zz));
      for (const y of [0.12, 2.31, 2.36]) b.add(M.bronze, place(cylGeo(0.049, 0.049, 0.025, 8), xx, y, zz));
      b.add(M.wood, rodGeo(xx, 1.93, zz, xx - sx * 0.38, 2.4, zz, 0.022));
    }
}
const skins = [
  [0xbc6941, 0xd6934f, 0xb67a44],
  [0xc9af51, 0xc8a03c, 0xccb55e],
  [0xb54b38, 0x9f4631, 0xc0693b],
  [0x879061, 0x9e9b62, 0x6c7647],
  [0x4d7a3a, 0x5e2f4a, 0x6b8a3c],
];
function skin(M, color) {
  if (!provisions.has(color)) {
    const make = (color, vertexColors) => withAO(new THREE.MeshStandardMaterial({ color, roughness: 0.59, vertexColors }), 'town-produce' + (vertexColors ? '-v' : ''), (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec2 peelUV=vWPosAO.xz*2.3+vWPosAO.y*vec2(1.7,2.9);
        float blush=wxNoise(peelUV*8.);
        float pore=wxNoise(peelUV*74.);
        diffuseColor.rgb*=vec3(.84+.23*blush,.77+.36*blush,.74+.39*blush);
        diffuseColor.rgb*=.90+.13*pore;
        diffuseColor.rgb+=vec3(.039,.025,.013)*smoothstep(.78,.94,pore);`
      );
    });
    const m = make(color, false);
    if (!provisions.has('base')) provisions.set('base', Object.assign(make(0xffffff, true), { name: 'town/produce' }));
    m.name = 'town/produce';
    provisions.set(color, tintOf(provisions.get('base'), m));
  }
  return provisions.get(color);
}
const tray = lightDecor('fruitCrate', function tray(b, M, x, z, y, type, rnd, rot) {
  const w = 0.7,
    d = 0.8,
    add = (m, g, u, v, k) => {
      g.translate(u, v, k);
      g.rotateY(rot);
      g.translate(x, y, z);
      b.add(m, g);
    };
  add(M.darkWood, boxGeo(w, 0.06, d), 0, 0.025, 0);
  // Folding trestles stand independently when a shipping crate beneath is broken.
  for (const side of [-1, 1])
    for (const end of [-1, 1]) {
      add(M.darkWood, rodGeo(-end * 0.28, -y, side * d * 0.48, end * 0.31, 0, side * d * 0.48, 0.018, 6), 0, 0, 0);
    }
  for (const s of [-1, 1]) {
    for (const h of [0.084, 0.165]) {
      add(M.wood, boxGeo(w, 0.055, 0.032), 0, h, s * d * 0.5);
      add(M.wood, boxGeo(0.031, 0.061, d), s * w * 0.5, h - 0.012, 0);
    }
    for (const t of [-1, 1]) add(M.darkWood, boxGeo(0.041, 0.22, 0.046), s * (w / 2 - 0.023), 0.11, t * (d / 2 - 0.023));
  }
  // Slat boxes carry a paper label on each long side.
  for (const s of [-1, 1]) plainLabel(add, M, [[0.72, 0.3, 0.16], [0.8, 0.66, 0.2], [0.66, 0.2, 0.16], [0.4, 0.48, 0.26], [0.36, 0.22, 0.4]][type], (rnd() - 0.5) * 0.2, 0.125, s * (d * 0.5 + 0.017), s);
  // The produce is tipped in, not set out: a bottom layer on a loose grid, a second layer resting in its
  // hollows that thins toward one end, every piece its own size, some lying on their sides.
  const long = type === 4, cols = long ? 3 : 4, layer = [];
  for (let j = 0; j < 5; j++) for (let i = 0; i < cols; i++) layer.push([(i - (cols - 1) / 2) * (0.56 / cols) + (rnd() - 0.5) * 0.04, (j - 2) * 0.141 + (rnd() - 0.5) * 0.045, 0]);
  for (let j = 0; j < 4; j++) for (let i = 0; i < cols - 1; i++) if (rnd() < 0.86 - j * 0.2) layer.push([(i - (cols - 2) / 2) * (0.56 / cols) + (rnd() - 0.5) * 0.05, (j - 1.5) * 0.141 + (rnd() - 0.5) * 0.05, 1]);
  for (const [px, pz, up] of layer) {
      const r = (0.05 + rnd() * 0.03) * (long ? 0.72 : 1),
        yy = 0.166 + up * 0.085 + (1 - up) * Math.sin(Math.PI * (px / 0.56 + 0.5)) * 0.03 + rnd() * 0.018;
      const fruit = new THREE.SphereGeometry(r, 8, 5),
        p = fruit.attributes.position, bend = (rnd() - 0.5) * 0.5;
      for (let v = 0; v < p.count; v++) {
        const u = p.getX(v),
          h = p.getY(v) / r,
          k = p.getZ(v),
          a = Math.atan2(k, u);
        const lobe = type === 2 ? 1 + 0.055 * Math.cos(a * 6) * h * h : type === 3 ? 1 - 0.24 * h : long ? 0.82 + 0.2 * h : 1;
        const dimple = type === 2 ? 0.17 * Math.max(0, h) ** 6 : 0;
        p.setXYZ(v, u * lobe * (type === 1 ? 1.3 : 1) + (long ? bend * r * h * h : 0), r * (h * (type === 3 ? 1.24 : long ? 2.5 : 0.9) - dimple), k * lobe);
      }
      fruit.computeVertexNormals();
      if (long) fruit.rotateZ(Math.PI / 2 + (rnd() - 0.5) * 0.3); else if (rnd() < 0.3) fruit.rotateX((rnd() - 0.5) * 2.4);
      fruit.rotateY(rnd() * (long ? 0.9 : 6.3));
      add(skin(M, skins[type][Math.floor(rnd() * 3)]), fruit, px, yy, pz);
      if (type === 2 && up) {
        const herb = M.paint(0.19, 0.25, 0.095),
          star = new THREE.CircleGeometry(r * 0.43, 10),
          p = star.attributes.position;
        for (let v = 2; v < 11; v += 2) p.setXYZ(v, p.getX(v) * 0.34, p.getY(v) * 0.34, 0.003);
        star.rotateX(-Math.PI / 2);
        add(herb, star, px, yy + r * 0.74 + 0.001, pz);
      }
  }
});
export function marketStall(b, M, x, z, kind) {
  const rnd = makeRng(924 + Math.round(x * 16 + z * 6)),
    out = z > 0 ? -1 : 1,
    a = out > 0 ? 0 : Math.PI;
  canopy(b, M, x, z, [0x94533e, 0x596c70, 0x686f4a][kind], kind);
  tray(b, M, x + 0.6, z, 0.905, kind, rnd, 0.06);
  tray(b, M, x - 0.7, z + 0.2, 0.805, [1, 4, 3][kind], rnd, 0.37);
  // between the two crates, where nobody can stand: an open sack of the stall's dry goods
  sack(b, M, x - 0.1, z + out * 0.52, 0.2, 0.52, skin(M, [0xc9b98a, 0x8a5a36, 0xd8cfae][kind]), out * 0.0 + 0.08);
  sack(b, M, x - 0.14, z + out * 0.05, 0.17, 0.66, skin(M, [0x9a7a48, 0xc9b98a, 0x6d5a3a][kind]), -0.06);
  const yy = 1.18,
    xx = x + 0.6,
    reg = registryOf(b),
    priceSign = () => {
      b.add(M.wood, place(boxGeo(0.033, 0.35, 0.032), xx, yy - 0.1, z + out * 0.24));
      b.add(M.darkWood, place(boxGeo(0.39, 0.19, 0.023), xx, yy, z + out * 0.27, a));
      inscription(b, ['pesche', 'limoni', 'pomodori'][kind], xx, yy, z + out * 0.286, 0.38, 0.182, a);
    };
  if (reg) reg.decor('sign', reg.capture(priceSign)); else priceSign();
  if (kind !== 1) {
    b.add(M.darkWood, place(boxGeo(1.71, 0.29, 0.044), x, 2.02, z + out * 1.12, a));
    inscription(b, kind === 0 ? 'fruit' : 'olive', x, 2.02, z + out * 1.147, 1.69, 0.276, a);
    for (const s of [-1, 1])
      b.add(M.iron, rodGeo(x + s * 0.69, 2.42, z + out * 1.12, x + s * 0.69, 2.16, z + out * 1.12, 0.008));
  }
  // A pan balance hangs off the transom at every stall, at the end away from the board.
  panBalance(b, M, x + (kind === 1 ? 0.96 : 1.32), 2.46, z + out * 0.95, 0.5 + kind);
}
