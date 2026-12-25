// Central's ground and masonry, written as fields in world metres (no UVs): the photo sets supply grain and
// micro relief, these bodies add what a street has at every other scale. Resurfaced patches with tar seams,
// cracks, cast-iron covers, gutter silt, pavers with their joints, and the water the shower left: a damp
// film wherever the rain-cover map (src/weather_surface.js) says the sky is open, pooling by the kerbs and
// in the sags. Fine terms fade by screen footprint so nothing shimmers down the length of the road.
import * as THREE from 'three';
import { HK_STREET as S, HK_PRINCES as P } from './hk_config.js';
import { WET_XF } from './hk_wet_field.js';
import { LAMP_DARK } from './config_lighting.js';
import { HK_LEAF, LEAF_SCAN_CUT } from './hk_leaf_scan.js';

export const HK_DEAD_U = {
  hkDeadLamps: { value: Array.from({ length: LAMP_DARK.hkDeadMax }, () => new THREE.Vector4(0, -1e4, 0, 1)) },
  hkDeadN: { value: 0 },
};
export function addHkDeadLamp(x, y, z, radius = LAMP_DARK.hkDeadRadius) {
  const n = HK_DEAD_U.hkDeadN.value;
  if (n >= LAMP_DARK.hkDeadMax) return false;
  HK_DEAD_U.hkDeadLamps.value[n].set(x, y, z, radius);
  HK_DEAD_U.hkDeadN.value = n + 1;
  return true;
}
export function resetHkDeadLamps() {
  HK_DEAD_U.hkDeadN.value = 0;
}
export const HK_DEAD_GLSL = `
uniform vec4 hkDeadLamps[${LAMP_DARK.hkDeadMax}]; uniform float hkDeadN;
float hkLampAlive(vec3 w){
  if(hkDeadN<.5) return 1.;
  float k=1.;
  for(int i=0;i<${LAMP_DARK.hkDeadMax};i++){
    if(float(i)>=hkDeadN) break;
    vec4 dl=hkDeadLamps[i]; vec2 dd=w.xz-dl.xz; float r=dl.w;
    float d2=dot(dd,dd);
    if(d2<r*r && abs(w.y-dl.y)<6.0) k*=smoothstep(r*.35,r,sqrt(d2));
  }
  return k;
}`;

const f = (v) => v.toFixed(2);
const DN = f(S.dvrc.northKerb), DS = f(S.dvrc.southKerb), IW = f(S.iceHouse.westKerb), IE = f(S.iceHouse.eastKerb);

// Declarations shared by every Central family (after pier_surface's `field`: ph, pn, pf, lineAA, microNormal).
export const common = `
uniform float hkMirrorOn, hkDetail, hkGrain; uniform vec3 hkMirrorFx; uniform sampler2D hkMirror, hkActors, hkWetMap; uniform mat4 hkMirrorM;` + HK_DEAD_GLSL + `
float hkCover(vec3 w){
  vec2 j=w.xz+(vec2(pn(w.xz*3.7),pn(w.xz*3.7+17.))-.5)*.65;
  return smoothstep(-.3,-.05,w.y-texture2D(wxCover,(j-wxCoverXf.xy)*wxCoverXf.zw).r);
}
float hkOpen(vec3 w){ return hkCover(w)*wxWet; }
vec4 hkWetS(vec2 p){ return texture2D(hkWetMap,(p-vec2(${WET_XF[0].toFixed(2)},${WET_XF[1].toFixed(2)}))*vec2(${WET_XF[2].toFixed(6)},${WET_XF[3].toFixed(6)})); }
// contact shade: darker ground under anything low that stands over it (cars, trams, tents, benches)
float hkShadeC(vec3 w,float cov){ float c=cov-w.y; return 1.-.55*smoothstep(.1,.5,c)*(1.-smoothstep(1.5,5.,c)); }
bool hkNS(vec2 p){return p.x<${IE}+.2&&p.y<${DN};}
float hkKerb(vec2 p){
  if(hkNS(p)) return max(0.,min(p.x-(${IW}),${IE}-p.x));
  return p.y>${DN}-.2&&p.y<${DS}+.2 ? max(0.,min(p.y-${DN},${DS}-p.y)) : 4.;
}
// Rings of the last drops in standing water: world-space height gradient (dotted with dFdx/dFdy in compile).
vec2 hkRipple(vec2 p){
  float aa=length(fwidth(p)), fade=(1.-smoothstep(.008,.04,aa))*(1.-smoothstep(8.,18.,length(vViewPosition)));
  if(fade<.01) return vec2(0.);
  vec2 s=vec2(0.);
  for(int i=0;i<2;i++){
    vec2 g=p/(.48+.21*float(i))+float(i)*7.3, id=floor(g), f=fract(g)-.5;
    float h=ph(id+float(i)*3.1), age=fract(hkTime*(.45+.3*h)+h*7.);
    vec2 c=f-(vec2(ph(id+1.7),ph(id+5.3))-.5)*.5; float d=length(c), r=age*.42;
    s+=c/max(d,1e-3)*sin((d-r)*65.)*smoothstep(.048,0.,abs(d-r))*(1.-age)*(1.-age)*step(.73,h);
  }
  return s*.055*fade;
}
// Crazing where the surfacing has failed: the borders of a jittered cell pattern, 0 on a crack.
float hkCrack(vec2 p){
  p+=(vec2(pn(p*3.1),pn(p*3.1+9.))-.5)*.35;
  vec2 i=floor(p),f=fract(p); float d1=9.,d2=9.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)); vec2 o=vec2(ph(i+g),ph(i+g+7.7)); float d=length(g+o-f); if(d<d1){d2=d1;d1=d;}else if(d<d2)d2=d; }
  return d2-d1;
}
`;
export const groundCommon = `
vec3 hkGroundBands(vec3 w,float jointBias,vec4 ws,float aa,out float dry){
  vec2 j=w.xz+(vec2(ws.a,ws.g)-.5)*.45;
  float open=smoothstep(-.3,-.05,w.y-texture2D(wxCover,(j-wxCoverXf.xy)*wxCoverXf.zw).r);
  dry=(1.-open)*step(.01,wxWet);
  if(wxWet<.05){
    float fDry=ws.r-.20-.06*jointBias;
    return vec3(0.,0.,smoothstep(.18,.02,fDry)*(1.-open*.75));
  }
  float f=ws.r-.51-.032*wxRain+.045*ws.b-.065*jointBias+.018*(ws.a-.5)+.52*(1.-open);
  return wetBands(f,aa,ws.a);
}
`;

