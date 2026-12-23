// The quay apron: cast-in-place concrete bays on the pier's piles, a few decades old. All coordinates are
// world metres. Each bay has its own tone and a slight tilt, so rain stands in the low corners and stops
// dead at the sawn joints; round every pool the concrete is dark and damp, and the pool itself is a mirror.
// Paint and steel let into the surface come from src/pier_surface.js (marks) and src/pier_deckwork.js.
import { wetMapUV } from './pier_wetmap.js';
import { PR_DECK, PR_DECK_DECL, PR_DECK_POST } from './pier_real_glsl.js';
export const APRON = Object.freeze({ bayX: 4.0, bayZ: 4.4, shiftX: 2.0, joint: .011, level: .47 });
const f = (n) => n.toFixed(3);

export const apron = `
vec2 w=vWPosAO.xz, aw=max(fwidth(w),vec2(.0004)); float aa=max(aw.x,aw.y), near=1.-smoothstep(.006,.035,aa);
vec2 bay=vec2(${f(APRON.bayX)},${f(APRON.bayZ)}), sc=(w+vec2(${f(APRON.shiftX)},0.))/bay;
sc.x+=.5*mod(floor(sc.y),2.);
vec2 sid=floor(sc), sf=fract(sc);
vec2 ed=min(sf,1.-sf)*bay;
float lot=ph(sid+3.), age=ph(sid+11.);
vec2 wetMap=texture2D(pierWetMap,${wetMapUV}).rg; // the static water field and tonal cloud, built once (src/pier_wetmap.js)
float mott=pf(w*.42+sid*1.7), cloud=wetMap.g, grit=mix(pn(w*74.),.5,smoothstep(.008,.05,aa)), sand=mix(pn(w*23.),.5,smoothstep(.03,.16,aa));
// pale laitance worn off the wheel paths, darker where the mix was wetter; a bay in nine was re-cast and is still pale
vec3 stone=mix(vec3(.105,.103,.098),vec3(.215,.208,.192),.28+.44*lot+.28*mott);
stone=mix(stone,vec3(.27,.262,.24),step(.89,age)*.55);
stone*=(.66+.68*cloud)*(.86+.22*sand+.16*(grit-.5));
float pit=smoothstep(.74,.9,grit)*near;
stone*=1.-.42*pit;
${PR_DECK_DECL}${PR_DECK}// broom finish across each bay, a different hand on every pour
float broom=mix(pn(vec2(dot(w,lot>.5?vec2(57.,3.):vec2(4.,61.)),lot*9.)),.5,smoothstep(.006,.03,aa));
stone*=.93+.14*broom;
// sawn joints packed with bitumen and dirt, spalled along the arris; a dirty hand-width either side
float jd=min(ed.x,ed.y);
float jointLine=max(lineAA(ed.x,${f(APRON.joint)},aw.x),lineAA(ed.y,${f(APRON.joint)},aw.y));
float spall=smoothstep(.62,.9,pn(w*5.3))*(1.-smoothstep(.0,.045,jd))*near;
float grime=(1.-smoothstep(.0,.16+.14*mott,jd))*(.35+.65*mott);
stone*=1.-.30*grime;
stone=mix(stone,vec3(.020,.019,.018),max(jointLine*.8,spall*.8));
// cracks run through the older bays from one joint to another, with a darker wet edge
float cy=(sf.y-(.28+.44*ph(sid+5.)))*bay.y+.42*(pn(vec2(w.x*.8,sid.y*7.))-.5)+.07*(pn(vec2(w.x*6.,sid.y))-.5);
float cx=(sf.x-(.30+.40*ph(sid+9.)))*bay.x+.38*(pn(vec2(w.y*.9,sid.x*5.))-.5)+.06*(pn(vec2(w.y*7.,sid.x))-.5);
float crack=max(lineAA(abs(cy),.0035,aw.y)*step(.70,age)*step(age,.89),lineAA(abs(cx),.003,aw.x)*step(age,.12));
float seep=max((1.-smoothstep(0.,.07,abs(cy)))*step(.70,age)*step(age,.89),(1.-smoothstep(0.,.06,abs(cx)))*step(age,.12));
stone*=1.-.22*seep;
stone=mix(stone,vec3(.016),crack*.9);
// One water field for the whole apron (src/wet_ground.js reads it as a gradient): the slow settlement of the
// deck, wheel ruts along the two traffic lanes and the quay walks, finer hollows, and a lip at every joint.
float field=wetMap.r+.045*pn(w*1.9+9.)+.012*(sand-.5)+.02*jointLine-${f(APRON.level)}+.124-.024*wxWet;
// dry under the two huts at each end: the rain only reaches a hand in at the door
vec2 fq=w.x<0. ? w : -w;
float roofed=min(sdRect(fq,vec2(-24.5,-16.5),vec2(1.7,1.4)),sdRect(fq,vec2(-22.,17.),vec2(1.3,1.5)))+.12*(mott-.5);
float dry=1.-smoothstep(-.30,.12,roofed);
field+=.5*dry;
vec3 band=wetBands(field,aa,.5*mott+.5*sand);
float pool=band.x, damp=band.z*(1.-dry);
// bitumen made good where services were dug up: a darker, coarser rectangle with a tar seal round it
float wob=.10*(pn(w*1.9)-.5);
float dug=min(min(sdRect(fq,vec2(-10.2,-12.4),vec2(1.7,.55)),sdRect(fq,vec2(-21.6,10.6),vec2(.6,2.1))),sdRect(fq,vec2(-3.3,5.4),vec2(1.3,.9)))+wob;
float tar=1.-smoothstep(-aa,aa,dug), seal=lineAA(abs(dug),.03,aa);
stone=mix(stone,vec3(.050,.050,.052)*(.7+.6*grit+.3*sand),tar);
stone=mix(stone,vec3(.014),seal*.85);
// oil and hydraulic fluid dropped where machines stand, rust-brown wash where steel has lain
float drop=smoothstep(.64,.75,pn(w*.75+vec2(13.,41.))*.65+cloud*.35)*(.4+.6*mott);
stone*=1.-.42*drop;
float wash=smoothstep(.52,.78,pn(w*vec2(.22,.36)+vec2(31.,3.))*.65+cloud*.35);
stone=mix(stone,stone*vec3(1.20,.92,.72),wash*.46);
float slot=max(jointLine,seal), fibre=.35+.5*mott;
float abrasion=pn(w.yx*vec2(2.8,61.))+.45*pn(w.yx*16.);
diffuseColor.rgb=stone*(1.-.34*damp);
// darker interior concrete under the huts and eaves-drip dirt round their base
diffuseColor.rgb*=1.-.36*dry;
diffuseColor.rgb*=1.-.34*smoothstep(.55,0.,abs(roofed))*(1.-dry)*(.55+.45*mott);
diffuseColor.rgb=pierPaintMarks(diffuseColor.rgb,w,abrasion,fibre,slot);
float margin=lineAA(abs(abs(w.y)-19.45),.05,aw.y);
float crossLine=lineAA(abs(abs(w.x)-7.8),.05,aw.x)*step(abs(w.y),14.7);
float mark=max(margin,crossLine)*smoothstep(.36,.74,abrasion)*(1.-slot)*.86;
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.44,.30,.06)*(.62+fibre*.55)*(1.-.32*damp),mark);
// bay numbers by the three cargo stands (ink sheet, src/pier_ink.js), a striped crossing from each stair foot to the quay walk
float num=0.;
for(int i=0;i<3;i++){
  vec2 c=i==0?vec2(-13.,-4.55):i==1?vec2(-19.,8.45):vec2(-6.3,15.2);
  vec2 unit=vec2((fq.x-c.x)/1.45+.5,(c.y-fq.y)/1.02+.5);
  if(all(greaterThan(unit,vec2(0.)))&&all(lessThan(unit,vec2(1.)))) num=texture2D(pierInk,vec2((772.+float(i)*84.+unit.x*76.)/1024.,1.-mix(508.,452.,unit.y)/512.)).r;
}
float zebra=step(abs(w.x),1.25)*step(14.75,abs(w.y))*step(abs(w.y),19.1)*smoothstep(.5-aw.y,.5+aw.y,abs(fract(abs(w.y)*.9)-.5)*2.);
float white=max(num,zebra)*smoothstep(.30,.70,abrasion)*(1.-slot)*(1.-.8*crack);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.46,.45,.41)*(.62+fibre*.5)*(1.-.32*damp),white*.82);
// wet stone, then the damp halo, the soaked band and the water itself; paint and bitumen shed water sooner
float paintOn=max(mark,white);
pierRough=wetRough(band*(1.-dry),mix(.72-.10*broom,.9,dry))-.07*paintOn*(1.-pool);
pierRough=mix(pierRough,.30,max(drop*.6,tar*.25)*(1.-pool));
pierHeight=(.0011*grit*near+.0006*broom-.002*pit)*(1.-.75*band.y)-.0016*max(jointLine,crack)*near;
float wetK=1.;
pierDeckWork(w,fibre,slot,abrasion,mott,cloud,diffuseColor.rgb,pierRough,pierHeight,wetK);
pool*=wetK;
pierRough=mix(pierRough,.88,max(jointLine,crack)*(1.-pool));
pierWet=wetMirror(vec3(pool,band.y*wetK,damp))*(1.-dry)*mix(.62,.80,pool);
// soaked concrete darkens naturally without crushing to pitch black; standing water over silt tints cool
diffuseColor.rgb*=1.-.22*band.y*(1.-dry);
diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.68,.70,.73),pool);
pierRough=mix(pierRough,.075+.075*wxWet+.02*(grit-.5),pool); // rain breaks the surface up: a broader, dimmer glint
${PR_DECK_POST}// rain rings near the eye only (wetFx.y: desktop tiers), a breath of wind on every pool
float ringD=dot(vViewPosition,vViewPosition), ring=0.;
if(wetFx.y>.5&&ringD<196.){
  vec2 rc=w*1.9, ri=floor(rc); float rs=ph(ri+floor(pierTime*1.1+ph(ri)*7.)), ra=fract(pierTime*1.1+ph(ri)*7.);
  float rr=length(fract(rc)-.5-.3*(vec2(rs,fract(rs*17.3))-.5));
  ring=sin((rr-ra*.42)*52.)*exp(-pow((rr-ra*.42)*9.,2.))*(1.-ra)*step(1.-.25-.6*wxRain,rs)*(1.-smoothstep(100.,196.,ringD));
}
pierHeight=mix(pierHeight,.00024*pn(w*vec2(9.,6.)+pierTime*vec2(.5,.3))+.00045*ring,pool);
`;
