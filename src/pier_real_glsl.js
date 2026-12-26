// Harbour Pier scanned-surface GLSL: the per-family snippets the pier's material bodies lay in. A snippet
// compiles only where the family's material bound that scan (#ifdef PK_REAL_<key>, src/pier_materials.js) and
// runs only once the scan's fade (pk<key>_on) has started. Library names: pk<key>At / Hex
// (src/peak_real_glsl.js). A scan's relief reaches the light as a slope: prSlope turns a tangent normal into
// the screen-space height differential the pier's microNormal takes (pierSlope).
import { PIER_BOX, PIER_RELIEF_FADE } from './pier_real_config.js';

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));

// Shared helpers, declared after the library (src/pier_materials.js). prRust: rust where the paint has let go.
// The scan decides the shape of every bloom (its paint is pale, its rust is not), the family's own fields
// where they gather. Returns the amount; col, rough and slope take the scan's rust.
export const PR_FUNCS = `
vec2 prSlope(vec3 n,vec2 dx,vec2 dy,float k){ vec2 g=-n.xy/max(n.z,.25)*k; return vec2(dot(g,dx),dot(g,dy)); }
#ifdef PK_REAL_prrust
float prRust(vec2 uv,vec2 dx,vec2 dy,float gather,inout vec3 col,inout float rough,inout vec2 slope,vec2 mdx,vec2 mdy){
  float k=pkprrust_on; if(k<=0.||gather<=.01) return 0.;
  pkRS r=pkprrustAt(uv,dx,dy);
  float bare=(1.-smoothstep(.55,1.9,r.col.b/max(pkprrust_m.b,1e-4)))*smoothstep(.3,.75,gather);
  bare=clamp(bare+.5*smoothstep(.8,1.,gather),0.,1.)*k;
  col=mix(col,r.col*(.55+.9*r.ao),bare);
  rough=mix(rough,r.rough,bare);
  slope+=prSlope(r.nrm,mdx,mdy,bare*.6);
  return bare; }
#endif
`;

// Apron: the scan's aggregate, cracks and patching under the bays' own tones, joints, paint and water. Hex-tiled
// (no 3 m repeat). Its relief is drowned where water stands. In scope: w, stone, grit, near, pool, band, dry.
export const PR_DECK = `
#ifdef PK_REAL_prdeck
{ float k=pkprdeck_on; if(k>0.){ float T=pkprdeckT; vec2 gx=dFdx(w)*T, gy=dFdy(w)*T;
  pkRS r=pkprdeckHex(w*T,gx,gy);
  prDeckK=k; prDeckN=r.nrm; prDeckR=r.rough;
  stone*=mix(vec3(1.),clamp(r.col,.45,1.7)*(.62+.38*r.ao),k); } }
#endif
`;
export const PR_DECK_DECL = 'float prDeckK=0.,prDeckR=.8; vec3 prDeckN=vec3(0.,0.,1.);\n';
// after the apron's own roughness and height: dry stone takes the scan's, water keeps its mirror
export const PR_DECK_POST = `
#ifdef PK_REAL_prdeck
if(prDeckK>0.){ float dryK=prDeckK*(1.-pool)*(1.-.6*band.y);
  pierRough=mix(pierRough,clamp(pierRough+(prDeckR-.78)*.8,.05,1.),dryK);
  pierSlope+=prSlope(prDeckN,dFdx(w),dFdy(w),dryK*.8); }
#endif
`;

// Timber: the grey scan's fibre, checks and knots as a ratio over each board's own colour; boards follow the
// family's own layout (u along the board, v across), so no plank joint of the scan shows. In scope: u, v, row, id, bx.
export const PR_WOOD = `
#ifdef PK_REAL_prwood
{ float k=pkprwood_on; if(k>0.){
  // a strip of the scan per board: along the grain at true scale, a quarter-plank band across it
  vec2 uv=vec2(.11+.02*fract(id*7.)+v*pkprwoodT*.55+floor(id*5.)*.2, u*pkprwoodT+id*3.7);
  vec2 gx=vec2(dFdx(p.y)*pkprwoodT*.55,dFdx(p.x)*pkprwoodT), gy=vec2(dFdy(p.y)*pkprwoodT*.55,dFdy(p.x)*pkprwoodT);
  pkRS r=pkprwoodAt(uv,gx,gy);
  diffuseColor.rgb*=mix(vec3(1.),clamp(r.col,.4,1.8)*(.7+.3*r.ao),k*.9);
  pierRough=mix(pierRough,max(pierRough-.1,r.rough),k*.7);
  pierSlope+=prSlope(vec3(r.nrm.y,r.nrm.x,r.nrm.z),pDx,pDy,k*.45); } }
#endif
`;

