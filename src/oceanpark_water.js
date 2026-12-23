// Water of Headland Park (shader bodies, see src/oceanpark_surface.js). Both read the game's tiling
// wave-normal map in world metres.
//   sea     the open sea 125 m below the terraces: swell and chop at three scales, wind lanes that roughen
//           or calm the glitter, cloud shadow, shoaling colour and a broken foam line from the mapped coast
//   lagoon  the shallow reflecting pool on the plaza: a tiled floor seen through moving water (refraction by
//           the ripples, caustic light), sky by Fresnel and the banks and palms by a planar reflection
import * as THREE from 'three';
import { seaDistance } from './oceanpark_coast.js';
import { OP_BACKDROP as B, OP_COAST as K, OP_LAGOON, OP_BRIDGE } from './oceanpark_config.js';
import { OP_A, OP_AREA_KINDS } from '../assets/maps/hk_oceanpark/oceanpark_data.js';
import { oceanparkGround, pairs } from './oceanpark_ground.js';
import { extent } from './hk_data.js';
import { SURFACE } from './config_surface.js';
import { OP_REAL_BED } from './oceanpark_real_glsl.js';

const OSH = SURFACE.shoreline;
function lagoonShoreGlsl() {
  const g = oceanparkGround();
  let pts = [], e = { x0: 10.5, x1: 46.3, z0: -50.8, z1: -5.8 };
  for (const a of OP_A) {
    if (OP_AREA_KINDS[a[0]] !== 'water') continue;
    const p = pairs(a, 1), ex = extent(p), cx = (ex.x0 + ex.x1) / 2, cz = (ex.z0 + ex.z1) / 2;
    if (g.inPlay(cx, cz)) { pts = p; e = ex; break; }
  }
  const f = (n) => n.toFixed(2);
  const segs = pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length];
    return `ld=min(ld,opSegD(lp,vec2(${f(p[0])},${f(p[1])}),vec2(${f(q[0])},${f(q[1])})));`;
  });
  const iw = OP_LAGOON.island[0] / 2;
  const isles = OP_LAGOON.islands.map(([fx, fz]) => {
    const x = e.x0 + (e.x1 - e.x0) * fx, z = e.z0 + (e.z1 - e.z0) * fz;
    return `ld=min(ld,opBoxD(lp,vec2(${f(x)},${f(z)}),vec2(${f(iw)})));`;
  });
  const BR = OP_BRIDGE, ph = BR.pier / 2, hw = BR.w / 2, ehw = BR.ewW / 2;
  const piers = [];
  for (let z = BR.z0 + 2; z < BR.z1; z += BR.pierStep) {
    for (const s of [-1, 1]) piers.push([BR.x + s * (hw - 0.4), z]);
  }
  for (let x = BR.ewX0 + 4; x < BR.ewX1 - 2; x += BR.pierStep) {
    if (Math.abs(x - BR.x) < hw + 0.6) continue;
    for (const s of [-1, 1]) piers.push([x, BR.ewZ + s * (ehw - 0.4)]);
  }
  const pierLines = piers.map(([x, z]) => `ld=min(ld,opBoxD(lp,vec2(${f(x)},${f(z)}),vec2(${f(ph)})));`);
  return [
    'float ld=99.;',
    ...segs, ...isles, ...pierLines,
    'float lSurge=.5+.5*sin(lt*1.5-ld*5.+texture2D(opNoise,lp*.35).g*5.);',
    'float lNoise=texture2D(opNoise,lp*2.2+vec2(lt*.05,-lt*.04)).g;',
    `float lMeniscus=(1.-smoothstep(.0,${f(OSH.lagoonMeniscusW)}+.10*lSurge,max(0.,ld)))*(.58+.42*lNoise)*${f(OSH.lagoonMeniscusK)};`,
    'lMeniscus=max(lMeniscus,(1.-smoothstep(.0,.09,max(0.,ld)))*.78);',
    'opLagFoam=0.; col*=1.-.30*lMeniscus;',  // a dark wet line where the water meets stone: still water carries no foam
    'opRough=mix(.045,.12,lMeniscus); opMN=normalize(vec3(slope*(1.-.6*lMeniscus),1.));',
  ].join('\n');
}
const LAGOON_SHORE = lagoonShoreGlsl();

