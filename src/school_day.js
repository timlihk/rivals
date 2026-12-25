// Daylight inside the rooms of Hillside School. The cladding that closes the blocks is solid to the sun's
// shadow map, so the sun that comes through the windows is worked out here instead: for a point in a room,
// the way to the sun (or any other direction) is followed to the wall it leaves by, and it is lit if it
// leaves through the glazing band there (src/school_windows.js), between the mullions and under the roller
// blind of that pane. The same test, taken at a few points between the eye and a surface, gives the shafts
// in the air of the three big halls; taken along the mirrored view ray it gives the windows in a polished
// floor. The atrium also has a rooflight over its south half, and its lift core and gallery shade what lies
// behind and under them.
import { schoolBlocks } from './school_blocks.js';
import { scWindows, SC_PANE } from './school_windows.js';
import { SC_ATRIUM } from './school_config.js';

// Towards the sun (the same vector as SC_SUN in src/school_fx.js, which this module must not import: the
// tests load the light code without the sky).
export const SC_SUN_DIR = (() => { const v = [-0.853, 0.259, 0.453], l = Math.hypot(...v); return v.map((c) => c / l); })();
// The atrium rooflight [x0, x1, z0, z1] and the ceiling it is set in.
export const SC_ROOFLIGHT = { rect: [-10, 10, -14.6, -10.6], y: SC_ATRIUM.hall[3], bar: 1.2 };