export const road = `
vec3 hkW=vWPosAO; vec2 p=hkW.xz; float aa=max(length(fwidth(p)),.002);
hkCovR=texture2D(wxCover,(p-wxCoverXf.xy)*wxCoverXf.zw).r;
float hkNear=hkDetail*(1.-smoothstep(16.,40.,length(vViewPosition)));
vec2 q=hkNS(p)?p.yx:p; float kerbD=hkKerb(p);
vec4 ws=hkWetS(p);
float macro=ws.g, streak=aa<.08?pf(vec2(q.x*.045,q.y*1.7)+5.):.5;
vec2 cell=vec2(7.3,3.1), pc=vec2(q.x/cell.x+.37*floor(q.y/cell.y),q.y/cell.y), pid=floor(pc), pl=fract(pc);
float pr=step(.76,ph(pid+11.));
vec2 lo=vec2(.06+.3*ph(pid+3.),.05+.25*ph(pid+5.)), hi=vec2(.97-.3*ph(pid+7.),.95-.2*ph(pid+9.));
vec2 pe=min(pl-lo,hi-pl)*cell; float pd=min(pe.x,pe.y);
float fill=pr*smoothstep(-aa,aa,pd);
float seam=pr*(1.-smoothstep(.014,.014+aa,abs(pd)))*(1.-smoothstep(.02,.10,aa));
float worn=smoothstep(.56,.72,pn(p*.13+9.));
float trc=floor(q.y/6.3), trs=floor(q.x/27.), trOn=step(.62,ph(vec2(trc,trs)+3.)), trD=abs(fract(q.y/6.3)-.5)*6.3-(.25+.3*ph(vec2(trc,trs)));
float trench=trOn*(1.-smoothstep(0.,.02+aa,trD)), trSeal=trOn*(1.-smoothstep(.0,.03+aa,abs(trD)))*hkNear; // a utility trench, re-laid darker, its edges sealed
float crack=0.; if(hkNear>0.&&worn>0.&&length(vViewPosition)<15.){ float cd=hkCrack(p*2.15); crack=(1.-smoothstep(.005,.005+2.*aa,cd))*worn*hkNear; }
vec3 a=diffuseColor.rgb*mix(.80,1.12,macro)*mix(1.07,.90,streak);
a=mix(a,a*vec3(.60,.61,.64),fill*(.5+.5*ph(pid)));
a=mix(a,a*vec3(.62,.62,.66)*(.85+.3*pn(p*19.)),trench); a=mix(a,vec3(.035),trSeal*.8);
a*=(1.-.6*seam)*(1.-.30*crack)*(1.-.32*smoothstep(.60,.78,pf(vec2(q.x*.21,q.y*.8)+31.)));
a=mix(a,vec3(.15,.135,.11),exp(-kerbD*2.6)*(.5+.5*pn(q*vec2(.7,3.)))*.5);
hkHeight=-.0018*seam-.0016*crack;
float ag=.5; if(hkNear>.01){ ag=pn(p*43.); a*=.88+.22*ag*hkNear; }
// the stones of the aggregate stand up through the film: pale specks of two sizes near the eye, gone once a pixel covers them
float hkSt=0.; if(hkGrain>.5&&aa<.036){ float s1=pn(p*67.), s2=pn(p*151.+3.); hkSt=(smoothstep(.56,.84,s1)*.6+smoothstep(.6,.9,s2)*.7)*(1.-smoothstep(.014,.036,aa)); a*=1.+.8*hkSt; }
if(hkGrain>.5) a*=mix(.86,1.14,pn(p*2.3+7.))*mix(.9,1.1,pn(p*.61+3.));   // the binder is not one tone from kerb to kerb
vec2 mcell=vec2(23.,7.7), mid=floor(p/mcell), mo=(mid+.25+.5*vec2(ph(mid+2.),ph(mid+6.)))*mcell;
float mr=length(p-mo), lid=step(.58,ph(mid+41.))*(1.-smoothstep(.35,.35+aa,mr))*(1.-smoothstep(.04,.2,aa));
if(lid>.001){
  vec2 lp=(p-mo)*mat2(.8,-.6,.6,.8)*8.; float chk=step(.5,fract(lp.x))*step(.5,fract(lp.y))*(1.-smoothstep(.02,.07,aa));
  float rim=smoothstep(.27,.285,mr)*(1.-smoothstep(.30,.31,mr));
  a=mix(a,vec3(.074,.068,.062)*(.75+.6*chk)+vec3(.05,.02,.006)*pn(p*37.)+.03*rim,lid);
  hkHeight+=lid*.0015*chk;
}
vec2 gx=vec2(q.x/13.,0.); float gu=fract(gx.x)*13.-6.5;
float grate=step(abs(gu),.26)*step(.06,kerbD)*step(kerbD,.42)*(1.-smoothstep(.04,.2,aa));
if(grate>.5){ float slot=step(.5,fract(gu*14.)); a=mix(vec3(.07,.066,.06),vec3(.015),slot); hkHeight-=.012*slot; }
hkBand=hkGroundBands(hkW,max(seam,trSeal)*.65,ws,aa,hkDry);
hkBand.x*=(1.-.85*lid);
hkPud=hkBand.x*(1.-hkDry);
float tyre=ws.b;
hkFilm=max(hkBand.y,hkBand.z*.65)*(1.-hkDry)*(1.-.35*tyre*(1.-hkBand.x));
hkMir=wetMirror(hkBand)*(1.-hkDry)*step(.05,wxWet)*(1.-.45*tyre*(1.-hkBand.x));
// not one sheet of glass: dense new patches hold their film and mirror, the crazed areas are open and matte,
// and the roller left bands along the carriageway
float hkSheen=mix(.78,1.14,streak)*mix(.86,1.1,macro)*mix(1.,1.3,fill)*mix(1.,.55,worn);
hkFilm=clamp(hkFilm*hkSheen,0.,1.); hkMir=clamp(hkMir*hkSheen,0.,1.);
a*=1.+.16*(1.-hkFilm)-.10*tyre*(1.-hkFilm);
if(hkNear>.01){ hkHeight+=(.0011*ag-.0005+.0022*hkSt)*(1.-.82*hkPud)*hkNear; if(hkPud>.01)hkHeight+=hkPud*.00028*pn(p*8.+hkTime*vec2(.55,.3))*hkNear; }
diffuseColor.rgb=a*mix(1.,.58,hkFilm)*mix(1.,.66,hkPud)*hkShadeC(hkW,hkCovR);
hkWetRough=(.62+.08*tyre)*mix(1.,.8,fill)*mix(1.,1.25,worn);
`;

