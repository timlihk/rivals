// Interior light of Hillside School, worked out per room from the plan (no light is baked and nothing is
// sampled): every opening of a room to the open air (its window bands, src/school_windows.js, and its doors)
// is a rectangle of sky that lights the faces turned to it, less with distance and angle, so the floor is
// bright by the glass, the wall opposite a window is brighter than the window wall, and the far corners are
// deep. Where the low sun comes in (south and west openings) the patch it lays on the floor and on the far
// wall is a second, warm source that lifts the ceiling over it. Doors to a neighbouring room pass a share of
// that room's light. The map's own ambient light is cut indoors to a share (scAmb), less again where two
// faces of the room meet and under the atrium gallery; the floor's colour is thrown back onto the foot of
// the walls. Ceiling fittings add a pool each (src/school_light.js scLampIn) in a white chosen per block.
import { schoolBlocks } from './school_blocks.js';
import { scWindows } from './school_windows.js';
import { SC_ATRIUM } from './school_config.js';
import { SC_SUN_DIR, SC_ROOFLIGHT } from './school_day.js';
import { SC_CARD } from './school_geo.js';
import { SC_WIN } from './school_winframe.js';

// Per room: amb (share of the map's ambient light left), lamp [r, g, b, strength], floor (colour thrown back).
export const SC_ROOM_LOOK = {
  teachW: { amb: 0.28, lamp: [0.96, 0.98, 1.0, 2.3], floor: [0.50, 0.56, 0.55] },   // neutral-cool white tubes
  teachE: { amb: 0.28, lamp: [1.0, 0.92, 0.78, 2.1], floor: [0.60, 0.52, 0.44] },   // warm white
  atrium: { sky: 0.42, amb: 0.2, lamp: [1.0, 0.93, 0.80, 0.4], floor: [0.62, 0.60, 0.55] },
  artW: { amb: 0.20, lamp: [1.0, 0.90, 0.72, 0.45], floor: [0.60, 0.52, 0.44] },
  library: { amb: 0.20, lamp: [1.0, 0.88, 0.68, 0.55], floor: [0.62, 0.47, 0.31] },
  gym: { sky: 0.42, amb: 0.2, lamp: [0.88, 0.96, 1.0, 0.3], floor: [0.62, 0.47, 0.31] },
  pool: { sky: 0.45, amb: 0.2, lamp: [0.84, 0.95, 1.0, 0.3], floor: [0.55, 0.70, 0.74] },
};
// What an opening shows, by the way it faces: [r, g, b] of the light it passes (south: the sunlit terraces
// and the sea's glare; west: bright sky beside the sun; east and north: blue sky and the shaded hill).
const SKY = { s: [1.0, 0.90, 0.74], w: [0.95, 0.90, 0.82], e: [0.62, 0.74, 0.95], n: [0.56, 0.68, 0.86] };
const SKY_K = { s: 2.4, w: 2.0, e: 1.5, n: 1.2 }, DOOR_K = 0.8, PATCH = [1.0, 0.78, 0.52], PATCH_K = 1.0;
export const SC_INNER_LAMP = 1.75;
const facing = (nx, nz) => (nz > 0 ? 's' : nz < 0 ? 'n' : nx < 0 ? 'w' : 'e');