// Concrete: scanned casting marks, stains and pores under the family's tide band, drips and kerb paint.
// Projected on the face's own plane. In scope: st, h, faceN, upright.
export const PR_WALL = `
#ifdef PK_REAL_prwall
{ float k=pkprwall_on*step(metalness,.3); if(k>0.){ float T=pkprwallT;
  vec2 m=upright>.5 ? (abs(faceN.x)>abs(faceN.z) ? vec2(vWPosAO.z,h) : vec2(vWPosAO.x,h)) : vWPosAO.xz;
  vec2 gx=dFdx(m), gy=dFdy(m);
  pkRS r=pkprwallAt(m*T+floor(m.y*T)*.31,gx*T,gy*T);
  prWallK=k; prWallR=r.rough; prWallN=r.nrm; prWallG=vec4(gx,gy);
  diffuseColor.rgb*=mix(vec3(1.),clamp(r.col,.45,1.6)*(.7+.3*r.ao),k); } }
#endif
`;
export const PR_WALL_DECL = 'float prWallK=0.,prWallR=.8; vec3 prWallN=vec3(0.,0.,1.); vec4 prWallG=vec4(0.);\n';
export const PR_WALL_POST = `
#ifdef PK_REAL_prwall
if(prWallK>0.){ pierRough=mix(pierRough,min(pierRough,prWallR),prWallK*(1.-tide)*.6);
  pierSlope+=prSlope(prWallN,prWallG.xy,prWallG.zw,prWallK*.8); }
#endif
`;

// Painted steel (cranes, the freighter, barges, rails, drums): welded, scuffed plate as a ratio over each paint
// colour, and scanned rust where the family's own damage field gathers. In scope: pos, st, faceN, upright,
// rust, run, weep, wash, hullTide.
export const PR_PAINT = `
{ vec2 m=upright>.5 ? (abs(faceN.x)>abs(faceN.z) ? vec2(pos.z,pos.y) : vec2(pos.x,pos.y)) : pos.xz;
  vec2 mdx=dFdx(m), mdy=dFdy(m);
  // relief smaller than a few pixels only glints in low sun (the gantry legs seen from the far end): it fades out
  float prFine=1.-smoothstep(${f(PIER_RELIEF_FADE[0])},${f(PIER_RELIEF_FADE[1])},length(mdx)+length(mdy));
#ifdef PK_REAL_prhull
  { float k=pkprhull_on*(1.-float(PIER_CORR)); if(k>0.){ float T=pkprhullT;
    pkRS r=pkprhullAt(m*T,mdx*T,mdy*T);
    diffuseColor.rgb*=mix(vec3(1.),clamp(r.col,.4,1.22)*(.72+.28*r.ao),k*.8); // capped: the scan's bare chips sparkle on a far girder
    pierRough=mix(pierRough,clamp(pierRough+(r.rough-.6)*.7,.12,1.),k);
    pierSlope+=prSlope(r.nrm,mdx,mdy,k*prFine); } }
#endif
#ifdef PK_REAL_prrust
  if(PIER_CORR==0){ float T=pkprrustT, gather=clamp(1.2*rust+.6*max(run,weep)+.25*smoothstep(.7,.95,wash)+.8*hullTide*smoothstep(.3,.7,wash),0.,1.);
    // past 50 m the scan's blooms are smaller than a pixel and only sparkle (the far shed's doors): the family's own rust carries on
    gather*=1.-smoothstep(50.,95.,length(vViewPosition));
    vec2 rs=vec2(0.);
    prRust(m*T+floor(m.y*T*.5)*.43,mdx*T,mdy*T,gather,diffuseColor.rgb,pierRough,rs,mdx,mdy); pierSlope+=rs*prFine; }
#endif
}
`;