export const sea = `
opFrame(vWPosAO);
vec2 sp=vWPosAO.xz; float st=opTime, sd=length(vViewPosition);
float near=1.-smoothstep(120.,700.,sd), mid=1.-smoothstep(600.,2600.,sd);
vec3 n1=texture2D(normalMap,sp/173.+vec2(.86,.5)*st*.0031).xyz*2.-1.;
vec3 n2=texture2D(normalMap,sp/41.+vec2(-.31,.95)*st*.0087+.31).xyz*2.-1.;
vec3 n3=texture2D(normalMap,sp/9.7-vec2(.8,.6)*st*.021+.7).xyz*2.-1.;
vec4 lane=texture2D(opNoise,sp/2300.+vec2(st*.0004,0.)), lane2=texture2D(opNoise,vec2(sp.x/900.,sp.y/260.)+.3);
float wind=smoothstep(.30,.72,lane.r*.6+lane2.g*.4);                  // cat's paws: ruffled against slick water
vec2 slope=n1.xy*.50*mid+n2.xy*.46*mid*(.5+.5*wind)+n3.xy*.34*near*(.35+.65*wind);
opMN=normalize(vec3(slope*1.25,1.)); opNK=1.;
float shore=opShore(sp);
float shoal=1.-smoothstep(0.,95.,shore);
vec3 deep=vec3(.006,.040,.068), reef=vec3(.016,.135,.140);
vec3 col=mix(deep,reef,shoal*shoal);
float cloud=smoothstep(.38,.70,texture2D(opNoise,sp/5200.+.21).r);
col*=mix(.62,1.12,cloud);
// light scattered back out of the faces turned to the sun
vec3 toEye=normalize(cameraPosition-vWPosAO);
float through=pow(max(dot(-toEye,opSun)*.5+.5,0.),4.)*(.3+.7*wind);
col+=vec3(.010,.050,.045)*through;
// foam: a breathing band on the rocks, lace drifting off it, a few whitecaps in the wind lanes
float surge=.5+.5*sin(shore*.55-st*.9+lane2.g*6.);
float band=smoothstep(11.+5.*surge,1.5,shore)*smoothstep(.34,.62,texture2D(opNoise,sp/21.+vec2(st*.004,-st*.003)).g+.25*surge);
float lace=smoothstep(34.,6.,shore)*smoothstep(.64,.80,texture2D(opNoise,sp/13.-vec2(st*.006,st*.002)).g)*.5;
float caps=smoothstep(.80,.90,texture2D(opNoise,sp/57.+vec2(st*.0045,st*.002)).g*.55+wind*.45)*near*.45;
float foam=clamp(band+lace+caps,0.,1.)*step(shore,254.);
col=mix(col,vec3(.74,.78,.78),foam);
opRough=mix(.085,.30,smoothstep(80.,2600.,sd))+.10*wind+.5*foam; opMetal=0.;
diffuseColor.rgb=col;
`;