// -> [{ key, name, box, look, aps: [{ lo, hi, w, A, col }] }] (pure data, also read by the tests)
export function scRooms(blocks = schoolBlocks()) {
  const S = SC_SUN_DIR, out = [], wins = scWindows(blocks);
  for (const k of blocks) {
    const rooms = k.voids.filter((v) => v[6] && v[6] !== 'door').map((v) => ({ key: k.key, name: v[6], box: v.slice(0, 6), look: SC_ROOM_LOOK[k.key], aps: [], sun: [] }));
    const touch = (r, d) => { // the side of room r a door void d opens in: { axis, at, n, p, q } or null
      const b = r.box, e = 0.02;
      for (const [ax, lo, hi, c0, c1] of [['x', 0, 1, 4, 5], ['z', 4, 5, 0, 1]]) {
        if (d[c0] < b[c0] - e || d[c1] > b[c1] + e) continue;
        if (Math.abs(d[hi] - b[lo]) < e) return { axis: ax, at: b[lo], sgn: -1, p: d[c0], q: d[c1] };
        if (Math.abs(d[lo] - b[hi]) < e) return { axis: ax, at: b[hi], sgn: 1, p: d[c0], q: d[c1] };
      }
      return null;
    };
    const add = (r, axis, at, sgn, p, q, y0, y1, col, glazed, sunny) => {
      const lo = axis === 'x' ? [at, y0, p] : [p, y0, at], hi = axis === 'x' ? [at, y1, q] : [q, y1, at], w = axis === 'x' ? [sgn, 0, 0] : [0, 0, sgn];
      r.aps.push({ lo, hi, w, A: glazed * (y1 - y0) * 0.3, col });
      if (sunny) r.sun.push({ axis, at, p, q, y0, y1, share: Math.min(1, glazed / (q - p)) });
    };
    for (const r of rooms) {
      // window bands, one opening per wall
      const by = new Map();
      for (const w of wins) {
        const b = r.box, face = w.axis === 'x' ? (Math.abs(w.at - b[0]) < 0.01 || Math.abs(w.at - b[1]) < 0.01) : (Math.abs(w.at - b[4]) < 0.01 || Math.abs(w.at - b[5]) < 0.01);
        const [c0, c1] = w.axis === 'x' ? [b[4], b[5]] : [b[0], b[1]];
        if (w.room !== r.name || !face || w.p < c0 - 0.01 || w.q > c1 + 0.01 || w.y0 < b[2] || w.y1 > b[3] + 0.01) continue;
        const id = w.axis + w.at, g = by.get(id) || { ...w, len: 0, p: 1e9, q: -1e9 };
        g.p = Math.min(g.p, w.p); g.q = Math.max(g.q, w.q); g.len += w.q - w.p; by.set(id, g);
      }
      // a teaching room with no window (the north row stands against the hill) is lit by its lamps alone: the eye
      // is used to that room, so its lamps count for more (SC_INNER_LAMP) and less of the map's daylight is left
      if (!by.size && (r.name === 'class' || r.name === 'lab')) r.look = { ...r.look, lamp: r.look.lamp.map((c, i) => (i === 3 ? c * SC_INNER_LAMP : c)), inner: true };
      for (const g of by.values()) {
        const f = facing(g.n[0], g.n[1]), sgn = g.axis === 'x' ? g.n[0] : g.n[1];
        add(r, g.axis, g.at + sgn * SC_WIN.back, sgn, g.p, g.q, g.y0, g.y1, SKY[f].map((c) => c * SKY_K[f] * (r.look.sky || 1)), g.len * 0.85, (g.axis === 'x' ? g.n[0] * S[0] : g.n[1] * S[2]) > 0);
      }
      // doors: to the open air, or to the next room
      for (const d of k.voids.filter((v) => v[6] === 'door')) {
        const t = touch(r, d); if (!t) continue;
        const other = rooms.find((o) => o !== r && touch(o, d));
        const nx = t.axis === 'x' ? t.sgn : 0, nz = t.axis === 'z' ? t.sgn : 0, f = facing(nx, nz);
        const col = other ? (other.name === 'corridor' ? [0.5, 0.5, 0.5] : [0.9, 0.9, 0.9]).map((c, i) => c * SKY.e[i] * (i ? 1 : 1.2)) : SKY[f].map((c) => c * SKY_K[f] * DOOR_K);
        add(r, t.axis, t.at, t.sgn, t.p, t.q, d[2], d[3], col, (t.q - t.p) * (other ? 1 : 2.2), !other && (t.axis === 'x' ? nx * S[0] : nz * S[2]) > 0);
      }
      // the patches the sun lays through the sunny openings: on the floor, and on the wall the beam ends on
      for (const s of r.sun) {
        const b = r.box, fl = b[2], along = s.axis === 'x' ? 2 : 0, deep = s.axis === 'x' ? 0 : 2, sd = S[deep], sl = S[along];
        const t0 = (s.y0 - fl) / S[1], t1 = (s.y1 - fl) / S[1], far = sd > 0 ? b[deep === 0 ? 0 : 4] : b[deep === 0 ? 1 : 5], tf = Math.abs((s.at - far) / sd);
        const cl = (v, i) => Math.min(Math.max(v, b[i === 0 ? 0 : 4] + 0.1), b[i === 0 ? 1 : 5] - 0.1);
        const ta = Math.min(t0, tf), tb = Math.min(t1, tf);
        if (tb - ta > 0.3) { // floor patch
          const d0 = s.at - sd * ta, d1 = s.at - sd * tb, a0 = cl(s.p - sl * tb, along), a1 = cl(s.q - sl * ta, along);
          const lo = [0, fl, 0], hi = [0, fl, 0]; lo[deep] = Math.min(d0, d1); hi[deep] = Math.max(d0, d1); lo[along] = a0; hi[along] = a1;
          if (a1 - a0 > 0.3) r.aps.push({ lo, hi, w: [0, -1, 0], A: (a1 - a0) * Math.abs(d1 - d0) * s.share * 0.12, col: PATCH.map((c, i) => c * PATCH_K * r.look.floor[i]), patch: 1 });
        }
        if (t1 > tf) { // wall patch
          const ya = Math.max(s.y0 - S[1] * tf, fl), yb = Math.min(s.y1 - S[1] * tf, b[3]), a0 = cl(s.p - sl * tf, along), a1 = cl(s.q - sl * tf, along);
          const lo = [0, ya, 0], hi = [0, yb, 0], w = [0, 0, 0]; lo[deep] = hi[deep] = far; lo[along] = a0; hi[along] = a1; w[deep] = sd > 0 ? -1 : 1;
          if (a1 - a0 > 0.3 && yb - ya > 0.2) r.aps.push({ lo, hi, w, A: (a1 - a0) * (yb - ya) * s.share * 0.12, col: PATCH.map((c) => c * PATCH_K * 0.7), patch: 1 });
        }
      }
      if (r.name === 'atrium') { // the rooflight: sky straight down, and the patch its sun lays high on the wall its beam ends on
        const R = SC_ROOFLIGHT.rect, y = SC_ROOFLIGHT.y, b = r.box, t0 = (R[3] - b[4]) / S[2], t1 = (R[2] - b[4]) / S[2];
        r.aps.push({ lo: [R[0], y, R[2]], hi: [R[1], y, R[3]], w: [0, 1, 0], A: (R[1] - R[0]) * (R[3] - R[2]) * 0.3, col: SKY.s.map((c) => c * 3.4) });
        const col = PATCH.map((c) => c * PATCH_K * 0.7), x0 = R[0] - S[0] * t0, x1 = R[1] - S[0] * t1;
        if (S[0] >= 0 || x0 < b[1] - 0.3) r.aps.push({ lo: [Math.max(x0, b[0]), y - S[1] * t0, b[4]], hi: [Math.min(x1, b[1]), y - S[1] * t1, b[4]], w: [0, 0, -1], A: 5, col, patch: 1 });
        else { // a sun far enough round to the west: the beam ends on the east wall before it reaches the north one
          const u0 = (b[1] - R[1]) / -S[0], u1 = (b[1] - R[0]) / -S[0];
          r.aps.push({ lo: [b[1], Math.max(y - S[1] * u1, b[2]), Math.max(R[2] - S[2] * u1, b[4])], hi: [b[1], y - S[1] * u0, Math.min(R[3] - S[2] * u0, b[5])], w: [1, 0, 0], A: 5, col, patch: 1 });
        }
      }
      out.push(r);
    }
  }
  return out;
}

