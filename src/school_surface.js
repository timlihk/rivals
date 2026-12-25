// Surface bodies of Hillside School, added to the shared set of src/namwai_surface.js (same contract: world
// metres in, diffuseColor / nwRough / nwHt / nwFilm out). scpave: terrace paving in slabs of nwP.xy metres,
// drying after rain (damp fields, standing water in the low places; nwP.z scales the wet). scwall: cast
// concrete with formwork panels, tie holes, weep holes and what has run out of them. scroom: indoor paint.
// scpool: the learner pool. scline: worn court paint. On the high and ultra tiers sccourt also draws the court's
// whole marking set itself (src/school_court.js, under SC_COURT_MARKS).
import { bodies } from './namwai_surface.js';
import { WET } from './namwai_mats.js';
import { FIT_HEAD, FIT_KINDS } from './school_fit.js';
import { LIFE_GLSL } from './school_life.js';
import { SC_POOL_GLSL, SC_POOL_DECK_GLSL } from './school_pool.js';
import { SC_COURT_FILL_EXPR } from './school_court.js';
import { SC_ATRIUM_WALL_GLSL, SC_ATRIUM_FLOOR_GLSL } from './school_atrium.js';
import { SC_ROOM, SC_ROOM_GRAIN, SC_VINYL, SC_TIMBER, SC_TIMBER_GRAIN, SC_BOARDS, SC_BOARDS_GRAIN, SC_CAST, SC_PAVE, SC_COURT_REAL, SC_MULCH_REAL } from './school_real_glsl.js';

// Paving. Units are laid in lots: tone drifts over a few metres (lot), some patches fired redder (lot2) and one
// unit in five is a greyer replacement, so a terrace is not one even grid of identical pavers.
bodies.scpave = `
vec4 sf=texture2D(nwField,(nwPos.xz-nwSiteXf.xy)*nwSiteXf.zw);
vec2 q=nwPos.xz,tg=q/nwP.xy; tg.x+=.5*mod(floor(tg.y),2.)*step(.01,abs(nwP.x-nwP.y));
vec2 tid2=floor(tg),tf=min(fract(tg),1.-fract(tg))*nwP.xy; float vis=1.-smoothstep(.25,.9,nwPix/min(nwP.x,nwP.y));
float jt=(1.-smoothstep(.004,.007+nwPix,min(tf.x,tf.y)))*vis;
float agg=pn(q*75.),fine=pn(q*210.),openSky=1.-sf.a*.94,onGnd=1.-smoothstep(.35,.85,abs(nwAbove));
float cAO=mix(1.,.64+.36*smoothstep(0.,.24,nwS.a),onGnd);
float cSkirt=(1.-smoothstep(.03,.48,nwS.a))*(.55+.45*sf.b)*onGnd;
float lowf=sf.r+.14*(sf.b-.5)+.24*wxWet;
float pud=smoothstep(.67,.77,lowf)*nwP.z*openSky*step(.99,nwN.y);
float soak=smoothstep(.53,.67,lowf)*nwP.z*openSky*step(.99,nwN.y);
float damp=smoothstep(.32,.56,lowf+.30*wxWet)*nwP.z*mix(.28,1.,openSky)*step(.99,nwN.y);
vec3 base;
if(nwP.x>20.){
  float trk=exp(-pow((abs(q.y+31.25)-1.25)/.55,2.));
  base=diffuseColor.rgb*(.82+.24*sf.g+.14*sf.b)*(.86+.28*agg)*(1.-.22*trk);
  base*=mix(1.,.68,cSkirt*.55)*cAO;
  base*=1.-.36*damp-.18*soak; base=mix(base,base*.62,pud);
  nwHt=(.0011*agg+.0004*fine)*nwNear*(1.-pud*.85);
  nwRough=mix(.78-.12*trk,.36,damp); nwRough=mix(nwRough,.14,soak); nwRough=mix(nwRough,.045,pud);
  nwFilm=max(pud,soak*.42)*step(.99,nwN.y);
}else{
  float tone=ph(tid2+nwP.w*13.),outM=step(.65,nwP.z);
  float lot=pf(q*.31+nwP.w*7.),lot2=pf(q*1.9+3.);
  base=diffuseColor.rgb*(.66+.30*tone*vis+.30*sf.g)*(.86+.28*agg)*(.80+.40*lot);
  base=mix(base,base*vec3(1.10,.93,.82),.55*smoothstep(.38,.72,lot2));
  base=mix(base,vec3(dot(base,vec3(.3,.5,.2)))*vec3(.96,.98,1.04),.55*step(.80,tone)*vis);
  float moss=jt*smoothstep(.38,.72,sf.b)*outM;
  base*=1.-.5*jt*(1.-moss); base=mix(base,vec3(.06,.08,.035),moss*.68);
  base=mix(base,vec3(.24,.25,.19),.24*smoothstep(.64,.76,sf.b)*smoothstep(.3,.6,pn(q*19.))*outM);
  base=mix(base,vec3(.07,.085,.045),cSkirt*.40*outM);
  base*=cAO*(1.-.18*cSkirt*outM);
  float dWet=clamp(damp+.20*cSkirt*nwP.z*openSky,0.,1.);
  base*=1.-.36*dWet-.16*soak; base=mix(base,base*.58,pud*(1.-jt*.45));
  nwHt=(.0007*agg+.0003*fine)*nwNear-.0025*jt;
  nwRough=mix(.88-.10*tone*vis,.36,dWet); nwRough=mix(nwRough,.14,soak); nwRough=mix(nwRough,.045,pud*(1.-jt*.4));
  nwFilm=max(pud,soak*.42)*step(.99,nwN.y)*(1.-jt*.6);
}
diffuseColor.rgb=base;` + SC_PAVE;

