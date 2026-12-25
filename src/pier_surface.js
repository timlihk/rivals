import { wearField } from './surface_weathering.js';
import { deckWork } from './pier_deckwork.js';
import { SURFACE } from './config_surface.js';
const PSH = SURFACE.shoreline;
import { PR_WOOD } from './pier_real_glsl.js';
// All coordinates are metres. The timber shader (rails, piles, huts, cases) separates cut boards, annual rings,
// checks and end fasteners. Filter fine signals by screen footprint at grazing angles.
export const field = `
${wearField}
float lineAA(float d,float r,float aa){return 1.-smoothstep(r,r+max(.0005,aa),d);}
vec3 microNormal(vec3 pos,vec3 n,vec2 dh){
 vec3 a=dFdx(pos),b=dFdy(pos),r1=cross(b,n),r2=cross(n,a);
 float det=dot(a,r1);
 return normalize(n-sign(det)*(dh.x*r1+dh.y*r2)/max(abs(det),1.e-9));}
`;

// Worn safety paint on the apron (src/pier_apron.js): hatching at the foot of both gantry stairs and a keep-clear
// box under the runway lights. Paint survives in the grain and is gone from the board edges.
export const deckPaint = `
float abrasion0(vec2 p){return pn(p*vec2(2.8,61.))+.45*pn(p*16.);}
vec3 pierPaintMarks(vec3 base,vec2 w,float worn,float fibre,float slot){
  vec2 q=vec2(abs(w.x),abs(abs(w.y)-13.35));
  float box=step(q.x,1.25)*step(q.y,.95);
  float hatch=lineAA(abs(fract((w.x+w.y)*1.45)-.5),.17,fwidth(w.x+w.y)*1.45);
  float frame=max(lineAA(abs(q.x-1.2),.05,fwidth(w.x)),lineAA(abs(q.y-.9),.05,fwidth(w.y)))*box;
  float keep=smoothstep(.42,.86,worn)*(1.-slot);
  vec3 c=mix(base,vec3(.42,.30,.075)*(.62+fibre*.6),max(hatch*box,frame)*keep*.80);
  vec2 g=vec2(abs(abs(w.x)-23.),abs(w.y));
  float edge=lineAA(abs(g.x-1.05),.045,fwidth(w.x))*step(g.y,6.2);
  float dash=step(.5,fract(w.y*.62));
  return mix(c,vec3(.46,.45,.40)*(.6+fibre*.5),edge*dash*keep*.62);
}
${deckWork}`;