const f = (v) => { const s = (+v).toFixed(2); return s.includes('.') ? s : s + '.'; };
const v3 = (a) => 'vec3(' + a.map(f).join(',') + ')';
// One opening's light at p on a face turned n, as the shader's scOp works it out: [on the face, on a face turned up].
export function scOpAt(p, n, a) {
  const mid = a.lo.map((c, i) => (c + a.hi[i]) / 2), near = p.map((c, i) => Math.min(Math.max(c, a.lo[i]), a.hi[i]) - c);
  const d2 = near.reduce((s, c) => s + c * c, 0) + 0.04, L = near.map((c, i) => c + mid[i] - p[i]), len = Math.hypot(...L) || 1;
  const dot = (u) => (u[0] * L[0] + u[1] * L[1] + u[2] * L[2]) / len, k = Math.max(dot(a.w), 0) * a.A / (d2 + a.A);
  return [k * Math.max(dot(n), 0), k * Math.max(L[1] / len, 0)];
}
// The small form for the tablet tier: the room's SC_LITE_OPS strongest openings stay per pixel; every other
// opening and every sun patch is averaged over the room's ceiling, floor and walls into three colours
// (rest.c, rest.f, rest.w) and one number for the light on the floor (rest.up).
export const SC_LITE_OPS = 3;
export function scLite(r) {
  const [x0, x1, y0, y1, z0, z1] = r.box, N = 6, pts = { c: [], f: [], w: [] }, at = (i, a, b) => a + (b - a) * (i + 0.5) / N;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = at(i, x0, x1), z = at(j, z0, z1), y = at(j, y0, Math.min(y1, y0 + 3));
    pts.c.push([[x, y1, z], [0, -1, 0]]); pts.f.push([[x, y0, z], [0, 1, 0]]);
    pts.w.push([[x0, y, z], [1, 0, 0]], [[x1, y, z], [-1, 0, 0]], [[x, y, z0], [0, 0, 1]], [[x, y, z1], [0, 0, -1]]);
  }
  const all = [...pts.c, ...pts.f, ...pts.w], lum = (c) => (c[0] + c[1] + c[2]) / 3;
  const mean = (a, set, k) => set.reduce((s, [p, n]) => s + scOpAt(p, n, a)[k], 0) / set.length;
  const ranked = r.aps.filter((a) => !a.patch).map((a) => [mean(a, all, 0) * lum(a.col), a]).sort((u, v) => v[0] - u[0]);
  const keep = ranked.slice(0, SC_LITE_OPS).map((u) => u[1]), rest = { c: [0, 0, 0], f: [0, 0, 0], w: [0, 0, 0], up: 0 };
  for (const a of r.aps) {
    if (keep.includes(a)) continue;
    for (const k of ['c', 'f', 'w']) { const m = mean(a, pts[k], 0); a.col.forEach((c, i) => { rest[k][i] += c * m; }); }
    rest.up += lum(a.col) * mean(a, pts.f, 1);
  }
  return { keep, rest };
}
// The shader text. A pixel must pay for one room only, and on the tablet tier for SC_LITE_OPS openings: so the
// branch of a room does nothing but pick numbers (its box, look, strongest openings and averages), and the sums are
// written once after the branches. (A sum inside every branch ran for every room on the tablet's GPU, which works
// short branches out on both sides; tables of the openings as arrays, constant or uniform, cost ten times more.)
// The other openings and the sun patches of the full form sit in a loop that the small form never enters.
const v4 = (a) => 'vec4(' + a.map(f).join(',') + ')';
const RV = 0.2;   // a room's light also falls on its window reveals (src/school_winframe.js), which lie in its walls
const inBox = (r) => { const [x0, x1, y0, y1, z0, z1] = r.box; return `p.x>${f(x0 - RV)}&&p.x<${f(x1 + RV)}&&p.z>${f(z0 - RV)}&&p.z<${f(z1 + RV)}&&p.y>${f(y0 - 0.05)}&&p.y<${f(y1 + 0.05)}`; };
const lum = (c) => (c[0] + c[1] + c[2]) / 3;
function pickGlsl(r) {
  const [x0, x1, y0, y1, z0, z1] = r.box, L = r.look, T = scLite(r), G = SC_ATRIUM.gallery, none = { lo: [0, 0, 0], hi: [0, 0, 0], w: [0, 1, 0], A: 0, col: [0, 0, 0] };
  // an opening is flat: the way out through it (w) is along the one axis on which its corners agree, so only its sign is kept
  const slot = (a, i) => `a${i}=${v4([...a.lo, a.A])};b${i}=${v4([...a.hi, a.w[0] + a.w[1] + a.w[2]])};c${i}=${v3(a.col)};`;
  return `if(${inBox(r)}){lo=${v3([x0, y0, z0])};hi=${v3([x1, y1, z1])};fc=${v3(L.floor)};lc=${v4(L.lamp)};amb=${f(L.amb)};
${Array.from({ length: SC_LITE_OPS }, (_, i) => slot(T.keep[i] || none, i)).join('')}
rw=${v4([...T.rest.w, T.rest.up])};rc=${v3(T.rest.c)};rf=${v3(T.rest.f)};${r.name === 'atrium' ? `if(p.y<${f(G.y - G.t + 0.1)})ug=mix(.22,1.,smoothstep(${f(G.z1 - 2.6)},${f(G.z1 + 0.6)},p.z));` : ''}}`;
}
function moreGlsl(r) {
  const T = scLite(r), more = r.aps.filter((a) => !T.keep.includes(a));
  if (!more.length) return '';
  return `if(${inBox(r)}){${more.map((a) => `o=scOp(p,n,${v3(a.lo)},${v3(a.hi)},${v3(a.w)},${f(a.A)})${a.patch || r.name !== 'atrium' ? '' : '*ug'};e+=${v3(a.col)}*o.x;up+=${f(lum(a.col))}*o.y;`).join('\n')}}`;
}
const slots = Array.from({ length: SC_LITE_OPS }, (_, i) => i);

