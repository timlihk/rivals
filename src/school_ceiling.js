// The ceilings of the Hillside School rooms and the light fittings set in them, as two branches of the finish
// program (src/school_fit.js FIT_KINDS, kinds 7 and 11). Both are drawn on a flat face and get their depth from
// the way the eye looks up at them (par: metres sideways per metre up along the view ray).
//
// SC_CEIL_GLSL (kind 7): a suspended ceiling of 0.64 m mineral-fibre tiles with dropped (tegular) edges: between two
// tiles lies a channel SC_CEIL.gap wide and SC_CEIL.drop deep with the white tee at its top, so looking straight
// up a joint shows the tee and at a slant the shadowed edge of the tile behind it. Tiles differ in tone, a few
// lots have yellowed, a few were replaced, and water has stained some from above. What is fixed in the ceiling
// stands on the tile grid in the bays the lamps leave free (a lamp takes tiles 2 and 3 of every fifth row):
// sprinkler heads on a 3.2 m grid (plate, frame and deflector hanging below the tile), smoke detectors, supply
// diffusers with blades that show their lit or their dark side, and an air-conditioning cassette that stands
// proud of the tiles every 6.4 m. Over the halls and the atrium the face is a profiled steel deck.
//
// SC_TROFFER_GLSL (kind 11): a recessed 1.2 x 0.6 m louvre fitting: a white frame, two lamp bays with cross
// blades every 75 mm standing 45 mm deep under two tubes. From below the tubes show between the blades; at a
// slant the blades hide them, so a far fitting is a dimmer striped panel and never a flat glowing card. A
// fitting that is out shows the same louvre in the room's own light.
export const SC_CEIL = { tile: 0.64, gap: 0.026, drop: 0.009, sprinkler: 0.045, cassette: 0.028 };

const f = (v) => { const s = String(+(+v).toFixed(4)); return s.includes('.') ? s : s + '.'; };
const C = SC_CEIL;

// Where the fixed things stand, as tile indices modulo 5 (the shader and the tests share these).
export const SC_CEIL_SLOTS = { sprinkler: [0, 0], detector: [4, 4], diffuser: [0, 2], cassetteEvery: 10 };
const S = SC_CEIL_SLOTS;