// Painted lines and lettering: thermoplastic that traffic has scuffed through to the binder.
const markingBase = `
vec3 hkW=vWPosAO; vec2 p=hkW.xz; float aa=max(length(fwidth(p)),.002);
hkCovR=texture2D(wxCover,(p-wxCoverXf.xy)*wxCoverXf.zw).r;
// chipped edges: the outer centimetre or two of a strip is gone wherever the wear noise is high (vEdge carries
// the signed distance across the strip and half its width, in metres); off on the tiers that skip the road grain
float hkEd=vEdge.y-abs(vEdge.x), hkChip=1.;
if(hkGrain>.5) hkChip=smoothstep(0.,.008+.03*pn(p*29.),hkEd)*mix(1.,smoothstep(.38,.66,pn(p*8.3+2.)),.75);
float scuff=smoothstep(.36,.70,.55*pf(p*1.9+4.)+.45*pf(p*vec2(7.,23.)+1.));
float grey=dot(diffuseColor.rgb,vec3(.33)), hkBare=max(scuff*.78,1.-hkChip);
diffuseColor.rgb=mix(diffuseColor.rgb*(.74+.2*pn(p*.4)),vec3(.075,.073,.07)+.08*grey,hkBare);
hkHeight=.0015*(1.-hkBare);
vec4 ws=hkWetS(p); hkBand=hkGroundBands(hkW,0.,ws,aa,hkDry);
hkPud=hkBand.x*(1.-hkDry); hkFilm=max(hkBand.y,hkBand.z*.65)*(1.-hkDry); hkMir=wetMirror(hkBand)*(1.-hkDry)*step(.05,wxWet);
diffuseColor.rgb*=mix(1.,.62,hkFilm)*mix(1.,.75,hkPud);
hkWetRough=.64;
`;

// Lines and crossings. The scuff above is half-metre blobs worn through to black, right for the box junction that
// traffic grinds from every side; on a zebra crossing it read as camouflage paint. Here the paint wears the way
// thermoplastic does: dulled by tyre dust along broad lanes of wear and pitted through to the binder in specks of
// aggregate size, which fade to their own mean before they are smaller than a pixel.
const LINE_SCUFF = `float hkWl=pf(p*.33+4.),hkFn=.6*pn(p*38.)+.4*pn(p*97.+3.);
float scuff=mix(.26*smoothstep(.30,.75,hkWl),smoothstep(.60,.80,hkFn+.42*(hkWl-.5)+.06),1.-smoothstep(.015,.07,aa));
diffuseColor.rgb*=mix(1.,.80,smoothstep(.38,.72,hkWl));`;
const SCUFF_RE = /float scuff=[^;]*;/;
if (!SCUFF_RE.test(markingBase)) throw new Error('hk_surface: the marking body changed shape');
const CHIP_BLOBS = 'smoothstep(.38,.66,pn(p*8.3+2.)),.75)';
if (!markingBase.includes(CHIP_BLOBS)) throw new Error('hk_surface: the marking body changed shape');
// (the chipping's own hand-sized patches of bare road are kept faint here for the same reason)
export const marking = markingBase.replace(SCUFF_RE, LINE_SCUFF).replace(CHIP_BLOBS, CHIP_BLOBS.replace(',.75)', ',.16)'));