// scconc: the shared cast concrete without its crack lines (closed loops of a noise contour, which read as
// drawn scribbles on a wall this size), with bug holes of a few millimetres in clusters instead of even pitting,
// and with ONE formwork system in place of the shared one (which a merge had laid under the School's own, so
// walls showed two grids): nwP.x 1 = walls cast against 1.8 x 0.9 m panels, six cone ties to a panel, a pour
// line every third panel course with a tone step and honeycombing under it, rust weeping from some ties, weep
// pipes with their runs, a scupper stain every 5.4 m under the coping, hands' polish at 0.9-1.4 m and shoe
// scuffs along the foot; nwP.x 0 = small cast pieces (kerbs, steps, copings) with no panel marks. nwP.y 1 =
// planter walls (runs under the coping, algae). Indoors (the lift core) it takes the lamps, outdoors the pools.
const NOCRACK = /float crack=nwCrack\([^;]*;/, FORM = /vec2 fg=[\s\S]*?base\*=1\.-\.8\*tie;/;
const GRAIN = /\*nwNear\)(?=;\s*BL\(V3\(dot\(base)/; // the end of the plaster body's grain term
const SC_FORM = `
float wallM=1.-up,fl=0.,tie=0.,skyC=1.;
if(nwP.x>.5){
if(!scIn(nwPos)){skyC=1.-texture2D(nwField,(nwPos.xz-nwSiteXf.xy)*nwSiteXf.zw).a*.78;}
vec2 fg=nwSt/vec2(1.8,.9),ff=abs(fract(fg)-.5)*vec2(1.8,.9); fl=(1.-smoothstep(.002,.004+nwPix,min(ff.x,ff.y)))*wallM;
float pt=ph(floor(fg+.5)+nwP.w*31.),lq=(nwSt.y+.9)/2.7,ld=abs(fract(lq)-.5)*2.7+.012*(pf(vec2(nwSt.x*.9,floor(lq+.5)))-.5);
float lift=(1.-smoothstep(.004,.012+nwPix,ld))*wallM,under=smoothstep(.22,.0,ld)*step(fract(lq),.5)*wallM;
base*=(.91+.18*pt)*(.97+.06*ph(vec2(floor(lq+.5),nwP.w)))*(1.-.2*fl)*(1.-.3*lift);
base*=1.-.16*under*smoothstep(.62,.85,pn(nwSt*vec2(230.,270.))+.35*pf(nwSt*vec2(1.3,.5)+nwP.w))*nwNear;
vec2 tq=vec2(nwSt.x/.6,nwSt.y/.45),td=(fract(tq)-.5)*vec2(.6,.45); float tr=length(td),th=ph(floor(tq)+7.);
tie=(1.-smoothstep(.010,.013+nwPix,tr))*wallM*nwNear;
float dish=(1.-smoothstep(.016,.024+nwPix,tr))*wallM*nwNear,weep=smoothstep(.022,.0,abs(td.x)+.012*(grain-.5))*step(td.y,0.)*exp(td.y*7.)*step(.72,th)*wallM;
base=mix(base,vec3(.30,.14,.05),weep*.5*(.3+.7*skyC)); base*=(1.-.12*dish)*(1.-.8*tie);
vec2 wp=vec2((fract(nwSt.x/3.6+.25)-.5)*3.6,nwAbove-.45); float hole=(1.-smoothstep(.030,.036+nwPix,length(wp)))*wallM;
float wrun=smoothstep(.09,.0,abs(wp.x)+.05*(pf(nwSt*vec2(11.,1.3))-.5))*step(wp.y,0.)*exp(wp.y*2.2)*wallM;
base=mix(base,mix(vec3(.05,.07,.03),vec3(.24,.15,.08),step(.5,ph(vec2(floor(nwSt.x/3.6+.25),nwP.w)))),wrun*.68*(.25+.75*skyC)); base*=1.-.92*hole;
float sx=(fract(nwSt.x/5.4+nwP.w)-.5)*5.4,scup=smoothstep(.16,.0,abs(sx)+.1*(pf(nwSt*vec2(7.,.6)+3.)-.5))*exp(-max(nwBelow-.1,0.)/1.3)*step(nwBelow,8.)*wallM;
base=mix(base,vec3(.07,.085,.05),scup*.55*(.25+.75*skyC)); base=mix(base,base*1.35+.04,smoothstep(.19,.14,abs(sx))*smoothstep(.10,.14,abs(sx))*exp(-max(nwBelow,0.)/.9)*step(nwBelow,8.)*wallM*.32*skyC);
float hand=smoothstep(.75,1.,nwAbove)*smoothstep(1.55,1.25,nwAbove)*wallM*smoothstep(.35,.7,pf(nwSt*vec2(.6,2.)+nwP.w*3.));
float scuff=smoothstep(.34,.04,nwAbove)*wallM*smoothstep(.70,.78,pf(nwSt*vec2(5.,34.)+nwP.w))*smoothstep(.4,.6,pf(nwSt*vec2(.8,1.)+9.));
base*=(1.-.13*hand)*(1.-.45*scuff); mott-=.9*hand;
}
if(nwP.y>.5){float pw=wallM*smoothstep(.05,.6,nwAbove);
base*=1.-.42*pw*smoothstep(.5,.75,pf(nwSt*vec2(8.,.5)+nwP.w*5.));
base=mix(base,vec3(.06,.09,.035),pw*smoothstep(.5,.72,pf(nwSt*vec2(3.,7.)+2.))*.45);}`;
bodies.scconc = bodies.conc.replace(NOCRACK, 'float crack=0.;').replace(FORM, SC_FORM)
  .replace(/float pores=(ss|smoothstep)\(\.70,\.86,grain\)\*nwNear;/, 'float pores=smoothstep(.80,.9,pn(nwSt*270.+3.))*smoothstep(.42,.62,pf(nwSt*2.6+nwP.w))*nwNear;');
if (!bodies.scconc.includes('wallM')) throw new Error('school_surface: the shared concrete body changed, scconc patch did not apply');

bodies.scroom = SC_ROOM_GRAIN + bodies.plaster.replace(NOCRACK, 'float crack=0.;').replace(GRAIN, '*nwNear*scGrainK)').replace('nwWeather(nwSt,nwAbove,nwBelow,nwN)', 'vec3(0.,0.,exp(-max(nwAbove-.10,0.)/.06)*.10)')
  + 'diffuseColor.rgb*=mix(vec3(.70,.77,.73),vec3(1.),smoothstep(1.19,1.2,nwAbove))*(1.-.5*(1.-smoothstep(.0,.012,abs(nwAbove-1.21))));'
  + 'diffuseColor.rgb=mix(vec3(.44,.47,.48),diffuseColor.rgb,smoothstep(.092,.105,nwAbove));' // 10 cm vinyl cove skirting + 1.2 m dado
  // what years of use leave on a school wall: hands and bags along the dado, shoe and chair marks low down, a
  // few water marks let down from the ceiling, patches rolled over later in a paint that never quite matched,
  // a movement joint every 6.4 m
  + SC_ATRIUM_WALL_GLSL
  + `{float wl=1.-step(.7,abs(nwN.y)),hb=smoothstep(.62,.95,nwAbove)*smoothstep(1.75,1.25,nwAbove)*smoothstep(.5,.78,pf(nwSt*vec2(.55,1.4)+nwP.w*3.));
float sc2=smoothstep(.6,.12,nwAbove)*smoothstep(.70,.80,pf(nwSt*vec2(3.,26.)+nwP.w*7.))*smoothstep(.35,.6,pf(nwSt*vec2(.7,1.)+9.));
float wm=smoothstep(.80,.93,pf(vec2(nwSt.x*.45,nwP.w*5.)))*exp(-max(nwBelow,0.)/(.5+.9*pf(vec2(nwSt.x*3.1,2.))))*(.55+.45*pf(nwSt*vec2(9.,1.2)));
vec2 rg=nwSt/vec2(1.7,1.1)+nwP.w*3.,ri=floor(rg),rf=abs(fract(rg)-.5);float rp=step(.9,ph(ri))*smoothstep(.46,.43,max(rf.x,rf.y)+.03*pf(nwSt*5.))*step(1.25,nwAbove);
float mj=(1.-smoothstep(.003,.006+nwPix,abs(fract(nwSt.x/6.4+.31)-.5)*6.4))*(1.-smoothstep(.02,.08,nwPix));
diffuseColor.rgb*=1.-wl*(.11*hb+.24*sc2*nwNear+.30*mj);
diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.80,.72,.56),wl*wm*.42);
diffuseColor.rgb*=1.+wl*rp*.045;nwRough+=wl*(.08*rp-.10*hb);}`
  + SC_ROOM; // the scanned paint (src/school_real_glsl.js), under the lamp light POOL adds
if (!bodies.scroom.includes('scGrainK)')) throw new Error('school_surface: the shared plaster body changed, its grain is not handed to the scan');
// Indoors the lamp light each finish carries (school_look.js LAMP) falls off from the ceiling panels; outdoors
// the paving and the cast walls take the pools of the lamps that stand over them (src/school_light.js).
const POOL = '{vec3 scL=scIndoor(nwPos,nwN);if(scL.x>=0.)totalEmissiveRadiance=(diffuseColor.rgb*scL+scGloss(nwPos,nwN,nwRough)+scWinGloss(nwPos,nwN,nwRough))*scShade(nwUV)+scAir(nwPos);}', OUT = 'totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.80,.56)*scLampOut(nwPos,nwN);';
const CONC_EXT = `{
if(nwN.y>.999&&nwP.x<.5){
  float inFl=step(17.,nwPos.z)*step(nwPos.z,23.45)+step(-3.,nwPos.z)*step(nwPos.z,3.45)+step(-27.,nwPos.z)*step(nwPos.z,-20.55)+step(-20.5,nwPos.z)*step(nwPos.z,-14.15)*step(9.3,abs(nwPos.x))*step(abs(nwPos.x),12.5)*step(7.9,nwPos.y);
  float trf=fract((nwPos.z-3.4)*3.75),nos=smoothstep(.86,.91,trf)*smoothstep(.99,.95,trf)*(1.-smoothstep(.015,.045,nwPix))*inFl;
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.14,.14,.15),nos*.70);
  nwRough=mix(nwRough,.48,inFl*smoothstep(.2,.6,pf(nwPos.xz*.7))*.35);
  // a flight in use: a painted warning band behind the insert, worn through where feet land; dirt packed into
  // the angle under the next riser; the middle of each tread walked pale and smooth
  float stK=inFl*step(abs(nwP.w-.2),.01)*step(nwP.y,.5),stN=stK*(1.-smoothstep(.25,.7,nwPix)),ye=min(nwPix*3.75,.09);
  float yel=smoothstep(.66-ye,.68+ye,trf)*smoothstep(.86+ye,.845-ye,trf),chip=mix(smoothstep(.30,.62,pf(nwPos.xz*vec2(2.6,34.)+7.)),.45,smoothstep(.01,.05,nwPix));
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.70,.52,.07)*(.78+.3*pn(nwPos.xz*90.)),yel*stN*(1.-.8*chip));
  float back=smoothstep(.20,.0,trf)*stK,track=smoothstep(.25,.75,pf(vec2(nwPos.x*.42,floor((nwPos.z-3.4)*3.75)*.37)+3.))*stK*(1.-back);
  diffuseColor.rgb*=1.-.36*back*(.6+.4*pf(nwPos.xz*vec2(5.,60.)));
  diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.14+.015,track*.55);nwRough-=.16*track;
}
if(nwN.z>.9&&nwP.x<.5&&abs(nwP.w-.2)<.01&&nwP.y<.5){   // risers: toe scuffs, dirt along the foot
  float rf=fract(nwPos.y*6.+.001),sf=smoothstep(.58,.8,pf(vec2(nwPos.x*2.4,nwPos.y*19.)+5.))*smoothstep(.9,.3,rf);
  diffuseColor.rgb*=(1.-.26*sf)*(1.-.22*(1.-smoothstep(0.,.3,rf)));
  // the warning paint turns down over the nosing: from below a flight this, not the tread, is what shows
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.66,.49,.07)*(.8+.25*pn(nwPos.xy*70.)),smoothstep(.72,.76,rf)*(1.-.55*smoothstep(.35,.7,pf(vec2(nwPos.x*2.1,nwPos.y*31.)+2.))*(1.-smoothstep(.01,.04,nwPix))));
}
if(scIn(nwPos)){${POOL}}else{
  if(nwP.x<.5)skyC=1.-texture2D(nwField,(nwPos.xz-nwSiteXf.xy)*nwSiteXf.zw).a*.82;
  float cW=wxWet*skyC*(.65+.35*up)*step(.01,nwP.z);
  diffuseColor.rgb*=1.-.22*cW; nwRough=mix(nwRough,.34,cW);
  ${OUT}
}}`;
bodies.scroom += POOL;
bodies.scpavein = bodies.scpave + SC_POOL_DECK_GLSL + SC_ATRIUM_FLOOR_GLSL + POOL;
bodies.scpave += OUT;
bodies.scconc += SC_CAST + CONC_EXT;
// scsoffit: the underside of a canopy in panels of 1.2 x 0.6 m with open joints; its lamps stand on a world
// grid of 4 m (school_dress.js soffitLamps) and each throws a pool of light (nwP.x: how strong). Kept out of
// the baked light volume, whose probes are too coarse under a slab (brown blotches).
bodies.scsoffit = `
if(nwN.y>.5){float wm=pf(nwPos.xz*.28+nwP.w),pd=smoothstep(.45,.75,pf(nwPos.xz*.42+3.));
diffuseColor.rgb=vec3(.34,.35,.34)*(.86+.26*wm)*(1.-.18*pd); nwRough=mix(.78,.42,pd*wxWet); nwHt=.0005*pn(nwPos.xz*45.)*nwNear;}else{
vec2 sq=nwPos.xz/vec2(1.2,.6),sf=min(fract(sq),1.-fract(sq))*vec2(1.2,.6);
float sj=(1.-smoothstep(.004,.008+nwPix,min(sf.x,sf.y)))*nwUnder*(1.-smoothstep(.03,.12,nwPix));
vec2 lg=(fract(nwPos.xz/4.)-.5)*4.; float ld=length(lg);
diffuseColor.rgb*=(.86+.14*ph(floor(sq)+nwP.w))*(1.-.5*sj)*(.9+.12*pf(nwPos.xz*.7))*mix(1.,.55,nwUnder);
totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.9,.74)*nwUnder*(1.1*exp(-ld*1.5)+.16*exp(-ld*.4))*nwP.x*scCanopyK(nwPos.xz);
nwHt=-.002*sj; nwRough=.7;}`;
// scfloor: a sprung timber floor in boards 0.09 m wide and 1.8 m long under worn varnish.
bodies.scfloor = SC_BOARDS_GRAIN + `
vec2 bq=nwPos.xz/vec2(1.8,.09); bq.x+=.37*floor(bq.y); vec2 bi=floor(bq),bf=min(fract(bq),1.-fract(bq))*vec2(1.8,.09);
float bj=(1.-smoothstep(.0008,.002+nwPix,min(bf.x,bf.y)))*(1.-smoothstep(.02,.08,nwPix));
float grainW=pn(vec2(nwPos.x*6.,nwPos.z*160.)+bi*7.),wear=smoothstep(.45,.75,pf(nwPos.xz*.22+nwP.w));
diffuseColor.rgb*=(.80+.3*ph(bi+nwP.w))*mix(.98,.9+.16*grainW,scBoardK)*(1.-.5*bj)*(1.-.12*wear);` + SC_BOARDS + `
nwHt=-.0006*bj; nwRough=.2+.32*wear+.1*grainW;`;
bodies.scfloor += POOL;

// scprop: the finish of furniture and fittings, by nwP.x: 0 painted metal or laminate (mottle, scuffs, hand
// grime, dirt held at the foot), 1 timber (grain along the piece, a worn lacquer), 2 sheet vinyl floor (fleck,
// welded seams every 2 m, heel marks), 3 slatted acoustic panel. Lit by the lamps when it stands indoors.
bodies.scprop = FIT_HEAD + SC_TIMBER_GRAIN + `
float m1=pf(nwSt*1.7+nwP.w*9.),up=step(.7,nwN.y);
vec3 base=diffuseColor.rgb*(.84+.3*m1);
if(pt<.5){float g1=pn(nwSt*70.),sc=smoothstep(.72,.8,pf(nwSt*vec2(3.,26.)+nwP.w))*smoothstep(.5,.7,pf(nwSt*.8+5.));
base=mix(base,base*1.5+.05,sc*.35*nwNear);base*=1.-.4*exp(-max(nwAbove,0.)/.14)*pf(nwSt*vec2(7.,1.)+2.);
base*=1.-.22*smoothstep(.55,.8,pf(nwSt*vec2(9.,.7)+nwP.w*3.))*(1.-up);nwRough=roughness+.25*sc+.1*m1;nwHt=.0004*g1*nwNear;}
else if(pt<1.5){vec2 gq=abs(dFdx(nwSt.x))+abs(dFdy(nwSt.x))>abs(dFdx(nwSt.y))+abs(dFdy(nwSt.y))?nwSt:nwSt.yx;gq=up>.5?nwPos.xz:nwSt;
float ring=pf(vec2(gq.x*1.3,gq.y*22.)+nwP.w*7.),fib=pn(vec2(gq.x*9.,gq.y*310.));
base=diffuseColor.rgb*mix(.9,(.62+.55*ring)*(.9+.2*fib),scWoodK);` + SC_TIMBER + `float wr=smoothstep(.5,.75,pf(gq*.9+3.));base=mix(base,base*1.25+.03,wr*.4);
nwRough=.38+.4*wr+.12*fib;nwHt=.0006*fib*nwNear;}
else if(pt<2.5){float fl=pn(nwPos.xz*190.),f2=pn(nwPos.xz*61.+9.);vec2 tg=nwPos.xz/.25,sm=min(fract(tg),1.-fract(tg))*.25;
float tone=ph(floor(tg)+nwP.w*13.),ax=abs(nwPos.x),cz=abs(nwPos.z+18.);
float lane=ax>22.&&ax<46.&&cz<2.1&&nwPos.y>7.9?smoothstep(1.7,.5,cz)*(.65+.35*pf(nwPos.xz*vec2(.5,2.))):smoothstep(.42,.72,pf(nwPos.xz*.33+2.));
base=diffuseColor.rgb*(.88+.16*m1)*(.95+.09*tone)*mix(.92,.9+.2*step(.74,fl)-.18*step(.8,f2),scFleckK);` + SC_VINYL + `
float seam=(1.-smoothstep(.0012,.003+nwPix,min(sm.x,sm.y)))*(1.-smoothstep(.01,.05,nwPix))*scSeamK;base*=1.-.3*seam;
float heel=smoothstep(.80,.84,pf(nwPos.xz*vec2(2.1,7.)+nwP.w*5.))*smoothstep(.4,.7,pf(nwPos.xz*.6))*(.4+.6*lane);base*=1.-.3*heel;
float drag=smoothstep(.86,.9,pf(nwPos.xz*vec2(.6,23.)+nwP.w*2.))*smoothstep(.5,.75,pf(nwPos.xz*.4+7.));base*=1.-.16*drag;
base=mix(base,base*1.07+.012,lane*.6);
nwRough=mix(nwRough,.06,.75)+.16*lane+.25*heel+.12*drag;nwHt=0.;}
else if(pt<3.5){float sl=abs(fract(nwSt.x/.06)-.5);base=diffuseColor.rgb*(.8+.3*ph(vec2(floor(nwSt.x/.06),nwP.w)))*(1.-.75*smoothstep(.34,.42,sl)*(1.-smoothstep(.01,.05,nwPix)))*(.9+.2*pn(vec2(nwSt.x*40.,nwSt.y*3.)));nwRough=.6;nwHt=-.004*smoothstep(.34,.42,sl)*nwNear;}` + FIT_KINDS + `
else if(pt>15.5&&pt<16.5){vec3 gv=normalize(cameraPosition-nwPos);float f0=1.-clamp(abs(dot(gv,nwN)),0.,1.),fr=f0*f0;fr*=fr;
float rp=pn(vec2(nwPos.x+nwPos.z,nwPos.y)*6.),inK=scIn(nwPos)?.05:1.;vec3 skyR=mix(vec3(.18,.28,.40),vec3(.22,.25,.28),scWx.y);
base=mix(base*(.86+.28*rp),skyR,(.22+.38*fr)*inK);totalEmissiveRadiance+=skyR*(.08+.48*fr)*(1.-scWx.y*.30)*inK;nwRough=.06+.04*m1;nwHt=0.;}
else if(pt>16.5&&pt<17.5){float sy=nwSt.y/.075,sl=fract(sy),gr=smoothstep(.16,.0,sl)+smoothstep(.84,1.,sl)*.45;
float br=pn(vec2(nwSt.x*20.,nwSt.y*180.));base=diffuseColor.rgb*(.88+.12*ph(vec2(floor(sy),nwP.w)))*(.9+.18*br)*(1.-.62*gr);
base*=1.-.22*exp(-max(nwAbove,0.)/.16)*pf(nwSt*vec2(5.,1.)+3.);nwRough=.36+.16*gr+.1*m1;nwHt=(.003*(1.-gr)-.003*gr)*nwNear;}
else if(pt>17.5&&pt<18.5){float spl=exp(-max(nwAbove-.28,0.)/.26)*smoothstep(.35,.72,pf(nwSt*vec2(2.4,6.)+nwP.w));
base=mix(diffuseColor.rgb*(.93+.10*m1),vec3(.20,.19,.17),spl*.26);nwRough=roughness+.22*spl+.04*m1;nwHt=.00012*pn(nwSt*90.)*nwNear;}
diffuseColor.rgb=base;
{vec3 scL=scIndoor(nwPos,nwN);if(scL.x>=0.){if(pt>1.5&&pt<2.5)totalEmissiveRadiance+=(diffuseColor.rgb*scL+scGloss(nwPos,nwN,nwRough)+scWinGloss(nwPos,nwN,nwRough))*scShade(nwUV);else totalEmissiveRadiance+=diffuseColor.rgb*scL;totalEmissiveRadiance+=scAir(nwPos);}}`;

// scpool: the learner pool (src/school_pool.js).
bodies.scpool = bodies.water + SC_POOL_GLSL;

// schill: the land round the school. Tree crowns as lit domes with shaded sides and dark gaps (worked out per
// 4 m cell, averaged where a crown is smaller than a pixel; scFx.y switches the cells off), bedded rock where
// the ground is steep; within about 50 m the crowns give way to what is under the real trees standing there
// (leaf litter, bare earth, rough grass: the painted crowns alone left the ground beside the terraces near-black),
// sprayed-concrete cut slopes with their drain grid where the mesh marks them (red over
// green), hazed ridges where it marks blue over green.
bodies.schill = `
vec2 q=nwPos.xz; float m1=pf(q*.031+3.),m2=pf(q*.19+7.),far=smoothstep(.25,1.1,nwPix/4.2);
float steep=1.-smoothstep(.40,.58,nwN.y+.12*(m2-.5)),cut=smoothstep(.02,.12,vColor.r-vColor.g),hz=smoothstep(0.,.03,vColor.b-vColor.g);
vec4 cc=scFx.y>.5?scCell((q+2.4*(vec2(pf(q*.23),pf(q*.23+9.))-.5))/mix(3.,5.4,pf(q*.05+2.))):vec4(0.,0.,.3,.5); float dome=sqrt(max(1.-cc.z*1.7,0.));
float lit=max(dot(normalize(vec3(-cc.x*1.4,.35+dome,-cc.y*1.4)),nwSun),0.);
float crown=mix((.32+1.05*lit)*(.4+.6*smoothstep(0.,.45,dome))*(.7+.6*cc.w),.82,far)*(.75+.5*pf(q*.11+5.));
vec3 leaf=mix(vec3(.022,.054,.019),vec3(.048,.082,.026),cc.w)*(.72+.54*m1);
leaf=mix(leaf,leaf*vec3(1.22,1.14,.74),step(.9,cc.w)*(1.-far))*crown*mix(1.,.55+.9*pn(q*7.),nwNear);
{float und=(1.-smoothstep(.018,.06,nwPix))*(1.-hz);
vec3 litter=mix(vec3(.085,.062,.038),vec3(.15,.115,.07),pf(q*.9+4.))*(.7+.6*pn(q*11.));
vec3 sward=mix(vec3(.040,.068,.020),vec3(.085,.115,.036),m2)*(.6+.8*pn(q*vec2(37.,41.))*pn(q*vec2(53.,31.)+3.));
leaf=mix(leaf,mix(litter,sward,smoothstep(.42,.62,pf(q*.27+1.)+.25*(m2-.5))),und);}
vec2 bq=vec2(q.x*.3+q.y*.2,nwPos.y*1.9+m2*2.);
vec3 rock=vec3(.24,.21,.17)*(.5+.7*pf(bq))*(.8+.4*pn(bq*vec2(3.,11.)))*(1.-.45*smoothstep(.42,.5,abs(fract(bq.y*.6)-.5)));
rock=mix(rock,leaf,smoothstep(.45,.7,pf(q*.4+9.))*.75);
vec2 gf=abs(fract(vec2(q.x+q.y*.3,nwPos.y)/vec2(3.,2.))-.5);
vec3 shot=vec3(.33,.32,.28)*(.75+.35*m2)*(1.-.3*(1.-smoothstep(0.,.03,min(gf.x,gf.y)))*(1.-smoothstep(.01,.2,nwPix)))*(1.-.4*smoothstep(.5,.8,pf(vec2(q.x*2.,nwPos.y*.3))));
vec3 base=mix(mix(leaf,rock,steep),shot,cut);
diffuseColor.rgb=mix(base,vColor.rgb*.6,hz); nwFilm=0.; nwHt=0.; nwRough=.9;`;

// scsea: the sea with the low sun's path on it: a streak of broken glitter under the sun, widening with distance.
bodies.scsea = bodies.water + `{vec3 gv=normalize(cameraPosition-nwPos),rf=reflect(-gv,normalize(vec3(-slope.x*3.,1.,-slope.y*3.)));
float pth=pow(max(dot(normalize(rf*vec3(1.,.3,1.)),normalize(nwSun*vec3(1.,.3,1.))),0.),70.);
vec2 sc2=floor(q*mix(2.5,.05,far));float tw2=ph(sc2+floor(nwTime*3.+ph(sc2)*5.));
nwGlint+=pth*(2.+10.*step(.55,tw2));diffuseColor.rgb+=vec3(.30,.24,.15)*pth*.25;nwRough=mix(nwRough,.3,pth);}`;

// schedge: a clipped hedge face: overlapping small leaves, each with its own tone, dark gaps between them.
bodies.schedge = `
vec2 hq=(abs(nwN.y)>.7?nwPos.xz:nwSt)/.019; vec4 c1=scCell(hq*vec2(1.,1.8)),c2=scCell(mat2(.8,.6,-.6,.8)*hq*vec2(1.7,.9)+7.);
float tw=c1.z<c2.z?c1.w:c2.w,dz=min(c1.z,c2.z),lf=smoothstep(.4,.05,dz),gap=smoothstep(.2,.5,c1.z)*smoothstep(.2,.5,c2.z);
vec3 base=mix(vec3(.030,.062,.018),vec3(.052,.098,.027),tw)*(.55+.6*lf)*(1.-.8*gap);
base=mix(base,vec3(.09,.15,.04),step(.93,tw)*.5*step(.7,nwN.y));
base=mix(vec3(.05,.09,.025)*(.7+.6*pf(nwSt*3.)),base,nwNear);
base=mix(base,vec3(.56,.50,.40)*(.8+.35*tw),nwP.x*smoothstep(.42,.62,pf(nwSt*1.6+3.))*step(.62,c2.w)*lf*.85); // a hedge in pale blossom: single flowers among the leaves, thicker in drifts
diffuseColor.rgb=base*(.78+.44*pf(nwSt*.9+nwP.w))*(.85+.3*pn(hq*.21)); nwRough=.72+.2*tw; nwHt=(.008*lf-.014*gap)*nwNear;`;

// scmulch: planter beds: bark chips over dark soil, bare damp patches.
bodies.scmulch = `
vec4 c=scCell(mat2(.8,.6,-.6,.8)*nwPos.xz/vec2(.05,.016)),c2=scCell(nwPos.xz/vec2(.014,.04)+3.);c.w=c.z<c2.z?c.w:c2.w;c.z=min(c.z,c2.z); float chip=smoothstep(.34,.1,c.z);
vec3 base=mix(vec3(.030,.022,.016),mix(vec3(.13,.075,.042),vec3(.22,.145,.085),c.w),chip)*(.65+.6*c2.w);
base=mix(base,vec3(.028,.022,.016),smoothstep(.5,.7,pf(nwPos.xz*1.3))*.65);
diffuseColor.rgb=mix(vec3(.07,.05,.032),base,nwNear*.8+.2); nwRough=.92; nwHt=.01*chip*nwNear;` + SC_MULCH_REAL;

// scbark: the shared bark with deeper furrows, so a trunk in the low sun shows its relief.
bodies.scbark = bodies.bark.replace('nwHt=(.005*ridge', 'nwHt=(.022*ridge') + 'diffuseColor.rgb*=.64+.48*smoothstep(.25,.72,ridge);';

// sccourt: acrylic sports surface: sand in the coat, roller lanes, paint worn through to the asphalt where
// feet turn, shoe scuffs, water in the low places. sccline: line paint worn the same way.
bodies.sccourt = `
vec4 sf=texture2D(nwField,(nwPos.xz-nwSiteXf.xy)*nwSiteXf.zw);
vec2 q=nwPos.xz; float sand=pn(q*420.),m=sf.g,roll=pf(vec2(q.x*.5,q.y*14.)+3.);
float wear=smoothstep(.54,.82,sf.b+.25*pf(q*2.4))*(.5+.5*pf(q*5.5));
float scuff=smoothstep(.83,.87,pf(q*vec2(1.3,6.)+11.))*smoothstep(.45,.7,pf(q*.5+2.));
float cAO=.68+.32*smoothstep(0.,.22,nwS.a),openSky=1.-sf.a*.96;
vec3 base=diffuseColor.rgb*(.82+.22*m)*(.93+.12*roll)*(.9+.2*sand*nwNear);
base=mix(base,vec3(.075,.075,.08)*(.8+.4*sand),wear*.24); base=mix(base,base*.5,scuff*.6)*cAO;
#ifdef SC_COURT_MARKS
{vec3 mk=scCourtMarks(q,nwPix); float edge=-scCourtIn(q);
float gone=smoothstep(.42,.78,pf(q*1.7+5.)+.3*pn(q*3.))*.8+scuff*.5;   // paint worn off where feet turn
float grime=smoothstep(1.1,0.,edge)*(.35+.65*pf(q*2.3+9.));           // dust and leaves gathered along the edges
float fade=smoothstep(.5,.85,pf(q*.21+7.)+.3*mk.z);                    // sun-bleached, chalky patches, most in the key
base=mix(base,base*vec3(.60,.57,.52),grime*.55);
base=mix(base,base*1.22+vec3(.02,.025,.03),fade*.4);
base*=1.-.08*mk.z*pf(q*3.1);
base=mix(base,vec3(.82,.82,.76)*(.9+.12*pf(q*3.)+.06*sand),mk.x*(1.-clamp(gone,0.,.92)));
base=mix(base,vec3(.70,.55,.17)*(.85+.2*sand),mk.y*.6*(1.-clamp(gone*1.6,0.,1.))*(.4+.6*pf(q*.9+2.)));   // the older court: half gone
// the keys and the centre circle filled in terracotta under the lines, worn with the rest
{float kin=scCourtFill(q,nwPix)*step(0.,edge);
base=mix(base,vec3(base.b*.78,base.g*.36,base.r*.9+.01),kin*(1.-clamp(gone*.6,0.,.6))*(1.-mk.x)*.9);}
nwRough-=.1*mk.x;}
#else
{float kin=${SC_COURT_FILL_EXPR}*step(nwP.w,.4);   // the keys and the centre circle (the blue court only), without the lines
base=mix(base,vec3(base.b*.78,base.g*.36,base.r*.9+.01),kin*.9*(1.-wear*.5));}
#endif
float lowf=sf.r+.14*(sf.b-.5)+.24*wxWet;
float pud=smoothstep(.67,.77,lowf)*nwP.z*openSky*step(.99,nwN.y);
float soak=smoothstep(.53,.67,lowf)*nwP.z*openSky*step(.99,nwN.y);
float damp=smoothstep(.32,.56,lowf+.30*wxWet)*nwP.z*mix(.12,1.,openSky)*step(.99,nwN.y);
base*=1.-.28*damp-.14*soak; base=mix(base,base*.55,pud);
diffuseColor.rgb=base; nwFilm=max(pud,soak*.4); nwHt=.0004*sand*nwNear; nwRough=mix(.76-.22*damp+.14*wear,.14,soak); nwRough=mix(nwRough,.05,pud);` + SC_COURT_REAL + OUT;
bodies.sccline = `
vec2 q=nwPos.xz; float wr=smoothstep(.45,.8,pf(q*1.7+nwP.w)+.35*pn(q*31.))*.7+smoothstep(.8,.86,pf(q*vec2(1.3,6.)+11.))*.5;
diffuseColor.rgb=mix(diffuseColor.rgb*(.8+.2*pn(q*200.)),vec3(.07,.15,.22),clamp(wr,0.,.85)); nwRough=.6;`;

bodies.scline = LIFE_GLSL + `
float wr=smoothstep(.45,.82,pf(nwPos.xz*1.7+nwP.w)+.32*pn(nwPos.xz*37.));
diffuseColor.rgb=mix(diffuseColor.rgb*(.78+.22*pn(nwPos.xz*60.)),vec3(.13,.13,.14),wr*.38); nwRough=mix(.52,.78,wr);}`;

bodies.scgrate = `if(fract(nwPos.x/.035)<.5)discard; diffuseColor.rgb*=.7+.5*pn(nwPos.xz*40.); nwRough=.5;`;
// scnet: chain-link mesh in 50 mm diamonds; nwBars turns into the mesh's mean cover where the wires are finer than a pixel, so it does not shimmer.
bodies.scnet = `vec2 dq=vec2(nwSt.x+nwSt.y,nwSt.x-nwSt.y)*.7071; diffuseColor.a=min(1.,max(nwBars(dq.x,.05,.0017),nwBars(dq.y,.05,.0017))+.04); diffuseColor.rgb*=.7+.6*pn(nwSt*30.); nwRough=.45;`;

WET.add('scpave').add('scpool').add('sccourt').add('scsea');

// Packed variants of the surface bodies for the merged school material batches (src/school_look.js
// packSchoolProps): the base roughness rides on a per-vertex attribute (vRough) instead of the material uniform.
for (const k of ['scprop', 'scconc', 'scpave', 'scpavein', 'scroom', 'scsoffit', 'schedge', 'scfloor', 'sccourt', 'scline', 'sccline']) {
  if (bodies[k]) { bodies[k + 'm'] = bodies[k].replace(/\broughness\b/g, 'vRough'); if (WET.has(k)) WET.add(k + 'm'); }
}
