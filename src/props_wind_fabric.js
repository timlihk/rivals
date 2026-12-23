// Wind weights are baked along with geometry. All fabric shares a batch, with a separate waxier
// material for pallet wrap. Anchors, cargo tops and both cable ends have weight zero.
import * as THREE from 'three';
import { WIND_PROPS as P } from './config_world.js';
import { WIND_U } from './weather_wind.js';
import { registryOf } from './destruct_registry.js';

const materials = {};
function material(key) {
  if (materials[key]) return materials[key];
  const film = key === 'film';
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: film ? 0.28 : 0.87, transparent: film, opacity: film ? 0.48 : 1, depthWrite: !film });
  m.forceSinglePass = true;
  m.onBeforeCompile = shader => {
    shader.uniforms.wxWind = WIND_U.wxWind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec4 wxWind; attribute float aFlex;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float phase = dot(position.xz, vec2(1.9, 0.8)) - wxWind.w * 3.4;
        float wave = sin(phase) + 0.28 * sin(phase * 1.7 + position.y * 3.0);
        float flex = wave * aFlex * wxWind.z;
        transformed.xz += wxWind.xy * flex; transformed.y += flex * 0.4;`);
  };
  m.name = 'weather-' + key;
  m.userData.noCast = key !== 'canvas';
  if (key === 'canvas') {
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    depth.onBeforeCompile = m.onBeforeCompile;
    m.userData.windDepth = depth;
  }
  m.userData.noAOMesh = true;
  materials[key] = m;
  return m;
}

function attributes(g, color, weight, shade) {
  const n = g.attributes.position.count, rgb = [], flex = [];
  for (let i = 0; i < n; i++) {
    const light = shade(i);
    rgb.push(color[0] * light, color[1] * light, color[2] * light);
    flex.push(weight(i));
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  g.setAttribute('aFlex', new THREE.Float32BufferAttribute(flex, 1));
}

function panel(b, key, color, position, weight, striped = false) {
  const { columns, rows, motion } = P.cloth;
  const g = new THREE.PlaneGeometry(1, 1, columns, rows), pos = g.attributes.position;
  const u = i => (i % (columns + 1)) / columns, v = i => Math.floor(i / (columns + 1)) / rows;
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, ...position(u(i), v(i)));
  attributes(g, color, i => weight(u(i), v(i)) * motion, i => striped && Math.floor(u(i) * 8) % 2 ? 1.6 : 1);
  g.computeVertexNormals();
  b.add(material(key), g);
}

function cargo(b, x, z, y, w, d, drop, key) {
  const color = P.colors[key], crown = y + 0.035;
  if (key !== 'film') panel(b, key, color, (u,v) => [x+(u-0.5)*w, crown+0.016*Math.sin(u*13+v*7), z+(v-0.5)*d], () => 0);
  for (const end of [-1, 1]) for (const side of [false, true]) {
    panel(b, key, color, (u,v) => {
      const fold = Math.sin(u * 22 + v) * 0.026 * v, edge = end * ((side ? w : d) / 2 + fold + 0.03 * v);
      return [x + (side ? edge : (u-0.5)*w), crown-v*drop*(0.94+0.06*Math.cos(u*11)), z + (side ? (u-0.5)*d : edge)];
    }, (u,v) => v * Math.sin(Math.PI*u) * (key === 'film' ? 0.28 : 0.8));
  }
}

// Same four posts as the original market canopy. The cloth bows between them and its valance hangs free.
export function awningCloth(b, x, z, w, d, h, color) {
  const width = w + 0.3, depth = d + 0.3;
  const edgeY = (u,v) => h + 0.04 - (0.03 + 0.16*v)*Math.sin(Math.PI*u);
  const top = (u,v) => [x+(u-0.5)*width, edgeY(u,v), z+(v-0.5)*depth];
  panel(b, 'canvas', color, top, (u,v) => Math.sin(Math.PI*u)*Math.sin(Math.PI*v), true);
  for (const v of [0, 1]) {
    const drop = P.cloth.hem;
    panel(b, 'canvas', color, (u,t) => [x+(u-0.5)*width, edgeY(u,v)-t*drop, z+(v-0.5)*depth+0.024*t*Math.sin(u*19)],
      (u,t) => t*(0.6+0.4*Math.sin(Math.PI*u)), true);
  }
  // A pennant hanging from two sewn tabs on the front hem. Leave both canopy corners visible.
  panel(b, 'canvas', color, (u,t) => {
    const along = 0.27 + 0.46*u, cut = 1.0 - 0.22*Math.abs(2*u-1);
    return [x+(along-0.5)*width, edgeY(along,1)-P.cloth.hem-t*P.cloth.bannerDrop*cut-0.07*Math.sin(Math.PI*u),
      z+depth/2+0.01+0.045*Math.sin(u*14)*t];
  }, (u,t) => t + 0.15*Math.sin(Math.PI*u), true);
  addDripEdge(b, x-width*0.35, edgeY(0.15,1)-P.cloth.hem, z+depth/2, width*0.25);
}

export function addDripEdge(b, x, y, z, width) {
  registryOf(b)?.drips.push({ x, y, z, width });
}

export function addWindProps(b, key) {
  for (const sign of [-1, 1]) {
    const eave = P.containerEaves[key];
    if (eave) addDripEdge(b, eave[0]*sign, eave[1], eave[2]*sign, eave[3]);
    for (const [x,z,y,w,d,drop,mat] of P.cargo[key] || []) cargo(b, sign*x, sign*z, y, w, d, drop, mat);
    if (!P.spans[key]) continue;
    const [x,z,ex,ez,y] = P.spans[key], c = P.cable;
    const path = new THREE.QuadraticBezierCurve3(new THREE.Vector3(sign*x,y,sign*z),
      new THREE.Vector3(sign*(x+ex)/2,y-2*c.sag,sign*(z+ez)/2), new THREE.Vector3(sign*ex,y,sign*ez));
    const sides = 5, g = new THREE.TubeGeometry(path,c.segments,c.radius,sides,false);
    attributes(g,P.colors.wire,i => c.motion*Math.sin(Math.PI*Math.floor(i/(sides+1))/c.segments),() => 1);
    b.add(material('wire'), g);
  }
}