// The yellow box junction: the most worn paint on the map. Traffic crosses it from every side, so it is scuffed
// through to the binder over about half its area and the rest is dulled by the dust the tyres grind into it.
export const boxMark = markingBase
  .replace('smoothstep(.36,.70,.55*pf', 'smoothstep(.44,.66,.55*pf')
  .replace('scuff*.78,', 'scuff*.92,')
  .replace('*(.74+.2*pn(p*.4))', '*(.68+.2*pn(p*.4))')
  .replace('vec4 ws=hkWetS(p);', 'if(hkGrain>.5) diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.19,.17,.13),.24*pn(p*1.7+9.));\nvec4 ws=hkWetS(p);');

const PX1 = f(P.podium[2]), CH = f(S.chater.southKerb);
export const paving = `
vec3 hkW=vWPosAO; vec2 p=hkW.xz; float aa=max(length(fwidth(p)),.002);
hkCovR=texture2D(wxCover,(p-wxCoverXf.xy)*wxCoverXf.zw).r;
float hkNear=hkDetail*(1.-smoothstep(14.,34.,length(vViewPosition)));
bool plaza=p.x>${PX1}+1.5&&p.y<${DN}-1.&&p.y>${CH};
vec2 size=plaza?vec2(.9,.6):vec2(.3,.3);
vec2 g=p/size; if(plaza) g.x+=.5*mod(floor(g.y),2.);
vec2 id=floor(g), fr=fract(g), e=min(fr,1.-fr)*size; float jd=min(e.x,e.y);
float jfade=1.-smoothstep(size.x*.18,size.x*.7,aa);
float joint=(1.-smoothstep(.0035,.0035+aa,jd))*jfade;
float tone=ph(id+3.), odd=ph(id+17.); vec4 ws=hkWetS(p); float macro=ws.g;
vec3 unit=plaza?mix(vec3(.84,.82,.80),vec3(1.06,1.0,.94),tone):mix(vec3(.80,.79,.78),vec3(1.04,1.01,.97),tone);
if(!plaza&&odd>.9) unit*=vec3(1.05,.80,.72);
vec3 a=diffuseColor.rgb*mix(vec3(.93),unit,jfade)*mix(.74,1.08,macro);
vec2 gc=p*7.; float gum=step(.988,ph(floor(gc)))*(1.-smoothstep(.2,.3,length(fract(gc)-.5)))*hkNear;
a*=(1.-.62*joint)*(1.-.45*gum);
hkBand=hkGroundBands(hkW,joint*.85,ws,aa,hkDry);
{ float cov=wxWet>.01?hkDry:1.-smoothstep(-.3,-.05,hkW.y-hkCovR);
  vec2 lg=abs(fract(p/2.4)-.5)*2.4;
  totalEmissiveRadiance+=a*vec3(1.,.86,.62)*cov*hkLampAlive(hkW)*(.5*exp(-dot(lg,lg)*1.6)+.05); }
if(!plaza){ float kd=min(min(abs(p.y-(${DN})),abs(p.y-(${DS}))),min(abs(p.x-(${IW})),abs(p.x-(${IE}))));
  float band=step(.55,kd)*step(kd,.95), fadeT=1.-smoothstep(.02,.09,aa);   // tactile warning strip: blister studs on yellowed slabs
  vec2 st=fract(p/.066)-.5; float stud=(1.-smoothstep(.2,.3,length(st)))*fadeT;
  a=mix(a,vec3(.72,.56,.14)*(.8+.3*tone)*(1.-.5*joint)*(1.+.25*stud),band*.85); hkHeight+=band*stud*.004;
  float slot=step(.36,kd)*step(kd,.46);                                     // slot drain: a cast grating
  a=mix(a,vec3(.05,.05,.055)+.06*step(.5,fract((p.x+p.y)/.05)),slot*hkNear);
}
hkBand.x*=(1.-.45*joint);
hkPud=hkBand.x*(1.-hkDry); hkFilm=max(hkBand.y,hkBand.z*.65)*(1.-hkDry); hkMir=wetMirror(hkBand)*(1.-hkDry)*step(.05,wxWet);
vec2 tilt=(vec2(ph(id+5.),ph(id+9.))-.5)*.024*jfade;
hkSlope=vec2(dot(tilt,dFdx(p)),dot(tilt,dFdy(p)))*(1.-hkPud);
hkHeight=-.0020*joint+(hkNear>.01?.0006*(pn(p*39.)-.5)*hkNear*(1.-hkPud):0.);
diffuseColor.rgb=mix(a,vec3(dot(a,vec3(.33)))*vec3(.94,.99,1.07),.3)*.66*mix(1.,.48,hkFilm)*mix(1.,.78,hkPud)*hkShadeC(hkW,hkCovR);
hkWetRough=.68;
`;

