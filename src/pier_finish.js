import { SURFACE } from './config_surface.js';
const PSH = SURFACE.shoreline;
import { PR_PAINT, PR_CORR, PR_CORR_RUST, PR_WALL, PR_WALL_DECL, PR_WALL_POST } from './pier_real_glsl.js';
// Paint and concrete on the wharf weather with gravity: rust weeps from seams and the top rail, grime
// splashes up from the deck, quay walls carry a tide band. All world-space, so no two faces repeat.
// pierDetail (0 on the low tiers) drops the terms that only read within a few metres.
export const enamel = `
vec3 pos=vWPosAO; vec2 st=vec2(pos.x+pos.z,pos.y);
vec3 faceN=inverseTransformDirection(normalize(vNormal),viewMatrix);
float upright=1.-abs(faceN.y);
float wash=pf(st*vec2(1.2,.68)+8.);
float streak=pf(st*vec2(16.,1.4)+vec2(3.,0.));
float fleck=mix(pn(st*87.),.5,smoothstep(.006,.032,length(fwidth(st))));
float rim=1.-smoothstep(.03,.25,min(abs(pos.y-.14),abs(pos.y-2.46)));
float damage=.47*streak+.40*wash+.13*fleck;
float rust=smoothstep(.67,.80,damage+rim*(PIER_CORR==1?.15:.055));
// Chalk, lifted blisters and vertical run-off collect below the upper seam.
float salt=smoothstep(.46,.77,wash+.23*streak)*(.15+.14*rim);
float dent=0.;
// Tall plate work is welded in strakes: a seam every 2.4 m up and 3.1 m along, each weeping below it.
float strake=fract(pos.y/2.4), tall=smoothstep(4.0,4.8,pos.y)*upright*(1.-float(PIER_CORR));
float seam=tall*max(lineAA(abs(strake-.5),.0035,fwidth(pos.y)/2.4),lineAA(abs(fract(st.x/3.1)-.5),.0028,fwidth(st.x)/3.1));
float column=pn(vec2(st.x*7.3,floor(pos.y/2.4+.5)*5.1));
float weep=tall*smoothstep(.52,.86,column)*(1.-fract(strake+.5))*(1.-fract(strake+.5));
// Cargo boxes: runs start under the top rail and thin out down the flutes.
float fall=PIER_CORR==1 ? smoothstep(.5,2.46,pierUV.y) : 0.;
float lane=pn(vec2(st.x*41.,pos.y*.33+2.)), reach=pn(vec2(st.x*5.3,7.));
float run=smoothstep(2.40-1.9*reach,2.46,pierUV.y)*smoothstep(.50,.80,lane);
if(PIER_CORR==1) dent=smoothstep(.70,.93,pn(st*vec2(.83,1.17)+5.));
// chips in clusters, their rust halos and runs, scratches: the shared model (src/paint_damage.js)
vec4 dmg=paintDamage(vec2(PIER_CORR==1?pierUV.x:st.x,pos.y),(PIER_CORR==1?.95:.6)*upright,length(fwidth(st)));
// Fluted sheet: the inner flats sit 34 mm back, see less sky and hold the dirt; squares of newer paint
// where damage was made good; the upper third chalked by the sun.
float fluted=PIER_CORR==1 ? step(15.5,pierUV.x) : 0.;
if(PIER_CORR==1){
  float turn=fract(pierUV.x/.25), out2=smoothstep(0.,.2856,turn)-smoothstep(.5,.784,turn);
  float fineF=1.-smoothstep(.22,.70,fwidth(pierUV.x)/.25);
  diffuseColor.rgb*=mix(1.,mix(.88,1.-.22*(1.-out2),fineF),fluted);
  float fadeP=smoothstep(.58,.84,wash)*fluted;
  diffuseColor.rgb=mix(diffuseColor.rgb,mix(diffuseColor.rgb,vec3(.30,.30,.28),.28),fadeP*.42);
  diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.12+.018,fluted*smoothstep(1.2,2.5,pierUV.y)*(.32+.48*wash));
}
// Knocks from spreaders and fork tines: paint gone to primer and rust in the hollow, a brown run below it;
// and the vertical welds between the pressed sheets of a side, each with its own line of bloom.
float knock=0., bleedK=0., weld=0.;
if(PIER_CORR==1){
  vec2 kc=vec2(st.x/1.37,pos.y/.83), ki=floor(kc), kf=fract(kc);
  vec2 ko=vec2(.25+.5*ph(ki+31.),.3+.4*ph(ki+47.)), kd=(kf-ko)*vec2(1.37,.83);
  float kr=.035+.06*ph(ki+5.), hit=step(.70,ph(ki+19.))*fluted;
  float kl=length(kd*vec2(1.,1.5))+.035*(pn(st*31.)-.5)+.02*(pn(st*9.)-.5);
  knock=hit*(1.-smoothstep(kr*.45,kr,kl));
  bleedK=hit*(1.-smoothstep(kr*.3,kr*.9,abs(kd.x)+.02*(pn(vec2(st.x*31.,3.))-.5)))*step(kd.y,0.)*exp(kd.y*(2.2+3.*ph(ki+7.)));
  pierHeight-=.011*hit*exp(-kl*kl/(kr*kr*.9))*pierDetail;
  float wx=abs(fract(pierUV.x/1.25+.37)-.5)*1.25;
  weld=fluted*lineAA(wx,.005,fwidth(pierUV.x))*(1.-smoothstep(.02,.07,fwidth(pierUV.x)));
  rust=max(rust,weld*smoothstep(.62,.85,pn(vec2(pierUV.x*.8,pos.y*9.))));
}
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.24,.24,.214),salt);
diffuseColor.rgb*=1.-.30*weld;
diffuseColor.rgb*=mix(vec3(1.),vec3(.50,.33,.22),bleedK*.8);
diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.070,.030,.014),vec3(.17,.16,.145),smoothstep(.62,.85,fleck)),knock*.88);
diffuseColor.rgb*=mix(.67,1.13,wash)*(1.-.16*streak);
diffuseColor.rgb*=mix(vec3(1.),vec3(.50,.36,.27),max(run*.9,weep*.7));
diffuseColor.rgb*=1.-.45*seam;
diffuseColor.rgb=mix(diffuseColor.rgb, mix(vec3(.049,.022,.012),vec3(.24,.084,.031),fleck),rust*.82);
diffuseColor.rgb=paintWorn(diffuseColor.rgb,dmg,fleck);
// Splash-back from the apron: dust and dried spray on the lowest 35 cm of anything standing on it.
float splash=upright*exp(-max(pos.y-.08,0.)*3.4)*step(-.2,pos.y)*(.45+.55*pn(st*vec2(5.,2.)));
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.108,.098,.084),splash*.62);
// Eaves-drip darkening under low roof overhangs (huts and low cabins).
float eave=upright*smoothstep(2.05,2.38,pos.y)*(1.-step(2.45,pos.y))*(1.-float(PIER_CORR));
diffuseColor.rgb*=1.-.22*eave*(.45+.55*wash);
// Waterline dark wet tidal & marine-algae band on ship hull plating, barges and steel ladders below deck.
float hullH=pos.y-(${PSH.pierWaterY.toFixed(2)})+.14*(wash-.5);
float hullTide=upright*(1.-smoothstep(${(PSH.pierHullTideH * 0.42).toFixed(2)},${PSH.pierHullTideH.toFixed(2)},hullH))*step(-.5,hullH);
float hullAlg=upright*(1.-smoothstep(.04,${(PSH.pierHullTideH * 0.48).toFixed(2)},hullH))*step(-.4,hullH)*(.55+.45*streak);
diffuseColor.rgb*=1.-${PSH.tideDark.toFixed(2)}*hullTide;
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.032,.048,.028)*(.7+.5*wash),hullAlg*.78);
// Dust settles on anything lying flat.
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.20,.19,.165),smoothstep(.7,1.,faceN.y)*(.16+.30*wash));
pierHeight+=-.0006*dmg.x+.00032*(fleck+streak)-.017*dent*pierDetail-.0006*seam+.0012*weld;
pierRough=mix(.29+.24*wash+.25*splash,.82,max(rust,max(run,weep)*.7));
pierRough=paintRough(pierRough,dmg);
pierRough=mix(pierRough,.72,max(knock,bleedK*.6));
pierRough=mix(pierRough,${PSH.tideRough.toFixed(2)},hullTide*.86);
${PR_CORR}${PR_CORR_RUST}${PR_PAINT}`;

