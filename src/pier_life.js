// Things that move on a quay with nobody on it: gulls wheeling over the water, flags and a windsock in the
// breeze, scraps of wrapping skating across the apron, an amber beacon turning on the machine house and
// warm air off a refrigeration set. One mesh and one draw call; every motion is computed in the vertex
// shader from the shared weather clock, so nothing here runs per frame on the CPU. Scenery only.
import * as THREE from 'three';
import { WX_UNIFORMS } from './weather_surface.js';

export const LIFE = Object.freeze({ gull: 1, scrap: 2, beacon: 3, vapour: 4, flag: 5, fixed: 6 });
const WIND = .63; // heading the breeze blows towards, radians from +x (the rain and the sea use the same)

const vertex = `
attribute vec4 life; attribute vec3 shape; uniform float lifeTime; varying float lifeFade, lifeKind, lifeU; varying vec2 lifeUV; varying vec3 lifeN;
mat2 lifeTurn(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}`;
const move = `
vec3 transformed=position; vec3 q=shape; vec2 card=vec2(0.);
float kind=life.x, ph=life.y, t=lifeTime; lifeFade=1.; lifeKind=kind; lifeU=0.; lifeUV=vec2(0.); lifeN=vec3(0.,1.,0.);
if(kind<1.5){
  // shape.x runs out along the wing; a bird beats for a while, then glides with its wings held a little up
  float beat=smoothstep(-.2,.4,sin(t*.45+ph*17.));
  q.y+=abs(q.x)*(.62*sin(t*(4.4+ph*2.)+ph*40.)*beat+.14);
  float a=t*life.w+ph*6.2832;
  q.xy=lifeTurn(.32*sign(life.w))*q.xy;
  q.xz=lifeTurn(a+(life.w<0.?3.14159:0.))*q.xz;
  transformed+=q+vec3(cos(a),.0,sin(a))*life.z; transformed.y+=1.6*sin(a*2.+ph*5.);
  lifeN=normalize(vec3(cos(a)*.3,1.,sin(a)*.3));
} else if(kind<2.5){
  // a scrap lies still, lifts on a gust, skates downwind and settles; it fades in and out at the ends of its run
  float f=fract(t*.031*(1.+ph)+ph), gust=smoothstep(0.,.12,f)*(1.-smoothstep(.82,1.,f));
  q.xz=lifeTurn(t*life.z*.7+ph*9.)*q.xz; q.yz=lifeTurn(sin(t*life.z+ph*5.)*1.1*gust)*q.yz;
  transformed+=q+vec3(cos(${WIND.toFixed(2)}),0.,sin(${WIND.toFixed(2)}))*f*life.w;
  transformed.y=max(transformed.y,.0)+.03+.16*abs(sin(t*2.3+ph*11.))*gust;
  lifeFade=gust;
} else if(kind<3.5){
  q.xz=lifeTurn(t*4.6+ph)*q.xz; transformed+=q;
} else if(kind<4.5){
  // warm air: cards that rise, spread, lean downwind and thin out
  float f=fract(t*life.w+ph);
  transformed+=vec3(cos(${WIND.toFixed(2)}),0.,sin(${WIND.toFixed(2)}))*(1.5*f*f)+vec3(.10*sin(t*1.3+ph*30.),f*2.6,0.);
  card=q.xy*(.35+1.5*f); lifeUV=q.xy; lifeFade=sin(3.14159*sqrt(f))*life.z;
} else if(kind<5.5){
  // cloth: shape.x is the distance from the hoist; estimate fold slope for sun/sky shading
  float w1=q.x*5.2-t*7.+ph*6., w2=q.x*2.1-t*3.1;
  float dz=5.2*.085*q.x*cos(w1)+.085*sin(w1)+2.1*.05*q.x*cos(w2)+.05*sin(w2);
  q.z+=sin(w1)*.085*q.x+sin(w2)*.05*q.x;
  q.y-=.07*q.x*q.x*(1.+.3*sin(t*.8+ph));
  float hd=${WIND.toFixed(2)}+.25*sin(t*.37+ph*3.);
  q.xz=lifeTurn(hd)*q.xz;
  lifeN=normalize(vec3(-dz,0.,1.)); lifeN.xz=lifeTurn(hd)*lifeN.xz;
  lifeU=shape.x;
  transformed+=q;
} else { transformed+=q; lifeN=normalize(vec3(q.x,.4,q.z)+vec3(0.,1e-4,0.)); }`;
const project = `
vec4 mvPosition=modelViewMatrix*vec4(transformed,1.); mvPosition.xy+=card; gl_Position=projectionMatrix*mvPosition;`;