// Kerbstones: granite lengths with joints, a chipped arris and the stain of the gutter.
export const kerb = `
vec3 hkW=vWPosAO; vec2 p=hkW.xz; vec2 q=hkNS(p)?p.yx:p; float aa=max(length(fwidth(p)),.002);
hkCovR=texture2D(wxCover,(p-wxCoverXf.xy)*wxCoverXf.zw).r;
float along=q.x/.92, bid=floor(along);
float joint=(1.-smoothstep(.005,.005+aa,min(fract(along),1.-fract(along))*.92))*(1.-smoothstep(.05,.3,aa));
float fleck=pn(hkW.xz*90.+hkW.y*31.)*(1.-smoothstep(.004,.02,aa));
vec3 a=diffuseColor.rgb*(.86+.2*ph(vec2(bid,3.)))*(.9+.2*fleck)*mix(.8,1.05,pf(q*vec2(.6,4.)));
a*=1.-.6*joint; a*=1.-.35*exp(-hkW.y*26.);
vec4 ws=hkWetS(p); hkBand=hkGroundBands(hkW,.5,ws,aa,hkDry);
hkBand.x=0.; hkPud=0.; hkFilm=max(hkBand.y,hkBand.z*.75)*(1.-hkDry); hkMir=wetMirror(hkBand)*(1.-hkDry)*step(.05,wxWet)*.5;
diffuseColor.rgb=a*mix(1.,.62,hkFilm);
hkHeight=-.003*joint+.0006*fleck;
hkWetRough=.70;
`;

// Walls, columns, slabs: mottling, run-off streaks from above and the dirt a pavement throws up.
export const mineral = `
vec3 hkW=vWPosAO; vec3 fn=normalize(cross(dFdx(hkW),dFdy(hkW)));
float vert=1.-smoothstep(.5,.8,abs(fn.y));
float u=abs(fn.x)>abs(fn.z)?hkW.z:hkW.x; vec2 st=vec2(u,hkW.y);
float mott=pf(st*.8+hkW.xz*.13), run=smoothstep(.5,.82,pf(vec2(u*2.6,hkW.y*.2)+7.));
float splash=exp(-max(hkW.y,0.)*3.2)*(.55+.45*pn(vec2(u*1.3,2.)));
vec3 a=diffuseColor.rgb*mix(.80,1.07,mott);
a*=1.-.26*run*vert*(.4+.6*pn(st*vec2(9.,.6)));
a=mix(a,a*vec3(.55,.52,.47),splash*vert*.75);
diffuseColor.rgb=a;
hkHeight=.0012*mott; hkWetRough=.4;
`;

// Tram rail heads: steel that the wheels keep bright, lying in the same water as the road.
export const rail = `
vec3 hkW=vWPosAO; hkCovR=texture2D(wxCover,(hkW.xz-wxCoverXf.xy)*wxCoverXf.zw).r; vec4 ws=hkWetS(hkW.xz); hkBand=hkGroundBands(hkW,.4,ws,.01,hkDry);
hkPud=hkBand.x*(1.-hkDry); hkFilm=max(hkBand.y,hkBand.z*.65)*(1.-hkDry); hkMir=wetMirror(hkBand)*(1.-hkDry)*step(.05,wxWet);
diffuseColor.rgb*=.78+.4*pn(hkW.xz*vec2(.8,31.));
hkWetRough=.22;
`;

// The concrete the tram rails are set in: cast slabs with joints, under the same water as the road.
export const bed = `
vec3 hkW=vWPosAO; vec2 p=hkW.xz; float aa=max(length(fwidth(p)),.002);
hkCovR=texture2D(wxCover,(p-wxCoverXf.xy)*wxCoverXf.zw).r;
float joint=(1.-smoothstep(.008,.008+aa,min(fract(p.x/3.),1.-fract(p.x/3.))*3.))*(1.-smoothstep(.05,.4,aa));
vec3 a=diffuseColor.rgb*mix(.72,1.05,pf(p*vec2(.21,1.3)+4.))*(.9+.2*ph(vec2(floor(p.x/3.),7.)))*(1.-.6*joint);
a*=1.-.3*smoothstep(.45,.8,pf(vec2(p.x*.5,p.y*6.)));
vec4 ws=hkWetS(p);
{ float rz=min(abs(abs(hkW.z-31.9)-.53),abs(abs(hkW.z-34.3)-.53)); float fl=step(rz,.085)*step(.04,rz)*step(.05,wxWet);
  hkBand=hkGroundBands(hkW,max(joint*.8,fl*1.6),ws,aa,hkDry); hkBand.x=max(hkBand.x,fl*(1.-hkDry)); a=mix(a,a*.45,fl*step(.05,wxWet)); }
hkPud=hkBand.x*(1.-hkDry); hkFilm=max(hkBand.y,hkBand.z*.65)*(1.-hkDry); hkMir=wetMirror(hkBand)*(1.-hkDry)*step(.05,wxWet);
float settG=0.;
{ float rs=min(abs(abs(hkW.z-31.9)-.53),abs(abs(hkW.z-34.3)-.53)), band=step(.09,rs)*(1.-smoothstep(.37,.38,rs)), nr=1.-smoothstep(.02,.12,aa); // granite setts laid along both sides of each rail
  vec2 sg=vec2(p.x/.2+.5*mod(floor(hkW.z/.105),2.),hkW.z/.105), sf=fract(sg); float sj=min(min(sf.x,1.-sf.x)*.2,min(sf.y,1.-sf.y)*.105);
  vec3 sett=vec3(.21,.21,.22)*(.7+.6*ph(floor(sg)))*(1.-.6*(1.-smoothstep(.005,.005+aa,sj))*nr)*(.9+.2*pn(p*40.)*nr);
  a=mix(a,sett,band); settG=(1.-smoothstep(.0,.012,sj))*band*nr; }
diffuseColor.rgb=a*mix(1.,.55,hkFilm)*mix(1.,.75,hkPud);
hkHeight=-.004*joint-.003*settG; hkWetRough=.68;
`;

