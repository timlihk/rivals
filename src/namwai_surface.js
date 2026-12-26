// Surface functions of the Nam Wai look. All coordinates are metres in world space. Each body runs at
// map_fragment of a MeshStandardMaterial (see src/namwai_mats.js) and writes dC, nwRough,
// nwHt (a height in metres whose screen derivative bends the normal) and nwFilm (standing water).
// Noise and normal helpers come from the Harbour Pier set (src/pier_surface.js `field`).
// Shorthands, because the page has a byte limit and these words made up 2 KB of it: ss smoothstep, dC
// diffuseColor, V2 / V3 vec2 / vec3, BL(c,k) blends colour c over `base` by k.
import { NW_GAME } from './namwai_config.js';
import { SURFACE } from './config_surface.js';
import { NW_CONC, NW_LANE, NW_TURF, NW_TURF_END } from './namwai_real.js';
const NUL = NW_GAME.nullah, NSH = SURFACE.shoreline;
export const decl = `
#define NZ0 ${NUL.z0.toFixed(1)}
#define NZ1 ${NUL.z1.toFixed(1)}
#define NMID ${((NUL.x0 + NUL.x1) / 2).toFixed(1)}
#define NSHALF ${(NUL.stream / 2).toFixed(2)}
#define NBHALF ${(NUL.bed / 2).toFixed(2)}
#define ss smoothstep
#define dC diffuseColor
#define V2 vec2
#define V3 vec3
#define BL(c,k) base=mix(base,c,k)
uniform sampler2D nwSite; uniform vec4 nwSiteXf,nwP; uniform float nwTime,nwV,nwWetBase; uniform vec3 nwSun;
varying vec2 nwUV;
vec3 nwWeather(vec2 st,float above,float below,vec3 n){
  float shade=clamp(.5-.5*dot(n.xz,normalize(nwSun.xz)),0.,1.);
  float s1=pf(V2(st.x*5.5,st.y*.22)+3.),s2=pn(V2(st.x*23.,st.y*.6));
  float topRun=exp(-max(below,0.)/1.7);
  float run=ss(.46,.80,s1*.7+s2*.3+topRun*.30)*(.22+.78*topRun);
  float lip=exp(-max(below,0.)/.16);
  float splash=exp(-max(above,0.)/.33);
  float rise=ss(1.25,.05,above+(pf(V2(st.x*.9,3.))-.5)*1.3);
  float alg=(splash*.85+rise*.30*(.4+.6*shade)+run*.34*shade)*ss(.30,.68,pf(st*2.3+9.));
  return V3(clamp(run+lip*.5,0.,1.),clamp(alg,0.,1.),clamp(rise*.6+splash,0.,1.));
}
float nwBars(float x,float per,float r){ float w=fwidth(x),d=abs(fract(x/per)-.5)*per; return mix(1.-ss(r-w*.5,r+w*.5,d),2.*r/per,ss(per*.2,per*.55,w)); }
vec2 nwPatch(vec2 p,vec2 c,float seed,float share){ vec2 g=p/c+seed,i=floor(g),e=abs(fract(g)-.5)*c,h=c*(.16+.26*V2(ph(i+seed),ph(i+3.)));
  float d=min(h.x-e.x,h.y-e.y)+.03*(pn(p*9.)-.5); return step(1.-share,ph(i+9.))*V2(ss(0.,.004,d),ss(.03,.0,abs(d))); }
// Cracks: the borders of a cell network, so a crack runs in straight-ish runs that meet at junctions. The level
// line of a smooth noise it replaces closed on itself and drew pen-scribble loops. One hash per cell gives its
// cell's point; the wobble at two scales costs four more noise taps, which the tiers with one mirror tap skip
// (their cracks are straight runs) together with the cells where no crack shows.
float nwCrack(vec2 p,float k){
  if(wetFx.x<1.5&&k<.004) return 0.;
  if(wetFx.x>1.5){p+=.05*V2(pn(p*9.+3.),pn(p*9.+11.)); p+=.012*V2(pn(p*37.+1.),pn(p*37.+7.));}
  vec2 ip=floor(p),fp=fract(p); float d1=8.,d2=8.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec2 g=V2(float(i),float(j)); float h=ph(ip+g); vec2 r=g+V2(h,fract(h*91.7))-fp; float d=dot(r,r);
    if(d<d1){d2=d1;d1=d;}else if(d<d2){d2=d;}
  }
  float c=sqrt(d2)-sqrt(d1);
  return (1.-ss(0.,fwidth(c)*1.4+.0035,c))*k;
}
`;

export const pre = `
vec3 nwPos=vWPosAO;
vec3 nwN=normalize((vec4(vNormal,0.)*viewMatrix).xyz);
vec4 nwS=texture2D(nwSite,(nwPos.xz+nwN.xz*.25-nwSiteXf.xy)*nwSiteXf.zw);
float nwAbove=nwPos.y-nwS.r,nwBelow=nwS.g<-40.?9.:nwS.g-nwPos.y;
float nwSu=nwPos.x*nwN.z-nwPos.z*nwN.x;
vec2 nwSt=abs(nwN.y)>.7?nwPos.xz:V2(nwSu,nwPos.y);
float nwGlint=0.,nwUnder=ss(-.5,-.9,nwN.y);
float nwRough=roughness,nwHt=0.,nwFilm=0.,nwPix=length(fwidth(nwSt));
float nwNear=1.-ss(.004,.03,nwPix),nwMirK=0.,nwStreak=0.,nwStBreak=1.; vec2 nwStPert=V2(0.);
`;

const wallEnd = `
{float sv=ss(.7,.4,abs(nwN.y)),sk=sv*ss(.34,.03,nwAbove+(pf(V2(nwSu*2.3,nwP.w))-.5)*.34+(pn(V2(nwSu*17.,nwPos.y*9.))-.5)*.10);
BL(V3(.115,.088,.058)*(.7+.6*pn(nwSt*31.)),sk*.62); base*=1.-.5*sv*exp(-max(nwAbove,0.)/.045); nwRough=mix(nwRough,.95,sk);}
base*=1.-.52*W.x*nwP.z; BL(V3(.040,.055,.026)*(.7+.6*grain),W.y*.85); base*=1.-.25*W.z;
base*=1.-nwUnder*.4*ss(.42,.7,pf(nwPos.xz*.8+3.));
dC.rgb=base;`;

