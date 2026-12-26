// Fittings of the Hillside School rooms that are drawn by the finish program (scprop of
// src/school_surface.js) on a plain panel, so they cost two triangles each and no material of their own.
// A panel made by fitPanel() carries in its texture coordinates: metres across and up it, its width, which
// fitting it is (FIT) and a number of its own (0-15) that varies it. The kinds:
//   board     a marker board 1.2 m high in an aluminium frame with a pen tray: what the cloth left of rows
//             of writing, a pair of axes with a curve, a circle and a triangle (no words)
//   pin       a felt pin board 1.0 m high with plain paper sheets (rules for text, a grey heading, a block)
//   pane      a window seen from the room: sky, cloud, sun glare, sea or hill, tree crowns and far blocks by the
//             view direction, dirt at the frame and dust on the glass (its frame, mullions and transom are
//             built: src/school_winframe.js; the obscured glass and the rooflight still draw their own), the roller
//             blinds the sunlight code also knows; variants: 1 hall clerestory, 2 obscured glass, 3 rooflight
//   locker    a bank of lockers 1.9 m high: two tiers of doors 0.3 m wide with louvres, a hasp, a blank
//             number plate, dents and scratches
//   books     shelves of book spines 0.48 m apart
//   lamp      the diffuser of the one corridor fitting that flickers (src/school_light.js SC_FLICKER)
//   door      a shut classroom door 2.4 m high in a painted frame: veneer, vision panel, kick plate, lever
//             (the frame, the lever, the glazing bead and the closer are also built: src/school_doorfit.js)
//   frame     the paint of that built door frame
//   sheet     an A4 sheet of ruled paper with a heading and a pin (built standing off a pin board: src/school_doorfit.js)
// The ceiling (kind 7, a material of its own) is a suspended grid of 0.64 m tiles laid out so that every
// light fitting takes the place of two tiles.
import * as THREE from 'three';
import { SC_CEIL_GLSL, SC_TROFFER_GLSL } from './school_ceiling.js';

export const FIT = { board: 4, pin: 5, pane: 6, ceil: 7, locker: 8, books: 9, door: 10, lamp: 11, vend: 12, alu: 13, frame: 14, sheet: 15 };
// The built frame of a marker board or a pin board: bars SC_FRAME.w wide standing SC_FRAME.d off the wall round
// the panel (which draws its own face inside them), and under a marker board a pen tray SC_FRAME.tray deep.
export const SC_FRAME = { w: 0.03, d: 0.032, tray: 0.075 };
const PACK = 16;

