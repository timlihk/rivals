// Sample a chipped height field once at startup. Colour is the exposed substrate;
// the companion tangent normal makes the lip and facets respond to the actual light.
import * as THREE from 'three';
import { makeRng } from './textures.js';

const N = 128;
const cache = new Map();
const clamp = x => Math.max(0, Math.min(1,x));
// Hole decals take the open sky's blue light and none of the baked bounce, so stone and plaster are kept
// warm here: they then read as neutral, freshly broken material on the wall.
const palette = {
  metal: [174,173,165], concrete: [200,150,110], plaster: [228,204,160],
  brick: [175,103,76], wood: [183,142,89],
};

export function reliefMaps(kind) {
  if (!palette[kind]) return null;
  if (cache.has(kind)) return cache.get(kind);
  const layers = Array.from({length:2}, () => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = N;
    const ctx = canvas.getContext('2d');
    return {ctx, image:ctx.createImageData?.(N,N), tex:new THREE.CanvasTexture(canvas)};
  });
  const [colour, normal] = layers;
  colour.tex.colorSpace = THREE.SRGBColorSpace;
  const shape = new THREE.PlaneGeometry(1,1,10,10);
  if (colour.image?.data && normal.image?.data) {
    const heights=paint(kind,colour,normal), verts=shape.attributes.position, uv=shape.attributes.uv;
    for(let j=0;j<verts.count;j++) {
      const x=Math.round(uv.getX(j)*(N-1)), y=Math.round((1-uv.getY(j))*(N-1));
      verts.setZ(j,Math.max(0,heights[y*N+x])/N);
    }
  }
  const result = {map:colour.tex, normalMap:normal.tex, shape};
  cache.set(kind,result);
  return result;
}

function paint(kind, colour, normal) {
  const rnd = makeRng(73 + Object.keys(palette).indexOf(kind));
  const teeth = Float32Array.from({length:22}, () => rnd());
  const cracks = Array.from({length:8}, (_,i) => ({
    angle:(i+rnd()*.85)*Math.PI/4, length:.4+rnd()*.48, bend:rnd()-.5,
  }));
  const h = new Float32Array(N*N), rgba=colour.image.data;
  const metal=kind==='metal', wood=kind==='wood', chalk=kind==='plaster';
  for (let y=0;y<N;y++) for (let x=0;x<N;x++) {
    const i=y*N+x, u=(x+.5)/N*2-1, v=(y+.5)/N*2-1;
    const a=Math.atan2(v,u), r=Math.hypot(u,v);
    const f=(a/(Math.PI*2)+1)*teeth.length, j=Math.floor(f), t=f-j;
    const tooth=teeth[j%teeth.length]*(1-t)+teeth[(j+1)%teeth.length]*t;
    const grain=Math.sin(u*210+Math.sin(v*6))*.5+.5, grit=rnd();
    const radius=wood?Math.hypot(u*1.8,v*(.85+.5*grain)):r;
    const pit=(metal?.19:.17)+tooth*.12;
    const rim=pit+(metal?.085:.14)+tooth*.10;
    const edge=rim+(metal?.12:wood?.19:.34)*tooth+(wood?.48*grain:.06*grit);
    let coverage=clamp((edge-radius)*35), light=.81+.25*grit;
    if (radius<pit) {
      const depth=clamp(radius/pit);
      light=.036+.12*depth**3;
      h[i]=-6*(1-depth*depth);
    } else if (radius<rim) {
      const slope=(radius-pit)/(rim-pit);
      h[i]=(metal?5.2:3.0)*(1-slope)*(tooth+.45);
      light*=metal?1.02:.70+.25*tooth;
    } else {
      h[i]=coverage*(metal?.5:1.5)*(grit-.25);
      light*=wood?.8+.28*grain:metal?.84+.22*tooth:.98+.24*tooth; // fresh, paler stone where the face spalled off
    }
    if (!metal && !wood && r>pit && r<.98) {
      for (const c of cracks) {
        if (r>=c.length) continue;
        const angle=c.angle+c.bend*(r-.4)+.038*Math.sin(r*23+c.angle);
        const dist=r*Math.abs(Math.sin(a-angle));
        if (Math.cos(a-angle)>0 && dist < .012*(1-r/c.length)+.002) {
          coverage=Math.max(coverage,.69*(1-r/c.length)); light*=.35; h[i]-=1;
        }
      }
    }
    const base=palette[kind];
    for(let k=0;k<3;k++) rgba[i*4+k]=base[k]*light+(chalk && radius>rim?12:0);
    rgba[i*4+3]=255*coverage;
  }
  const data=normal.image.data;
  for(let y=0;y<N;y++) for(let x=0;x<N;x++) {
    const i=y*N+x;
    const dx=(h[y*N+Math.max(0,x-1)]-h[y*N+Math.min(N-1,x+1)])*.72;
    const dy=(h[Math.min(N-1,y+1)*N+x]-h[Math.max(0,y-1)*N+x])*.72;
    const d=Math.hypot(dx,dy,1);
    const pixel = i * 4;
    data[pixel] = 128 + 127 * dx / d;
    data[pixel + 1] = 128 + 127 * dy / d;
    data[pixel + 2] = 128 + 127 / d;
    data[pixel + 3] = 255;
  }
  for(const l of [colour,normal]) l.ctx.putImageData(l.image,0,0);
  return h;
}
