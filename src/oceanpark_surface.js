import { SURFACE } from './config_surface.js';
import { OP_REAL_WALL } from './oceanpark_real_glsl.js';
const OSH = SURFACE.shoreline;
// Mineral surfaces of Headland Park, as shader bodies that run in place of the photo lookup (they write
// diffuseColor and the op* surface state, src/oceanpark_glsl.js). The park has just been rained on and is
// drying in a low sun: the ground keeps a patchy film of damp and a few shallow pools where slabs sit low.

// Damp film and pools on open ground. `lowSlab` (-0.5..0.5) tilts single slabs in or out of the water.
const DAMP = `
float film=texture2D(opNoise,opP*.0137+.37).r*.62+texture2D(opNoise,opP*.058+.11).g*.38;
float open=opOpen(vWPosAO)*opUp;
float damp=smoothstep(DAMP0,DAMP0+.13,film+lowSlab*.07)*open;
float pool=smoothstep(POOL0,POOL0+.028,film+lowSlab*.05-relief*.9)*open;
`;
const WET = `
col*=mix(1.,.56,damp)*mix(1.,.80,pool);
opRough=mix(opRough,.30,damp*.85);
opRough=mix(opRough,.035,pool);
// a pool lies flat; a breath of wind keeps its skin moving
float skin=texture2D(opNoise,opP*.9+vec2(opTime*.021,opTime*.013)).g+texture2D(opNoise,opP*1.7-vec2(opTime*.017,-opTime*.019)).g;
opHgt=mix(opHgt,skin*.0009,pool);
opFlat=pool*.985; opNK*=1.-pool;
`;

// Stone flags, clay pavers and slate: one bonded unit pattern, three finishes.
//   UNIT   vec2 size of one unit (m)        JOINT  joint width (m)        MICRO  tile of the scan (m)
//   C0..C2 unit colours (linear)            DAMP0 / POOL0 thresholds of the damp film
export const paving = (v) => `
#define UNIT vec2(${v.unit[0]},${v.unit[1]})
#define JOINT ${v.joint}
#define MICRO ${v.micro}
#define DAMP0 ${v.damp}
#define POOL0 ${v.pool}
opFrame(vWPosAO);
vec2 q=opP/UNIT; float row=floor(q.y);
q.x+=.5*mod(row,2.)+${v.shift}*opH1(vec2(row,3.));
vec2 id=floor(q),f=fract(q),e=min(f,1.-f)*UNIT;
float edge=min(e.x,e.y), h1=opH1(id), h2=opH1(id+7.7), lowSlab=h2-.5;
float far=smoothstep(.02,.11,opPx);
float joint=opAA(edge,JOINT*.5,opPx)*(1.-far);
vec2 muv=f*UNIT/MICRO; if(h2>.5) muv=muv.yx; muv+=opH2(id)*5.;
vec3 grain=opMicro(muv,MICRO);
vec4 nz=texture2D(opNoise,opP*${v.fleck});
vec3 col=mix(mix(${v.c0},${v.c1},smoothstep(.25,.75,h1)),${v.c2},step(.82,h2));
col*=.88+.24*opH1(id+3.1);
col*=mix(vec3(1.),grain,${v.grain});
float dark=smoothstep(.66,.84,nz.b), light=smoothstep(.34,.14,nz.b);
col*=1.-${v.mica}*dark*(1.-far); col+=${v.quartz}*light*(1.-far);
float tone=texture2D(opNoise,opP*.023).r, grime=texture2D(opNoise,opP*.19+.5).g;
col*=.80+.36*tone;
col*=1.-.20*smoothstep(.5,.85,grime)*smoothstep(.07,0.,edge);       // dirt drawn in along the joints
float relief=(nz.g-.5)*.0016+(h1-.5)*.0022*smoothstep(0.,.03,edge);   // slabs never sit level
float moss=joint*smoothstep(.52,.72,texture2D(opNoise,opP*.041+.7).g)*${v.moss};
col=mix(col,${v.jointCol},joint*.86);
col=mix(col,vec3(.085,.125,.035),moss*.8);
opRough=${v.rough}+.16*(nz.g-.5)+.10*joint; opNK=${v.nk};
opHgt=relief-joint*.0045+moss*.002;
${DAMP}${WET}
diffuseColor.rgb=col;
`;