export const lagoon = `
opFrame(vWPosAO);
vec2 lp=vWPosAO.xz; float lt=opTime;
vec3 toEye=normalize(cameraPosition-vWPosAO);
vec3 r1=texture2D(normalMap,lp/6.3+vec2(.013,.008)*lt).xyz*2.-1.;
vec3 r2=texture2D(normalMap,lp/2.1-vec2(.011,.017)*lt+.4).xyz*2.-1.;
float lnear=1.-smoothstep(25.,90.,length(vViewPosition));
vec2 slope=r1.xy*.26+r2.xy*.20*lnear;
opMN=normalize(vec3(slope,1.)); opNK=1.;
// the floor, displaced by the view through the water and by the ripples above it
float depth=.26;
vec2 fp=lp-toEye.xz/max(toEye.y,.22)*depth*.75+slope*depth*1.6;
vec2 tq=fp/.45, tf=fract(tq), te=min(tf,1.-tf)*.45; vec2 tid=floor(tq);
float grout=opAA(min(te.x,te.y),.006,opPx*1.5);
vec4 fn=texture2D(opNoise,fp*.9), fl=texture2D(opNoise,fp*.045+.6);
vec3 tile=mix(vec3(.105,.150,.150),vec3(.155,.200,.190),opH1(tid))*(.80+.36*fn.g);
tile=mix(tile,vec3(.24,.26,.24),step(.92,opH1(tid+5.)));              // the odd pale replacement slab
tile=mix(tile,vec3(.075,.10,.095),grout*.85);
float algae=smoothstep(.50,.80,fl.r*.6+fl.g*.4);
tile=mix(tile,vec3(.060,.115,.050),algae*.55);
float silt=smoothstep(.55,.85,texture2D(opNoise,fp*.11+.2).g);
tile=mix(tile,vec3(.20,.19,.15),silt*.35);
${OP_REAL_BED}
// caustics: two drifting cell fields, bright where their ridges cross
float c1=texture2D(opNoise,fp*.115+vec2(.011,.007)*lt).a, c2=texture2D(opNoise,fp*.16-vec2(.009,.013)*lt+.5).a;
float caustic=pow(clamp(c1*c2*1.9,0.,1.),2.6)*opCaustics;
vec3 col=tile*(.80+2.1*caustic);
float path=depth/max(toEye.y,.2);
col*=exp(-path*vec3(.95,.40,.52));                                    // water takes the red first
col+=vec3(.006,.016,.011)*min(path,3.);
opRough=.045; opMetal=0.; opLagoon=1.;
${LAGOON_SHORE}
diffuseColor.rgb=col;
`;

// The planar reflection replaces the sky reflection where the mirror pass drew something (banks, palms,
// buildings, soldiers); the BRDF still supplies the sun and the sky everywhere else.
export const MIRROR_DECL = `uniform float opMirrorOn; uniform sampler2D opMirror; uniform mat4 opMirrorM; float opLagoon=0., opLagFoam=0.;
float opSegD(vec2 p,vec2 a,vec2 b){ vec2 pa=p-a,ba=b-a; return length(pa-ba*clamp(dot(pa,ba)/max(dot(ba,ba),1e-5),0.,1.)); }
float opBoxD(vec2 p,vec2 c,vec2 h){ vec2 q=abs(p-c)-h; return length(max(q,0.))+min(max(q.x,q.y),0.); }`;
export const MIRROR = `
if(opMirrorOn>.5&&opLagoon>.5){
  vec4 sc=opMirrorM*vec4(vWPosAO,1.);
  vec3 nW=normalize(inverseTransformDirection(normal,viewMatrix));
  vec2 muv=clamp(sc.xy/sc.w+opMN.xy*vec2(.016,.034),.003,.997), mo=vec2(.0011,.0018);
  vec4 bounce=.25*(texture2D(opMirror,muv+mo)+texture2D(opMirror,muv-mo)+texture2D(opMirror,muv+mo*vec2(1.,-1.))+texture2D(opMirror,muv-mo*vec2(1.,-1.)));
  float fres=.02+.98*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),5.);
  outgoingLight=mix(outgoingLight,outgoingLight-reflectedLight.indirectSpecular+bounce.rgb*fres,clamp(bounce.a,0.,1.)*(1.-.88*opLagFoam));
}
if(opLagFoam>.005) outgoingLight+=vec3(.18,.21,.22)*opLagFoam;
`;

// Distance to the mapped coast as a texture over the backdrop square: R = metres out to sea (0 on land,
// 255 = far or unknown).
let coast = null;
export function coastTexture() {
  if (coast) return coast;
  const R = B.R + K.cell, n = Math.ceil((2 * R) / K.cell) + 1, data = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const d = seaDistance(-R + i * K.cell, -R + j * K.cell);
    data[j * n + i] = Math.max(0, Math.min(255, Math.round(d)));
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RedFormat);
  tex.name = 'Headland coast distance';
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  coast = { tex, R };
  return coast;
}
export const SHORE_DECL = (R) => `uniform sampler2D opCoast;
float opShore(vec2 p){ vec2 uv=(p+${R.toFixed(1)})/${(2 * R).toFixed(1)};
  if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.) return 255.;
  return texture2D(opCoast,uv).r*255.; }`;