// full: every opening and sun patch on its own; otherwise the small form (see scLite). The two are two programs:
// a material is compiled for the tier in use (src/school_light.js scTier), so the small form holds none of the
// other's code (behind a test of a uniform the tablet's GPU still paid for it, and a loop cost far more).
export const scIndoorGlsl = (full) => `
float scAmb=1.,scDir=1.;
// one opening (corners a, b; w: the way out through it; A: its size): x the light on a face turned n, y on a face turned up
// (it falls off with the distance to the opening's nearest point and comes from half way between that point and its middle)
vec2 scOp(vec3 p,vec3 n,vec3 a,vec3 b,vec3 w,float A){vec3 L=clamp(p,a,b)-p;float d2=dot(L,L)+.04;L=normalize(L+(a+b)*.5-p);return max(dot(w,L),0.)*A/(d2+A)*vec2(max(dot(n,L),0.),max(L.y,0.));}
// the light of a room on a face: e from its openings, up what its floor gets there; lo, hi the room; fc its floor colour; lc its lamps;
// lamp: scLampIn there (worked out once by the caller: called in two branches it was paid for twice)
vec3 scRoomMix(vec3 p,vec3 n,vec3 e,float up,vec3 lo,vec3 hi,vec3 fc,vec4 lc,float amb,float lamp){
vec3 dd=min(p-lo,hi-p),q=.42+.58*sqrt(clamp(dd/.7,0.,1.)),an=abs(n);
float occ=mix(q.x,1.,an.x)*mix(q.y,1.,an.y)*mix(q.z,1.,an.z);
occ*=1.-.34*an.y*step(0.,n.y)*exp(-min(dd.x,dd.z)/.045)-.22*(1.-an.y)*exp(-max(dd.y-.1,0.)/.03)*step(dd.y,1.);
scAmb=amb*occ;scDir=step(p.y,lo.y+3.05);
vec3 ovT=mix(vec3(1.),vec3(1.18,1.24,1.32),scWx.y);
vec3 l=e*ovT+fc*(up*mix(1.,1.05,scWx.y)*.55*(1.-an.y)*exp(-max(p.y-lo.y,0.)/1.3))+lc.rgb*(lc.a*.24*lamp*mix(1.,2.4+2.8*step(lc.a,.5),scWx.y));
return l*occ+scDay(p,n);}
// a shade card (src/school_geo.js shadeCard): the share of the light left at texture coordinates u
vec3 scShade(vec2 u){if(u.x<${f(SC_CARD.u - 50)})return vec3(1.);float t=(u.y-${f(SC_CARD.v - SC_CARD.step / 2)})/${f(SC_CARD.step)},k=floor(t);vec2 q=abs(vec2(u.x-${f(SC_CARD.u)},(fract(t)-.5)*${f(SC_CARD.step)}));
float r=length(max(q-vec2(.32),0.))/.68,uu=clamp(1.-r,0.,1.),w=uu*uu,s=1.-min(.64+.08*k,.78)*w;scAmb*=s;return s*mix(vec3(1.),vec3(.72,.92,1.2),w*step(1.5,k));}
// the indoor light at p on a face turned n (to be multiplied by the face's colour); x < 0: p is not indoors
${full ? `// the openings of a room the small form leaves out (the weaker ones and the sun patches)
void scMore(vec3 p,vec3 n,float ug,inout vec3 e,inout float up){vec2 o;
${scRooms().map(moreGlsl).filter(Boolean).join('\nelse ')}}` : ''}
vec3 scIndoor(vec3 p,vec3 n){
if(!scIn(p))return vec3(-1.);
vec3 lo,hi,fc,rc,rf,${slots.map((i) => `c${i}`).join(',')};vec4 lc,rw,${slots.map((i) => `a${i},b${i}`).join(',')};float amb,ug=1.,up=0.,lamp=scLampIn(p,n);
${scRooms().map(pickGlsl).join('\nelse ')}
else{scAmb=.5;return vec3(1.,.93,.80)*(.3*lamp);}
vec3 e=vec3(0.);vec2 o;
${slots.map((i) => `o=scOp(p,n,a${i}.xyz,b${i}.xyz,b${i}.w*vec3(equal(a${i}.xyz,b${i}.xyz)),a${i}.w);e+=c${i}*o.x;up+=dot(c${i},vec3(.3333))*o.y;`).join('\n')}
e*=ug;up*=ug;
${full ? 'scMore(p,n,ug,e,up);' : `// every other opening and the sun patches: the room's averages for walls, ceiling and floor
e+=mix(rw.rgb,n.y<0.?rc:rf,abs(n.y))*(.4+.6*ug);up+=rw.a;`}
return scRoomMix(p,n,e,up,lo,hi,fc,lc,amb*(.55+.45*ug),lamp);}
`;
export const SC_INDOOR_GLSL = scIndoorGlsl(false), SC_INDOOR_FULL_GLSL = scIndoorGlsl(true);
