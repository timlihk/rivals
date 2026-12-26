// The main road continues through an old gate beyond the playable boundary.
// Rows of low, warm roofs and thin cypress windbreaks step up the far slope.
import * as THREE from 'three';
import { makeRng } from './textures.js';
import { groveSectors } from './town_groves.js';
import { gateLeaf } from './town_gates.js';
import { facade, archStones } from './town_shapes.js';
import { TOWN_SUN } from './town_sun.js';
import { townU, syncTownU } from './town_history.js';
import { WX_UNIFORMS } from './weather_surface.js';

const SUN_XZ = (([x, , z]) => { const l = Math.hypot(x, z); return [x / l, z / l]; })(TOWN_SUN.dir);

// Distant olive stands: crowns per stand and sides per crown (seen from 140 m and more).
const GROVE = { trees: 6, sides: 5 };
export function ridgeHeight(a, r) {
  const t = (r - 100) / 270,
    range = Math.sin(a * 3 + 1.2) * 9 + Math.sin(a * 7) * 5 + Math.sin(a * 13 - 0.11) * 2 + 29;
  return t * range * (1.55 + Math.sin(t * 12 + a * 3) * 0.47) + t * (5*Math.sin(a*16+t*9) + 2.7*Math.sin(a*33+t*7) + 1.1*Math.sin(a*61-t*11)) - 3;
}
function gate(b, M, x) {
  const F = facade(b, x, 0, (-Math.sign(x) * Math.PI) / 2);
  const mat = M.surface('plaster', x > 0 ? 0xdec9a2 : 0xd4ae86);
  for (const s of [-1, 1]) {
    F.box(M.stone, s * 3.65, 1.95, -1.35, 2.5, 3.9, 2.7);
    F.box(mat, s * 3.85, 5.1, -1.35, 2.1, 2.4, 2.7);
    F.box(M.dressed, s * 3.65, 3.85, -1.32, 2.7, 0.22, 2.85);
    F.box(M.dressed, s * 4.63, 5.18, 0.02, 0.33, 2.31, 0.16);
  }
  // The gate's leaves stand open, folded back against the piers.
  for (const sd of [-1, 1]) gateLeaf(F, M, sd * 3.66, 0.05, 2.36, 3.7, 0xb9b39c, sd, 0.05);
  // Spandrel, both faces and the intrados of the arched opening in a single extrusion.
  const s = new THREE.Shape();
  s.moveTo(-2.43, 0);
  s.absarc(0, 0, 2.43, Math.PI, 0, true);
  s.lineTo(2.43, 2.8);
  s.lineTo(-2.43, 2.8);
  s.closePath();
  F.add(mat, new THREE.ExtrudeGeometry(s, { depth: 2.7, bevelEnabled: false, curveSegments: 20 }), 0, 3.85, -2.7);
  archStones(F, M, 0, 3.85, 0, 2.43, 0.35, 0.21, 19);
  F.box(mat, 0, 8.06, -1.35, 9.7, 3.0, 2.7);
  F.box(M.dressed, 0, 6.64, -1.35, 10, 0.23, 2.91);
  for (let i = -2; i <= 2; i++) {
    F.box(M.darkWood, i * 1.65, 8.02, 0.021, 0.6, 1.16, 0.052);
    F.box(M.dressed, i * 1.65, 7.41, 0.08, 0.77, 0.08, 0.17);
    F.box(M.iron, i * 1.65, 8.02, 0.068, 0.032, 1.16, 0.036);
  }
  for (let j = 0; j < 21; j++) F.box(M.dressed, (j - 10) * 0.455, 9.41, 0.08, 0.23, 0.25, 0.22);
  F.box(M.dressed, 0, 9.57, -1.35, 10.25, 0.2, 3.08);
  const gg = new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4).scale(7.49, 1.46, 2.44);
  F.add(M.roof, gg, 0, 10.4, -1.35);
}
// The roads out of town are tracks of pale dust: two wheel ruts packed hard, a crown between them where weeds hold
// on, stones in the dust, grass coming in raggedly from both sides. Drawn in the plaster program from the world
// position (the lanes run along z at x = +-LANE, the west road along x at z = 0); the track stays as pale as it was,
// because a figure at a lane's end is seen against it.
export const DUST_ROAD = Object.freeze({ lane: 25, rut: 0.95, verge: [2.2, 3.4], grass: [0.3, 0.33, 0.15] });
const ROAD_GLSL = `
    {
      vec2 rp=vWPosAO.xz; bool rLane=abs(rp.y)>44.2;
      float rAcross=rLane?abs(abs(rp.x)-${DUST_ROAD.lane.toFixed(1)}):abs(rp.y), rAlong=rLane?rp.y:rp.x;
      float rPx=max(length(dFdx(rp)),length(dFdy(rp)));
      float rW=wxNoise(vec2(rAlong*.3,3.))-.5;
      float rRut=1.-smoothstep(.2,.5,abs(rAcross-${DUST_ROAD.rut.toFixed(2)}-rW*.3));
      float rCrown=1.-smoothstep(.12,.5,rAcross+rW*.25);
      float rStone=mix(.5,wxHash(floor(rp*34.)),1.-smoothstep(.01,.05,rPx))*.55+wxNoise(rp*7.)*.45;
      float rVerge=smoothstep(${DUST_ROAD.verge[0].toFixed(1)},${DUST_ROAD.verge[1].toFixed(1)},rAcross+.9*pn(rp*.8)-.45+.5*(wxNoise(rp*3.7)-.5)+.35*(wxNoise(rp*17.)-.5));
      vec3 rGrass=vec3(${DUST_ROAD.grass.map((v) => v.toFixed(3)).join(',')})*(.5+.55*wxNoise(rp*23.)+.45*wxNoise(rp*61.+3.))*mix(vec3(1.),vec3(1.35,1.2,.7),smoothstep(.5,.9,wxNoise(rp*1.9+7.)));
      vec3 rDust=diffuseColor.rgb*(.84+.3*rStone)*(1.-.12*smoothstep(.5,.85,pn(rp*.45+2.)));
      rDust=mix(rDust,rDust*vec3(1.1,1.08,1.02),rRut*.7);
      rDust=mix(rDust,rGrass,rCrown*smoothstep(.35,.7,wxNoise(vec2(rAlong*.8,rAcross*3.)+5.))*.6);
      diffuseColor.rgb=mix(rDust,rGrass*.92,rVerge*.9);
    }`;
