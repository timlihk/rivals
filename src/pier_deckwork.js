// What years of cargo handling leave on the apron. Everything here is flat: stains, paint, and steel let
// in flush with the concrete. The six boxes on the deck are point-symmetric, so one half-plane describes them.
//   rust bleeding out from under the boxes and the barriers, damp where their morning shadow lies,
//   oil on the traffic lanes, tyre scrub along them and round the turn by the gantry stairs,
//   worn bay outlines round every box, a hatched keep-clear patch under the slung load,
//   a pair of crane rails in plate strips along each quay lane, chequer plates, slot drains.
export const deckWork = `
float sdRect(vec2 p,vec2 c,vec2 h){vec2 d=abs(p-c)-h;return length(max(d,0.))+min(max(d.x,d.y),0.);}
float cargoGap(vec2 f){return min(min(sdRect(f,vec2(-13.,-7.),vec2(3.03,1.22)),sdRect(f,vec2(-9.,13.),vec2(1.22,3.03))),sdRect(f,vec2(-19.,6.),vec2(3.03,1.22)));}
void pierDeckWork(vec2 w,float fibre,float slot,float worn,float mott,float cloud,inout vec3 c,inout float rough,inout float h,inout float pool){
  vec2 f=w.x<0. ? w : -w, aw=fwidth(w);
  float aa=max(aw.x,aw.y), near=1.-smoothstep(.01,.05,aa), keep=smoothstep(.40,.84,worn)*(1.-slot);
  float d=cargoGap(f), kerb=min(sdRect(f,vec2(-23.,-3.),vec2(.3,1.5)),sdRect(f,vec2(-23.,3.),vec2(.3,1.5)));
  float blot=.55*mott+.45*cloud, fine=pn(w*vec2(2.1,13.)+5.);
  // damp lies west of everything that stands in the low sun
  float lee=1.-smoothstep(-.2,3.2,min(cargoGap(f+vec2(2.3,.9)*sign(-w.x+.0001)*-1.),cargoGap(f)));
  c*=1.-.28*lee*(.6+.4*blot);
  // contact grime and silt round containers, barriers, crates, reels, bollards, and catwalk feet
  float propFoot=min(min(sdRect(f,vec2(-5.7,-6.8),vec2(.85,1.25)),sdRect(f,vec2(-16.1,1.2),vec2(.75,1.35))),min(sdRect(f,vec2(-3.4,.6),vec2(.65,.65)),sdRect(f,vec2(-12.4,6.),vec2(.7,.65))));
  propFoot=min(propFoot,min(sdRect(f,vec2(-22.,-18.2),vec2(.4,.65)),length(f-vec2(-30.6,clamp(f.y,-12.,12.)))-.26));
  propFoot=min(propFoot,length(vec2(abs(f.x)-.9,min(abs(abs(f.y)-8.),abs(abs(f.y)-3.))))-.18);
  float contact=max(max(exp(-max(d,0.)*5.5),exp(-max(kerb,0.)*4.8)),exp(-max(propFoot,0.)*4.2));
  c*=1.-.36*contact*(.55+.45*mott);
  // rust weeps out from under steel and follows the grain
  float bleed=(1.-smoothstep(0.,.75+.5*blot,min(d,kerb+.25)))*smoothstep(.28,.72,.6*fine+.4*blot+.1);
  c=mix(c,vec3(.150,.062,.026)*(.7+.6*fibre),bleed*.62);
  // bay outlines: a hand-width of white round every box, mostly gone
  float bay=lineAA(abs(d-.42),.045,aa)*step(0.,d)*keep;
  c=mix(c,vec3(.44,.43,.39)*(.62+fibre*.5),bay*.62);
  // traffic lanes run the length of the deck at 10.4 m either side; tyres scrub in pairs and oil drips between them
  float lane=abs(w.y)-10.4+.28*sin(w.x*.32), track=abs(abs(lane)-.86);
  float laid=smoothstep(.42,.70,pn(vec2(w.x*.11,sign(w.y)*3.+2.)));
  float tread=.62+.38*step(.5,fract(w.x*7.+abs(lane)*5.));
  float scrub=lineAA(track,.13,aa)*laid*mix(.82,tread,near);
  vec2 arc=f-vec2(-6.2,-13.2); float bend=abs(abs(length(arc)-4.1)-.86);
  scrub=max(scrub,lineAA(bend,.12,aa)*step(arc.y,1.)*step(arc.x,2.)*smoothstep(.3,.6,blot));
  c*=1.-.46*scrub*(.6+.4*fine);
  float drip=smoothstep(.68,.80,pn(w*vec2(1.1,1.9)+vec2(3.,17.))*.65+cloud*.35)*(1.-smoothstep(.2,1.9,abs(lane)));
  float spill=smoothstep(.70,.79,pn(w*.30+vec2(21.,5.))*.65+cloud*.35)*(.5+.5*blot);
  float oil=max(drip,spill*.8);
  c=mix(c,c*vec3(.34,.33,.36),oil*.85);
  rough=mix(rough,.24,oil*.8);
  // hatched keep-clear patch below the slung box (and its twin at the other corner)
  vec2 q=abs(f-vec2(-30.1,-16.4))-vec2(1.55,2.7);
  float inside=step(max(q.x,q.y),0.);
  float hatch=lineAA(abs(fract((w.x+w.y)*1.1)-.5),.16,(aw.x+aw.y)*1.1)*inside;
  float border=lineAA(abs(max(q.x,q.y)+.06),.05,aa);
  c=mix(c,vec3(.42,.30,.075)*(.62+fibre*.6),max(hatch,border)*keep*.78);
  // crane rails: two worn steel heads in a plate strip, bolted down every 60 cm
  float rz=abs(abs(abs(w.y)-16.2)-.72);
  float run=1.-smoothstep(20.1,20.1+aa,abs(w.x)); // the rails stop short of the huts at each end
  float strip=lineAA(rz,.17,aa)*run, head=lineAA(rz,.034,aa)*run, groove=lineAA(abs(rz-.062),.020,aa);
  float stud=lineAA(length(vec2(fract(w.x/.6)-.5,(rz-.125)/.6))*.6,.016,aa)*near*run;
  vec3 plate=mix(vec3(.060,.058,.054),vec3(.155,.070,.034),smoothstep(.35,.75,.5*blot+.5*fine));
  c=mix(c,plate,strip);
  c=mix(c,vec3(.012),groove*strip);
  c=mix(c,vec3(.30,.30,.29),head*(.7+.3*fine));
  c=mix(c,vec3(.19,.19,.18),stud);
  // chequer plates over old hatches, and slot drains in the low corners
  float pl=min(min(sdRect(f,vec2(-4.6,-15.1),vec2(.95,.62)),sdRect(f,vec2(-26.4,9.3),vec2(.75,1.1))),sdRect(f,vec2(-15.4,-12.6),vec2(1.2,.6)));
  float on=1.-smoothstep(-aa,aa,pl);
  vec2 lugUV=vec2(w.x+w.y,w.x-w.y)*14.;
  float lug=smoothstep(.55,.9,abs(sin(lugUV.x))*step(.0,sin(lugUV.y*.5))+abs(sin(lugUV.y))*step(sin(lugUV.x*.5),0.))*near;
  vec3 chequer=mix(vec3(.085,.086,.083),vec3(.170,.078,.036),smoothstep(.42,.80,.55*blot+.45*fine+.25*smoothstep(-.12,0.,pl)))*(.85+.5*lug);
  c=mix(c,chequer,on);
  c*=1.-.6*lineAA(abs(pl),.012,aa);
  float dr=min(min(sdRect(f,vec2(-29.6,-4.),vec2(.13,.55)),sdRect(f,vec2(-5.,-20.4),vec2(.55,.13))),sdRect(f,vec2(-17.6,12.7),vec2(.13,.55)));
  float grate=1.-smoothstep(-aa,aa,dr);
  float bars=mix(.5,step(.42,fract((abs(f.x+29.6)<.2||abs(f.x+17.6)<.2 ? w.y : w.x)*16.)),near);
  c=mix(c,mix(vec3(.006),vec3(.10,.095,.085),bars),grate);
  c*=1.-.45*lineAA(abs(dr-.03),.03,aa)*(1.-grate);
  float steel=max(max(strip,on),grate);
  rough=mix(rough,mix(.50,.30,head)+.2*blot,steel);
  h=mix(h,.0016*lug-.004*groove-.01*grate*(1.-bars),steel);
  pool*=1.-max(on,grate);
}`;
