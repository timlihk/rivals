// Central's shop fronts at arm's length (the hkKit branch of src/hk_cladding.js): what a unit is doing today
// (trading, dark behind its glass, behind a roller shutter, behind a lattice grille), the room behind the
// window with free-standing fittings, a ceiling of light fittings and a floor that mirrors them, goods as
// plain shapes in dull colours, the window display, and what the glass mirrors of the street in front.
// GLSL only, plus the JS twin of the shader's hash so geometry and light can agree with the shader per bay.
export const SHOP = Object.freeze({ shut: 0.13, grille: 0.21, dark: 0.31, bay: 5.4 });

const f = Math.fround, fr = (v) => f(v - Math.floor(v));
// The shader's noiseCell(vec2) in single precision.
export function noiseCell(x, y) {
  let px = fr(f(f(x) * f(0.1031))), py = fr(f(f(y) * f(0.1030))), pz = fr(f(f(x) * f(0.0973)));
  const k = f(33.33), d = f(f(f(px * f(py + k)) + f(py * f(pz + k))) + f(pz * f(px + k)));
  px = f(px + d); py = f(py + d); pz = f(pz + d);
  return fr(f(f(px + py) * pz));
}
// 0 trading, 1 dark behind glass, 2 roller shutter down, 3 lattice grille down.
export function shopState(bay, seed) {
  const h = noiseCell(f(f(bay) * f(5.1)), f(seed + 9));
  return h < SHOP.shut ? 2 : h < SHOP.grille ? 3 : h < SHOP.dark ? 1 : 0;
}
export const shopTrade = (bay, seed) => Math.floor(noiseCell(bay, seed) * 10);

