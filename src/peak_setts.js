// Granite sett paving of The Peak: the blocks of the plaza's central disc and the channels along the road
// kerbs. World-space courses of setts, each a little different in length and tone, with recessed joints
// that hold dirt and moss, polished along the lines feet take, and faded to the paving's own average
// before the joints could alias at a distance. The tablet and low tiers skip the per-sett length jitter,
// the wandering course lines and the second noise lookup.
import * as THREE from 'three';
import { worldSurface } from './peak_materials.js';

const liteTier = () => globalThis.__game?.qualityLevel === 'tablet' || globalThis.__game?.qualityLevel === 'low';
const cache = new WeakMap();

// Every sett has its own length: the two joints beside the point are jittered, the far one is re-read.
const JITTER = `
    float j0=(pkH1(vec2(ci,row+5.))-.5)*.3, j1=(pkH1(vec2(ci+1.,row+5.))-.5)*.3;
    x0=ci+j0; x1=ci+1.+j1;
    if(bx<x0){ id=ci-1.; x1=x0; x0=ci-1.+(pkH1(vec2(ci-1.,row+5.))-.5)*.3; }
    else if(bx>x1){ id=ci+1.; x0=x1; x1=ci+2.+(pkH1(vec2(ci+2.,row+5.))-.5)*.3; }`;

// wear is GLSL for a 0..1 polish mask over world xz (pkP), written in terms of the noise lookups n1 and n2:
// the stone is paler and smoother there, its shoulders rounder, its joints shallower and free of moss.
const body = (wear, lite) => `
  if(pkUp<.5){ vec3 g2=pkMicro(pkP/1.3,1.3); diffuseColor.rgb=vec3(.20,.20,.195)*mix(vec3(1.),g2,.6); pkRough=.82; pkNK=.6; }
  else {
    float far=smoothstep(.012,.07,pkPx);
    vec3 grain=pkMicro(pkP/1.3,1.3);
    vec4 n1=texture2D(pkNoise,pkP*.06), n2=${lite ? 'n1.gbra' : 'texture2D(pkNoise,pkP*.9)'};
    // courses: the course line wanders a little, so no two courses are quite the same height
    float yw=pkP.y${lite ? '' : '+.011*sin(pkP.y*41.)+.006*sin(pkP.x*3.1+pkP.y*17.)'};
    float row=floor(yw/.112), fy=fract(yw/.112), len=.185+.05*pkH1(vec2(row,3.));
    float bx=(pkP.x+pkH1(vec2(row,11.))*len)/len, ci=floor(bx), x0=ci, x1=ci+1., id=ci;
${lite ? '' : JITTER}
    float ex=min(bx-x0,x1-bx)*len, ey=min(fy,1.-fy)*.112, edge=min(ex,ey);
    float joint=pkAA(edge,.005,pkPx)*(1.-far), arris=1.-smoothstep(.0,.02,edge);
    vec2 sid=vec2(id,row);
    float h1=pkH1(sid), h2=pkH1(sid+7.3), h3=pkH1(sid+13.1);
    float wear=(${wear})*(.55+.45*fract(h2*7.31));   // harder and softer stones take a polish differently
    vec3 col=mix(vec3(.165,.165,.17),vec3(.27,.265,.255),h1);
    col=mix(col,vec3(.30,.24,.20),step(.86,h2)*.65);   // the odd rusty sett
    col=mix(col,vec3(.10,.105,.115),step(.9,h3)*.7);    // and the odd dark one
    col*=mix(vec3(1.),grain,.6)*(.85+.3*n1.r);
    col=mix(col,col*1.38+vec3(.03),wear*.75);
    col*=.84+.22*smoothstep(.0,.035,edge)*(1.-far*.5);
    vec3 dirt=mix(vec3(.125,.11,.09),vec3(.075,.105,.045),smoothstep(.45,.75,n1.g)*(1.-wear));
    dirt=mix(dirt,vec3(.21,.19,.16),wear*.6);   // trodden grit packs the joints of the walked band
    col=mix(col,dirt*(.7+.6*n2.b),joint*(1.-.45*wear)*.88);
    col*=1.-.14*smoothstep(.6,.85,n1.b)*smoothstep(.4,.8,n2.g)*(1.-far);
    vec3 avg=mix(vec3(.212,.21,.205),vec3(.25,.245,.235),wear)*mix(vec3(1.),grain,.6);
    col=mix(col,avg,far);
    pkRough=mix(.84+.1*(n2.g-.5),.46,wear*.8)+.08*joint; pkNK=1.;
    pkMN.xy+=vec2(bx-x0<x1-bx?-1.:1., fy<.5?-1.:1.)*arris*(.85+.35*wear)*(1.-far);
    pkHgt=-joint*.005*(1.-.6*wear);
    diffuseColor.rgb=col;
  }
`;

// base is a sett-sized stone material of the palette (its scan maps are reused); tag names the surface.
export function settPaving(base, tag, wear) {
  if (!cache.has(base)) cache.set(base, new Map());
  const byTag = cache.get(base);
  if (byTag.has(tag)) return byTag.get(tag);
  const mat = new THREE.MeshStandardMaterial({ map: base.map, normalMap: base.normalMap, roughness: 0.85, metalness: 0 });
  const m = worldSurface(mat, tag, body(wear, liteTier()), {});
  m.userData.noShadow = true;
  byTag.set(tag, m);
  return m;
}

// The plaza disc: the square's two granite bands cross at its centre, and feet spread from them onto the
// setts either side; the outer setts by the brass ring are walked little and keep their moss.
export const PLAZA_WEAR = 'clamp(.1+(1.-smoothstep(.5,1.9,min(abs(pkP.x),abs(pkP.y+7.))))*(.55+.45*n2.r),0.,1.)';
// The kerb channels: walked along their whole length, a little more in places.
export const CHANNEL_WEAR = 'clamp(.35+.6*n1.g,0.,1.)';