export const concrete = `
vec2 st=vec2(vWPosAO.x+vWPosAO.z,vWPosAO.y+vWPosAO.z*.27);
vec3 faceN=inverseTransformDirection(normalize(vNormal),viewMatrix);
float upright=1.-abs(faceN.y), h=vWPosAO.y;
float mott=pf(st*1.44),aggregate=pn(st*93.),pour=pf(st*.17+3.);
diffuseColor.rgb*=(.59+.64*mott+.25*aggregate)*(.80+.40*pour);
diffuseColor.rgb*=1.-.37*exp(-abs(h+.4)*1.85);
${PR_WALL_DECL}${PR_WALL}float pores=smoothstep(.69,.85,aggregate)*(1.-smoothstep(.02,.065,length(fwidth(st))));
diffuseColor.rgb*=1.-.34*pores;
// Rain carries dirt down every upright face; the streaks start at the arris and die out below it.
float lane=pn(vec2(st.x*6.3,h*.22+1.)), fine=pn(vec2(st.x*23.,h*.9));
float drip=upright*smoothstep(.48,.88,lane)*(.55+.45*fine);
diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.46,.43,.38),drip*.84);
// Cast barriers on the deck: weathered dark concrete, worn safety band, chipped arrises, a damp foot.
float kerb=step(abs(abs(vWPosAO.x)-23.),.34)*step(abs(vWPosAO.z),4.6)*step(0.,h);
diffuseColor.rgb*=mix(1.,.80,kerb);
float band=kerb*lineAA(abs(h-.60),.085,fwidth(h))*smoothstep(.48,.74,pn(st*vec2(3.1,17.))+.3*aggregate);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.26,.19,.05),band*.54);
// The kerb under the quay rails: black and yellow, mostly worn back to the cast face.
float lip=step(.002,h)*step(h,.16)*max(step(31.8,abs(vWPosAO.x)),step(21.8,abs(vWPosAO.z)));
float chevron=step(.5,fract((vWPosAO.x+vWPosAO.z+h)*1.3));
diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.24,.17,.04),vec3(.022),chevron),lip*smoothstep(.48,.74,pn(st*vec2(7.,5.))+.3*aggregate)*.72);
float foot=upright*exp(-max(h,0.)*6.5)*step(-.05,h);
diffuseColor.rgb*=1.-.52*foot*(.5+.5*mott);
float chip=kerb*smoothstep(.76,.80,h)*smoothstep(.55,.8,pn(st*vec2(9.,3.)));
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.50,.49,.45),chip*.6);
// Quay faces and dolphins: weed below the high-water mark, a pale band of salt and shell above it.
float mark=h+.13*pn(st*vec2(2.3,.4));
float tide=upright*(1.-smoothstep(-1.12,-.62,mark));
float shell=upright*lineAA(abs(mark+.50),.10,.08)*(.4+.6*fine);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.034,.045,.030)*(.7+.6*mott),tide*.88);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.41,.37),shell*.34);
pierHeight=.00085*aggregate+.002*mott-.0015*pores;
pierRough=mix(.59+.19*mott+.07*aggregate,.24,tide);
${PR_WALL_POST}`;