// Coursed granite retaining wall, rock-faced, with the life of a wet hillside written on it: dark runs
// below the coping, a damp green foot, moss in the bed joints, weep holes that have bled rust and lime.
// TIER: height of one terrace (the runs and the foot repeat with it).
export const wall = `
opFrame(vWPosAO);
vec2 unit=vec2(.86,.43);
vec2 q=opP/unit; float row=floor(q.y);
q.x+=.5*mod(row,2.)+.31*opH1(vec2(row,5.));
vec2 id=floor(q),f=fract(q),e=min(f,1.-f)*unit;
float edge=min(e.x,e.y), h1=opH1(id), h2=opH1(id+7.7);
float far=smoothstep(.02,.12,opPx);
float joint=opAA(edge,.008,opPx)*(1.-far);
vec2 muv=f*unit/1.9+opH2(id)*5.; if(h2>.5) muv=muv.yx;
vec3 grain=opMicro(muv,1.9);
vec4 nz=texture2D(opNoise,opP*2.3+h1), nb=texture2D(opNoise,f*unit*.55+opH2(id));
vec3 col=mix(vec3(.335,.30,.262),vec3(.43,.385,.33),smoothstep(.2,.8,h1));
col=mix(col,vec3(.36,.345,.33),step(.72,h2));
col*=.86+.28*opH1(id+3.1);
col*=mix(vec3(1.),grain,.75);
col*=1.-.30*smoothstep(.66,.84,nz.b)*(1.-far); col+=.05*smoothstep(.34,.14,nz.b)*(1.-far);
// rock face: each stone is pillowed and split, the arris is tooled flat
float pillow=smoothstep(0.,.045,edge);
float face=(nb.g*.016+nb.r*.012)*pillow;
float t=fract((vWPosAO.y-1.)/3.5)*step(.5,1.-opUp)+opUp;    // 0 foot .. 1 coping of this terrace
float col1=texture2D(opNoise,vec2(opP.x*.21,.5)).r, col2=texture2D(opNoise,vec2(opP.x*1.3,opP.y*.045)).g;
float run=smoothstep(.50,.80,col1*.55+col2*.55)*smoothstep(.12,.95,t);
float foot=smoothstep(.30,0.,t)*(.55+.45*texture2D(opNoise,opP*.11).r);
float tone=texture2D(opNoise,opP*.031).r;
col*=.80+.36*tone;
col*=1.-.46*run; col=mix(col,col*vec3(.80,.92,.72),run*.5);
float mossBed=opAA(e.y,.03,opPx)*(1.-far)*smoothstep(.40,.66,texture2D(opNoise,opP*.07+.2).g);
float moss=clamp(foot*smoothstep(.40,.60,nz.g+foot*.25)+mossBed*(.35+.65*foot)+run*smoothstep(.62,.8,nz.g)*.5,0.,1.);
col=mix(col,vec3(.50,.49,.455),joint*.80);                    // lime mortar
col=mix(col,mix(vec3(.060,.095,.030),vec3(.16,.19,.055),nb.g),moss*.86);
col*=1.-.30*foot;
// weep holes
vec2 w=vec2(fract(opP.x/2.58+.37)-.5,t-.17)*vec2(2.58,3.5);
float hole=opAA(length(w),.036,opPx)*(1.-far)*(1.-opUp);
float tear=exp(-w.x*w.x*190.)*smoothstep(0.,-.05,w.y)*smoothstep(-.62,-.05,w.y)*(.55+.45*nz.g)*(1.-opUp);
col=mix(col,vec3(.36,.17,.07),tear*.50);
col=mix(col,vec3(.58,.57,.53),tear*smoothstep(.55,.8,nb.r)*.45);
col=mix(col,vec3(.012),hole);
float lime=smoothstep(.76,.90,texture2D(opNoise,opP*.33+.9).r)*(1.-foot)*(1.-run);
col=mix(col,vec3(.60,.59,.56),lime*.30);
opRough=.84+.10*(nz.g-.5)-.30*run-.22*foot+.08*moss; opNK=1.15;
opHgt=face-joint*.011+moss*.004-hole*.02;
${OP_REAL_WALL}
diffuseColor.rgb=col;
`;