const f = (v) => { const s = (+v).toFixed(2); return s.includes('.') ? s : s + '.'; };
const v4 = (a) => 'vec4(' + a.map(f).join(',') + ')';
const rooms = (() => {
  const by = new Map();
  for (const k of schoolBlocks()) for (const v of k.voids) if (v[6] && v[6] !== 'door') by.set(v[6], { box: v, wins: [] });
  for (const w of scWindows(schoolBlocks())) by.get(w.room).wins.push(w);
  return [...by.entries()].filter(([, r]) => r.wins.length);
})();
// GLSL of the test. A room's branch must only pick numbers (the GPU of the tablet works short branches out on
// both sides, so whatever stands in a branch is paid for once per room): the room p is in gives its window walls,
// and the test itself is written once, after the branches.
// A way out of a room can meet only one of its two walls across z and one of its two walls across x, so the test
// is two apertures whatever the room: for the sun always the south wall and the west wall, for any other
// direction (the windows mirrored in a floor) the two walls it points at. The two bands of a wall are one band
// with a gap (scWalls).
const HALLS = ['atrium', 'gym', 'pool'], FAR = 1e4;
const WALLS = [['s', 'z', 1], ['w', 'x', -1], ['n', 'z', -1], ['e', 'x', 1]];   // name, axis, the way its windows face
const SUNNY = WALLS.filter(([, axis, sgn]) => sgn * SC_SUN_DIR[axis === 'z' ? 2 : 0] > 0).map((w) => w[0]);
const inRoom = ([x0, x1, y0, y1, z0, z1], grow = 0) => `p.x>${f(x0 - grow)}&&p.x<${f(x1 + grow)}&&p.z>${f(z0 - grow)}&&p.z<${f(z1 + grow)}&&p.y>${f(y0 - 0.05 - grow)}&&p.y<${f(y1 + 0.05 + grow)}`;
// -> [{ name, box, s, w, n, e }]: per room and wall { at, band: [p, q, y0, y1], gap: [p, q] } or null (a wall
// without a gap has it far away)
export function scWalls() {
  const wall = (wins, axis, sgn) => {
    const l = wins.filter((w) => w.axis === axis && w.n[axis === 'z' ? 1 : 0] === sgn).sort((u, v) => u.p - v.p);
    if (!l.length) return null;
    if (l.length > 2 || l.some((w) => w.at !== l[0].at || w.y0 !== l[0].y0 || w.y1 !== l[0].y1)) throw new Error('school_day: a window wall must be one or two bands of one height');
    return { at: l[0].at, band: [l[0].p, l[l.length - 1].q, l[0].y0, l[0].y1], gap: l.length > 1 ? [l[0].q, l[1].p] : [FAR, FAR] };
  };
  return rooms.map(([name, r]) => ({ name, box: r.box, ...Object.fromEntries(WALLS.map(([k, axis, sgn]) => [k, wall(r.wins, axis, sgn)])) }));
}
if (SUNNY.join() !== 's,w') throw new Error('school_day: the sun test is written for a sun in the south-west');
// The pick, as the head of a function: it declares the walls asked for (the sunny two for the sun) as locals and
// leaves the function with `out` when p is in no room. halls: only the three halls, with their boxes lo, hi.
// (Locals, not globals: with the walls in globals every indoor pixel paid for storing them.)
const pickGlsl = (walls, halls, out, grow = 0) => `bool hall=false;vec3 ${walls.map((k) => `${k}=vec3(0.,${f(FAR)},${f(FAR)})`).join(',')}${halls ? ',lo,hi' : ''};vec4 ${walls.map((k) => `${k}b=vec4(${f(FAR)},${f(FAR)},0.,1.)`).join(',')};
${scWalls().filter((r) => (halls ? HALLS.includes(r.name) : r.name === 'atrium' || walls.some((k) => r[k]))).map((r) => `if(${inRoom(r.box, grow)}){`
    + walls.map((k) => (r[k] ? `${k}=vec3(${[r[k].at, ...r[k].gap].map(f).join(',')});${k}b=${v4(r[k].band)};` : '')).join('')
    + (halls ? `lo=vec3(${[r.box[0], r.box[2] - 0.05, r.box[4]].map(f).join(',')});hi=vec3(${[r.box[1], r.box[3] + 0.05, r.box[5]].map(f).join(',')});` : '') + (r.name === 'atrium' ? 'hall=true;' : '') + '}').join('\nelse ')}
else return ${out};`;
// The rooflight is obscured wired glass: it spreads the sun, so what falls through it has a soft edge
// (SC_ROOF_SOFT m a metre of fall, against a clear pane's sharp one) and the glazing bars are lost in it.
export const SC_ROOF_SOFT = 0.03;
const roofGlsl = (sunOnly) => {
  const R = SC_ROOFLIGHT, A = SC_ATRIUM, g = A.gallery;
  return `{float t=(${f(R.y - 0.05)}-p.y)/max(d.y,.01);vec3 h=p+d*t;float e=.02+max(k,${f(SC_ROOF_SOFT)})*t;vec2 g=abs(fract(h.xz/${f(R.bar)}+.5)-.5)*${f(R.bar)};
m+=step(.02,d.y)*scBx(h.x,${f(R.rect[0])},${f(R.rect[1])},e)*scBx(h.z,${f(R.rect[2])},${f(R.rect[3])},e)*smoothstep(.02-e,.03+e,min(g.x,g.y));
${sunOnly ? `float tc=(${f((A.core[2] + A.core[3]) / 2)}-p.z)/max(d.z,.01),tg=(${f(g.y - g.t / 2)}-p.y)/max(d.y,.01);
if(p.z<${f(A.core[2])}+.1&&abs(p.x+d.x*tc)<${f(A.core[1])})m=0.;if(p.y<${f(g.y - g.t)}&&p.z+d.z*tg<${f(g.z1)})m=0.;` : ''}}`;
};

export const SC_DAY_GLSL = `
const vec3 scS=vec3(${SC_SUN_DIR.map((c) => c.toFixed(4)).join(',')});
float scH(float x){return fract(sin(x*127.1+3.7)*43758.5453);}
// how far the roller blind of pane id hangs down, as a share of the window's height
float scBlind(float id){return scH(id)<.45?0.:.12+.5*scH(id+17.);}
float scBx(float v,float a,float b,float e){return smoothstep(a-e,a+e,v)*smoothstep(b+e,b-e,v);}
// one window wall seen from p along d, met after t at u along the wall and height y: the band r with a gap g in it
// (two bands of one wall), mullions every pane, a roller blind per pane; k: how fast the edges soften with distance
float scApG(float u,float y,float t,float k,vec4 r,vec2 g){if(t<=0.)return 0.;float e=.004+k*t,m=abs(fract(u/${f(SC_PANE)}+.5)-.5)*${f(SC_PANE)};
return scBx(u,r.x,r.y,e)*(1.-scBx(u,g.x,g.y,e))*scBx(y,r.z,r.w-scBlind(floor(u/${f(SC_PANE)}))*(r.w-r.z),e)*smoothstep(.02-e,.03+e,m);}
// the share of direction d that is open sky from point p of a room (k: how fast the edge softens with distance)
float scWinAt(vec3 p,vec3 d,float k){${pickGlsl(WALLS.map((w) => w[0]), false, '0.')}
bool S=d.z>0.,W=d.x<0.;vec3 Z=S?s:n,X=W?w:e;float tz=(Z.x-p.z)/d.z,tx=(X.x-p.x)/d.x;
float m=(abs(d.z)<.001?0.:scApG(p.x+d.x*tz,p.y+d.y*tz,tz,k,S?sb:nb,Z.yz))+(abs(d.x)<.001?0.:scApG(p.z+d.z*tx,p.y+d.y*tx,tx,k,W?wb:eb,X.yz));
if(hall)${roofGlsl(false)}
return m;}
// the share of the sun that reaches p of a room whose south wall is s (x where it stands, yz the gap in its band sb)
// and whose west wall is w, wb; hall: the room is the atrium
float scSunHit(vec3 p,vec3 s,vec4 sb,vec3 w,vec4 wb,bool hall){const float k=.009;const vec3 d=scS;float tz=(s.x-p.z)/d.z,tx=(w.x-p.x)/d.x;
float m=scApG(p.x+d.x*tz,p.y+d.y*tz,tz,k,sb,s.yz)+scApG(p.z+d.z*tx,p.y+d.y*tx,tx,k,wb,w.yz);
if(hall)${roofGlsl(true)}
return m;}
float scSunAt(vec3 p){${pickGlsl(SUNNY, false, '0.')}
return scSunHit(p,s,sb,w,wb,hall);}
vec3 scDay(vec3 p,vec3 n){float c=dot(n,scS);return scFx.z<.5||scWx.x<.04||c<=0.?vec3(0.):vec3(1.,.77,.53)*(4.4*scWx.x*c*scSunAt(p+n*.02));}
// sun caught by the air between the eye and p in the atrium and the two halls: the hall is picked once, from p
// (its box widened for a p on its own walls or in a door reveal); the points between the eye and p that lie
// outside it catch nothing
vec3 scAir(vec3 p){if(scFx.z<.5||scWx.x<.04||!((abs(p.x)<13.&&p.z<-9.)||p.z>23.))return vec3(0.);
${pickGlsl(SUNNY, true, 'vec3(0.)', 0.6)}
vec3 dv=p-cameraPosition;float dist=length(dv),nSt=scWx.z>.5?6.:4.,a=0.;
for(int i=0;i<6;i++){if(scWx.z<.5&&i>=4)break;vec3 q=cameraPosition+dv*((float(i)+.5)/nSt);a+=all(greaterThan(q,lo))&&all(lessThan(q,hi))?scSunHit(q,s,sb,w,wb,hall):0.;}
return vec3(1.,.80,.56)*(a*(6./nSt)*scWx.x*min(dist,30.)*smoothstep(.6,2.4,dist)*(p.z<0.?.0115:.0048));}
// the windows mirrored in a smooth floor
vec3 scWinGloss(vec3 p,vec3 n,float rough){vec3 v=normalize(p-cameraPosition);if(scFx.z<.5||n.y<.7||v.y>-.02)return vec3(0.);
vec3 r=vec3(v.x,-v.y,v.z);return mix(vec3(.75,.86,1.),vec3(.58,.62,.66),scWx.y)*mix(1.,.42,scWx.y)*(scWinAt(p+vec3(0.,.02,0.),r,.012+rough*.35)*(.05+.95*pow(1.+v.y,3.))*(1.-rough)*1.7);}
`;