export const timber = `
vec2 p=pierUV;
float boardW=.162;
float row=floor(p.y/boardW), offs=ph(vec2(row,17.))*5.2;
float bx=(p.x+offs)/4.85, id=ph(vec2(floor(bx),row)), u=fract(bx)*4.85, v=fract(p.y/boardW)*boardW;
float edge=min(v,boardW-v), end=min(u,4.85-u);
float slot=lineAA(edge,.0016,fwidth(p.y)*.70)+lineAA(end,.002,fwidth(p.x)*.70);
slot=clamp(slot,0.,1.)*(1.-smoothstep(.018,.11,fwidth(p.y)))*PIER_SLOT;
vec2 st=p+vec2(id*31.,id*8.);
vec2 tex=vec2(u/4.85,.025+.70*id+v*.92);
if(id>.5) tex.x=1.-tex.x;
vec2 pDx=dFdx(p),pDy=dFdy(p);
vec2 uvScale=vec2((id>.5?-1.:1.)/4.85,.92);
vec4 grain=textureGrad(pierLumber,tex,uvScale*pDx,uvScale*pDy);
vec2 slope=(grain.gb-.5)/.72;
slope.x*=id>.5?-1.:1.;
// Most colour belongs to the board. Only the open end grain, fasteners and
// compressed traffic fibres should resolve as dark lines at standing height.
float weathered=clamp(.30+.36*id+.34*grain.a,0.,1.);
float boxLot=ph(floor(vWPosAO.xz*.65)+19.);
vec3 wood=mix(vec3(.090,.060,.040),vec3(.202,.186,.154),weathered);
wood*=(.71+.64*grain.r+.13*(grain.a-.5))*(.78+.42*ph(vec2(row,floor(bx)+9.)))*(.78+.36*boxLot);
float aa=max(.0008,length(fwidth(p))*.48);
float head=length(vec2(end-.055,min(v,boardW-v)-boardW*.21));
float bolt=(1.-smoothstep(.004,.007+aa,head))*(1.-smoothstep(.006,.030,aa));
float split=abs(v-boardW*(.32+.32*id)-.0025*sin(u*12.+id*21.));
float check=lineAA(split,.00065,aa)*exp(-end/(.035+.12*id))*(1.-smoothstep(.003,.016,aa));
float film=pf(p*vec2(.24,.19)+vec2(pn(p*.48),pn(p*.36)))+.035*id;
float wet=.22;
float shoulder=1.-smoothstep(.003,.014+aa,edge);
wood*=1.-.12*shoulder*(.56+.44*pn(st*8.));
float scuff=pn(st*vec2(1.84,31.))-.5;
wood*=1.+(.38*scuff+.32*(grain.r-.52))*(1.-wet*.74);
{
  // Off the deck the timber has silvered; feet stay damp and the piles carry weed up to the tide line.
  float h=vWPosAO.y, blot=pf(vWPosAO.xz*.9+h*.7+id*3.);
  float grey=mix(dot(wood,vec3(.34,.40,.26)),.100+.048*grain.r,PIER_SILVER*.72);
  float rainRun=pn(vec2((vWPosAO.x+vWPosAO.z)*13.,h*.7+id*5.));
  wood=mix(wood,vec3(grey)*vec3(1.02,1.,.95)*(.52+.42*blot)*(.78+.34*rainRun),PIER_SILVER);
  wood*=1.-.46*exp(-max(h,0.)*4.5)*(.5+.5*blot);
  float tide=1.-smoothstep(-1.15,-.42,h+.16*blot);
  wood=mix(wood,vec3(.030,.040,.026)+.02*grain.r,tide*.86);
  // a pale crust of barnacle and dried salt just above the weed, broken up round the log
  float crust=step(h,0.)*lineAA(abs(h+.16*blot+.34),.07,.05)*smoothstep(.35,.7,pn(vec2((vWPosAO.x+vWPosAO.z)*31.,h*23.)));
  wood=mix(wood,vec3(.30,.29,.25),crust*.55);
  wet=max(wet,tide);
}
diffuseColor.rgb=wood*(1.-.47*slot)*(1.-.40*wet)*(1.-.52*check);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.054,.046,.037),bolt*.89);
// Store the actual axial/cross-grain differential, independent of the pixel quad.
pierSlope=vec2(dot(slope,pDx),dot(slope,pDy))*.24;
pierRough=.78+.14*(grain.a-.5)-.16*wet;
${PR_WOOD}`;