const roads = new WeakMap();
function dustRoad(M) {
  if (!roads.has(M)) roads.set(M, M.custom('plaster', 0xf6ead2, 'dust road', (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('diffuseColor.rgb *= .76+.37*coat;', 'diffuseColor.rgb *= .76+.37*coat;' + ROAD_GLSL);
  }));
  return roads.get(M);
}
// The white road leaves by the west gate and climbs the first slope. Looking west is looking towards the sun, when
// a figure is a dark shape: seen through the arch the road is the brightest thing at the end of the street.
function whiteRoad(b, M, x) {
  const s = Math.sign(x), n = 10, pos = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const r = Math.abs(x) + 2 + (i / n) * 96, y = i < 2 ? 0.02 : Math.max(0.02, ridgeHeight(s * Math.PI / 2, r) + 0.25), half = 3.1 - i * 0.05;
    pos.push(s * r, y, -half, s * r, y, half);
    if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k, k - 1, k + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(s > 0 ? idx : idx.slice().reverse());
  g.computeVertexNormals();
  const uv = []; for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] / 3, pos[i + 2] / 3);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  b.add(dustRoad(M), g);
}
// The same pale dust where each lane leaves town to the north and south (x: the lane's centre line).
function laneRoad(b, M, x, sz) {
  const n = 8, pos = [], idx = [], uv = [];
  for (let i = 0; i <= n; i++) {
    const z = 44 + (i / n) * 110, y = i < 2 ? 0.02 : Math.max(0.02, ridgeHeight(Math.atan2(x, sz * z), Math.hypot(x, z)) + 0.25), half = 4.4 - i * 0.2;
    pos.push(x - half, y, sz * z, x + half, y, sz * z); uv.push((x - half) / 3, z / 3, (x + half) / 3, z / 3);
    if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k, k - 1, k + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(sz < 0 ? idx : idx.slice().reverse());
  g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  b.add(dustRoad(M), g);
}
export function horizonTown(b, M) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) laneRoad(b, M, sx * 25, sz);
  gate(b, M, 68);
  gate(b, M, -69);
  whiteRoad(b, M, -69); // the west gate only: looking east the sun is behind the viewer and figures are lit, so that gate stays dark
  const rnd = makeRng(9042);
  const pos = [],
    rgb = [],
    sectors = groveSectors();
  // Groups of olive crowns follow the slope. The skirt overlaps the ground
  // under the downhill side, where a level crown would leave a line of sky.
  for (let stand = 0; stand < 220; stand++) {
    const bearing = rnd() * Math.PI * 2,
      dist = 137 + rnd() * 208, idx = sectors.stand(bearing);
    for (let tree = 0; tree < GROVE.trees; tree++) {
      const a = bearing + (rnd() - 0.5) * 0.09,
        r = dist + (rnd() - 0.5) * 12;
      const y = ridgeHeight(a, r),
        x = r * Math.sin(a),
        z = r * Math.cos(a);
      // Interlocking olive boughs have an irregular shoulder and several silver-green tips.
      // Three low, offset crowns share the slope, breaking the spherical outline against the sky.
      const height = 1.45 + rnd()*1.45, radius = .91+rnd()*1.1;
      const haze = .2+.38*Math.min(1, Math.max(0, (r-132)/222));
      const seed = rnd()*Math.PI*2, tint = .79+rnd()*.34;
      for (let lobe=0; lobe<(r>180?2:3); lobe++) {
        const bearing = seed+lobe*2.40, spread = lobe ? radius*.70 : 0;
        const cx = x+Math.cos(bearing)*spread, cz = z+Math.sin(bearing)*spread;
        const w = radius*(lobe ? .7+rnd()*.24 : 1.03);
        const h = height*(lobe ? .69+rnd()*.26 : 1.05), base = pos.length/3;
        const sides = GROVE.sides;
        const rings = r>180 ? [[-.97,.48],[h*.4,1],[h,.36]] : [[-.97,.48],[h*.27,1],[h*.74,.86],[h,.30]];
        for (const [top,width] of rings) {
          for(let k=0;k<sides;k++) {
            const f=bearing+k*Math.PI*2/sides, widthHere=w*width*(.80+.36*rnd());
            pos.push(cx+Math.cos(f)*widthHere,y+top+w*(rnd()-.45)*.34,cz+Math.sin(f)*widthHere);
            const sun=.73+.28*Math.max(0,SUN_XZ[0]*Math.cos(f)+SUN_XZ[1]*Math.sin(f));
            const v=tint*sun*(.81+.22*Math.max(0,top/h))*(.88+.24*rnd());
            rgb.push(.08*v*(1-haze)+.60*haze,.125*v*(1-haze)+.61*haze,.07*v*(1-haze)+.57*haze);
            if (top<h) {
              const i=pos.length/3-1, j=i-k+(k+1)%sides;
              idx.push(i,i+sides,j,j,i+sides,j+sides);
            }
          }
        }
        const cap=base+(rings.length-1)*sides;
        for(let k=1;k<sides-1;k++) idx.push(cap,cap+k,cap+k+1);
      }
    }
  }
  const groves = new THREE.BufferGeometry();
  groves.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  groves.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  const beforeDraw = sectors.finish(groves);
  const treeMat = Object.hasOwn(M, 'groves')
    ? M.groves
    : (M.groves = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }));
  treeMat.name = 'town/distant groves';
  treeMat.userData.beforeDraw = function (...a) { syncTownU(); return beforeDraw.apply(this, a); };
  treeMat.userData.noShadow = true;
  treeMat.userData.noAOMesh = true;
  treeMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, townU, WX_UNIFORMS);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGroveXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGroveXZ=position.xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec2 townWet; uniform vec3 townFog; uniform float wxWet;\nvarying vec2 vGroveXZ;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        { // boughs and the gaps between them: the crowns were smooth lumps on the ridge line
          vec2 gq=vGroveXZ*1.6, gi=floor(gq), gf=fract(gq); gf=gf*gf*(3.-2.*gf);
          float gA=fract(sin(dot(gi,vec2(127.1,311.7)))*43758.5453), gB=fract(sin(dot(gi+vec2(1.,0.),vec2(127.1,311.7)))*43758.5453);
          float gC=fract(sin(dot(gi+vec2(0.,1.),vec2(127.1,311.7)))*43758.5453), gD=fract(sin(dot(gi+vec2(1.,1.),vec2(127.1,311.7)))*43758.5453);
          float gFade=1.-smoothstep(.25,.7,length(fwidth(gq)));
          diffuseColor.rgb*=1.+(mix(mix(gA,gB,gf.x),mix(gC,gD,gf.x),gf.y)-.5)*.5*gFade;
        }
        if (townWet.y < .99) {
          float gDist = length(vGroveXZ);
          float gMist = (1. - townWet.y) * (.32 + .52 * smoothstep(125., 340., gDist));
          diffuseColor.rgb *= 1. - .34 * wxWet;
          diffuseColor.rgb = mix(diffuseColor.rgb, townFog * .72, clamp(gMist, 0., .92));
        }`);
  };
  b.add(treeMat, groves);
  // Distant buildings share material batches. Window apertures are ink-dark
  // recesses in the same draw. Their scale is still in metres.
  const hue = [0xbaa88b, 0xb4a18d, 0xc3b093, 0xb3a290],
    paint = hue.map((c) => M.surface('plaster', c));
  for (const [cx, cz, n] of [
    [137, -27, 15],
    [-144, 52, 21],
    [-25, -120, 17],
    [50, 130, 13],
  ]) {
    for (let j = 0; j < n; j++) {
      const x = cx + (rnd() - 0.5) * 46,
        z = cz + (rnd() - 0.5) * 35;
      const y = ridgeHeight(Math.atan2(x, z), Math.hypot(x, z)) - 0.8,
        h = 5 + rnd() * 7,
        w = 5 + rnd() * 5,
        d = 4 + rnd() * 4;
      b.box(paint[j % 4], x, y + h / 2, z, w, h, d, { collide: false });
      // Hip roof at silhouette distance.
      const g = new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4).scale(w * 0.76, 2.1, d * 0.78);
      g.translate(x, y + h + 1.0, z);
      b.add(M.roof, g);
      for (const s of [-1, 1])
        for (const off of [-0.27, 0.05, 0.31]) {
          b.box(M.darkWood, x + w * off, y + h - 1.35, z + s * (d * 0.5 + 0.02), 0.7, 1.1, 0.05, { collide: false });
        }
    }
  }
}