const G = (v) => v.toFixed(3);
export const shopFns = `
float shopState(float bay,float seed){float h=noiseCell(vec2(bay*5.1,seed+9.));return h<${G(SHOP.shut)}?2.:h<${G(SHOP.grille)}?3.:h<${G(SHOP.dark)}?1.:0.;}
// Goods on shelving seen face on, one kind to a board (k: 0 cartons, 1 spines, 2 rounds, 3 folded stacks,
// 4 bottles, 5 jars and tins, 6 mixed by board): card, glass, tin and cloth colours round one tone.
vec3 shopGoods(vec2 p,float id,float rowH,float cellW,vec3 tone,float vary,float k){
  float fw=max(fwidth(p.x),fwidth(p.y));
  float row=floor(p.y/rowH),fy=p.y-row*rowH,r=noiseCell(vec2(row,id*7.3));
  float kind=k<5.5?k:r<.3?0.:r<.55?4.:r<.8?5.:3.;
  float w=cellW*(kind==1.?1.:mix(.7,1.4,r)),col=floor(p.x/w),fx=p.x/w-col;
  float h=noiseCell(vec2(col+row*31.,id)),h2=fract(h*17.3),h3=fract(h*41.7);
  float ax=max(fw/w,1e-4),near=1.-smoothstep(.08,.4,ax); // near: one thing covers several pixels
  // the board above shades the back of the shelf and the tops of what stands on it
  float shade=mix(.26,1.,smoothstep(rowH,rowH*.3,fy));
  vec3 back=tone*.07*shade*(.8+.4*vnoise(vec2(p.x*3.,p.y*70.)));
  if(fy<.03){ // the board's edge, lit from above, and a ticket under each thing
    float tk=(kind==1.||kind==3.)?0.:step(abs(fx-.5),.17)*step(.009,fy)*step(fy,.026)*step(.3,h3)*near;
    return mix(tone*(fy<.008?.16:.30+.5*(fy-.008)/.022),vec3(.70,.68,.60),tk);
  }
  float y=fy-.03,room=rowH-.05;
  float tall=room*(kind==1.?mix(.7,.98,h2):kind==2.?.5:kind==3.?mix(.35,.9,h2):mix(.5,.95,h2));
  float hw=kind==1.?.46:.5*mix(.66,.92,h3),dx=abs(fx-.5),pw=hw,cov,rnd=0.;
  if(h<.09)return back;
  if(kind==2.){vec2 e=vec2(dx/hw,(y-tall*.5)/(tall*.5));cov=1.-smoothstep(1.-clamp(3.*ax/hw,.02,.6),1.,dot(e,e));rnd=1.;}
  else{
    if(kind==4.){pw=hw*mix(.8,.26,smoothstep(tall*.6,tall*.74,y));rnd=1.;}
    else if(kind==5.){pw=hw*(y>tall*.84?.92:.86);rnd=1.;}
    cov=smoothstep(0.,ax,pw-dx)*smoothstep(0.,max(fw,1e-4),tall-y);
  }
  if(cov<.01)return back;
  float sr=clamp((fx-.5)/pw,-1.,1.);
  vec3 c=tone*mix(.55,1.15,h2);
  c=mix(c,c*(.52+fract(vec3(h*7.1,h*13.3,h*5.7))),vary*.65);
  // now and then a pack in a colour of its own
  c=mix(c,(.5+.5*cos(6.2832*(h3+vec3(0.,.33,.67))))*(dot(c,vec3(.45))+.03),vary*step(.6,h2)*.6);
  if(kind==3.){float ly=floor(y/.035);c*=.6+.7*noiseCell(vec2(ly+col*9.,id+h));c*=.72+.28*smoothstep(0.,.3,fract(y/.035))*smoothstep(1.,.8,abs(sr));}
  if(kind==1.)c=mix(c,vec3(.70,.67,.58)*dot(c,vec3(.55)),step(abs(y/tall-.72),.06)+step(abs(y/tall-.2),.02));
  else if(kind!=2.&&kind!=3.&&h3>.3){ // a paper label: a band of the pack's colour over lines of small print
    float ly=(y/tall-.27)/.30,in2=step(abs(sr),.7)*step(0.,ly)*step(ly,1.);
    vec3 lab=mix(vec3(.74,.71,.62),c*1.5,step(.72,ly)*.8);
    lab=mix(lab,lab*.45,near*step(ly,.62)*step(.5,fract(ly*9.))*step(abs(sr),.5)*step(.25,noiseCell(vec2(floor(ly*9.),h*77.))));
    c=mix(c,lab,in2);
  }
  if(kind==5.&&y>tall*.84)c=tone*.30+.08;
  // light from the ceiling in front: round things turn away from it at their sides and catch it in a streak,
  // cartons show a side, everything stands in its own shadow at the foot
  if(rnd>.5){
    c*=.30+.70*sqrt(max(1.-sr*sr,0.));
    if(kind!=2.)c+=(.16+.5*c)*smoothstep(.13,.02,abs(sr+.44))*smoothstep(0.,.1,y/tall)*.55*near;
  }else if(kind==0.)c*=sr>.74?.5:.86+.14*smoothstep(.74,-.9,sr);
  else c*=.66+.34*sqrt(max(1.-sr*sr*.92,0.));
  c*=(.66+.34*smoothstep(0.,.03,y))*(1.+.16*(vnoise(p*140.)-.5)*near);
  return mix(mix(back,c*shade,cov),tone*.30,smoothstep(.25,.8,ax));
}
// What lines a shop's walls, by trade.
vec3 shopWallOf(vec2 p,float id,float trade){
  if(p.y>2.5){ // the wall over the fittings: boards in the timber shops, paint elsewhere, a shadow under the cornice
    vec3 wc=trade<.5||trade>8.5?vec3(.62,.60,.55):trade<1.5?vec3(.15,.09,.055):trade<3.5?vec3(.72,.73,.71):vec3(.5,.47,.42);
    float timber=step(.5,trade)*step(trade,1.5);
    wc*=mix(.94+.12*vnoise(p*26.),(.72+.5*vnoise(vec2(p.x*2.3+id,p.y*95.)))*(1.-.35*step(.47,abs(fract(p.x/.62)-.5))),timber);
    return wc*(.78+.22*step(p.y,2.56))*(.8+.2*smoothstep(3.42,3.1,p.y));
  }
  if(trade<.5)return shopGoods(p,id,.34,.045,vec3(.42,.36,.30),.55,1.);
  if(trade<1.5){
    if(p.y<.84){ // drawers: each front its own board, a lit top edge, a shadowed gap, a brass pull
      vec2 g=p/vec2(.42,.28),f2=fract(g)-.5,d=abs(f2);float hh=noiseCell(floor(g)+id);
      vec3 c=vec3(.16,.095,.052)*(.72+.56*hh)*(.68+.64*vnoise(vec2(p.x*6.+hh*9.,p.y*120.)))*(.82+.36*smoothstep(-.5,.5,f2.y));
      c=mix(c,c*1.8,step(.39,f2.y)*step(f2.y,.44));c*=1.-.72*step(.44,max(d.x,d.y));
      vec2 pl=f2*vec2(.42,.28)/.019;float pr=length(pl);
      return mix(c,vec3(.40,.31,.13)*(.35+1.5*smoothstep(1.,0.,length(pl+vec2(.35,-.45)))),step(pr,1.))*(1.-.4*step(1.,pr)*smoothstep(1.9,1.,length(pl+vec2(0.,.5))));
    }
    return shopGoods(p-vec2(0.,.84),id+3.,.415,.2,vec3(.31,.19,.12),.5,5.);
  }
  if(abs(trade-3.)<.5)return shopGoods(p,id+1.,.3,.09,vec3(.72,.74,.72),.42,6.);
  if(abs(trade-4.)<.5){
    if(p.y>2.05)return vec3(.045,.05,.05)+vec3(.5,.48,.4)*step(abs(fract(p.y/.11)-.5),.12)*step(noiseCell(vec2(floor(p.y/.11),floor(p.x/.8)+id)),.7)*step(.08,fract(p.x/.8))*step(fract(p.x/.8),.75);
    if(p.y<1.08)return vec3(.26,.16,.09)*(.8+.3*step(.5,fract(p.x/.14)));
    return shopGoods(p-vec2(0.,1.08),id+5.,.32,.11,vec3(.62,.58,.5),.12,5.);
  }
  if(abs(trade-5.)<.5){ // watches: dark walnut/velvet, small spot-lit display vitrines
    vec2 g=p/vec2(.7,.6),f2=fract(g)-.5;float hh=noiseCell(floor(g)+id);
    if(p.y<.65||abs(f2.x)>.27||abs(f2.y)>.24||hh<.28)return vec3(.04,.036,.042)*(.75+.35*vnoise(p*24.));
    float spot=exp(-dot(f2*vec2(2.6,3.2)+vec2(0.,-.15),f2*vec2(2.6,3.2)+vec2(0.,-.15)));
    vec3 c=vec3(.45,.38,.27)*(.35+.65*spot)*(.7+.3*smoothstep(.27,.16,abs(f2.x)));
    float d=length(vec2(f2.x*.7,(f2.y+.03)*.6));
    c=mix(c,vec3(.07,.06,.065),step(abs(f2.x),.06)*step(f2.y,-.07));c=mix(c,d<.026?vec3(.75,.73,.66):vec3(.42,.35,.18),step(d,.038));
    return c*.95;
  }
  if(abs(trade-6.)<.5)return mix(vec3(.18,.11,.06),shopGoods(p,id+7.,.36,.24,vec3(.42,.27,.15),.16,3.)*.82,step(p.y,2.35));
  if(abs(trade-8.)<.5)return shopGoods(p,id+9.,.5,.34,vec3(.24,.25,.30),.35,3.);
  return shopShelf(p,id,trade)*.76;
}
// Ceiling fittings by trade: recessed panels, bare tubes, or spots on a track.
float shopLamps(vec2 q,float trade,float id){
  if(trade<.5||abs(trade-3.)<.5||trade>8.5){vec2 l=abs(fract(q/1.8+.5)-.5)*1.8;return step(l.x,.3)*step(l.y,.6)*step(.12,noiseCell(floor(q/1.8+.5)+id));}
  if(abs(trade-2.)<.5||abs(trade-5.)<.5||abs(trade-8.)<.5){vec2 l=vec2(abs(fract(q.x/2.7+.5)-.5)*2.7,abs(fract(q.y/.9+.5)-.5)*.9);return step(length(l),.07)*2.4;}
  vec2 l=vec2(abs(fract(q.x/2.7+.5)-.5)*2.7,abs(fract(q.y/1.6+.5)-.5)*1.6);return step(l.x,.62)*step(l.y,.035)*1.7;
}
vec2 shopBox(vec3 o,vec3 inv,vec3 b0,vec3 b1){
  vec3 t0=(b0-o)*inv,t1=(b1-o)*inv,tn=min(t0,t1),tf=max(t0,t1);
  float n=max(max(tn.x,tn.y),tn.z),fa=min(min(tf.x,tf.y),tf.z);
  if(n>fa||n<0.)return vec2(1e9,0.);
  return vec2(n,tn.x>=tn.y&&tn.x>=tn.z?0.:tn.y>=tn.z?1.:2.);
}
// The room behind a shop window: o on the glass (x along the 5.4 m bay, y up), rd into the room (z).
vec3 shopRoom(vec3 o,vec3 rd,float id,float trade,float lit,float dayIn,vec3 lamp){
  float RW=5.4,CH=3.42,D=5.5+5.*fract(id*3.3);
  vec3 sd=vec3(rd.x>=0.?max(rd.x,1e-4):min(rd.x,-1e-4),rd.y>=0.?max(rd.y,1e-4):min(rd.y,-1e-4),max(rd.z,1e-4)),inv=1./sd;
  float tb=D/rd.z,tx=((rd.x>0.?RW:0.)-o.x)*inv.x,ty=((rd.y>0.?CH:0.)-o.y)*inv.y;
  float t=max(min(tb,min(tx,ty)),0.);vec3 q=o+rd*t,c;float em=0.,ao=1.;
  float kind=(trade<1.5||abs(trade-3.)<.5)?0.:(abs(trade-2.)<.5||abs(trade-7.)<.5||abs(trade-8.)<.5)?2.:1.;
  vec3 a0,a1,b0,b1;
  if(kind<.5){a0=vec3(.8,0.,1.5);a1=vec3(1.4,1.45,D-2.4);b0=vec3(2.3,0.,1.5);b1=vec3(2.9,1.45,D-2.4);}
  else if(kind<1.5){a0=vec3(.25,0.,1.1);a1=vec3(1.,1.02,D-1.);b0=vec3(1.,0.,D-1.9);b1=vec3(4.6,1.02,D-1.2);}
  else{a0=vec3(.7,.7,1.5);a1=vec3(2.4,.78,2.5);b0=vec3(.7,.7,3.5);b1=vec3(2.4,.78,4.5);}
  vec2 ha=shopBox(o,inv,a0,a1),hb=shopBox(o,inv,b0,b1);
  float tf=min(ha.x,hb.x);
  bool cased=abs(trade-5.)<.5||abs(trade-6.)<.5;
  if(tf<t){
    float face=ha.x<=hb.x?ha.y:hb.y;q=o+rd*tf;
    if(face>.5&&face<1.5){
      c=kind<.5?vec3(.2,.19,.17):kind<1.5?(cased?vec3(.5,.55,.55):vec3(.34,.24,.15)):vec3(.4,.33,.25);
      if(rd.y>0.)c*=.3;
      else if(kind>.5){vec2 g=q.xz/.38;float hh=noiseCell(floor(g)+id);vec2 f2=abs(fract(g)-.5);c=mix(c,vec3(.5,.47,.42)*(.5+hh),step(.55,hh)*step(max(f2.x,f2.y),.2+.15*fract(hh*7.)));}
    }else{
      vec2 fp=face<.5?vec2(q.z,q.y):vec2(q.x,q.y);
      if(kind<.5)c=fp.y<1.38?shopWallOf(fp+vec2(id,0.),id+5.,trade):vec3(.2);
      else if(kind<1.5){
        if(cased&&fp.y>.38&&fp.y<.98){c=shopGoods(fp-vec2(0.,.38),id+8.,.3,trade>5.5?.3:.2,trade>5.5?vec3(.62,.42,.2):vec3(.5,.45,.3),.1,trade>5.5?2.:0.)*1.25;em=.12;}
        else c=(cased?vec3(.1,.1,.11):vec3(.24,.15,.09))*(.75+.25*step(.04,fract(fp.x/.6)))*(.7+.3*smoothstep(0.,.12,fp.y));
      }else c=vec3(.3,.24,.18);
    }
    ao=.75+.25*smoothstep(0.,.5,q.y);
  }else if(t==ty){
    float aw=fwidth(q.x)+fwidth(q.z);
    if(rd.y>0.){
      em=shopLamps(q.xz,trade,id)*.65;
      vec2 tl=abs(fract(q.xz/.6)-.5)*.6;
      c=vec3(.34,.33,.31)*(1.-.3*line(min(tl.x,tl.y),.008,aw+.004)*(1.-smoothstep(.02,.1,aw)))*(.68+.32*smoothstep(0.,1.4,q.z));
      vec2 ac=abs(q.xz-vec2(2.7,D*.5));if(max(ac.x,ac.y)<.42){c=max(ac.x,ac.y)>.3?vec3(.07):vec3(.38);em=0.;}
    }else{
      float tile=(kind<.5||trade>8.5)?.6:.3;vec2 tl=abs(fract(q.xz/tile)-.5)*tile;
      vec3 fc=trade<1.5?vec3(.22,.15,.10):abs(trade-7.)<.5?vec3(.36,.34,.3):trade>8.5?vec3(.45,.42,.38):vec3(.33,.32,.31);
      if(abs(trade-7.)<.5||abs(trade-4.)<.5)fc*=.7+.5*step(.5,fract(floor(q.x/.3)*.5+floor(q.z/.3)*.5));
      c=fc*(1.-.3*line(min(tl.x,tl.y),.004,aw+.003)*(1.-smoothstep(.02,.1,aw)));
      vec2 da=max(a0.xz-q.xz,q.xz-a1.xz),db=max(b0.xz-q.xz,q.xz-b1.xz);
      c*=.45+.55*smoothstep(-.05,.35,min(max(da.x,da.y),max(db.x,db.y)));
      vec2 up=q.xz+rd.xz*(CH/max(-rd.y,.05));
      if(up.y<D&&up.x>0.&&up.x<RW)em=shopLamps(up,trade,id)*.16*(.3+.7*pow(1.-min(-rd.y,1.),3.));
    }
  }else if(t==tx)c=shopWallOf(vec2(q.z,q.y),id,trade)*.85;
  else{
    c=shopWallOf(vec2(q.x,q.y),id*1.3+2.,trade);
    float dz=abs(q.x-(RW-.9));if(dz<.48&&q.y<2.1)c=dz>.42||q.y>2.04?vec3(.25,.22,.2):vec3(.035,.03,.03)+vec3(.2,.17,.12)*step(.5,fract(id*7.7))*smoothstep(2.,0.,q.y)*.3;
  }
  float cr=(.55+.45*smoothstep(0.,.45,q.x))*(.55+.45*smoothstep(0.,.45,RW-q.x))*(.55+.45*smoothstep(0.,.45,q.y))*(.55+.45*smoothstep(0.,.45,CH-q.y))*(.55+.45*smoothstep(0.,.45,D-q.z));
  if(tf>=t)cr/=.55;
  // each fitting throws a scallop of light down the wall beside it; between them and low down it is dimmer
  if(tf>=t&&t!=ty){float sa=t==tx?q.z:q.x;cr*=.5+.9*pow(.5+.5*cos(6.2832*sa/1.8),2.)*smoothstep(.3,CH-.3,q.y)+.2*smoothstep(1.6,.2,q.y);}
  float L=lit*(1.-.52*q.z/D)*ao*cr+.18*exp(-q.z*.55)*dayIn*ao;
  return c*L*mix(vec3(1.),lamp,lit/(lit+.2))+em*lit*.85*lamp;
}
// One thing stood in a shop window: q.x across its place, q.y metres above the deck. rgb and cover.
vec4 shopItem(vec2 q,float trade,float h){
  float kind=trade<.5?0.:trade<1.5?2.:trade<2.5?5.:trade<3.5?1.:trade<4.5?3.:trade<5.5?6.:trade<6.5?3.:trade<7.5?5.:trade<8.5?4.:5.;
  float h2=fract(h*13.7),a=0.,dx=abs(q.x);vec3 c=vec3(.5);
  if(kind<.5){ // books stood face out, or a pile lying flat
    if(h<.6){float hh=.2+.1*h2,w=.085+.03*h2;a=step(dx,w)*step(q.y,hh);c=mix(vec3(.4,.28,.2),vec3(.25,.33,.4),h2)*(.8+.4*fract(h*31.));c=mix(c,vec3(.8,.76,.66),step(abs(q.y-hh*.68),.03)*step(dx,w*.7));}
    else{float n=floor(q.y/.035);a=step(dx,.14-.02*noiseCell(vec2(n,h*9.)))*step(q.y,.035*(3.+floor(h2*5.)));c=mix(vec3(.45,.3,.22),vec3(.3,.36,.42),noiseCell(vec2(n,h*5.)))*(.7+.3*step(.2,fract(q.y/.035)));}
  }else if(kind<1.5){ // cartons stacked in steps
    float lvl=floor(q.y/.11),n=3.-lvl,fy=fract(q.y/.11);a=step(dx,.06*n)*step(lvl,2.);
    c=vec3(.72,.74,.72)*(.75+.25*noiseCell(vec2(floor((q.x+.3)/.12),lvl+h*7.)));
    c=mix(c,mix(vec3(.2,.4,.35),vec3(.5,.2,.2),step(.5,h2)),step(.3,fy)*step(fy,.5));c*=1.-.4*step(.46,abs(fract((q.x+.06*n)/.12)-.5));
  }else if(kind<2.5){ // tins
    float hh=.16+.12*h2,w=.07+.02*h,s=sqrt(max(1.-dx*dx/(w*w),0.));a=step(dx,w)*step(q.y,hh);
    c=mix(vec3(.36,.11,.08),vec3(.12,.25,.2),step(.5,h))*(.55+.45*s);c=mix(c,vec3(.7,.62,.42)*(.6+.4*s),step(abs(q.y-hh*.5),hh*.2)*step(dx,w*.75));if(q.y>hh*.93)c=vec3(.55,.5,.4);
  }else if(kind<3.5){ // bakery: timber boards with muted artisanal loaves and stoneware trays
    float tier=floor(q.y/.14),ty=q.y-tier*.14,w=.19-.04*tier,mx=mod(dx,.09)-.045;
    float plate=step(dx,w)*step(ty,.014)*step(tier,2.),stem=step(dx,.010)*step(q.y,.40);
    float loaf=step(mx*mx/.0016+(ty-.038)*(ty-.038)/.0009,1.)*step(dx,w-.01)*step(tier,2.);
    a=max(max(plate,stem),loaf);c=loaf>.5?mix(vec3(.34,.21,.10),vec3(.48,.33,.17),noiseCell(floor(dx/.09)+vec2(tier*3.,h*9.)))*(.65+.5*smoothstep(.015,.06,ty)):vec3(.44,.41,.37);
  }else if(kind<4.5){ // a dress form on its stand
    float y=q.y,w=y>1.2?0.:y>1.08?.04:y>.62?mix(.15,.2,smoothstep(.62,.95,y))*smoothstep(1.2,1.02,y)+.04:y>.45?.15:.012+.1*step(y,.02);
    a=step(dx,w);vec3 cloth=mix(vec3(.2,.21,.26),vec3(.42,.38,.33),h2);
    c=y>.45?cloth*(.55+.45*sqrt(max(1.-dx*dx/max(w*w,1e-4),0.))):vec3(.3,.28,.25);if(y>.45&&dx<.012&&y<1.05)c*=1.2;
  }else if(kind<5.5){ // gallery window: sculptural plinth and muted monochrome/earth artwork
    float pw=.13+.04*h2,ph=.42+.18*h;
    if(dx<pw&&q.y<ph){a=1.;c=vec3(.26,.25,.23)*(.75+.25*smoothstep(pw,0.,dx));}
    else{
      float r=length(vec2(q.x*1.1,(q.y-ph-.11)));
      if(r<.11){a=1.;c=mix(vec3(.36,.33,.30),vec3(.18,.19,.20),h2)*(.65+.35*sqrt(max(1.-r*r/.0121,0.)));}
    }
  }else{ // a small stand with a dial on it
    float hh=.1+.12*h2,d=length(vec2(q.x,q.y-hh-.03));a=step(dx,.07-.03*q.y/hh)*step(q.y,hh);c=vec3(.08,.07,.08);
    if(d<.035){a=1.;c=d<.027?vec3(.85,.83,.75):vec3(.7,.6,.3);}
  }
  return vec4(c,a);
}
// The window display: a deck at 0.42 m, two rows of things on it. rgb and cover (0: the ray goes on into the room).
vec4 shopWindow(vec3 o,vec3 rd,float id,float trade){
  float deck=.42, rdz=max(rd.z,1e-4), zd=rd.y<-1e-4?(deck-o.y)/rd.y*rdz:1e9;
  if(o.y<deck)return vec4(.12,.11,.1,1.);
  float gate=abs(trade-7.)<.5||trade>8.5||abs(trade-2.)<.5?.7:.28;
  vec3 dc=trade<1.5?vec3(.2,.13,.08):abs(trade-5.)<.5?vec3(.09,.08,.1):vec3(.32,.30,.27);
  for(int i=0;i<2;i++){
    float z=i==0?.2:.44,sw=i==0?.56:.74;
    if(zd<z){vec3 dq=o+rd*(zd/rdz);float g=dq.x/.56,hh=noiseCell(vec2(floor(g)+id*7.,11.));
      return vec4(dc*(1.-.45*step(gate,hh)*smoothstep(.3,.0,abs(fract(g)-.5))*smoothstep(.45,.1,abs(dq.z-.2))),1.);}
    vec3 dq=o+rd*(z/rdz);float g=dq.x/sw+float(i)*.37,h=noiseCell(vec2(floor(g)+id*7.,11.+float(i)*5.));
    if(h>gate&&dq.x>.2&&dq.x<3.45){vec4 it=shopItem(vec2((fract(g)-.5)*sw,dq.y-deck),trade,h);if(it.a>.5)return vec4(it.rgb*(i==0?1.:.85),1.);}
  }
  if(zd<.62)return vec4(dc*.9,1.);
  if((o+rd*(.62/rdz)).y<deck)return vec4(dc*.4,1.);
  return vec4(0.);
}
// A roller shutter: curved laths, a bottom rail and lock, the street's dirt on it.
vec3 shopShutter(vec2 p,float h,float aa){
  float sy=p.y/.075,fy=fract(sy),n=floor(sy);
  vec3 base=h<.4?vec3(.15,.16,.17):h<.62?vec3(.10,.14,.12):h<.82?vec3(.17,.15,.12):vec3(.08,.11,.16); // dark paint: figures are read against a shut shop
  vec3 c=base*(.58+.5*sin(fy*3.1416)*smoothstep(0.,.3,fy))*(.9+.2*noiseCell(vec2(n,h*91.)));
  c*=1.-.3*smoothstep(.5,.9,vnoise(vec2(p.x*9.,p.y*.7+h*40.)));
  c=mix(c,vec3(.2,.13,.08),.55*smoothstep(.7,.0,p.y)*smoothstep(.4,.75,vnoise(p*vec2(6.,3.)+h*7.)));
  float chipR=smoothstep(.85,.08,p.y)*smoothstep(.58,.82,vnoise(p*vec2(3.5,4.2)+h*19.))*step(.58,noiseCell(floor(p*5.)+h*13.))*(1.-smoothstep(.02,.08,aa));
  c=mix(c,vec3(.065,.035,.022),chipR*.75);
  c*=(.72+.28*smoothstep(0.,.5,p.y))*(1.+.16*(vnoise(p*vec2(1.3,2.1)+h*17.)-.5));
  float pat=box(p.x,1.2+2.*h,1.9+2.*h,.02)*box(p.y,1.1,1.6,.02)*step(.5,fract(h*7.));
  c=mix(c,base*1.25,pat*.5);
  if(p.y<.09)c=base*.42;
  c=mix(c,vec3(.16,.16,.17),box(abs(p.x-2.7),-1.,.07,aa)*box(p.y,.03,.17,aa));
  return mix(c,base*.78,smoothstep(.12,.45,aa/.075));
}
// What a shop window mirrors: the wet ground in front, the block across the street (its own fronts lit at
// the foot, rows of windows above), the sky over its top. sky: 1 where the sky shows; gnd: 1 on the ground.
vec3 shopStreet(vec3 P,vec3 R,vec3 N,vec2 T,float seed,float sunOpp,float arcade,out float sky,out float gnd){
  float fwd=max(dot(R,N),.03),Dop=11.+14.*fract(seed*.137);
  sky=0.;gnd=0.;
  if(R.y<-1e-3){float tg=-P.y/R.y,d=tg*fwd;if(d<Dop){
    gnd=1.;vec2 gp=P.xz+R.xz*tg;
    return(d<2.5?vec3(.15,.14,.13):d<2.72?vec3(.26,.25,.23):vec3(.06,.062,.068))*(.75+.5*vnoise(gp*1.3));}}
  if(arcade>.5){ // under an arcade: its soffit and lamps overhead, the columns at the kerb
    float ts=(5.-P.y)/max(R.y,1e-3)*fwd;
    if(ts<4.2){vec2 sp=P.xz+R.xz*((5.-P.y)/max(R.y,1e-3)),lg=abs(fract(sp/2.4)-.5)*2.4;return vec3(.05,.042,.034)+vec3(.9,.8,.6)*step(length(lg),.09);}
    vec3 qc=P+R*(4.2/fwd);float cuC=fract(dot(qc.xz,T)/5.4);
    if(cuC<.16)return vec3(.11,.10,.09)*(.6+.8*sunOpp)*(.8+.4*vnoise(qc.xz*3.+qc.y));
  }
  vec3 q=P+R*(Dop/fwd);float u=dot(q.xz,T),plot=floor(u/19.),ph=noiseCell(vec2(plot,seed+3.));
  if(q.y>14.+52.*ph||q.y>90.||fract(u/19.)<.07*step(.5,ph)){sky=1.;return vec3(0.);}
  vec3 wc=mix(vec3(.085,.10,.125),vec3(.36,.30,.23),sunOpp)*(.7+.6*noiseCell(vec2(plot,seed+5.)));
  if(q.y<4.5){
    float b=floor(u/5.4),fx=fract(u/5.4),on=step(.42,noiseCell(vec2(b,seed+17.)));
    if(q.y>3.5)return mix(wc*.3,mix(vec3(.3),.3+.3*cos(6.28*(noiseCell(vec2(b,seed+19.))+vec3(0.,.33,.67))),.35),.4)*(.25+.45*on);
    if(fx>.04&&fx<.96&&q.y>.35)return mix(vec3(.02),vec3(.42,.35,.25)*(.35+.65*vnoise(vec2(u*2.3,q.y*1.7)))*(.5+.5*smoothstep(.3,2.5,q.y))*step(.03,abs(fract(fx*3.)-.5)),on);
    return wc*.3;
  }
  float fl=floor(q.y/3.6),fy=fract(q.y/3.6),bw=1.5+1.5*fract(ph*7.),bx=fract(u/bw);
  float win=step(.3,fy)*step(fy,.86)*step(.07,bx)*step(bx,.93),hw=noiseCell(vec2(floor(u/bw),fl+seed));
  wc*=(.85+.15*step(fy,.3))*(1.-.25*step(.86,fy))*(.9+.2*vnoise(vec2(u*.3,q.y*.2)));
  vec3 pane=mix(wc*.25+vec3(.02,.028,.036),vec3(.7,.64,.5),.5*step(.74,hw));
  pane=mix(pane,wc*.8,step(hw,.3)*step(1.-(.3+hw),(fy-.3)/.56)); // a blind part way down
  return mix(wc,pane,win);
}
`;
// The front plane of a kit shop, after the shared fascia, riser and frame code: frame finish, the building's
// own piers and upper band with their conduit and dirt, the shutter, notices on the door glass.
export const shopFront = `
if(hkKit>.5){
  float st=shopState(bay,seed),fb=noiseCell(vec2(bay*1.9,seed+21.));
  vec3 barC=fb<.3?vec3(.40,.41,.42):fb<.62?vec3(.06,.062,.066):fb<.82?vec3(.17,.115,.07):vec3(.52,.51,.47);
  wall=mix(wall,barC*(.8+.3*vnoise(vec2(cu*40.,cy*3.))),bars*box(cu,m,W-m,aa)*box(cy,sill,head,aa));
  float pierM=1.-box(cu,m,W-m,aa),band=step(4.14,cy);
  vec3 stone=glassy?vec3(.10,.10,.105)*(.8+.4*vnoise(vec2(u*3.,y*3.))):hkPier;
  float splash=smoothstep(.75,0.,cy)*(.4+.6*vnoise(vec2(u*7.,cy*5.)));
  stone*=1.-.5*splash;stone=mix(stone,vec3(.16,.13,.10),.35*splash*step(.5,vnoise(vec2(u*23.,cy*31.))));
  if(band>.5){
    float c1=cy-4.34-.012*sin(u*.7),c2=cy-4.43,nr=1.-hkFar;
    stone*=1.-.3*smoothstep(0.,-.22,c1)*step(c1,0.)*vnoise(vec2(u*5.,3.));
    stone=mix(stone,vec3(.33,.34,.35)*(.6+.7*smoothstep(-.014,.014,c1)),line(c1,.014,aa)*nr);
    stone=mix(stone,vec3(.04)+.1*smoothstep(-.009,.009,c2),line(c2,.009,aa)*nr);
    stone=mix(stone,vec3(.42),line(fract(u/.9)-.5,.012,aa/.9)*box(cy,4.31,4.455,aa)*nr);
    stone=mix(stone,vec3(.3,.31,.32)*(.8+.3*step(cy,4.44)),box(cu,.5,.72,aa)*box(cy,4.24,4.47,aa)*nr);
  }
  wall=mix(wall,stone,max(pierM,band));
  float dp=cu-(W-.055);
  if(noiseCell(vec2(bay,seed+31.))>.55)wall=mix(wall,vec3(.2,.22,.2)*(.5+.9*smoothstep(-.03,.03,dp*sl.x))*(1.-.5*line(fract(cy/1.5)-.5,.012,aa/1.5)),line(dp,.03,aa)*(1.-hkFar));
  if(st>1.5&&st<2.5){
    float inS=box(cu,m,W-m,aa)*step(cy,head);
    wall=mix(wall,shopShutter(vec2(cu,cy),noiseCell(vec2(bay,seed+41.)),aa),inS);onGlass*=1.-inS;reveal*=1.-inS;
  }else{
    float nh=noiseCell(vec2(bay,seed+51.));
    float note=(box(cu,3.78,3.98,aa)*box(cy,1.32,1.6,aa)*step(.35,nh)+box(cu,4.62,4.9,aa)*box(cy,1.45,1.55,aa)*step(nh,.6))*(1.-hkFar)*open;
    wall=mix(wall,vec3(.62,.6,.54)*(1.-.35*step(.55,fract(cy*38.))*box(fract(cu*5.),.12,.88,.02)),note);onGlass*=1.-note;reveal*=1.-note;
  }
}
`;
// Behind the glass of a kit shop (inside the glass branch; sets inside).
export const shopInside = `
  float st=shopState(bay,seed),trade=floor(noiseCell(vec2(bay,seed))*10.),on=st<.5?1.:st<1.5?.05:.11;
  bool amber=(trade>.5&&trade<1.5)||(trade>3.5&&trade<4.5)||(trade>5.5&&trade<7.5);
  vec3 lampC=amber?vec3(1.,.76,.47):trade<.5||(trade>4.5&&trade<5.5)||(trade>7.5&&trade<8.5)?vec3(1.,.93,.80):vec3(.92,.97,1.);
  if(hkRooms<.5||hkFar>.98)inside=(on*.35+.03)*lampC;
  else{
    vec3 o=vec3(hit.x,hit.y,0.);vec4 w4=hit.x<3.55?shopWindow(o,rd,bay+seed,trade):vec4(0.);
    if(w4.a>.5)inside=w4.rgb*(on*.92*lampC+.46*dayIn);
    else inside=shopRoom(o,rd,bay+seed,trade,on,dayIn,lampC);
    if(st>2.5){ // the lattice grille, a hand's width behind the glass
      vec2 gp=hit+rd.xy/rd.z*.06;float rowG=floor(gp.y/.09);
      float gm=max(line(fract(gp.y/.09)-.5,.008,aa/.09),line(fract(gp.x/.18+mod(rowG,2.)*.5)-.5,.006,aa/.18))*(1.-smoothstep(.02,.07,aa));
      inside=mix(inside,vec3(.075,.08,.085)*(.25+dayIn),max(gm,.3*smoothstep(.02,.07,aa)));
    }
    inside=mix(inside,(on*.3+.04)*lampC,hkFar);
  }
  inside*=1.+.12*(vnoise(hit*260.)-.5)*(1.-smoothstep(.002,.008,aa))*(1.-hkFar); // nothing in a room is one flat colour
  float film=(.25+.75*vnoise(vec2(us*3.,hit.y*2.)))*smoothstep(sill+.9,sill,hit.y)*.5+.12*vnoise(vec2(us*1.3,hit.y*9.));
  inside*=1.-film;hkDirt=vec3(.15,.14,.12)*film;
`;