// A panel facing n ([nx, ny, nz], axis-aligned) with its lower-left corner (seen from the front) at p0,
// `right` and `up` unit axes, w x h metres.
export function fitPanel(kind, p0, right, up, w, h, id = 0) {
  const g = new THREE.BufferGeometry(), c = (a, b) => [p0[0] + right[0] * a + up[0] * b, p0[1] + right[1] * a + up[1] * b, p0[2] + right[2] * a + up[2] * b];
  const n = [right[1] * up[2] - right[2] * up[1], right[2] * up[0] - right[0] * up[2], right[0] * up[1] - right[1] * up[0]];
  const u0 = PACK * Math.round(w * 4), v0 = PACK * (kind + PACK * (id & 15));
  g.setAttribute('position', new THREE.Float32BufferAttribute([...c(0, 0), ...c(w, 0), ...c(w, h), ...c(0, h)], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([...n, ...n, ...n, ...n], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u0 + w, v0, u0 + w, v0 + h, u0, v0 + h], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}
// On a wall: (x, z) on the wall face, y0 the bottom, centred along the wall; n = [nx, nz] the way it faces.
export function wallFit(b, mat, kind, x, y0, z, w, h, n, id = 0, off = 0.012) {
  const right = [-n[1], 0, n[0]].map((v) => -v), px = x + n[0] * off - right[0] * w / 2, pz = z + n[1] * off - right[2] * w / 2;
  b.add(mat, fitPanel(kind, [px, y0, pz], right, [0, 1, 0], w, h, id));
  if (kind === FIT.board || kind === FIT.pin) fitFrame(b, mat, [px - n[0] * off, y0, pz - n[1] * off], right, [n[0], 0, n[1]], w, h, kind === FIT.board);
}

// A box on a wall in the fittings' aluminium, without its back: o the wall point at its lower left, R along the
// wall, N out of it; u0..u1 along, v0..v1 up, 0..d out.
export function aluBox(b, mat, o, R, N, u0, u1, v0, v1, d, kind = FIT.alu) {
  const at = (u, v, e) => [o[0] + R[0] * u + N[0] * e, o[1] + v, o[2] + R[2] * u + N[2] * e], Y = [0, 1, 0], nN = [-N[0], 0, -N[2]];
  b.add(mat, fitPanel(kind, at(u0, v0, d), R, Y, u1 - u0, v1 - v0));        // front
  b.add(mat, fitPanel(kind, at(u0, v0, 0), R, N, u1 - u0, d));              // underside
  b.add(mat, fitPanel(kind, at(u0, v1, 0), N, R, d, u1 - u0));              // top
  b.add(mat, fitPanel(kind, at(u0, v0, 0), N, Y, d, v1 - v0));              // left
  b.add(mat, fitPanel(kind, at(u1, v0, d), nN, Y, d, v1 - v0));             // right
}
export function fitFrame(b, mat, o, R, N, w, h, tray) {
  const F = SC_FRAME;
  aluBox(b, mat, o, R, N, 0, w, 0, F.w, F.d); aluBox(b, mat, o, R, N, 0, w, h - F.w, h, F.d);
  aluBox(b, mat, o, R, N, 0, F.w, F.w, h - F.w, F.d); aluBox(b, mat, o, R, N, w - F.w, w, F.w, h - F.w, F.d);
  if (tray) aluBox(b, mat, o, R, N, 0.2, w - 0.2, -0.012, 0.012, F.tray);
}

// Unpacks a panel (nwP.x < 0) into pt (kind), sd (its number, 0..1), L (metres on the panel) and Lw (width).
export const FIT_HEAD = `float pt=nwP.x,sd=nwP.w,Lw=0.;vec2 L=nwUV;
if(pt<0.){float pk=floor(nwUV.y/16.);pt=mod(pk,16.);sd=floor(pk/16.)/16.;Lw=floor(nwUV.x/16.);L=nwUV-16.*vec2(Lw,pk);Lw*=.25;}`;

export const FIT_KINDS = `
else if(pt<4.5){vec2 e=min(L,vec2(Lw,1.2)-L);float fr=step(min(e.x,e.y),.026),tray=step(L.y,.07)*step(.2,L.x)*step(L.x,Lw-.2);
float wipe=pf(L*vec2(1.1,2.3)+sd*40.),arc=pf(vec2(length(L-vec2(Lw*.3,-.6))*3.,sd*9.)+L*.4),rid=floor(L.y/.11),row=fract(L.y/.11);
float tx=step(.25,row)*step(row,.6)*step(.42,pn(vec2(L.x*36.,rid*7.+sd*50.)))*smoothstep(.5,.56,pf(vec2(L.x*.8+rid*3.,rid*.35+sd*20.)))*step(L.x,Lw*.58)*step(.25,L.y);
vec2 dq=L-vec2(Lw*.68,.3);float ax=max(step(abs(dq.x),.004)*step(0.,dq.y)*step(dq.y,.6),step(abs(dq.y),.004)*step(0.,dq.x)*step(dq.x,.8));
float cv=step(abs(dq.y-.06-.75*dq.x*dq.x),.005)*step(0.,dq.x)*step(dq.x,.8);
vec2 cq=L-vec2(Lw*.62+.15*sd,.82),tq=L-vec2(Lw*.84,.78);float sh=max(step(abs(length(cq)-.15),.004),step(abs(max(abs(tq.x)*1.73+tq.y,-tq.y-.1)-.12),.004));
float ink=max(max(ax,cv),max(sh,tx))*(.2+.8*smoothstep(.38,.62,wipe));
base=vec3(.86,.87,.86)*(.94+.06*wipe)*(1.-.07*smoothstep(.5,.72,arc));
base=mix(base,mix(vec3(.10,.16,.42),vec3(.46,.12,.10),step(.6,fract(rid*.37+sd*3.))),ink*.42);
base=mix(base,vec3(.60,.61,.62)*(.8+.3*step(.012,min(e.x,e.y))),max(fr,tray));nwRough=mix(.14+.3*smoothstep(.4,.7,arc),.38,max(fr,tray));nwHt=0.;}
else if(pt<5.5){vec2 e=min(L,vec2(Lw,1.)-L);float fr=step(min(e.x,e.y),.02);
vec3 felt=mix(vec3(.13,.21,.27),vec3(.30,.22,.14),step(.5,fract(sd*7.3)))*(.8+.4*pn(L*300.));
vec2 g=(L-vec2(.05,.03))/vec2(.27,.47),ci=floor(g);float h1=ph(ci+sd*91.),h2=ph(ci*1.7+sd*33.+5.),a=(h2-.5)*.14;
vec2 f=(fract(g)-.5)*vec2(.27,.47)+(vec2(h2,h1)-.5)*vec2(.03,.10);f=mat2(cos(a),sin(a),-sin(a),cos(a))*f;
vec2 hs=h1>.82?vec2(.148,.105):vec2(.105,.148);float on=step(.26,h1)*step(L.x,Lw-.06)*step(.05,L.x);
felt*=1.-.5*on*step(max(abs(f.x-.007)-hs.x,abs(f.y+.009)-hs.y),0.);
float pa=on*step(max(abs(f.x)-hs.x,abs(f.y)-hs.y),0.),ry=hs.y-f.y,rl=floor(ry/.013);
vec3 paper=mix(vec3(.84,.84,.81),.70+.13*cos(6.283*(h2+vec3(0.,.33,.67))),step(.74,h2))*(.93+.07*pn(f*60.))*(1.-.1*smoothstep(.02,.0,hs.x-abs(f.x)));
float rule=step(.045,ry)*step(ry,hs.y*2.-.02)*step(fract(ry/.013),.3)*step(abs(f.x),hs.x-.016)*step(f.x,hs.x*(1.6*pn(vec2(rl*3.7,h1*50.))-.45));
float head=step(.014,ry)*step(ry,.03)*step(abs(f.x),hs.x*.6),blk=step(.62,h2)*step(abs(f.x),hs.x*.72)*step(abs(f.y+.03),hs.y*.33);
paper=mix(paper,vec3(.22,.24,.27),max(rule*(1.-blk)*.5,head*.8));paper=mix(paper,.42+.2*cos(6.283*(h1*3.+vec3(.1,.45,.8))),blk*.6);
base=mix(felt,paper,pa);base=mix(base,mix(vec3(.62,.12,.09),vec3(.12,.25,.5),step(.5,h2)),on*step(length(f-vec2(0.,hs.y-.011)),.0055));
base=mix(base,vec3(.58,.59,.60),fr);nwRough=mix(.85,.4,fr);nwHt=.0015*pa*nwNear;}
else if(pt<6.5){vec3 d=normalize(nwPos-cameraPosition);float vk=floor(sd*16.+.2),u=abs(nwN.x)>.5?nwPos.z:nwPos.x,H=vk>.5?2.:1.9;
float sg=max(dot(d,nwSun),.0001),az=atan(d.x,d.z),south=smoothstep(-.25,.25,d.z);
vec3 sky=mix(vec3(.98,.94,.86),vec3(.30,.50,.92),sqrt(clamp(d.y,.0001,1.)));
sky=mix(sky,vec3(1.18,1.14,1.06),.52*smoothstep(.45,.75,pf(d.xz/(abs(d.y)+.26)*1.15+3.)));
sky+=vec3(1.,.78,.48)*(pow(sg,8.)*.5+pow(sg,160.)*4.5)*scWx.x;
float rdg=mix(.02+.05*pf(vec2(az*3.,1.))+.16*smoothstep(.1,-.6,d.z)*(.5+.9*pf(vec2(az*2.+5.,2.))),.014+.034*pf(vec2(az*2.4+1.,3.)),south);
vec3 sea=mix(mix(vec3(.58,.67,.75),vec3(.42,.54,.64),clamp(-d.y*3.2,0.,1.)),vec3(.64,.70,.76),smoothstep(-.003,.005,d.y)*smoothstep(rdg+.004,rdg-.010,d.y));
vec3 land=mix(vec3(.18,.28,.15)*(.65+.7*pf(vec2(az*9.,d.y*28.))),sea,south);
vec3 view=mix(mix(land,vec3(.82,.86,.90),.36),sky,smoothstep(rdg-.006,rdg+.006,d.y));
float tc=floor(az*8.),tw=step(.72,ph(vec2(tc,3.)))*step(rdg-.02,d.y)*step(d.y,.025+.20*ph(vec2(tc,8.)))*step(abs(fract(az*8.)-.5),.22+.12*ph(vec2(tc,5.)));
view=mix(view,vec3(.68,.72,.76)*(.90+.10*step(.45,fract(d.y*80.)))*(.8+.25*sg),tw*(1.-south*.65)*.55);
{float aw=fwidth(d.y)+.0008;
for(int i=0;i<2;i++){float fi=float(i),zs=mix(1.,.6,fi);
float hN=pn(vec2(az*13.*zs+fi*9.,2.))*.58+pn(vec2(az*39.*zs,5.+fi))*.30+pn(vec2(az*120.*zs,7.))*.12;
vec4 cc=scCell(vec2(az,d.y*1.2)*mix(120.,62.,fi)+fi*13.);
float top=mix(-.032,.030,hN)*(1.-.5*south)-.014-fi*(.056-.022*south)+.006*(cc.w-.5)-.010*smoothstep(.1,.45,cc.z);
float tm=smoothstep(top+aw,top-aw,d.y),lt=clamp(.5-cc.y*1.3-cc.x*.5*sign(nwSun.x*d.z-nwSun.z*d.x),0.,1.),dn=clamp((top-d.y)/.07,0.,1.);
vec3 crown=mix(vec3(.022,.042,.022),vec3(.125,.175,.07),lt*(1.-.6*smoothstep(.12,.5,cc.z)))*(.72+.5*cc.w)*(.7+.55*sg)*(1.-.4*dn);
crown=mix(crown,crown*vec3(1.3,1.18,.7),step(.86,cc.w));
view=mix(view,mix(crown,vec3(.52,.58,.62),mix(.40,.13,fi)),tm);}}
float pc=abs(fract(u/1.35+.5)-.5)*1.35,mull=1.-smoothstep(.022,.026+nwPix,pc),bar=0.,edge=min(pc-.025,min(L.y,H-L.y));
if(vk>2.5){vec2 g=abs(fract(nwPos.xz/1.2+.5)-.5)*1.2;view=sky*.92;mull=1.-smoothstep(.022,.026+nwPix,min(g.x,g.y));edge=min(g.x,g.y)-.025;}
else if(vk>1.5){view=vec3(.95,1.02,1.08)*(.75+.25*pf(L*2.))*(1.-.22*step(abs(fract(L.x/.025)-.5),.06)-.22*step(abs(fract(L.y/.025)-.5),.06));H=99.;edge=.2;mull=1.-smoothstep(.016,.02+nwPix,abs(fract(L.x/.9)-.5)*.9);}
else{bar=(1.-smoothstep(.016,.02+nwPix,abs(L.y-H+.55)))*step(vk,.5);
float drop=scBlind(floor(u/1.35))*H,bl=step(H-drop,L.y);
view=mix(view,vec3(1.02,.94,.76)*(.72+.12*pn(vec2(u*380.,L.y*90.)))*(1.-.5*step(L.y,H-drop+.035)),bl);}
view*=1.-.42*smoothstep(.018,.0,edge)-.05*pf(vec2(u*2.5,nwPos.y*.6));
view=mix(view,vec3(.62,.66,.72)*(.88+.16*pf(vec2(u*22.,L.y*1.2))),scWx.y*.80);
view=mix(view,vec3(.74,.73,.69),.11*pf(vec2(u*44.,L.y*2.2))*smoothstep(.3,.8,pf(vec2(u*1.3,L.y*.7)+sd*9.))+.14*smoothstep(.28,.0,L.y)*pf(vec2(u*9.,L.y*6.)));
float fm=vk>1.5?max(mull,bar):0.;base=vec3(.30,.32,.34)*fm;totalEmissiveRadiance+=view*view*(1.-fm)*.95*mix(1.,.80,scWx.y);nwRough=.20;nwHt=0.;}
` + SC_CEIL_GLSL + `else if(pt<8.5){vec2 g=vec2(L.x/.3,L.y/.95),ci=floor(g),f=fract(g)*vec2(.3,.95);float h1=ph(ci+sd*71.),h2=ph(ci*2.3+sd*13.+9.);
float gap=max(step(min(f.x,.3-f.x),.003),step(min(f.y,.95-f.y),.004));
float lou=step(.72,f.y)*step(f.y,.86)*step(.05,f.x)*step(f.x,.25)*step(.5,fract(f.y/.028)),pl=step(abs(f.x-.15),.035)*step(abs(f.y-.64),.016);
float hasp=step(abs(f.x-.262),.012)*step(abs(f.y-.47),.04),lock=step(length(f-vec2(.262,.47)),.007);
vec2 dc=f-vec2(.08+.14*h1,.2+.4*h2);float dent=step(.55,h2)*exp(-dot(dc,dc)/(.002+.004*h1));
float scr=smoothstep(.78,.84,pf(L*vec2(4.,30.)+sd*5.))*smoothstep(.5,.7,pf(L*.9+3.));
base=mix(vec3(.24,.37,.46),vec3(.30,.42,.50),h1)*(.9+.2*pf(L*1.7))*(1.-.3*exp(-L.y/.12)*pf(L*vec2(7.,1.)+2.));
base=mix(base,base*1.5+.05,scr*.35*nwNear);base*=(1.-.75*gap)*(1.-.6*lou)*(1.-.25*dent);
base=mix(base,vec3(.72,.73,.70),pl);base=mix(base,vec3(.55,.56,.58),hasp);base*=1.-.8*lock;
nwRough=.42+.2*scr-.1*dent;nwHt=(-.006*dent-.002*lou+.001*pl)*nwNear;}
else if(pt<9.5){float sy=L.y-.12,row=floor(sy/.48),fy=sy-row*.48,gx=L.x/.036+.3*sin(L.x*29.+row*7.+sd*40.)+.42*sin(L.x*11.3+row*3.7+sd*17.),bi=floor(gx);
float h1=ph(vec2(bi,row+sd*31.)),h2=ph(vec2(bi*1.7+3.,row*5.+sd*7.)),h3=ph(vec2(bi*3.1+7.,row*2.+sd*3.)),run=pf(vec2(L.x*1.4+row*5.,row+sd*9.));
// books of one height stand together in runs, with now and then a gap where some are out and the next ones lean
float bh=.2+.07*run+.07*h2*h2,gone=step(.80,pf(vec2(L.x*2.3+row*13.+sd*5.,row*3.)))*step(.45,h3),gapb=step(abs(fract(gx)-.5),.46);
float bk=step(fy,bh)*step(.03,fy)*step(.05,h1)*(1.-gone)*step(0.,sy)*step(.03,L.x)*step(L.x,Lw-.03);
float rnd=sqrt(max(sin(fract(gx)*3.1416),0.)),cloth=pn(vec2(gx*9.,fy*140.));   // a spine is rounded: lit on its crown, dark in the joint to the next
// library bindings: mostly dark cloth (maroon, navy, bottle green, brown, black), some cream and paper spines, a few bright
float hq=h1*5.;vec3 dk=hq<1.?vec3(.20,.045,.04):hq<2.?vec3(.045,.07,.17):hq<3.?vec3(.05,.13,.07):hq<4.?vec3(.16,.10,.05):vec3(.06,.06,.065),br=mix(vec3(.4),.34+.2*cos(6.283*(h1*5.+vec3(0.,.25,.5))),.6);
vec3 sp=h2<.6?dk*(.7+.9*h3):h2<.82?mix(vec3(.50,.45,.36),vec3(.62,.60,.54),h3):br*(.6+.5*h3);
sp*=(.38+.62*rnd)*(.92+.16*cloth)*(.72+.28*smoothstep(.0,.10,bh-fy));
// the title down the spine (broken lettering in gilt or black), a rule above and below it on some
{float tx=abs(fract(gx)-.5),t0=bh*.42,t1=bh*(.78-.12*h3),ink=step(tx,.13)*step(t0,fy)*step(fy,t1)*step(.42,pn(vec2(bi*7.+floor(fy*260.)*.37,row+sd*3.)))*step(.25,h3)*nwNear;
float rule=step(tx,.4)*(step(abs(fy-bh*.86),.0022)+step(abs(fy-bh*.34),.0022))*step(.55,h1)*nwNear;
vec3 gilt=dot(sp,vec3(.33))>.22?vec3(.06,.05,.05):vec3(.62,.50,.26);sp=mix(sp,gilt*(.5+.5*rnd),max(ink*.8,rule*.7));}
// the shelf mark: a white label at the same height on nearly every spine
sp=mix(sp,vec3(.80,.79,.74)*(.45+.55*rnd)*(1.-.5*step(abs(fy-.0745),.004)*step(abs(fract(gx)-.5),.3)),step(abs(fy-.073),.02)*step(.14,h3)*gapb);
float shf=step(fy,.03)+step(sy,0.);base=mix(mix(vec3(.05,.045,.04),sp,bk),diffuseColor.rgb*(.7+.4*pf(L*vec2(2.,30.))),min(shf,1.));
nwRough=.45+.3*h1;nwHt=.006*bk*rnd*nwNear;}
else if(pt<10.5){float fw=.07;vec2 e=min(L,vec2(Lw,2.4)-L);float fr=step(min(e.x,L.y<.2?9.:e.y),fw),gp=step(abs(min(e.x,e.y+step(L.y,.2))-fw-.004),.004);
float grn=pf(vec2(L.x*24.,L.y*1.1)+sd*30.),fb=pn(vec2(L.x*300.,L.y*8.));
base=mix(vec3(.50,.36,.22),vec3(.60,.45,.29),sd)*(.68+.5*grn)*(.92+.16*fb);
vec2 vq=L-vec2(Lw-fw-.32,1.45);float vis=step(abs(vq.x),.09)*step(abs(vq.y),.42),vfr=step(abs(vq.x),.115)*step(abs(vq.y),.445)-vis;
base=mix(base,vec3(.04,.06,.07)+.1*step(abs(vq.x+vq.y*.3-.05),.03),vis);base=mix(base,vec3(.45,.46,.47),vfr);
base=mix(base,vec3(.62,.63,.64)*(.8+.3*pn(L*vec2(4.,200.))),step(L.y,.26)*step(fw+.01,e.x));
vec2 hq=L-vec2(Lw-fw-.1,1.04);base=mix(base,vec3(.66,.67,.68),step(abs(hq.x+.05),.065)*step(abs(hq.y),.011)+step(length(hq),.028));
base=mix(base,vec3(.80,.80,.76),step(abs(L.x-Lw*.5),.07)*step(abs(L.y-1.72),.035));
base=mix(base,vec3(.36,.44,.48)*(.9+.2*pf(L*3.)),fr);base*=1.-.8*gp*(1.-fr);
nwRough=mix(.42,.5,fr)-.2*vis;nwHt=0.;}
` + SC_TROFFER_GLSL + `else if(pt<12.5){vec2 e=min(L,vec2(Lw,1.72)-L);float fr=step(min(e.x,e.y),.032);
float win=step(.06,L.x)*step(L.x,.58)*step(.66,L.y)*step(L.y,1.58);
float sl=clamp(floor((L.y-.66)/.23),0.,3.),fy=fract((L.y-.66)/.23),bx=floor((L.x-.06)/.086),fx=fract((L.x-.06)/.086);
float h1=ph(vec2(bx+sl*7.,sd*43.+3.)),can=win*step(.20,fx)*step(fx,.80)*step(.16,fy)*step(fy,.72);
vec3 ccol=(.18+.28*fract(h1*vec3(3.1,7.3,11.7)+sd*3.))*(.5+.5*sin(max(fx,0.)*3.14159));
vec3 disp=mix(vec3(.025,.03,.04),ccol,can);disp=mix(disp,vec3(.42,.44,.48),win*step(fy,.10));
float gl=win*(.06+.10*smoothstep(.0,.5,abs(L.x-.32)));
float pad=step(.62,L.x)*step(L.x,.78),key=pad*step(.84,L.y)*step(L.y,1.10)*step(fract((L.x-.62)/.04),.65)*step(fract((L.y-.84)/.05),.65);
float lcd=pad*step(1.16,L.y)*step(L.y,1.23),chute=step(.08,L.x)*step(L.x,.62)*step(.12,L.y)*step(L.y,.42);
base=mix(diffuseColor.rgb*(.88+.12*m1),vec3(.12,.13,.15),pad*step(.55,L.y)*step(L.y,1.42));
base=mix(base,disp,win);base=mix(base,vec3(.24,.26,.28),fr);
base=mix(base,vec3(.55,.57,.60),key);base=mix(base,vec3(.06,.16,.20),lcd);
base=mix(base,vec3(.03,.033,.036)*(1.+.45*step(.39,L.y)),chute);
totalEmissiveRadiance+=(disp*.28+vec3(.16,.22,.26)*gl)*win*mix(1.,scWx.w*.70,scWx.y)+vec3(.10,.32,.38)*lcd*.28;
nwRough=mix(.38,.10,win);nwRough=mix(nwRough,.75,chute);nwHt=-.003*chute*nwNear;}
else if(pt<13.5){float br=pn(vec2(nwSt.x*5.,nwPos.y*420.)+nwPos.zx*3.);base=vec3(.60,.61,.62)*(.84+.22*br)*(.9+.14*pf(nwSt*2.1));nwRough=.30+.12*br;nwHt=0.;}
else if(pt<14.5){base=vec3(.36,.44,.48)*(.9+.2*pf(nwSt*3.));nwRough=.5;nwHt=0.;}
else if(pt<15.5){float ln=step(.03,L.y)*step(L.y,.235)*step(.02,L.x)*step(L.x,.19)*step(fract(L.y/.0125),.14)*step(ph(vec2(floor(L.y/.0125),sd*91.)),.8);
float hd=step(.25,L.y)*step(L.y,.268)*step(.02,L.x)*step(L.x,.07+.1*sd);
base=mix(vec3(.87,.86,.81),.84+.1*cos(6.283*(sd*3.+vec3(0.,.3,.6))),step(.5,fract(sd*7.)))*(.94+.08*pf(L*9.));
base=mix(base,vec3(.25,.27,.32),ln*.7);base=mix(base,vec3(.2,.22,.3),hd);base=mix(base,vec3(.7,.12,.1),step(length(L-vec2(.105,.285)),.007));nwRough=.8;nwHt=0.;}`;