export const sea = `
vec2 p=vWPosAO.xz; float t=pierTime;
vec2 swellDir=vec2(.81,.59);
vec2 wDir=normalize(wxSeaWind.xy), wSide=vec2(-wDir.y,wDir.x);
float wStr=wxSeaWind.z, sp=wxSeaWind.w;
vec2 adv=wxSeaDrift;
vec2 pw=vec2(dot(p,wDir),dot(p,wSide));
float d=length(vViewPosition), fade=1.-smoothstep(35.,180.,d);
float fw=max(length(fwidth(p)),1.e-4);
float aaWav=1.-smoothstep(.45,1.4,fw);
float aaChop=1.-smoothstep(.18,.55,fw);
float aaMid=1.-smoothstep(.12,.38,fw);
float aaFine=1.-smoothstep(.06,.22,fw);
float wAmp=mix(.65,1.35,wStr);
float broad=pn(p*.27-adv*.14);
float wav=sin(dot(pw,vec2(2.51,-.46))-sp*1.7+broad*5.)*aaWav;
float chop=sin(dot(pw,vec2(2.07,6.41))-sp*2.1+broad*9.)*aaChop;
float ripple=sin(dot(pw,vec2(15.03,6.14))-sp*2.4+pn(p*1.4)*5.)*aaFine;
float longWave=pf(p*vec2(.13,.29)-swellDir*t*.057);
float swell=sin(dot(p,vec2(.21,.34))-t*.62+broad*2.);
vec2 pAdv=p-adv*.28;
vec2 pwAdv=vec2(dot(pAdv,wDir),dot(pAdv,wSide));
float midN=(pn(pwAdv*vec2(2.6,5.4))-.5)*aaMid;
float fineN=(pn((p-adv*.35)*7.5)-.5)*aaFine;
pierHeight=.22*longWave+.06*swell+wAmp*(.030*wav+.018*chop+fade*(.010*ripple+.026*midN+.012*fineN));
// Where the swell meets piles, quay faces and the freighter's plating it breaks into a tight lacy collar,
// and the water shoals from dark harbour slate to silty jade over the footings.
vec2 dp=abs(p)-vec2(32.75,22.75), de=abs(p-vec2(54.,0.))-vec2(8.5,41.), dw=abs(p-vec2(-66.,4.))-vec2(8.5,47.), ds=abs(vec2(abs(p.x-1.)-19.5,p.y-29.7))-vec2(12.5,4.3), db=abs(p*sign(p.x)-vec2(39.2,-9.))-vec2(4.3,12.);
vec2 hull=p-vec2(3.,-33.5); hull=abs(vec2(hull.x*.9972-hull.y*.0749,hull.x*.0749+hull.y*.9972))-vec2(27.,4.9);
float pxP=clamp(floor(p.x/${PSH.pierPileStep.toFixed(1)}+.5)*${PSH.pierPileStep.toFixed(1)},-30.,30.), pzP=clamp(floor(p.y/${PSH.pierPileStep.toFixed(1)}+.5)*${PSH.pierPileStep.toFixed(1)},-18.,18.);
float dPile=max(0.,min(length(vec2(p.x-pxP,abs(p.y)-22.7)),length(vec2(abs(p.x)-32.7,p.y-pzP)))-${PSH.pierPileR.toFixed(2)});
float reach=min(dPile,min(min(min(length(max(dp,0.)),min(length(max(ds,0.)),length(max(db,0.)))),length(max(de,0.))),min(length(max(dw,0.)),length(max(hull,0.)))));
float surge=.5+.5*sin(t*.85+broad*6.+dot(p,vec2(.31,.27)));
float lace=pn((p-adv*.14)*6.2)+.45*mix(.5,pn((p-adv*.09)*15.),aaFine);
float streakF=pn(vec2(dot(p-adv*.35,wDir)*.55,dot(p-adv*.35,wSide)*3.4))+.35*mix(.5,pn((p-adv*.11)*11.),aaFine);
float fShift=mix(.06,-.06,wStr);
float meniscus=(1.-smoothstep(.0,${PSH.pierMeniscusW.toFixed(2)}+.16*surge,reach))*(.55+.45*smoothstep(.35,.95,lace))*${PSH.pierMeniscusK.toFixed(2)};
float crumb=.45+.55*smoothstep(.34,.72,mix(.5,pn((p-adv*.4)*23.),aaFine));
float foam=crumb*max(meniscus,max((1.-smoothstep(.04,.55+.42*surge,reach))*smoothstep(.60+fShift,1.02+fShift,lace+.30*surge),(1.-smoothstep(.4,2.8,reach))*smoothstep(1.12+fShift,1.32+fShift,streakF+.15*surge)*.36))*fade;
float shoal=exp(-reach*.085);
pierWet=.78*(1.-.85*foam); pierRough=mix(.22+.14*(1.-fade),.74,foam);
// harbour water: slate-green and silty, paler over the footings, and lit from inside where the eye looks up-sun
vec3 seaV=normalize(vWPosAO-cameraPosition); float upSun=pow(max(dot(normalize(seaV.xz),normalize(pierSun.xz)),0.),3.);
diffuseColor.rgb=mix(vec3(.008,.024,.030),vec3(.026,.052,.046),shoal*.75)*(.70+.50*broad);
diffuseColor.rgb+=vec3(.022,.030,.020)*upSun*(.5+.5*longWave)*fade;
// an oil film drifts in the slack water between the hulls and the piles: smoother, with a faint bloom of colour
float film=smoothstep(.60,.78,pn((p-adv*.05)*.21+7.)*.7+.3*pn((p-adv*.08)*.9))*(1.-smoothstep(6.,26.,reach))*(1.-foam);
diffuseColor.rgb+=film*.012*(.5+.5*cos(6.2832*(pn((p-adv*.06)*1.7)*1.6+vec3(0.,.33,.67))))*fade;
pierRough=mix(pierRough,.09,film*.8);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.58,.63,.64),foam*.66);`;