// The grey granite of the district (the photo set under it is a warm sandstone): same weathering as mineral.
export const granite = mineral.replace('vec3 a=diffuseColor.rgb*', 'vec3 a=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.34))),.82)*vec3(.78,.8,.83)*')
  .replace('diffuseColor.rgb=a;', `{ // coursed ashlar: 0.45 m courses, 0.9 m stones breaking joint, a chamfer shadow at every arris
  vec3 fnG=normalize(cross(dFdx(hkW),dFdy(hkW))); float vG=1.-smoothstep(.5,.8,abs(fnG.y)), uG=abs(fnG.x)>abs(fnG.z)?hkW.z:hkW.x, aaG=max(length(fwidth(hkW)),.002);
  float rowG=floor(hkW.y/.45); vec2 gG=vec2(uG/.9+.5*mod(rowG,2.),hkW.y/.45), fG=fract(gG);
  float jG=min(min(fG.x,1.-fG.x)*.9,min(fG.y,1.-fG.y)*.45), fadeG=1.-smoothstep(.03,.2,aaG);
  a*=mix(1.,(.86+.24*ph(floor(gG)+5.))*(1.-.6*(1.-smoothstep(.004,.004+aaG,jG)))*(1.-.12*(1.-smoothstep(.0,.03,jG))),vG*fadeG);
  a*=1.-.3*exp(-max(hkW.y,0.)*2.5)*vG*(.4+.6*pn(vec2(uG*1.3,2.)));
  float hG=1.-vG;
  if(hG>.01){ vec2 gH=hkW.xz/vec2(.9,.6); gH.x+=.5*mod(floor(gH.y),2.); vec2 fH=fract(gH), eH=min(fH,1.-fH)*vec2(.9,.6); float wetH=hkOpen(hkW); // tops and plinths: laid slabs, darker where the rain reached
  a*=mix(1.,(.8+.3*ph(floor(gH)+3.))*(1.-.55*(1.-smoothstep(.004,.004+aaG,min(eH.x,eH.y)))*fadeG)*mix(.46,.26,wetH*(.6+.4*pn(hkW.xz*.7)))*(.8+.4*pf(hkW.xz*.4)),hG); }
  hkWetRough=mix(.48,.32,hG);
  }
diffuseColor.rgb=a;`);

// Site hoarding: painted ply sheets on rails, screw heads, a repainted sheet here and there, the pale ghosts of
// posters pulled off, scuffs low down, runs from the capping and the dirt the pavement throws up.
export const hoard = `
vec3 hkW=vWPosAO; vec3 fn=normalize(cross(dFdx(hkW),dFdy(hkW)));
float vert=1.-smoothstep(.5,.8,abs(fn.y)), aa=max(length(fwidth(hkW)),.002), fade=1.-smoothstep(.004,.03,aa);
float u=abs(fn.x)>abs(fn.z)?hkW.z:hkW.x, y=hkW.y, sh=u/1.22, id=floor(sh), fx=fract(sh);
float joint=(1.-smoothstep(.004,.004+aa,min(fx,1.-fx)*1.22))*vert*(1.-smoothstep(.02,.15,aa));
float screw=(1.-smoothstep(.008,.013,length(vec2(abs(fx-.5)*1.22-.56,(fract(y/.55)-.5)*.55))))*fade*vert;
vec3 a=diffuseColor.rgb*(.66+.2*ph(vec2(id,2.)))*mix(1.,.76,step(diffuseColor.g,diffuseColor.b))*mix(.86,1.06,pf(vec2(u*.7,y*.9)));  // kept dark: figures are read against it
a=mix(a,a.gbr*.8+.04,step(.9,ph(vec2(id,7.)))*.28);                                   // a sheet replaced and painted from another tin
vec2 pc=vec2(u/2.9,0.), pq=vec2((fract(pc.x)-.5)*2.9,y-1.45)+.04*(vec2(pn(vec2(u,y)*9.),pn(vec2(u,y)*9.+4.))-.5);
float poster=step(.5,ph(vec2(floor(pc.x),5.)))*step(abs(pq.x),.3+.2*ph(vec2(floor(pc.x),9.)))*step(abs(pq.y),.42)*vert;
a=mix(a,a*1.12+.02,poster*(.3+.3*pn(vec2(u,y)*23.)));
a=mix(a,a*1.35+.05,smoothstep(.62,.85,pn(vec2(u*3.,y*38.)))*exp(-max(y-.2,0.)*1.6)*.4*vert*fade); // scuffs
a*=1.-.3*smoothstep(.55,.9,pn(vec2(u*15.,y*.6)))*smoothstep(.2,2.6,y)*vert;           // runs from the capping
a=mix(a,vec3(.12,.11,.095),exp(-max(y,0.)*3.4)*(.5+.5*pn(vec2(u*1.4,3.)))*.7*vert);
hkWetRough=.5;
if(vert>.05&&aa<.04){
  vec4 dmgH=paintDamage(vec2(u,y),.68*vert,aa);
  a=paintWorn(a,dmgH,aa<.025?pn(vec2(u,y)*73.):.5);
  hkWetRough=paintRough(.5,dmgH);
}
diffuseColor.rgb=a*(1.-.6*joint)*(1.-.5*screw); hkHeight=-.003*joint+.0015*screw;
`;
// Polished stone cladding on columns and parapets: hung panels with open joints, fleck and a dirty foot.
export const clad = `
vec3 hkW=vWPosAO; vec3 fn=normalize(cross(dFdx(hkW),dFdy(hkW)));
float vert=1.-smoothstep(.5,.8,abs(fn.y)), aa=max(length(fwidth(hkW)),.002);
float u=abs(fn.x)>abs(fn.z)?hkW.z:hkW.x;
vec2 g=vec2(u/.8+.5,hkW.y/1.2), id=floor(g), fr=fract(g);
float jd=min(min(fr.x,1.-fr.x)*.8,min(fr.y,1.-fr.y)*1.2);
float joint=(1.-smoothstep(.004,.004+aa,jd))*vert*(1.-smoothstep(.03,.2,aa));
float fleck=pn(vec2(u,hkW.y)*140.+hkW.xz*9.)*(1.-smoothstep(.003,.012,aa)), cloud=pf(vec2(u,hkW.y)*1.7+id*3.);
vec3 a=vec3(dot(diffuseColor.rgb,vec3(.34)))*vec3(.98,1.,1.03);
a*=(.84+.18*ph(id+2.))*mix(.85,1.08,cloud)*(.9+.2*fleck)*(1.-.7*joint);
a*=1.-.34*exp(-max(hkW.y,0.)*3.)*vert*(.5+.5*pn(vec2(u*1.7,1.)));
diffuseColor.rgb=a; hkHeight=-.004*joint; hkWetRough=.3;
`;