export const bodies = {
  // Painted render: patchy repainting, bleaching, flaked film, runs from the coping, algae at the foot.
  plaster: `
vec3 W=nwWeather(nwSt,nwAbove,nwBelow,nwN);
float mott=pf(nwSt*.42+nwP.w*7.),grain=pn(nwSt*46.),fine=pn(nwSt*170.);
float trowel=pf(nwSt*V2(2.3,9.)+nwP.w*5.);
vec3 base=dC.rgb*(.78+.36*mott)*(1.+(.16*(grain-.5)+.10*(fine-.5)+.10*(trowel-.5))*nwNear);
BL(V3(dot(base,V3(.34))),.22*pf(nwSt*.17+3.));
float fm=W.z*.85+W.x*.38+.30*ss(.6,.85,pf(nwSt*.31+2.))+(pf(nwSt*2.7+11.)-.5)*.42+(pn(nwSt*19.)-.5)*.10;
float flake=ss(.56,.585,fm)*nwP.x,rim=ss(.50,.56,fm)*(1.-ss(.585,.62,fm))*nwP.x;
BL(V3(.36,.35,.33)*(.8+.4*grain)*(.85+.3*pf(nwSt*1.3)),flake); base*=1.-.3*rim*(1.-flake);
float crack=nwCrack(nwSt*.7+nwP.w*13.,max(ss(.56,.76,pf(nwSt*.21+5.)),ss(.47,.63,fm)))*nwNear;
base*=1.-.6*crack;
nwHt=(.0007*grain+.0003*fine+.0008*trowel)*nwNear-.0014*flake+.0006*rim-.002*crack;
nwRough=mix(clamp(.70+.10*(grain-.5)-.10*W.z+.06*W.y,.3,1.),.97,flake);` + wallEnd,
  // Glazed ceramic tile in a grid of nwP.xy metres: per-tile tone, dull grout, dirt held in the joints.
  tile: `
vec3 W=nwWeather(nwSt,nwAbove,nwBelow,nwN);
vec2 tg=nwSt/nwP.xy,tid2=floor(tg),tf=fract(tg),ta=fwidth(tg)*.8;
vec2 te=ss(V2(.035)-ta,V2(.035)+ta,tf)*ss(V2(.035)-ta,V2(.035)+ta,1.-tf);
float vis=1.-ss(.22,.8,max(ta.x,ta.y)),tileM=mix(.88,te.x*te.y,vis),tid=ph(tid2+nwP.w*31.);
float grain=pn(nwSt*60.),mend=ss(.56,.7,pf(nwSt*.33+nwP.w*5.))*vis;
vec3 base=dC.rgb*(.84+.26*tid*vis+.12*pf(nwSt*.5));
BL(base*V3(1.10,1.0,.86),step(.86,tid)*mend);
float gone=step(tid,.06)*mend,chip=step(.86,ph(tid2+5.))*vis*ss(.30,.24,length(tf-step(.5,V2(ph(tid2+2.),tid)))+.12*pn(nwSt*37.));
tileM*=1.-gone; BL(V3(.50,.46,.40)*(.8+.4*grain),chip*tileM);
vec3 grout=V3(.33,.32,.29)*(.6+.5*grain)*(1.-.5*W.z);
grout=mix(grout,V3(.62,.61,.57),ss(.5,.75,pf(nwSt*.7+nwP.w*9.))*(1.-W.z)*.7);
base=mix(grout,base,tileM);
nwHt=(.0035*tileM*(1.-.6*chip)+.0012*ss(.5,.1,max(abs(tf.x-.5),abs(tf.y-.5)))*tileM)*vis*nwNear;
nwRough=mix(.88,.20+.16*tid+.25*W.x+.5*chip,tileM);
W.x*=mix(1.,.55,tileM); W.y*=mix(1.,.45,tileM);` + wallEnd,
  // Fair-faced brick in running bond with weathered mortar.
  brick: `
vec3 W=nwWeather(nwSt,nwAbove,nwBelow,nwN);
vec2 bg=nwSt/V2(.225,.075); bg.x+=.5*mod(floor(bg.y),2.);
vec2 bid=floor(bg),bf=fract(bg),ba=fwidth(bg)*.8,jw=V2(.022,.065);
vec2 be=ss(jw-ba,jw+ba,bf)*ss(jw-ba,jw+ba,1.-bf);
float vis=1.-ss(.22,.8,max(ba.x,ba.y)),brickM=mix(.80,be.x*be.y,vis),tid=ph(bid+nwP.w*17.);
float grain=pn(nwSt*90.),fleck=pn(nwSt*V2(38.,150.));
vec3 base=dC.rgb*(.66+.50*tid*vis+.18*pf(nwSt*.6))*(.86+.28*fleck);
BL(base*V3(.62,.58,.60),step(.90,tid)*vis);
BL(V3(.50,.48,.45),.30*ss(.55,.8,pf(nwSt*1.3+2.)));
float spall=step(tid,.07)*vis*ss(.35,.5,pf(bf*V2(2.,1.3)+tid*40.));
BL(base*V3(1.35,1.15,1.0)*(.7+.5*grain),spall);
vec3 mortar=V3(.40,.385,.35)*(.7+.4*grain);
mortar=mix(mortar,V3(.66,.65,.61),ss(.5,.7,pf(nwSt*.9+nwP.w*3.))*ss(2.2,.6,nwAbove)*.8);
base=mix(mortar,base,brickM);
vec2 rp=nwPatch(nwSt,V2(2.6,1.5),nwP.w*7.,.12);
BL(V3(.43,.42,.39)*(.75+.3*pf(nwSt*3.)+.2*grain),rp.x); base*=1.-.35*rp.y;
nwHt=((.005*brickM-.003*spall*brickM)*vis+.0009*fleck)*(1.-rp.x)*nwNear+.004*rp.x;
nwRough=mix(.95,.78+.12*tid,brickM);` + wallEnd,
  // Cast concrete and cement render: formwork tone, pores, rain runs, moss where it stays damp.
  conc: `
vec3 W=nwWeather(nwSt,nwAbove,nwBelow,nwN);
float up=step(.7,nwN.y);
float mott=pf(nwSt*1.1+nwP.w),grain=pn(nwSt*85.),fine=pn(nwSt*230.);
vec3 base=dC.rgb*(.60+.58*mott+.16*grain);
// Bugholes: round pin-pricks of a few millimetres, one or none per 3 cm cell, and only where the camera is
// close enough to resolve them (the tiers with one mirror tap leave them out). The soft-edged centimetre blobs
// they replace read as leopard spots on every wall within a few metres.
float pores=0.;
if(wetFx.x>1.5&&nwPix<.008){
  vec2 pc=nwSt*34.,pci=floor(pc); float pr=.05+.10*ph(pci+7.);
  pores=step(.78,ph(pci))*(1.-ss(pr,pr+.02,length(fract(pc)-.5-(V2(ph(pci+3.),ph(pci+11.))-.5)*.5)))*(1.-ss(.002,.008,nwPix));
}
base*=1.-.34*pores;
float crack=nwCrack(nwSt*.55+nwP.w*5.,ss(.54,.74,pf(nwSt*.19+2.)))*nwNear;
base*=1.-.55*crack;
vec2 fg=nwSt/V2(1.22,.61),ff=abs(fract(fg)-.5)*V2(1.22,.61); float fl=(1.-ss(.003,.006+nwPix,min(ff.x,ff.y)))*(1.-up);
base*=(1.-.22*fl)*(.93+.14*ph(floor(fg)+nwP.w));
vec2 td=(fract(fg+.5)-.5)*V2(1.22,.61)-V2(0.,.12); float tie=(1.-ss(.011,.014,length(td)))*(1.-up),weep=ss(.035,.0,abs(td.x)+.01*(grain-.5))*step(td.y,0.)*exp(td.y*5.)*step(.45,ph(floor(fg+.5)+7.))*(1.-up);
BL(V3(.30,.13,.045),weep*.6); base*=1.-.8*tie;
float lichen=ss(.60,.72,pf(nwSt*1.7+4.)+.2*grain)*up;
BL(V3(.21,.22,.15),lichen*.45);
float grime=ss(.2,.9,1.-nwS.a*4.)*up*ss(.35,.65,pf(nwSt*.9+7.));
base*=1.-.35*grime;
nwHt=(.0005*grain+.0002*fine-.0010*pores)*nwNear-.002*crack+(.0012*fl-.004*tie)*nwNear;
nwRough=clamp(.80+.14*(mott-.5)-.12*W.z,.35,1.);
if(nwV>.5&&up>.5){
  float cIns=step(-40.,nwS.g)*ss(1.5,2.5,nwS.g-nwPos.y);
  float cWet=(1.-cIns)*clamp(nwWetBase+wxWet,0.,1.)*ss(.26,.72,mott+.35*wxWet);
  base*=1.-.18*cWet; nwRough=mix(nwRough,.26,cWet);
}
W*=1.-up; W.y=max(W.y,exp(-max(nwAbove,0.)/.22)*ss(.3,.55,pf(nwSt*3.1+5.))*(1.-up));
{ float inNul=step(abs(nwPos.x-NMID),NBHALF+2.4)*step(NZ0-.5,nwPos.z)*step(nwPos.z,NZ1+.5);
  float nulBand=inNul*ss(NSHALF+${(NSH.nullahTideH * 2.6).toFixed(2)},NSHALF-.06,abs(nwPos.x-NMID)+(pf(nwPos.xz*2.1)-.5)*.26);
  float nullahTide=nulBand*ss(1.15,-.1,nwAbove+(pn(nwPos.xz*5.)-.5)*.14);
  base*=1.-${NSH.tideDark.toFixed(2)}*nullahTide;
  BL(V3(.032,.050,.024)*(.7+.6*mott),nullahTide*ss(NSHALF+${NSH.nullahTideH.toFixed(2)},NSHALF-.02,abs(nwPos.x-NMID))*.72);
  nwRough=mix(nwRough,${NSH.tideRough.toFixed(2)},nullahTide*.86); }` + NW_CONC + wallEnd,
  // Flat village roof: screed bays with tarred joints, ponding rings, dust and algae.
  roof: `
vec2 q=nwPos.xz; float grain=pn(q*70.),mott=pf(q*.6+nwP.w*3.);
vec3 base=dC.rgb*(.62+.5*mott+.14*grain);
vec2 bay=abs(fract(q/2.4+nwP.w)-.5)*2.4;
float tar=1.-ss(.035,.05+nwPix,min(bay.x,bay.y)+.02*(pn(q*9.)-.5));
float pondN=pf(q*.33+nwP.w*9.),pond=ss(.56,.66,pondN),rim=ss(.50,.56,pondN)*(1.-pond);
BL(base*.52+V3(.01,.018,.008),pond*.8);
BL(V3(.50,.49,.45),rim*.45);
BL(V3(.05,.07,.035),ss(.55,.75,pf(q*1.9+2.))*(.25+.5*pond));
BL(V3(.035,.035,.04),tar*.85);
dC.rgb=base;
nwHt=(.001*grain+.003*tar)*nwNear;
nwRough=mix(.88-.25*pond,.75,tar);`,
  // Open ground: worn earth near houses and paths, grass beyond, continuous wet field and standing water in hollows.
  // The apron, the bare earth and the turf meet along ragged edges (eg): read straight from the coarse site field
  // they met in a metre-wide airbrushed ramp, and a sunlit apron stood on the grass as a soft pale rectangle.
  ground: `
if(nwV>.5){
vec2 q=nwPos.xz; float bare=nwS.b;
vec4 nf=texture2D(nwField,(q-nwSiteXf.xy)*nwSiteXf.zw);
float n1=nf.g,n2=nf.b,n3=pn(q*23.),n4=pn(q*90.);
float eg=pf(q*2.6+5.)-.5;
float blade=pn(q*V2(41.,47.))*pn(q*V2(57.,39.)+5.);
// Where turf meets soil and soil meets concrete the border is a line with a ragged edge (tufts over the soil,
// soil washed over the slab's edge), not a metre of one fading into the other.
float rag=(.10*(n3-.5)+.16*(blade*3.-.7))*nwNear;
float grass=ss(.465,.515,(1.-bare)+(n1-.5)*.55+(n2-.5)*.25+.16*eg+rag)*(1.-.85*ss(.595,.625,n1+.2*(n2-.5)+.10*eg+.5*rag));
vec3 soil=mix(V3(.105,.074,.046),V3(.275,.215,.145),.25+.55*n2+.2*n1);
float peb=ss(.78,.86,n4)*nwNear; soil=mix(soil,V3(.33,.31,.27),peb*.7);
float conc=ss(.505,.53,bare+.18*eg+(.08*(n3-.5)+.05*(n4-.5))*nwNear);
vec3 apron=V3(.49,.48,.44)*(.80+.28*n1)*(.86+.24*n3)*(1.-.18*ss(.55,.80,n2));
vec2 aj=abs(fract(q/3.2+.5)-.5)*3.2; apron*=1.-.38*(1.-ss(.008,.014+nwPix,min(aj.x,aj.y)));
apron*=1.-.45*nwCrack(q*.55+7.,ss(.48,.74,n2))*nwNear;
soil=mix(soil,apron,conc);
vec3 turf=mix(V3(.032,.056,.016),V3(.092,.122,.038),.3+.7*n1);
turf=mix(turf,V3(.18,.15,.065),.55*ss(.45,.75,n1+.3*(n3-.5)));
turf*=.55+1.5*blade;` + NW_TURF + `
grass*=1.-conc*.88;
vec3 base=mix(soil,turf,grass);
vec2 lc=floor(q*3.5),lf=fract(q*3.5)-.5-(V2(ph(lc),ph(lc+7.))-.5)*.6; float la=ph(lc+3.)*6.3;
float leaf=step(.78,ph(lc+5.))*(1.-ss(.05,.07,length(mat2(cos(la),sin(la),-sin(la),cos(la))*lf*V2(1.,2.3))))*nwNear;
BL(mix(V3(.26,.15,.06),V3(.46,.38,.15),ph(lc+9.)),leaf);
base*=1.-.5*ss(.5,.0,nwS.a*4.+.3*(n2-.5));
float ins=step(-40.,nwS.g)*ss(1.5,2.5,nwS.g-nwPos.y);
if(ins>.01){
vec3 slab=V3(.34,.33,.31)*(.62+.45*n1+.2*n3)*(1.-.45*ss(.62,.8,n2))*(1.-.6*nwCrack(q*.6+3.,ss(.4,.7,n2))*nwNear);
vec2 sj=abs(fract(q/3.+.5)-.5)*3.;slab*=1.-.5*(1.-ss(.008,.012+nwPix,min(sj.x,sj.y)));
base=mix(base,slab,ins);grass*=1.-ins;}
float wetOn=clamp(nwWetBase+wxWet,0.,1.);
float dry=ins;
float flatN=step(.985,nwN.y);
vec3 wb=vec3(0.);
if(dry<.99&&flatN>.5&&grass<.9&&wetOn>.01){
  dry=max(dry,1.-ss(-.3,-.05,nwPos.y-texture2D(wxCover,(q-wxCoverXf.xy)*wxCoverXf.zw).r));
  if(dry<.99){
    float field=(nf.r-.5)*.46+.195+.04*bare-.07*nf.a+.22*grass-.24*wxWet*(1.-dry)+.55*(1.-nwWetBase);
    wb=wetBands(field,nwPix,.5*n1+.5*n2)*(1.-dry);
    base*=1.-.10*wb.z; base*=1.-.14*wb.y; BL(V3(.045,.036,.024),wb.x*.72);
    nwStreak=(wb.x+.45*wb.y)*(1.-grass)*(1.-dry)*(1.-.65*wxWet)*nwWetBase;
    nwStBreak=.30+.90*ss(.25,.75,.5*n2+.5*n3);
    nwStPert=V2((n2-.5)*.12,(n1-.5)*.14)*(1.-.75*wb.x);
  }
}
dC.rgb=base;` + NW_TURF_END + `
nwFilm=dry<.99&&flatN>.5&&grass<.9&&wetOn>.01?wetMirror(wb)*clamp(wb.z*2.5+.30*nwWetBase+.45*wxWet,0.,1.)*(1.-dry)*(1.-.28*wxWet*(1.-wb.x)):0.;
nwHt=mix(.004*n3+.0015*n4,.011*blade+.004*n3,grass)*nwNear*(1.-wb.x);
nwRough=mix(dry<.99&&flatN>.5&&grass<.9&&wetOn>.01?wetRough(wb,mix(.88,1.,dry)):1.,.80,grass*(1.-dry));
nwRough=mix(nwRough,.085+.09*wxWet,wb.x);
float ringD=dot(vViewPosition,vViewPosition),ring=0.;
if(wetFx.y>.5&&wxRain>.01&&wb.x>.2&&ringD<196.){
  vec2 rc=q*1.9,ri=floor(rc); float rs=ph(ri+floor(nwTime*1.1+ph(ri)*7.)),ra=fract(nwTime*1.1+ph(ri)*7.);
  float rr=length(fract(rc)-.5-.3*(V2(rs,fract(rs*17.3))-.5));
  ring=sin((rr-ra*.42)*60.)*exp(-pow((rr-ra*.42)*9.,2.))*(1.-ra)*step(1.-.25-.6*wxRain,rs)*(1.-ss(100.,196.,ringD));}
nwHt+=.0009*ring*wb.x;
}else{
vec2 q=nwPos.xz; float bare=nwS.b;
float n1=pf(q*.33+3.),n2=pf(q*1.9),n3=pn(q*23.),n4=pn(q*90.);
float grass=ss(.44,.54,(1.-bare)+(n1-.5)*.55+(n2-.5)*.25+.08*(n3-.5)*nwNear)*(1.-.85*ss(.58,.64,pf(q*.41+23.)+.2*(n2-.5)));
vec3 soil=mix(V3(.105,.074,.046),V3(.275,.215,.145),.25+.55*n2+.2*n1);
float peb=ss(.78,.86,n4)*nwNear; soil=mix(soil,V3(.33,.31,.27),peb*.7);
soil=mix(soil,V3(.33,.31,.26),.35*ss(.55,.9,bare)*ss(.4,.7,pf(q*.8+11.)));
soil=mix(soil,mix(V3(.16,.155,.15),V3(.44,.42,.37),pn(q*53.)),ss(.52,.6,pn(q*29.))*ss(.55,.95,bare+.3*(n2-.5))*nwNear);
float blade=pn(q*V2(41.,47.))*pn(q*V2(57.,39.)+5.);
vec3 turf=mix(V3(.030,.050,.016),V3(.085,.110,.036),.3+.7*pf(q*.7+8.));
turf=mix(turf,V3(.18,.15,.065),.6*ss(.45,.75,pf(q*.25+17.)+.3*(n3-.5)));
turf*=.55+1.5*blade;
vec3 base=mix(soil,turf,grass);
vec2 lc=floor(q*3.5),lf=fract(q*3.5)-.5-(V2(ph(lc),ph(lc+7.))-.5)*.6; float la=ph(lc+3.)*6.3;
float leaf=step(.78,ph(lc+5.))*(1.-ss(.05,.07,length(mat2(cos(la),sin(la),-sin(la),cos(la))*lf*V2(1.,2.3))))*nwNear;
BL(mix(V3(.26,.15,.06),V3(.46,.38,.15),ph(lc+9.)),leaf);
float lowf=pf(q*.19+7.)+.16*n2,dampM=ss(.50,.62,lowf)*(1.-.75*grass),pud=ss(.635+.035*nwV,.665+.035*nwV,lowf)*(1.-grass)*step(.985,nwN.y);
base*=1.-.45*dampM; BL(V3(.045,.036,.024),pud*.8);
base*=1.-.5*ss(.5,.0,nwS.a*4.+.3*(n2-.5));
{float ins=nwV*step(-40.,nwS.g)*ss(1.5,2.5,nwS.g-nwPos.y);
vec3 slab=V3(.34,.33,.31)*(.62+.45*n1+.2*n3)*(1.-.45*ss(.62,.8,pf(q*.9+41.)))*(1.-.6*nwCrack(q*.6+3.,ss(.4,.7,n2))*nwNear);
vec2 sj=abs(fract(q/3.+.5)-.5)*3.;slab*=1.-.5*(1.-ss(.008,.012+nwPix,min(sj.x,sj.y)));
base=mix(base,slab,ins);pud*=1.-ins;grass*=1.-ins;dampM*=1.-.6*ins;}
dC.rgb=base;
nwFilm=pud;
nwHt=mix(.004*n3+.0015*n4,.011*blade+.004*n3,grass)*nwNear;
nwRough=mix(mix(.93-.4*dampM,.045,pud),.80,grass);
}`,
  // Concrete footpath: cast bays, brushed finish, soil washed over the edges, cracks, continuous wet bands.
  lane: `
vec2 q=nwPos.xz,uv=nwUV; float hw=nwP.x;
vec4 nf=texture2D(nwField,(q-nwSiteXf.xy)*nwSiteXf.zw);
float sid=floor(uv.y/3.1+.5),jd=abs(fract(uv.y/3.1+.5)-.5)*3.1;
float joint=1.-ss(.006,.008+nwPix,jd);
float tone=ph(V2(sid,nwP.w)),mott=nf.g,n2=nf.b,agg=pn(q*70.),broom=pn(V2(uv.x*7.,uv.y*140.));
vec3 base=V3(.55,.54,.50)*(.62+.32*tone+.36*mott)*(.88+.24*agg);
// The strip lies over the ground apron, so its border has to disappear into it. The damp film ran from edge to
// edge and soil was painted up to the last centimetre, which read as a dark ribbon with ruled borders laid on a
// dry path. rim dries the strip out before its border and hands the last hand's width to the apron concrete
// underneath (the ground body's own two finishes); the soil is a dusting over the last third of a metre.
float ins=step(-40.,nwS.g)*ss(1.5,2.5,nwS.g-nwPos.y);
float rimW=min(.80,hw*.45),rim=ss(hw-rimW,hw-.10,abs(uv.x)+(n2-.5)*.40+(mott-.5)*.30);
float edge=ss(hw-.45,hw-.05,abs(uv.x)+(n2-.5)*.42+(agg-.5)*.10);
// Soil and moss come in patches, not as a band along the border: anything tied to the distance from the
// border drew a second stripe inside it.
BL(V3(.15,.115,.075)*(.7+.6*agg),ss(.60,.82,n2)*(1.-rim)*.30);
float moss=ss(.62,.80,n2+edge*.1)*.40;
BL(V3(.05,.075,.03),moss*(1.-rim));
float crack=nwCrack(q*.8+20.,ss(.45,.68,mott))*nwNear;
base*=1.-.6*crack;
BL(V3(.05,.085,.03),max(crack,joint)*ss(.42,.6,n2)*.8);
vec2 rp=nwPatch(uv,V2(1.6,5.3),nwP.w,.3);
BL(V3(.30,.295,.285)*(.8+.4*agg),rp.x); base*=1.-.4*rp.y;
float stain=ss(.58,.8,mott); base*=1.-.22*stain;
float wear=exp(-pow(uv.x/(.32*hw+.12),2.)); BL(V3(.43,.42,.39)*(.85+.3*mott),wear*.35);` + NW_LANE + `
float cx=uv.x-(hw-.30),ch=1.-ss(.085,.095+nwPix,abs(cx));
float bars=step(.5,fract(uv.y/.045))*(1.-ss(.07,.08,abs(cx))),cover=step(.72,ph(V2(floor(uv.y/1.2),7.)));
vec3 chan=mix(mix(V3(.022,.024,.022),V3(.20,.17,.13)*(.7+.6*agg),bars),V3(.30,.295,.28)*(.8+.4*agg),cover);
BL(chan,ch*step(1.1,hw)); float lip=ch*step(1.1,hw);
vec2 mc=V2(uv.x+.15*hw,mod(uv.y,17.)-8.5); float mr=length(mc),lid=(1.-ss(.29,.30+nwPix,mr))*step(1.,hw)*step(.5,ph(V2(floor(uv.y/17.),3.)));
float lidp=step(.5,fract(mr/.05))*step(.5,fract(atan(mc.y,mc.x)*2.55));
BL(mix(V3(.10,.085,.07),V3(.19,.16,.13),lidp)*(.8+.4*agg),lid);
base*=1.-.4*ss(.45,.0,nwS.a*4.+.25*(mott-.5));
float n3g=0.,n4g=0.;
if(rim>.001){
  n3g=agg; n4g=agg; if(wetFx.x>1.5){n3g=pn(q*23.); n4g=pn(q*90.);} // the tiers with one mirror tap reuse the grain they have
  vec3 apron=V3(.49,.48,.44)*(.80+.28*mott)*(.86+.24*n3g)*(1.-.18*ss(.55,.80,n2))*(1.-.5*ss(.5,.0,nwS.a*4.+.3*(n2-.5)));
  vec3 slab=V3(.34,.33,.31)*(.62+.45*mott+.2*n3g)*(1.-.45*ss(.62,.8,n2));
  base=mix(base,mix(apron,slab,ins),rim*(1.-lip));
}
float wetOn=clamp(nwWetBase+wxWet,0.,1.);
float dry=ins;
float flatN=step(.99,nwN.y);
vec3 wb=vec3(0.);
if(dry<.99&&flatN>.5&&wetOn>.01){
  dry=max(dry,1.-ss(-.3,-.05,nwPos.y-texture2D(wxCover,(q-wxCoverXf.xy)*wxCoverXf.zw).r));
  if(dry<.99){
    float fixP=1.-ss(.35,2.05,length((q-V2(-39.5,26.3))*V2(.58,1.))+(mott-.5)*1.15+(n2-.5)*.55);
    float field=(nf.r-.5)*.44+.112+.014*(agg-.5)-.07*joint-.11*lip+.24*rim-.07*nf.a-.18*fixP-.15*wxWet*(1.-dry)+.55*(1.-nwWetBase);
    wb=wetBands(field,nwPix,.5*mott+.5*n2)*(1.-dry);
    base*=1.-.06*wb.z; base*=1.-.08*wb.y; BL(base*.78,wb.x);
    nwStreak=(wb.x*.95+wb.y*.70+wb.z*.40)*(1.-dry)*(1.-lid)*(1.-lip)*(1.-.65*wxWet)*nwWetBase;
    nwStBreak=clamp((.35+.85*ss(.24,.76,.45*n2+.35*agg+.20*mott))*(1.-.75*max(joint,crack))*(1.-.4*edge),0.,1.25);
    nwStPert=V2((n2-.5)*.10+(agg-.5)*.06,(mott-.5)*.12)*(1.-.75*wb.x);
  }
}
dC.rgb=base;
nwFilm=dry<.99&&flatN>.5&&wetOn>.01?wetMirror(wb)*clamp(wb.z*2.5+.42*nwWetBase+.45*wxWet,0.,1.)*(1.-lid)*(1.-lip)*(1.-dry)*(1.-rim):0.;
nwRough=mix(dry<.99&&flatN>.5&&wetOn>.01?wetRough(wb,mix(.76-.14*wear,.90,dry)):mix(.84-.14*wear,.90,dry),.5,lid);
nwRough=mix(nwRough,.06+.08*wxWet,wb.x*(1.-lid)*(1.-lip));
nwRough=mix(nwRough,mix(.88,1.,ins),rim);
float ringD=dot(vViewPosition,vViewPosition),ring=0.;
if(wetFx.y>.5&&wxRain>.01&&wb.x>.2&&ringD<196.){
  vec2 rc=q*1.9,ri=floor(rc); float rs=ph(ri+floor(nwTime*1.1+ph(ri)*7.)),ra=fract(nwTime*1.1+ph(ri)*7.);
  float rr=length(fract(rc)-.5-.3*(V2(rs,fract(rs*17.3))-.5));
  ring=sin((rr-ra*.42)*60.)*exp(-pow((rr-ra*.42)*9.,2.))*(1.-ra)*step(1.-.25-.6*wxRain,rs)*(1.-ss(100.,196.,ringD));}
nwHt=((.0008*agg+.0006*broom)*nwNear-.003*joint-.0022*crack+.002*edge*agg-.004*lip*(1.-bars)*(1.-cover)+.0015*lid*lidp)*(1.-wb.x)+.0009*ring*wb.x;
nwHt=mix(nwHt,(.004*n3g+.0015*n4g)*nwNear,rim);`,
  // Village road: worn bitumen, lighter wheel tracks, tar-sealed cracks, patches, continuous wet bands.
  road: `
vec2 q=nwPos.xz,uv=nwUV; float hw=nwP.x;
vec4 nf=texture2D(nwField,(q-nwSiteXf.xy)*nwSiteXf.zw);
float agg=pn(q*120.),agg2=pn(q*47.),mott=nf.g,n2=nf.b;
vec3 base=V3(.145,.148,.152)*(.76+.48*mott)+.045*agg*agg2*nwNear;
base+=.05*step(.86,pn(q*210.))*nwNear;
float sec=uv.y/43.+.008*n2,sj=abs(fract(sec+.5)-.5)*43.;
base*=.86+.30*ph(V2(floor(sec),2.)); base*=1.-.6*ss(.035,.01,sj);
vec2 rp=nwPatch(uv+V2(0.,5.*ph(V2(floor(uv.x/2.6+.37),1.))),V2(2.6,11.),.37,.2);
BL(V3(.065,.065,.070)*(.8+.5*agg2),rp.x*.8); BL(V3(.018),rp.y*.9);
float oil=ss(.70,.80,mott)*ss(1.3,.2,abs(abs(uv.x)-1.5)); base*=1.-.45*oil;
float ln=(1.-ss(.06,.07+nwPix,abs(uv.x)))*step(fract(uv.y/12.),.5)*step(4.,nwP.w)*ss(.30,.44,pn(q*6.)*.5+agg2*.35+mott*.3);
float slowBar=(1.-ss(.11,.13+nwPix,abs(mod(uv.y,28.)-14.)))*(1.-ss(hw-.85,hw-.65,abs(uv.x)))*step(1.3,abs(uv.x))*step(.5,fract(uv.y/1.8))*step(4.,nwP.w)*ss(.32,.46,pn(q*6.)*.5+agg2*.35);
BL(V3(.62,.61,.56)*(.8+.3*agg2),max(ln,slowBar*.85)*.92);
float yel=(1.-ss(.038,.048+nwPix,min(abs(abs(uv.x)-(hw-.36)),abs(abs(uv.x)-(hw-.52)))))*step(4.,nwP.w)*ss(.28,.45,pn(q*6.)*.5+agg2*.35+mott*.25);
BL(V3(.74,.54,.08)*(.82+.3*agg2),yel*.88);
float track=exp(-pow((abs(uv.x)-1.5)/.55,2.));
base*=1.+.24*track;
vec2 mc=V2(uv.x-.9,mod(uv.y,29.)-14.5); float mr=length(mc),lid=(1.-ss(.33,.34+nwPix,mr))*step(.4,ph(V2(floor(uv.y/29.),5.)));
float lidp=step(.5,fract(mr/.055))*step(.5,fract(atan(mc.y,mc.x)*2.55));
BL(mix(V3(.07,.062,.055),V3(.15,.13,.11),lidp),lid);
float seal=nwCrack(q*.42+50.,ss(.5,.66,mott));
BL(V3(.022,.022,.025),seal*.8);
float edge=ss(hw-1.2,hw-.1,abs(uv.x));
BL(V3(.16,.13,.09),edge*.35*ss(.4,.7,n2));
BL(V3(.05,.09,.03),seal*edge*ss(.4,.6,n2));
base*=1.-.4*ss(hw-.62,hw-.44,abs(uv.x))*(.5+n2);
vec2 gq=V2(abs(uv.x)-(hw-.62),mod(uv.y,23.)-11.5); float gr=step(abs(gq.x),.17)*step(abs(gq.y),.27)*step(4.,nwP.w),gb=step(.42,fract(gq.y/.06))*step(abs(gq.x),.14)*gr;
float grDip=(1.-ss(.25,1.8,length(gq)))*step(4.,nwP.w);
BL(mix(V3(.11,.095,.08)*(.7+.6*agg2),V3(.010),gb),gr);
float wetOn=clamp(nwWetBase+wxWet,0.,1.);
float dry=0.;
float flatN=step(.99,nwN.y);
vec3 wb=vec3(0.);
if(flatN>.5&&wetOn>.01){
  dry=1.-ss(-.3,-.05,nwPos.y-texture2D(wxCover,(q-wxCoverXf.xy)*wxCoverXf.zw).r);
  if(dry<.99){
    float field=(nf.r-.5)*.42+.125+.015*(agg2-.5)-.035*track-.16*edge-.13*grDip-.08*nf.a-.20*wxWet*(1.-dry)+.55*(1.-nwWetBase)+.5*(lid+gr);
    wb=wetBands(field,nwPix,.5*mott+.5*n2)*(1.-dry);
    base*=1.-.18*wb.z; base*=1.-.22*wb.y; BL(base*.56,wb.x);
    nwStreak=(wb.x*.85+wb.y*.85+wb.z*.65+.22*nwWetBase)*(1.-dry)*(1.-lid)*(1.-gr)*(1.-.65*wxWet)*nwWetBase;
    float brk=ss(.20,.80,.42*agg2+.35*n2+.23*mott)*(.28+.72*ss(.28,.75,pn(q*V2(.9,3.6))));
    nwStBreak=clamp((.08+1.65*brk)*(1.-.85*seal)*(1.-.55*ln)*mix(1.,.78+.22*agg2,rp.x)*(1.-.30*ss(.10,.24,field)),0.,1.70);
    nwStPert=V2((n2-.5)*.16+(agg2-.5)*.14,(mott-.5)*.18+(agg-.5)*.08)*(1.-.55*wb.x);
  }
}
dC.rgb=base;
nwFilm=dry<.99&&flatN>.5&&wetOn>.01?wetMirror(wb)*clamp(wb.z*2.5+.35*nwWetBase+.45*wxWet,0.,1.)*(1.-lid)*(1.-gr)*(1.-dry):0.;
float ringD=dot(vViewPosition,vViewPosition),ring=0.;
if(wetFx.y>.5&&wxRain>.01&&wb.x>.2&&ringD<196.){
  vec2 rc=q*1.9,ri=floor(rc); float rs=ph(ri+floor(nwTime*1.1+ph(ri)*7.)),ra=fract(nwTime*1.1+ph(ri)*7.);
  float rr=length(fract(rc)-.5-.3*(V2(rs,fract(rs*17.3))-.5));
  ring=sin((rr-ra*.42)*60.)*exp(-pow((rr-ra*.42)*9.,2.))*(1.-ra)*step(1.-.25-.6*wxRain,rs)*(1.-ss(100.,196.,ringD));}
nwHt=((.0022*agg+.0014*agg2)*(1.-.60*wb.x)+.002*seal+.002*rp.x+.001*ln-.014*gb)+.0009*ring*wb.x;
nwRough=dry<.99&&flatN>.5&&wetOn>.01?wetRough(wb,mix(.74-.12*track-.22*oil,.90,dry)):mix(.88-.10*track-.15*oil,.92,dry);
nwRough=mix(nwRough,clamp(nwRough+(agg2-.45)*.28+(n2-.5)*.16+.08*rp.x*(.5+.8*agg2),.14,.65),(1.-wb.x)*wetOn*(1.-dry));
nwRough=mix(nwRough,.065+.08*wxWet+.04*(n2-.5)*(1.-wxWet),wb.x);`,
  // Bark (nwP.x 0) and bamboo culm (1). UV: metres round the girth, metres along.
  bark: `
vec2 uv=nwUV; float fine=pn(V2(uv.x*60.,uv.y*9.)),ridge=ss(0.,.3,abs(pf(V2(uv.x*13.+.6*pf(uv*V2(3.,1.2)),uv.y*1.1)+nwP.w)-.5)*2.+.12*fine);
vec3 base=dC.rgb*(.34+.9*ridge)*(.8+.4*fine)*(.85+.3*pf(uv*V2(2.,.4)+7.));
float moss=ss(1.7,.1,nwAbove+(pf(uv*2.)-.5))*ss(.35,.65,pf(uv*V2(5.,1.5)+3.));
BL(V3(.05,.08,.03),moss*.7);
BL(V3(.40,.43,.38),ss(.70,.78,pf(uv*V2(7.,3.)+9.))*.5);
if(nwP.x>.5){ float node=1.-ss(0.,.014,abs(fract(uv.y/.32)-.5)*.32);
  base=mix(dC.rgb*(.75+.4*fine)*(.8+.4*pf(uv*V2(3.,.7))),V3(.46,.46,.34),node*.8); ridge=node; }
dC.rgb=base;
nwHt=(.012*ridge+.002*fine)*nwNear;
nwRough=nwP.x>.5?.55:.92;`,
  // Land beyond the play area: vertex colour broken up into field, scrub and canopy, wet mud at the tide line.
  far: `
vec2 q=nwPos.xz; float m1=pf(q*.031+3.),m2=pf(q*.19+7.),m3=pf(q*.9);
float fb=pn(q*V2(41.,47.))*pn(q*V2(57.,39.)+5.);
vec3 base=mix(dC.rgb,V3(dot(dC.rgb,V3(.33))),.2)*.17*(.62+.76*m1)*(.8+.4*m2)*mix(1.,.5+1.6*fb,nwNear);
float green=ss(0.,.12,vColor.g-vColor.r),wood=green*ss(.62,.5,vColor.g);
float cl=pf(q*.19+5.),cs=clamp((pf(q*.19+5.+normalize(nwSun.xz)*.2)-cl)*6.,-1.,1.);
base*=mix(1.,(.55+.7*ss(.3,.7,cl))*(1.+.55*cs),wood*ss(4.,40.,length(vViewPosition)));
base*=mix(1.,.8+.4*m3,green-wood);
if(nwV<.5){
BL(base*V3(1.25,1.12,.7),green*ss(.55,.75,pf(q*.06+11.))*.6);
}else{
base*=mix(1.,(.48+.82*ss(.24,.76,cl))*(1.+.52*cs),(green-wood)*ss(6.,45.,length(vViewPosition)));
BL(V3(.026,.058,.018),green*ss(.35,.72,pf(q*.08+9.))*.55);
}
float h=nwPos.y-nwP.x,mud=1.-ss(.15,.6,h+.3*(m2-.5));
if(nwV<.5){
vec2 fq=mat2(.8,.6,-.6,.8)*q/V2(38.,23.)+.07*V2(m2,m1),fc=floor(fq),fe=min(fract(fq),1.-fract(fq));
float fld=(green-wood)*(1.-mud)*ss(.90,.97,nwN.y)*ss(26.,60.,length(vViewPosition))*step(.3,ph(fc*.37+2.)),ft=ph(fc);
base*=mix(V3(1.),mix(V3(.72,1.05,.68),mix(V3(1.75,1.6,.8),V3(1.55,1.02,.74),step(.72,ft)),step(.4,ft)),fld*.9);
float bund=1.-ss(.015,.04,min(fe.x*1.6,fe.y)),hedge=(1.-ss(.03,.09,fe.y))*step(.55,ph(fc+V2(0.,floor(fq.y+.5))))*ss(.3,.6,pn(q*.9));
base*=(1.-.5*bund*fld)*(1.-.8*hedge*fld);
}
float rill=ss(.42,.5,pf(q*V2(.5,.11)+2.))*mud;
BL(V3(.135,.115,.085)*(.75+.5*m3),mud*.9);
BL(V3(.34,.31,.24),ss(.02,.10,h)*ss(.34,.16,h)*.7);
// The flats between the village road and the bay (Nam Wai only): low open ground is a marsh. Drifts of dry
// reed and sedge over the green, dark wet hollows, and standing water in the lowest of them, which takes the
// sky: seen from the road it was one olive sheet from the fence to the horizon.
float pool=0.,ruff=.07;
if(nwV>.5){
// open: grass and marsh, as against the wooded slopes (both are "green" here; the wood's vertex colour is darker)
float open=green*ss(.31,.36,vColor.g),mid=1.-ss(.10,.70,nwPix),fin=1.-ss(.02,.16,nwPix);
// tussocks and bare patches at the scale of a stride, for as far as a pixel can show them
base*=mix(1.,.50+1.0*pf(q*1.3+3.),mid*green)*mix(1.,.72+.56*pn(q*6.1),fin*green);
BL(V3(.135,.112,.050)*(.6+.8*m3),open*ss(.52,.70,pf(q*.21+V2(7.,1.))+.3*(m3-.5))*.6);
float msh=open*ss(3.6,2.0,h+1.1*(m1-.5))*ss(.93,.985,nwN.y)*(1.-mud);
if(msh>.01){
// the hollows run east to west, across the view from the road, so their water shows as long slivers of sky
vec2 mq=q*V2(.030,.074); float w1=pf(mq+V2(11.,3.)),w2=pf(mq*3.1+V2(5.,17.)),pv=w1*.62+w2*.38+.03*(m3-.5);
float reed=ss(.46,.54,pf(q*V2(.07,.12)+V2(2.,9.))+.30*(m2-.5))*msh;
BL(V3(.185,.140,.058)*(.55+.9*m2)*mix(1.,.55+1.5*fb,nwNear),reed*.9);
BL(V3(.016,.030,.011)*(.7+.6*m3),ss(.455,.535,pv)*(1.-reed*.6)*msh*.85);
float rim=ss(.515,.548,pv)*msh;
BL(V3(.050,.041,.029)*(.7+.6*m3),rim*.92);
pool=ss(.548,.560,pv)*msh*ss(2.1,1.5,h);
// open water takes the sky; mats of weed lie on parts of it and wind ruffles others, so it is not one sheet
float weed=ss(.52,.66,pf(q*V2(.9,1.6)+3.))*ss(.575,.552,pv);
BL(V3(.010,.016,.015),pool);
BL(V3(.040,.064,.020)*(.7+.6*m3),pool*weed*.85);
ruff=mix(.05+.22*ss(.42,.68,pf(q*V2(.06,.21)+V2(nwTime*.012,5.))),.7,weed);
}}
dC.rgb=base;
nwFilm=max(mud*.5,pool); nwRough=mix(mix(.95,mix(.62,.16,rill),mud),ruff,pool);`,
  hill: `
float ha=atan(nwPos.z,nwPos.x)*nwP.y; vec2 q=V2(ha,nwPos.y)*.011;
vec2 sd=V2(dot(normalize(nwSun.xz),V2(-sin(ha/nwP.y),cos(ha/nwP.y))),.7)*.055;
float h1=pf(q*V2(1.4,1.8)+3.),h2=pf(q*V2(4.2,3.6)+9.),gully=ss(.38,.70,pf(V2(q.x*2.1+q.y*.6,q.y*1.4)+7.));
float lit=(pf((q+sd)*V2(1.4,1.8)+3.)-h1)*5.5+(pf((q+sd*.4)*V2(4.2,3.6)+9.)-h2)*3.5;
vec2 cq=V2(ha,nwPos.y*1.25)*.065+4.; float trees=pf(cq)+.62*pf(cq*2.3),tl=(pf(cq+sd*8.)+.62*pf((cq+sd*8.)*2.3)-trees)*2.8;
vec3 base=dC.rgb*(.60+.52*h1+.28*h2)*(1.+clamp(lit,-.55,.95))*mix(V3(1.),V3(1.12,1.16,.82),clamp(lit,0.,1.));
base=mix(base,V3(.032,.068,.026),gully*.45*(1.-nwP.x*.7));
base*=mix(1.,(.30+1.02*trees)*(1.+clamp(tl*1.7,-.55,1.25)),1.-nwP.x*.72);
BL(V3(.038,.082,.024),ss(.48,.78,h2)*.40*(1.-nwP.x*.8));
dC.rgb=base; nwRough=1.; nwGlint=0.;`,
  // Dirt or rust (nwP.y) run down a wall. UV: 0..1 across, 0 at the source .. 1 at the tail.
  stain: `
float sn=pf(V2(nwSt.x*11.,nwSt.y*.9)+nwP.w),sv=nwUV.y;
float sa=(1.-sv)*(1.-sv)*ss(.5,.12,abs(nwUV.x-.5)+(sn-.5)*.45)*ss(0.,.06,sv);
dC=vec4(dC.rgb*(.7+.6*sn),sa*(.35+.5*sn)*nwP.x); nwRough=.92;`,
  // Window cage of round bar: uprights every nwP.x m, rails every nwP.y m. UV in metres.
  cage: `
float cb=max(nwBars(nwUV.x,nwP.x,.008),nwBars(nwUV.y+.05,nwP.y,.011));
float cr=pf(nwUV*V2(40.,6.)+nwSt.x);
dC=vec4(mix(dC.rgb,V3(.26,.12,.05),ss(.5,.75,cr)*.7),cb); nwRough=.55;`,
  // Canvas awning: stripes of nwP.x m (when nwP.y is set), sun-bleached, dirt gathering towards the lip.
  awning: `
float as=nwP.y>.5?step(.5,fract(nwUV.x/nwP.x)):0.,am=pf(nwPos.xz*1.7+nwP.w);
vec3 base=mix(dC.rgb,V3(.78,.76,.70),as*.85)*(.7+.5*am);
BL(V3(.42,.40,.34),.35*pf(nwPos.xz*.6));
base*=1.-.45*ss(.45,1.,nwUV.y)*pf(V2(nwUV.x*7.,2.));
dC.rgb=base; nwRough=.85; nwHt=.0006*pn(nwPos.xz*300.)*nwNear;`,
  // Hand-painted board: its picture faded, grimed and peeling at the edges.
  board: `
float bm=pf(nwSt*3.+2.);
vec3 base=mix(dC.rgb,V3(dot(dC.rgb,V3(.33))),.28)*(.72+.34*bm);
BL(V3(.33,.31,.27),ss(.66,.74,pf(nwSt*9.)+.2*pn(nwSt*40.))*.8);
base*=1.-.4*ss(.5,.9,pf(V2(nwSt.x*14.,nwSt.y*1.2)));
vec4 dmg=paintDamage(nwSt,.50,nwPix);base=paintWorn(base,dmg,pn(nwSt*60.));
dC.rgb=base; nwRough=paintRough(.65,dmg);`,
  // Boat hull (nwP.x: water level, nwP.y 1: planked wood): bottom paint, weed at the waterline, runs from the deck.
  hull: `
float hh=nwPos.y-nwP.x,run=pf(V2(nwSu*9.,nwPos.y*.8)+nwP.w);
vec3 base=dC.rgb*(.75+.4*pf(nwSt*1.3))*(1.-.4*ss(.45,.8,run)*ss(.9,.2,hh));
base*=1.-.5*nwP.y*(1.-ss(.006,.014,abs(fract(nwPos.y/.16)-.5)*.16));
BL(V3(.20,.045,.035),ss(.20,.15,hh));
BL(V3(.06,.08,.035),ss(.34,.08,hh+.12*run)*.85);
dC.rgb=base; nwRough=mix(.3,.85,max(nwP.y,ss(.4,.1,hh)));`,
  // Tidal bay and the stream: slopes are analytic so the glitter path holds at any distance.
  water: `
vec2 q=nwPos.xz; float t=nwTime,dv=length(vViewPosition),far=ss(30.,260.,dv);
vec2 w1=V2(.92,.39),w2=V2(-.35,.94),w3=V2(.62,-.78);
float b0=pn(q*.07+t*.03);
vec3 a=V3(dot(q,w1)*1.9+t*1.5+b0*6.,dot(q,w2)*3.7-t*2.1+b0*4.,dot(q,w3)*8.3+t*3.3);
vec3 amp=V3(.020,.009,.004)*nwP.y*mix(1.,.45,far);
vec2 slope=w1*1.9*amp.x*cos(a.x)+w2*3.7*amp.y*cos(a.y)+w3*8.3*amp.z*cos(a.z);
slope+=(V2(pn(q*3.1+t*.5),pn(q*3.1-t*.4+7.))-.5)*.07*nwP.y*(1.-far);
nwWaterSlope=slope;
float shallow=ss(0.,1.,nwP.z);
dC.rgb=mix(V3(.012,.030,.030),V3(.055,.062,.040),shallow)*(.8+.4*b0);
nwFilm=1.; nwRough=.06+.20*far+.3*far*ss(.42,.6,pf(nwPos.xz*V2(.006,.02)+3.));
if(nwP.w>.5){float dz=nwP.x-q.y,st=pn(q*V2(16.,1.4)+V2(0.,t*1.1)),
fm=max(exp(-max(dz,0.)/.6)*step(0.,dz+.25)*ss(.25,.6,pn(q*V2(11.,4.)+V2(0.,t*2.))),step(1.5,nwP.w)*(.5+.5*st));
fm=max(fm,ss(.78,.92,st)*.3);
dC.rgb=mix(dC.rgb*(.7+.6*st),V3(.62,.64,.60),fm*.8);nwRough=mix(nwRough,.7,fm);nwWaterSlope*=1.-fm;nwWaterSlope.x+=(st-.5)*.1;
if(nwV>.5){float pool=step(nwP.x,q.y),fo=0.;
vec2 fq=V2(q.x*7.,q.y*2.2+t*(2.4-1.5*pool)),rip=V2(pn(fq),pn(fq+V2(5.,1.7)))-.5;
for(int i=-1;i<=1;i++){float k=floor((q.y-NZ0)/2.7+.5)+float(i);vec2 d=q-V2(NMID+.5*sin(k*1.7),NZ0+2.7*k+.8*sin(k*2.4));
float r=length(d*V2(1.,.8)),wk=.17-.24*d.y;
fo=max(fo,max(ss(.36,.27,r)*ss(.15,.21,r),step(d.y,0.)*exp(d.y*.9)*ss(.07,.0,abs(abs(d.x)-wk)-.02)*ss(.0,-.25,d.y)));}
fo*=.25+.75*ss(.3,.62,pn(q*V2(15.,6.)+V2(0.,t*2.3)));
float bankD=max(0.,NSHALF-abs(q.x-NMID));
float bankFoam=(1.-ss(.0,${NSH.nullahBankFoamW.toFixed(2)}+.06*sin(q.y*2.4+t*2.1),bankD))*(.48+.52*ss(.24,.72,pn(q*V2(13.,3.8)+V2(0.,t*1.9))))*${NSH.nullahBankFoamK.toFixed(2)};
fo=max(max(fo*step(q.y,NZ1-1.)*step(NZ0+1.,q.y),bankFoam),fm);
vec3 bedc=mix(V3(.120,.110,.072),V3(.034,.048,.032),.35+.65*pool)*(.7+.6*pf(q*V2(2.3,.7)+4.))*(.75+.5*st);
dC.rgb=mix(bedc,V3(.64,.66,.61),fo*.85);nwRough=mix(.07,.7,fo);
nwWaterSlope=(slope*.4+rip*(.30-.17*pool)+(V2(pn(fq*3.1),pn(fq*3.1+9.))-.5)*.10)*(1.-fo);slope=nwWaterSlope;nwMirK=.05;}}
{vec3 gv=normalize(cameraPosition-nwPos),gh=normalize(gv+nwSun);
float gl=pow(max(dot(gh,normalize(V3(-slope.x*2.,1.,-slope.y*2.))),0.),220.);
vec2 gc=floor(q*mix(9.,1.2,far)); float tw=ph(gc+floor(t*5.+ph(gc)*7.));
nwGlint=gl*step(.82,tw)*18.+pow(max(gh.y,0.),900.)*step(.93,tw)*30.;}`,
};
