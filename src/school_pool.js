// The learner pool of Hillside School's pool hall: the water (SC_POOL_GLSL, the end of the scpool body of
// src/school_surface.js), the wet tiles round it (SC_POOL_DECK_GLSL, in the scpavein body) and the lane ropes.
// Drawn only: the basin, its depth and the deck are the solids src/school_rooms.js makes.
//
// The water is 0.3 m deep over a pale blue mosaic with dark lane lines. Its surface is never still: two slow
// swells cross each other and a fine chop rides on them (left out where it is smaller than a pixel). What is seen
// in it at a point is, by the Fresnel share of the rippled surface: from above the bottom, pushed away along the
// view and bent by the ripples, tinted by the length of water looked through and lit by the hall's light with the
// net of light the ripples focus on it (scCau: strong where the sun reaches the water, faint under the lamps);
// at a slant the hall, i.e. the clerestory (scWinAt), the roof fittings, the roof steel and the lane ropes,
// each found where the mirrored ray meets it, so they wobble with the surface.
import { cylGeo, place } from './geo.js';
import { SC_HALL } from './school_config.js';

const P = SC_HALL.pool, [X0, X1, Z0, Z1] = P.rect, LANE = (Z1 - Z0) / P.lanes;
// The ropes: floats SC_ROPE.piece long from SC_ROPE.x0, the first and last SC_ROPE.ends of each rope in one colour.
export const SC_ROPE = { r: 0.055, piece: 0.5, gap: 0.03, x0: X0 + 0.2, n: Math.floor((X1 - X0 - 0.3) / 0.5), ends: 4, lift: 0.02 };
const f = (v) => { const s = String(+(+v).toFixed(4)); return s.includes('.') ? s : s + '.'; };

// 0: the end colour, 1 and 2: the two colours that alternate between the ends (piece n of rope i).
export const ropeColour = (n, i) => (n < SC_ROPE.ends || n >= SC_ROPE.n - SC_ROPE.ends ? 0 : 1 + ((n + i) & 1));

export function laneRopes(b, Pm) {
  const R = SC_ROPE, mats = [Pm.chairA, Pm.chairB, Pm.steelIn];
  for (let i = 1; i < P.lanes; i++) {
    const z = Z0 + LANE * i;
    for (let n = 0; n < R.n; n++) {
      const x = R.x0 + (n + 0.5) * R.piece;
      b.add(mats[ropeColour(n, i)], place(cylGeo(R.r, R.r, R.piece - R.gap, 6, true), x, P.water + R.lift, z, 0, 0, Math.PI / 2));
    }
  }
}