// Precast kerbs, copings, planters and pool rims: pale fine concrete, weathered grey with lichen.
export const kerb = `
opFrame(vWPosAO);
float far=smoothstep(.02,.11,opPx);
vec3 grain=opMicro(opP/1.3+.3,1.3);
vec4 nz=texture2D(opNoise,opP*2.9), nl=texture2D(opNoise,opP*.47+.2);
vec3 col=vec3(.47,.455,.42)*mix(vec3(1.),grain,.85);
col*=.84+.30*texture2D(opNoise,opP*.06).r;
col*=1.-.24*smoothstep(.66,.86,nz.b)*(1.-far);
float lichen=smoothstep(.20,.12,nl.a)*smoothstep(.45,.7,nl.r)*opUp;
col=mix(col,mix(vec3(.50,.47,.27),vec3(.60,.61,.55),step(.5,nl.g)),lichen*.55);
float seam=opAA(abs(fract(opP.x/1.2)-.5)*1.2,.004,opPx)*(1.-far)*(1.-opUp);
col*=1.-.55*seam;
float streak=smoothstep(.52,.82,texture2D(opNoise,vec2(opP.x*1.7,opP.y*.09)).g)*(1.-opUp);
col*=1.-.30*streak;
float film=texture2D(opNoise,vWPosAO.xz*.0137+.37).r*.62+texture2D(opNoise,vWPosAO.xz*.058+.11).g*.38;
float damp=smoothstep(.40,.56,film)*opOpen(vWPosAO)*opUp;
col*=mix(1.,.62,damp);
float inLag=step(9.5,vWPosAO.x)*step(vWPosAO.x,47.5)*step(-52.,vWPosAO.z)*step(vWPosAO.z,-4.5);
float lagH=vWPosAO.y-${OSH.lagoonWaterY.toFixed(2)}+(nz.g-.5)*.06;
float lagoonTide=inLag*(1.-opUp)*(1.-smoothstep(.06,${OSH.lagoonTideH.toFixed(2)},lagH))*step(-.4,lagH);
float lagAlg=inLag*(1.-opUp)*(1.-smoothstep(.02,${(OSH.lagoonTideH * 0.55).toFixed(2)},lagH))*step(-.35,lagH)*(.55+.45*nl.g);
col*=1.-${Math.min(0.76, OSH.tideDark + 0.10).toFixed(2)}*lagoonTide;
col=mix(col,vec3(.036,.064,.028)*(.7+.5*nz.r),lagAlg*.82);
opRough=mix(.80+.14*(nz.g-.5)-.42*damp,${OSH.tideRough.toFixed(2)},lagoonTide*.88); opNK=.9;
opHgt=(nz.g-.5)*.0012-seam*.004+lichen*.0012;
diffuseColor.rgb=col;
`;

// Cast concrete (halls, stairs, plinths): shuttering panels with tie holes on walls, a brushed finish on
// treads, rain streaks from every top edge, a dirty splash zone at the foot.
export const concrete = `
opFrame(vWPosAO);
float far=smoothstep(.02,.11,opPx);
vec3 grain=opMicro(opP/2.4+.17,2.4);
vec4 nz=texture2D(opNoise,opP*2.1), nl=texture2D(opNoise,opP*.083);
vec3 col=OP_TINT*mix(vec3(1.),grain,.95);
col*=.82+.34*nl.r;
float pores=smoothstep(.20,.10,nz.a)*smoothstep(.55,.8,nz.b)*(1.-far);
col*=1.-.45*pores;
float seam=0.,ties=0.,streak=0.,splash=0.;
if(opUp<.5){
  vec2 pq=opP/vec2(2.44,1.22), pf=fract(pq), pe=min(pf,1.-pf)*vec2(2.44,1.22);
  seam=opAA(min(pe.x,pe.y),.003,opPx)*(1.-far);
  vec2 tq=abs(fract(opP/vec2(.61,.61))-.5)*.61;
  ties=opAA(length(tq),.011,opPx)*(1.-far)*step(.5,opH1(floor(pq)+2.));
  col*=.93+.14*opH1(floor(pq));                                 // each pour a slightly different grey
  streak=smoothstep(.46,.80,texture2D(opNoise,vec2(opP.x*1.1,opP.y*.05)).g*.6+texture2D(opNoise,vec2(opP.x*.19,.3)).r*.5);
  col*=1.-.36*streak; col=mix(col,col*vec3(.84,.93,.78),streak*.4);
} else {
  float brush=texture2D(opNoise,vec2(opP.x*7.,opP.y*.35)).b;
  col*=.94+.12*brush;
  opHgt+=(brush-.5)*.0007*(1.-far);
}
float film=texture2D(opNoise,vWPosAO.xz*.0137+.37).r*.62+texture2D(opNoise,vWPosAO.xz*.058+.11).g*.38;
float damp=smoothstep(.39,.55,film)*opOpen(vWPosAO)*opUp;
col*=mix(1.,.60,damp);
col*=1.-.5*seam; col=mix(col,vec3(.03),ties*.8);
opRough=.78+.16*(nz.g-.5)-.20*streak-.40*damp; opNK=1.;
opHgt+=(nz.g-.5)*.0014-pores*.0018-seam*.002-ties*.004;
diffuseColor.rgb=col;
`;