// Lawn and planting: blade-scale and clump-scale colour, worn patches, a matte natural turf normal.
export const grass = `
vec3 hkW=vWPosAO; vec2 p=hkW.xz; float fine=1.-smoothstep(.01,.06,length(fwidth(p)));
float g1=pn(p*37.), g2=pn(p*7.3+3.), g3=pf(p*.6);
vec3 a=diffuseColor.rgb*mix(.34,1.02,mix(.5,g1,fine)*.5+g2*.5)*mix(.54,1.08,g3);
a=mix(a,a*vec3(.58,.82,.52),smoothstep(.4,.7,pf(p*.23+4.)));
a=mix(a,vec3(.12,.1,.055),smoothstep(.62,.9,pn(p*1.9+9.))*.3);
diffuseColor.rgb=a; hkHeight=.0035*g1*fine+.003*g2; hkWetRough=.84; hkFilm=.06*g2;
`;
export const leaf = `
vec3 hkW=vWPosAO; float fine=1.-smoothstep(.015,.09,length(fwidth(hkW)));
float cl=pn(hkW.xz*5.+hkW.y*3.7), cl2=pn(hkW.xy*19.+hkW.z*13.), big=pn(hkW.xz*1.3+hkW.y*1.1);
vec3 a=diffuseColor.rgb*mix(.38,1.22,cl*mix(.5,cl2,fine)+.3*big);
a=mix(a,a*vec3(1.22,1.15,.55),smoothstep(.62,.9,cl2)*.45*fine);
vec3 gn=normalize(cross(dFdx(hkW),dFdy(hkW))), toEye=normalize(cameraPosition-hkW);
a*=.5+.5*smoothstep(-1.5,1.,gn.y);
float edge=1.-abs(dot(gn,toEye));
// ragged outline: the rim of every leaf mass breaks into sprays with sky between them
float spray=pn(hkW.xz*7.+hkW.y*5.)*.6+.4*pn(hkW.xy*23.+hkW.z*17.);
if(edge>.5&&spray<(edge-.5)*1.9) discard;
// light through the leaves when the sun is behind the crown, dimmed in rain/night
float through=pow(max(dot(-toEye,vec3(.131,.334,-.933)),0.),3.)*(.35+.65*edge)*(1.-.78*clamp(wxRain,0.,1.))*(1.-clamp(wxFillCol.r*4.,0.,1.));
totalEmissiveRadiance+=a*vec3(1.0,1.15,.30)*through*(.5+.5*cl2);
diffuseColor.rgb=a; hkHeight=(.035*cl+.014*cl2)*fine; hkWetRough=mix(.84,.64,smoothstep(.6,.88,cl2)*smoothstep(.2,.8,gn.y));
`;
export const bark = `
vec3 hkW=vWPosAO; float fine=1.-smoothstep(.01,.06,length(fwidth(hkW)));
float rid=pf(vec2(atan(hkW.z-floor(hkW.z),hkW.x-floor(hkW.x))*3.,hkW.y*1.2)+hkW.xz*9.);
float fur=pn(vec2((hkW.x+hkW.z)*23.,hkW.y*2.4));
diffuseColor.rgb*=mix(.5,1.3,fur)*mix(.8,1.1,rid); hkHeight=.012*fur*fine; hkWetRough=.6;
`;