const XA = X0 + 2, XB = X1 - 2;
export const SC_POOL_GLSL = `{
vec3 pv=normalize(cameraPosition-nwPos);
float calm=1.-smoothstep(.02,.10,nwPix);
vec2 sw=(vec2(pn(q*.9+vec2(t*.21,-t*.16)),pn(q*.9+vec2(-t*.18,t*.2)+5.))-.5)*.20;
vec2 chp=(vec2(pn(q*3.7+vec2(t*.5,t*.3)),pn(q*3.7+vec2(-t*.4,t*.45)+9.))-.5)*.10*calm;
slope=clamp(slope*2.5+sw+chp,vec2(-.15),vec2(.15));nwWaterSlope=slope; // a learner pool never stands steeper than this, whatever the tier's base ripple
vec3 pn3=normalize(vec3(-slope.x,1.,-slope.y));
float cz=max(pv.y,.12),F=.02+.98*pow(1.-clamp(dot(pv,pn3),0.,1.),5.);
// the bottom
vec2 pq=q-pv.xz*(.3/(1.33*sqrt(1.-dot(pv.xz,pv.xz)/1.77)))+slope*.34,tg=pq/.05,tf=abs(fract(tg)-.5)*.05;float mz=1.-smoothstep(.015,.06,nwPix);
float gt=(1.-smoothstep(.0015,.004+nwPix,min(tf.x,tf.y)))*mz,tone=mix(.5,ph(floor(tg)+3.),mz);
float lz=abs(fract((pq.y-${f(Z0)})/${f(LANE)})-.5)*${f(LANE)},ln=(1.-smoothstep(.115,.125+nwPix,lz))*step(${f(XA)},pq.x)*step(pq.x,${f(XB)});
ln=max(ln,(1.-smoothstep(.115,.125+nwPix,min(abs(pq.x-${f(XA)}),abs(pq.x-${f(XB)}))))*step(lz,.5));
float ed=min(min(pq.x-${f(X0)},${f(X1)}-pq.x),min(pq.y-${f(Z0)},${f(Z1)}-pq.y));
vec3 pTile=mix(vec3(.34,.62,.74),vec3(.50,.75,.83),tone)*(.92+.14*b0)*(1.-.28*gt);
pTile=mix(pTile,vec3(.03,.09,.26)*(.8+.4*tone),ln*.92);
pTile*=.70+.30*smoothstep(-.02,.45,ed);
pTile*=exp(-(.3/cz)*vec3(1.0,.17,.10));
vec2 cq=pq*1.55+slope*2.2,wv=vec2(pn(cq*.6+t*.13),pn(cq*.6-t*.11+4.))-.5;
float ca=scCau(cq+wv*1.4+vec2(t*.07,t*.03))+.6*scCau(cq*1.7-wv*1.1+vec2(-t*.05,t*.06)+7.);
diffuseColor.rgb=pTile*(1.-F);nwFilm=.6;nwRough=.035;
vec3 up3=vec3(0.,1.,0.),pL=scIndoor(nwPos,up3),pS=min(scDay(nwPos,up3),vec3(1.5));
{vec3 ph2=normalize(pv+nwSun);nwGlint=pow(max(dot(ph2,pn3),0.),220.)*2.2*scWx.x*step(.05,pS.r);}
// what lies on the surface
vec3 rr=reflect(-pv,normalize(vec3(-slope.x*.5,1.,-slope.y*.5))); // the mirror image rides the swell, not every ripple: it wobbles, it does not shatter
rr.y=max(rr.y,.04);rr=normalize(rr);
float win=scWinAt(nwPos+vec3(0.,.05,0.),rr,.09);
vec2 hp=nwPos.xz+rr.xz*((8.15-nwPos.y)/rr.y),dl=abs((fract(hp/3.2)-.5)*3.2);
float inH=step(18.4,hp.x)*step(hp.x,45.6)*step(23.4,hp.y)*step(hp.y,44.6);
float lampR=smoothstep(.78,.56,dl.x)*smoothstep(.44,.26,dl.y)*scLampKAt(hp,0.)*inH;
float beam=smoothstep(1.32,1.48,abs(fract(hp.x/3.2)-.5)*3.2)*inH;
vec3 lit=max(pL,vec3(.25));
vec3 env=mix(vec3(.50,.52,.50),vec3(.42,.42,.40)*(1.-.4*beam),inH)*lit;
env=mix(env,vec3(.95,1.03,1.12)*mix(1.25,.6,scWx.y),win);
env+=vec3(1.,.97,.90)*(1.3*lampR);
{float zi=${f(Z0)}+${f(LANE)}*clamp(floor((nwPos.z-${f(Z0)})/${f(LANE)})+(rr.z>0.?1.:0.),1.,${f(P.lanes - 1)});
float s=(zi-nwPos.z)/(abs(rr.z)<.001?.001:rr.z),xh=nwPos.x+rr.x*s,rn=floor((xh-${f(SC_ROPE.x0)})/${f(SC_ROPE.piece)});
float rope=step(0.,s)*smoothstep(.12,.07,s*rr.y)*step(0.,rn)*step(rn,${f(SC_ROPE.n - 1)})*step(fract((xh-${f(SC_ROPE.x0)})/${f(SC_ROPE.piece)}),.94);
float ri=floor((zi-${f(Z0)})/${f(LANE)}+.5);
vec3 rc=rn<${f(SC_ROPE.ends)}||rn>${f(SC_ROPE.n - SC_ROPE.ends - 0.5)}?vec3(.56,.13,.03):(mod(rn+ri,2.)<.5?vec3(.03,.12,.25):vec3(.68,.69,.65));
env=mix(env,rc*lit*1.1,rope);}
totalEmissiveRadiance+=pTile*(1.-F)*(max(pL,vec3(.18,.26,.30))*(.80+.62*ca)+pS*(.50+1.05*ca))+env*F*.9+scAir(nwPos);}`;

// The deck: wet from the basin's edge outwards, thinning to drying patches, with standing water in a few low tiles.
export const SC_POOL_DECK_GLSL = `
if(nwPos.z>23.&&nwPos.x>18.&&nwPos.y<1.&&nwN.y>.9){
vec2 pd=max(abs(nwPos.xz-vec2(${f((X0 + X1) / 2)},${f((Z0 + Z1) / 2)}))-vec2(${f((X1 - X0) / 2)},${f((Z1 - Z0) / 2)}),0.);float dp=length(pd);
float wk=smoothstep(2.6,.3,dp+1.8*(pf(nwPos.xz*.8+3.)-.5))*(.45+.55*smoothstep(.3,.6,pf(nwPos.xz*2.7+1.)));
float pw=smoothstep(.60,.67,pf(nwPos.xz*1.3+9.))*smoothstep(3.4,.8,dp);
diffuseColor.rgb*=1.-.24*wk-.14*pw;nwRough=mix(nwRough,.09,max(wk*.8,pw));}
`;