export const SC_CEIL_GLSL = `
else if(pt<7.5){
if(nwPos.y>18.||nwPos.z>20.){float rb=abs(fract(nwPos.x/.2)-.5),rw=pf(vec2(nwPos.x*.6,nwPos.z*.21)+3.);
base=diffuseColor.rgb*(.70+.32*smoothstep(.1,.3,rb))*(.92+.1*ph(vec2(floor(nwPos.x/.2),3.)))*(.9+.16*rw);
base*=1.-.3*(1.-smoothstep(.0,.012,abs(fract(nwPos.z/3.2+.5)-.5)*3.2))*(1.-smoothstep(.02,.08,nwPix));
nwRough=.62;nwHt=0.;}
else{
vec3 cv=normalize(nwPos-cameraPosition);vec2 par=cv.xz/max(cv.y,.07);
vec2 tq=(nwPos.xz+vec2(.32,0.))/${f(C.tile)},ti=floor(tq),ts=(fract(tq)-.5)*${f(C.tile)},tf=abs(ts),m5=mod(ti,5.);
float h1=ph(ti+nwP.w*17.),h2=ph(ti*1.3+41.),near=1.-smoothstep(.008,.03,nwPix),mid=1.-smoothstep(.03,.14,nwPix);
float fis=smoothstep(.60,.82,pn(nwPos.xz*vec2(170.,60.)+ti*9.))*nwNear;
vec3 tile=diffuseColor.rgb*(.915+.10*h1)*(1.-.17*fis);
tile*=mix(vec3(1.),vec3(1.,.98,.93),step(.62,ph(floor(ti/3.)+nwP.w*5.))*(.4+.6*h2));
tile*=1.+.06*step(.95,h2);
if(ph(floor(ti/3.)+nwP.w*3.)>.955){vec2 sc2=(tq-(floor(ti/3.)*3.+1.5))/1.5;float sn=pf(nwPos.xz*2.3+nwP.w*7.)-.34*dot(sc2,sc2),stn=smoothstep(.40,.47,sn);
tile=mix(tile,tile*vec3(.90,.83,.68),stn*(.35+.3*pf(nwPos.xz*9.)));tile=mix(tile,tile*vec3(.74,.62,.44),stn*(1.-smoothstep(.47,.53,sn))*.55);}
base=tile;
bool lampT=m5.y>1.5&&m5.y<2.5&&m5.x>1.5&&m5.x<3.5;
if(!lampT&&near>.01){
if(m5.x<.5&&m5.y<.5){vec2 hd=par*${f(C.sprinkler)};float r=length(ts),tS=clamp(dot(ts,hd)/max(dot(hd,hd),1e-6),0.,1.),stem=length(ts-hd*tS),rh=length(ts-hd);
vec3 b2=mix(base,vec3(.70,.71,.72)*(.82+.25*smoothstep(.018,.034,r)),step(r,.037));
b2=mix(b2,b2*.72,step(.037,r)*smoothstep(.06,.037,length(ts-hd*.5)));
b2=mix(b2,vec3(.52,.44,.30),step(stem,.0075));b2=mix(b2,vec3(.74,.10,.07),step(length(ts-hd*.55),.0065));
b2=mix(b2,vec3(.66,.67,.68)*(.75+.35*step(.5,fract(atan(ts.y-hd.y,ts.x-hd.x)*1.9))),step(rh,.019));
base=mix(base,b2,near);}
else if(m5.x>3.5&&m5.y>3.5&&h2>.45){vec2 hd=par*.032;float r=length(ts),rh=length(ts-hd),tS=clamp(dot(ts,hd)/max(dot(hd,hd),1e-6),0.,1.),body=length(ts-hd*tS);
vec3 b2=mix(base,vec3(.86,.86,.84),step(r,.062));b2=mix(b2,vec3(.80,.80,.78)*(.8+.2*tS),step(body,.05));
b2=mix(b2,vec3(.90,.90,.88),step(rh,.05));b2*=1.-.55*step(abs(rh-.034),.004);b2=mix(b2,vec3(.8,.1,.06),step(length(ts-hd-vec2(.02,0.)),.004));
base=mix(base,b2,near);}
else if(m5.x<.5&&m5.y>1.5&&m5.y<2.5){
if(mod(ti.x,${f(S.cassetteEvery)})<.5&&mod(ti.y,${f(S.cassetteEvery)})<2.5){vec2 q2=ts-par*${f(C.cassette)},a2=abs(q2);float lv=max(a2.x,a2.y);
vec3 pan=vec3(.85,.85,.82)*(.96+.04*h1);
float slot=step(abs(lv-.255),.022)*step(min(a2.x,a2.y),.19);pan=mix(pan,vec3(.10,.10,.11)+.18*step(abs(lv-.262),.006),slot);
float gr=step(lv,.185);pan=mix(pan,vec3(.80,.80,.77)*(.45+.55*step(.45,fract(q2.x/.0125))),gr);pan*=1.-.5*step(abs(lv-.19),.004);
pan=mix(pan,vec3(.2,.7,.3),step(length(q2-vec2(.2,.2)),.005));
vec3 b2=lv<.3?pan:(max(tf.x,tf.y)<.3?vec3(.55,.55,.53):base);base=mix(base,b2,near);}
else if(h2>.42){float lv=max(tf.x,tf.y),rg=fract(lv/.052);vec2 od=tf.x>tf.y?vec2(sign(ts.x),0.):vec2(0.,sign(ts.y));
float fc=dot(od,par)/(1.+length(par));
vec3 dif=vec3(.87,.87,.85)*(.62+.38*smoothstep(.18,.5,rg))*(1.+.3*fc);dif*=1.-.7*smoothstep(.28,.04,rg)*(.62-.38*fc);
dif=mix(dif,vec3(.84,.84,.82),step(lv,.05));
base=mix(base,mix(dif,vec3(.88,.88,.86),step(.283,lv)),step(lv,.3)*near);}
}}
// the joints: a channel between two tiles, the tee at its top
vec2 w=ts-sign(ts)*${f(C.tile / 2)},w2=w+par*${f(C.drop)},px=fwidth(tq)*${f(C.tile)}+1e-5;
vec2 cov=clamp((${f(C.gap / 2)}-abs(w))/px+.5,0.,1.),fl=step(abs(w2),vec2(${f(C.gap / 2)}));
float chan=max(cov.x,cov.y),tee=cov.x>cov.y?fl.x:fl.y;
vec3 jc=mix(tile*.36,vec3(.90,.90,.88)*(.70+.22*smoothstep(${f(C.gap / 2)},.0,cov.x>cov.y?abs(w2.x):abs(w2.y))),tee);
vec3 farC=base*(1.-.11*smoothstep(.22,.32,max(tf.x,tf.y))*mid);
base=mix(farC,mix(base,jc,chan),near);
nwRough=.9;nwHt=0.;}}
`;

export const SC_TROFFER_GLSL = `
else if(pt<11.5){vec3 cv=normalize(nwPos-cameraPosition);vec2 par=cv.xz/max(cv.y,.07);
float K=scLampK(floor(nwPos.xz/3.2)*3.2+1.6)*mix(1.,scWx.w*1.12,scWx.y);
vec2 e=min(L,vec2(Lw,.6)-L);float fr=step(min(e.x,e.y),.022),near=1.-smoothstep(.010,.034,nwPix);
vec2 dA=par*.045,T=L+par*.06;float cx=L.x/.075,by=(L.y-.022)/.278;
float hitX=step(.5,abs(floor(cx)-floor((L.x+dA.x)/.075))),hitY=step(.5,abs(floor(by)-floor((L.y+dA.y-.022)/.278)));
float ty=fract((T.y-.022)/.278)-.5,tube=exp(-ty*ty/.0042),hb=ph(vec2(floor(cx),floor(by)+sd*9.));
float open=(1.-hitX)*(1.-hitY),lum=mix((.46+.16*hb)*mix(1.,.78,hitY*(1.-hitX)),mix(.62-.3*abs(ty),2.7,tube),open);
float thin=step(min(fract(cx),1.-fract(cx)),.02)+step(min(fract(by),1.-fract(by)),.012);lum*=1.-.45*min(thin,1.)*open;
float seen=clamp(1.-abs(dA.x)/.075,0.,1.)*clamp(1.-abs(dA.y)/.278,0.,1.);
lum=mix(mix(.55,1.05,seen),lum,near);
base=mix(vec3(.50,.51,.52)*(.45+.4*min(lum,1.2)),vec3(.86,.86,.84),fr);
totalEmissiveRadiance+=vec3(1.,.975,.92)*(1.85*K*lum*(1.-fr));nwRough=mix(.3,.45,fr);nwHt=0.;}
`;