// Leaf cards (src/hk_foliage.js): each card is a spray of leaves cut out of the quad, so the crown has a
// broken outline with sky through it; light comes through the leaves when the sun is behind them.
export const leafCard = `
vec3 hkW=vWPosAO; vec3 gn=normalize(cross(dFdx(hkW),dFdy(hkW)));
vec2 pl=abs(gn.y)>.6?hkW.xz:(abs(gn.x)>abs(gn.z)?hkW.zy:hkW.xy);
float dist=length(vViewPosition), lf=1.;
float cl=pn(pl*4.3+3.), cl2=pn(pl*31.);
vec3 a;
if(hkLeafK.x>.5){ // the scanned spray (src/hk_leaf_scan.js): its own leaves, its own twig, one tone per card
  cl=pn(hkW.xz*.55+hkW.y*.31); // a tone per spray, not per leaf: the scan carries the leaf's own light and dark
` + LEAF_SCAN_CUT + `
}else{
  lf=hkCrack(pl*mix(9.,4.,smoothstep(12.,45.,dist)));
  float gap=pn(pl*1.7+hkW.y), keep=smoothstep(60.,20.,dist);
  if(lf<.11*keep||gap<.30) discard;
  a=diffuseColor.rgb*mix(.48,1.24,cl)*mix(.8,1.15,cl2);
  a*=mix(.52,1.,smoothstep(.11,.3,lf));                                    // each leaf darker at its edge
}
a=mix(a,a*vec3(1.25,1.14,.52),smoothstep(.7,.95,pn(pl*2.1+11.))*.55*(1.-.6*hkLeafK.x));   // a few yellowing sprays
vec3 toEye=normalize(cameraPosition-hkW);
float through=(pow(max(dot(-toEye,vec3(.131,.334,-.933)),0.),2.)*.75+.2*max(dot(-normalize(vNormal),(viewMatrix*vec4(.131,.334,-.933,0.)).xyz),0.))*(1.-.78*clamp(wxRain,0.,1.))*(1.-clamp(wxFillCol.r*4.,0.,1.));
through*=mix(1.,hkLn.z,hkLeafK.x);                                         // wood lets no light through
vec3 wn=normalize((vec4(normalize(vNormal),0.)*viewMatrix).xyz);
a*=mix(.22,.96,smoothstep(-.55,.75,wn.y))*mix(.72,1.08,pn(hkW.xz*.9));   // the underside and the inside of the crown are in its own shade
totalEmissiveRadiance+=a*vec3(.42,.56,.16)*through;
diffuseColor.rgb=a; hkHeight=.015*cl2*(1.-hkLeafK.x); hkWetRough=mix(mix(.82,.62,smoothstep(.55,.85,cl2)),${HK_LEAF.waxy.toFixed(2)},hkLeafK.x);
`;

// Small ripples on the reflecting pools in Statue Square.
export const pool = `
vec3 hkW=vWPosAO; vec2 p=hkW.xz; float aa=max(length(fwidth(p)),.002);
hkCovR=texture2D(wxCover,(p-wxCoverXf.xy)*wxCoverXf.zw).r;
float wv=pn(p*5.+hkTime*vec2(.35,.22))+.5*pn(p*13.-hkTime*vec2(.2,.4));
float roofed=1.-smoothstep(.4,1.2,hkCovR-hkW.y); roofed=1.-roofed; // 1 where a tent stands over the basin
if(roofed>.5){ // staging laid over the water for the tent: ply sheets on battens, scuffed and damp at the joints
  vec2 g=vec2(p.x/2.44+.5*mod(floor(p.y/1.22),2.),p.y/1.22), f=fract(g), e=min(f,1.-f)*vec2(2.44,1.22); float j=min(e.x,e.y), nr=1.-smoothstep(.02,.2,aa);
  vec3 a=vec3(.30,.27,.22)*(.8+.3*ph(floor(g)+3.))*(.85+.3*pf(p*vec2(1.5,9.)+floor(g)*7.));
  a*=1.-.55*(1.-smoothstep(.006,.006+aa,j))*nr; a*=1.-.3*smoothstep(.18,.0,j)*pn(p*3.);
  a=mix(a,a*.55,smoothstep(.5,.8,pf(p*.6+9.))); a=mix(a,vec3(.5,.48,.42),.5*step(.965,pn(p*31.))*nr);
  diffuseColor.rgb=a; hkDry=1.; hkFilm=.25*smoothstep(.4,.8,pf(p*.9)); hkPud=0.; hkBand=vec3(0.,0.,hkFilm); hkMir=0.; hkWetRough=.45; hkHeight=-.003*(1.-smoothstep(.0,.012,j))*nr;
}else{
  vec2 q=p+.011*vec2(wv-.75,pn(p*4.+3.)-.5), tl=abs(fract(q/.14)-.5)*.14; float nr=1.-smoothstep(.01,.08,aa);
  vec3 bot=vec3(.026,.048,.054)*(.76+.42*ph(floor(q/.14)))*(1.-.20*(1.-smoothstep(.006,.012,min(tl.x,tl.y)))*nr);
  float lf=smoothstep(.8,.86,pn(p*2.3+5.))*step(.5,pn(p*23.));
  diffuseColor.rgb=mix(bot*(.8+.3*wv),vec3(.13,.10,.035),lf*nr); hkDry=0.; hkFilm=1.; hkPud=.92*(1.-.55*lf*nr); hkBand=vec3(hkPud,1.,1.); hkMir=hkPud; hkWetRough=.028;
  hkHeight=.0016*wv+.0022*pn(p*3.6+hkTime*vec2(.24,.16))+.0014*pn(p*11.5-hkTime*vec2(.35,.20))+.0006*pn(p*25.+hkTime*vec2(.45,-.3));
}
`;