let material;
export function lifeMaterial() {
  if (material) return material;
  material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  material.name = 'Pier life';
  Object.assign(material.userData, { noShadow: true, noMirror: true, noAOMesh: true });
  material.onBeforeCompile = (s) => {
    s.uniforms.lifeTime = WX_UNIFORMS.wxTime;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + vertex)
      .replace('#include <begin_vertex>', move).replace('#include <project_vertex>', project);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float lifeFade, lifeKind, lifeU; varying vec2 lifeUV; varying vec3 lifeN;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.a*=lifeFade*(1.-smoothstep(.12,.5,length(lifeUV)));
      if(lifeKind>4.5 && lifeKind<5.5){
        vec3 sunD=normalize(vec3(.9115,.2164,.3498));
        float ndl=dot(normalize(lifeN),sunD);
        vec3 lit=vec3(.30,.35,.42)+vec3(1.10,.78,.48)*(max(ndl,0.)*.82+max(-ndl,0.)*.40);
        diffuseColor.rgb*=lit*(.84+.16*clamp(lifeU,0.,1.));
      } else if(lifeKind<2.5 || lifeKind>5.5){
        diffuseColor.rgb*=mix(vec3(.34,.38,.44),vec3(.92,.76,.56),.45+.55*clamp(lifeN.y,-1.,1.));
      }`);
  };
  return material;
}

// Collects triangles: each vertex has an anchor (position), an offset the shader animates (shape), a colour and four parameters.
function sheet() {
  const pos = [], shape = [], col = [], life = [], idx = [];
  const tri = (anchor, pts, colours, params) => {
    const k = pos.length / 3;
    for (const [i, p] of pts.entries()) { pos.push(...anchor); shape.push(...p); col.push(...(colours[i] || colours[0])); life.push(...params); }
    for (let i = 2; i < pts.length; i++) idx.push(k, k + i - 1, k + i);
  };
  const geometry = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('shape', new THREE.Float32BufferAttribute(shape, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    g.setAttribute('life', new THREE.Float32BufferAttribute(life, 4));
    g.setIndex(idx);
    return g;
  };
  return { tri, geometry };
}

export function harbourLife(b) {
  const s = sheet(), white = [.48, .47, .44, 1], grey = [.26, .27, .29, 1], tip = [.035, .035, .04, 1];
  // gulls: centre of the circle, radius, phase, angular speed
  for (const [x, y, z, r, ph, w] of [[-8, 15, -34, 13, .1, .21], [6, 19, -30, 19, .55, -.16], [22, 13, 30, 11, .3, .24], [-30, 17, 27, 16, .8, .18],
    [44, 22, -6, 14, .45, -.2], [-46, 16, -10, 12, .92, .23], [2, 26, 4, 27, .67, .11]]) {
    const at = [x, y, z], p = [LIFE.gull, ph, r, w];
    s.tri(at, [[0, 0, .26], [.07, .02, 0], [0, 0, -.24], [-.07, .02, 0]], [white, white, grey, white], p);
    for (const k of [-1, 1]) {
      s.tri(at, [[k * .05, .02, .10], [k * .36, .02, .13], [k * .36, .02, -.05], [k * .05, .02, -.09]], [grey, grey, grey, grey], p);
      s.tri(at, [[k * .36, .02, .13], [k * .68, .02, .02], [k * .36, .02, -.05]], [grey, tip, grey], p);
    }
  }
  // scraps of wrapping and paper on the apron: start, tumble rate, run
  for (const [x, z, ph, spin, run, tone] of [[-24, -9, .13, 2.1, 17, .15], [-6, 3.5, .47, 3.0, 12, .09], [9, -15, .71, 1.6, 15, .17], [-17, 15, .9, 2.6, 13, .11], [14, 8, .29, 2.2, 10, .14]]) {
    const c = [tone, tone * .97, tone * .9, .92];
    s.tri([x, 0, z], [[-.13, 0, -.09], [.13, 0, -.10], [.15, .03, .09], [-.11, 0, .10]], [c], [LIFE.scrap, ph, spin, run]);
  }
  // beacon on the machine house: a dome with two bright faces turning inside it
  const hot = [7.5, 3.1, .35, 1], amber = [.55, .2, .02, 1];
  for (const [k, lamp] of [[-.36, 13.33, -5.4], [2.8, 13.33, -5.4]].entries()) for (let i = 0; i < 6; i++) {
    const a0 = i * Math.PI / 3, a1 = a0 + Math.PI / 3, r = .15;
    s.tri(lamp, [[Math.cos(a0) * r, 0, Math.sin(a0) * r], [Math.cos(a1) * r, 0, Math.sin(a1) * r], [Math.cos(a1) * r * .8, .26, Math.sin(a1) * r * .8], [Math.cos(a0) * r * .8, .26, Math.sin(a0) * r * .8]],
      [i % 3 === 0 ? hot : amber], [LIFE.beacon, k * 2.1, 0, 0]);
  }
  // warm air off the refrigeration set on the box at the west end of the mid lane, and from the freighter's funnel
  for (const [x, y, z, n, alpha, rate] of [[-22.2, 2.2, 6.0, 5, .30, .21], [-21.5, 11.6, -35.2, 6, .34, .12]]) {
    const c = y > 5 ? [.10, .10, .11, 1] : [.80, .84, .90, 1];
    for (let i = 0; i < n; i++) s.tri([x, y, z], [[-.5, -.5, 0], [.5, -.5, 0], [.5, .5, 0], [-.5, .5, 0]], [c], [LIFE.vapour, i / n + .07 * (i % 2), alpha, rate]);
  }
  // an ensign at the freighter's stern, a house pennant on the west hut, a windsock strip on the east lamp mast
  for (const [x, y, z, len, hoist, c, d] of [[-23.4, 6.3, -30.2, 1.5, .85, [.14, .035, .030, 1], [.12, .028, .024, 1]], [-24.5, 3.5, -16.5, .62, .36, [.038, .058, .088, 1], [.045, .068, .10, 1]],
    [29.6, 8.6, -19.4, 1.3, .34, [.28, .11, .032, 1], [.22, .22, .20, 1]]]) {
    const n = 6, pole = [.09, .095, .10, 1], drop = y > 8 ? .5 : y > 5 ? 2.6 : .48; // the hut's staff stops at its ridge
    for (const [dx, dz] of [[.022, 0], [0, .022]]) s.tri([x, y, z], [[-dx, -drop, -dz], [dx, -drop, dz], [dx, hoist / 2 + .08, dz], [-dx, hoist / 2 + .08, -dz]], [pole], [LIFE.fixed, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
      const x0 = len * i / n, x1 = len * (i + 1) / n, taper = (u) => hoist * (1 - .25 * u / len) / 2;
      s.tri([x, y, z], [[x0, -taper(x0), 0], [x1, -taper(x1), 0], [x1, taper(x1), 0], [x0, taper(x0), 0]], [i % 2 ? d : c], [LIFE.flag, x * .13 % 1, 0, 0]);
    }
  }
  b.add(lifeMaterial(), s.geometry());
}
