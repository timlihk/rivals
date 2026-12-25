// Markings painted on the terrace court (src/school_config.js SC_COURT_MARKS) as shader code. The high and
// ultra tiers compile it with the acrylic surface (src/school_surface.js sccourt, switched on by the
// SC_COURT_MARKS define of src/school_light.js), so the whole set wears with the surface and costs no
// triangles; the tiers below keep the few lines that were drawn as geometry. The code is arithmetic only,
// so the body that calls it passes in the pixel footprint and keeps the noise to itself. Only the court
// materials are compiled with it (src/school_look.js scCourt).
import { SC_COURT, SC_COURT_MARKS } from './school_config.js';

const [x0, x1, z0, z1] = SC_COURT.rect, M = SC_COURT_MARKS;
const f = (v) => v.toFixed(2);
// The playing area inside the green surround: half length, half width, centre z.
export const SC_COURT_PLAY = { hx: (x1 - x0) / 2 - 1, hz: (z1 - z0) / 2 - 1, zc: (z0 + z1) / 2 };
const { hx: HX, hz: HZ, zc: ZC } = SC_COURT_PLAY, [GL, GW] = M.ghost, FX = HX - M.keyL;

// The same fills for the tiers compiled without the markings (their lines are geometry): 1 inside a key or the
// centre circle of the court at world xz q, as one expression.
export const SC_COURT_FILL_EXPR = `max(step(max(abs(abs(q.x)-${f(FX + M.keyL / 2)})-${f(M.keyL / 2)},abs(q.y-${f(ZC)})-${f(M.keyW)}),0.),step(length(vec2(q.x,q.y-${f(ZC)})),${f(M.centre)}))`;
export const SC_COURT_MARKS_GLSL = `
// cover of a line of half width hw, d from its centre, by a pixel of half width pix
float scCov(float d,float hw,float pix){return clamp((min(hw,d+pix)-max(-hw,d-pix))/(2.*pix),0.,1.);}
float scSeg(vec2 p,vec2 a,vec2 b){vec2 pa=p-a,ba=b-a;return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.));}
// signed distance to the edge of the playing area (negative inside it)
float scCourtIn(vec2 q){vec2 d=abs(vec2(q.x,q.y-${f(ZC)}))-vec2(${f(HX)},${f(HZ)});return max(d.x,d.y);}
// paint at world xz q: x = the court's white lines, y = the older court's yellow lines, z = how much of the
// key's footfall reaches the spot (0..1). abs(x) lets one end's arcs serve both hoops.
vec3 scCourtMarks(vec2 q,float pix){
  pix=max(pix,.0005);
  float z=q.y-${f(ZC)},hw=${f(M.line / 2)}; vec2 a=vec2(abs(q.x),z);
  vec2 e=a-vec2(${f(HX)},${f(HZ)}); float w=abs(length(max(e,0.))+min(max(e.x,e.y),0.));                       // boundary
  w=min(w,length(vec2(a.x,max(abs(z)-${f(HZ)},0.))));                                                           // centre line
  vec2 k=vec2(a.x-${f(FX + M.keyL / 2)},abs(z))-vec2(${f(M.keyL / 2)},${f(M.keyW)}); w=min(w,abs(length(max(k,0.))+min(max(k.x,k.y),0.))); // the key
  float fc=length(vec2(a.x-${f(FX)},z)); w=min(w,fc-${f(M.free)});                                              // free-throw circle
  w=min(w,length(a)-${f(M.centre)});                                                                            // centre circle
  w=min(w,a.x<${f(M.ring)}?abs(length(vec2(a.x-${f(M.ring)},z))-${f(M.charge)}):9.);                          // no-charge arc
  w=min(w,abs(length(vec2(a.x-${f(M.ring)},z))-${f(M.three)}));                                                // three-point arc
  float white=scCov(abs(w),hw,pix);
  if(a.x>${f(FX)}&&w==fc-${f(M.free)})white*=step(fract(atan(z,a.x-${f(FX)})*${f(M.free / 0.5)}),.55);        // dashed inside the key
  vec2 g=vec2(a.x,z)-vec2(${f(GL)},${f(GW)}); float y=abs(length(max(g,0.))+min(max(g.x,g.y),0.));             // the older court
  y=min(y,scSeg(a,vec2(${f(GL - 1.98)},0.),vec2(${f(GL)},0.)));                                               // centre lines
  y=min(y,length(vec2(a.x-${f(GL - 1.98)},max(abs(z)-${f(GW)},0.))));                                         // short service
  y=min(y,length(vec2(max(a.x-${f(GL)},0.),abs(z)-${f(GW - 0.76)})));                                         // long service
  vec2 kq=vec2((a.x-${f(FX + M.keyL / 2)})/2.6,z/2.2);
  return vec3(white,scCov(y,${f(M.line * 0.4)},pix),exp(-dot(kq,kq)));
}
// the filled areas of the court: both keys and the centre circle (1 inside)
float scCourtFill(vec2 q,float pix){
  float z=q.y-${f(ZC)},e=max(pix,.004); vec2 k=abs(vec2(abs(q.x)-${f(FX + M.keyL / 2)},z))-vec2(${f(M.keyL / 2)},${f(M.keyW)});
  return max(1.-smoothstep(-e,e,max(k.x,k.y)),1.-smoothstep(-e,e,length(vec2(q.x,z))-${f(M.centre)}));
}
`;