// Deck boxes (real fluted sheet, src/props_container.js): the scanned container side pressed onto the sheet's own
// flutes (seven scan flutes laid over seven of the sheet's), its dents and paint wear over the box's colour.
// In scope: pierUV, pos, fluted, wash, rust, run.
export const PR_CORR = `
#ifdef PK_REAL_prbox
if(PIER_CORR==1){ float k=pkprbox_on*fluted; if(k>0.){
  vec2 uv=vec2(pierUV.x/${f(PIER_BOX.flutes * PIER_BOX.deckPitch)}-${f(PIER_BOX.phase / PIER_BOX.flutes)},pierUV.y*pkprboxT+floor(pierUV.x/${f(PIER_BOX.flutes * PIER_BOX.deckPitch)})*.37);
  vec2 q=vec2(pierUV.x,pierUV.y), qx=dFdx(q), qy=dFdy(q), s=vec2(1./${f(PIER_BOX.flutes * PIER_BOX.deckPitch)},pkprboxT);
  pkRS r=pkprboxAt(uv,qx*s,qy*s);
  diffuseColor.rgb*=mix(vec3(1.),clamp(r.col,.5,1.6)*(.66+.34*r.ao),k*${f(PIER_BOX.wear)});
  pierRough=mix(pierRough,clamp(pierRough+(r.rough-.5)*.6,.15,1.),k);
  // the sheet is modelled: only the scan's dents and creases reach the light, not its flutes a second time
  pierSlope+=prSlope(vec3(r.nrm.x*.35,r.nrm.y,r.nrm.z),qx,qy,k); } }
#endif
`;

// Stacked boxes off the deck (flat faces, src/pier_boxpaint.js): the scanned side supplies the flutes themselves.
// PRE (before the relief is composed) swaps the drawn flute for the scanned one on sides, blank ends and roofs;
// POST lays wear and rust. In scope: q, pitch, lot, id, side, roof, door, panel, gear, fw, wash, rust, run, tone.
export const PR_STACK_DECL = 'float prBoxK=0.,prBoxR=.5; vec3 prBoxN=vec3(0.,0.,1.),prBoxC=vec3(1.); vec2 prBoxU=vec2(0.);\n';
export const PR_STACK_PRE = `
#ifdef PK_REAL_prbox
{ float k=pkprbox_on*(1.-door); if(k>0.){
  vec2 s=vec2(1./(pitch*${f(PIER_BOX.flutes)}),pkprboxT);
  prBoxU=vec2((q.x/pitch+.13*lot-${f(PIER_BOX.phase)})/${f(PIER_BOX.flutes)},q.y*pkprboxT+id*.37);
  pkRS r=pkprboxAt(prBoxU,dFdx(q)*s,dFdy(q)*s);
  prBoxK=k; prBoxN=r.nrm; prBoxR=r.rough; prBoxC=r.col*(.66+.34*r.ao);
  recess=mix(recess,mix(.9,.72+.3*r.h,fine),k);
  reliefK*=1.-k; } }
#endif
`;
export const PR_STACK_POST = `
#ifdef PK_REAL_prbox
if(prBoxK>0.){ float pk=prBoxK*panel*(1.-gear);
  diffuseColor.rgb*=mix(vec3(1.),clamp(prBoxC,.5,1.6),pk*${f(PIER_BOX.wear)});
  pierRough=mix(pierRough,clamp(pierRough+(prBoxR-.5)*.6,.15,1.),pk);
  float lit=smoothstep(-.02,.12,dot(faceN,pierSun));
  pierSlope+=prSlope(prBoxN,dFdx(q),dFdy(q),pk*fine*lit); }
#endif
#ifdef PK_REAL_prrust
{ float T=pkprrustT, gather=clamp(1.2*rust+.6*run+.3*smoothstep(.65,.9,wash)*age,0.,1.)*(1.-smoothstep(.02,.07,fw.x));
  prRust(q*T+id*1.7,dFdx(q)*T,dFdy(q)*T,gather,diffuseColor.rgb,pierRough,pierSlope,dFdx(q),dFdy(q)); }
#endif
`;
export const PR_CORR_RUST = `
#ifdef PK_REAL_prrust
if(PIER_CORR==1){ float T=pkprrustT; vec2 m=vec2(pierUV.x,pos.y), mdx=dFdx(m), mdy=dFdy(m);
  float gather=clamp(1.2*rust+.6*run+.2*smoothstep(.7,.95,wash),0.,1.)*fluted;
  prRust(m*T+floor(m.y*T*.5)*.43,mdx*T,mdy*T,gather,diffuseColor.rgb,pierRough,pierSlope,mdx,mdy); }
#endif
`;
