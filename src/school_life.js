// Things that move on the empty campus, all drawn by one cut-out finish (scline with nwP.y 1, see LIFE_GLSL)
// on plain panels, so they add one draw call and no program: a plain two-colour flag on the plaza mast,
// leaves skittering over the paving in gusts, gulls wheeling over the sea, a gutter that still drips. Which
// one a panel is, is packed into its texture coordinates like the room fittings (src/school_fit.js).
import { cylGeo, place } from './geo.js';
import { fitPanel } from './school_fit.js';
import { boxAt } from './school_geo.js';
import { SC_Y, SC_WALK } from './school_config.js';

const LIFE = { flag: 0, leaves: 1, birds: 2, drip: 3 };
// L: metres on the panel, Lw its width, pt the kind, nwTime seconds.
export const LIFE_GLSL = `
if(nwP.y>.5){float pk=floor(nwUV.y/16.),pt=mod(pk,16.),Lw=floor(nwUV.x/16.);vec2 L=nwUV-16.*vec2(Lw,pk);Lw*=.25;float t=nwTime;vec3 c=vec3(0.);float on=0.;
if(pt<.5){float x=L.x,g=.6+.4*sin(t*.7)+.2*sin(t*1.9+1.),w=(sin(x*4.2-t*5.5)*.05+sin(x*9.5-t*8.3)*.022)*x*g-.10*x*(1.-.5*g),y=L.y-.25-w;
on=step(.02,x)*step(x,1.5)*step(0.,y)*step(y,.9);float sl=cos(x*4.2-t*5.5)*.21*x*g+cos(x*9.5-t*8.3)*.2*x*g;
c=mix(vec3(.10,.30,.27),vec3(.82,.80,.72),step(.3,y)*step(y,.6))*(.72+.5*sl)*(.9+.1*pn(L*90.));}
else if(pt<1.5){for(int i=0;i<7;i++){float fi=float(i),h=ph(vec2(fi,3.)),gu=smoothstep(.1,.7,sin(t*.5+h*6.)+.4*sin(t*1.3+fi)),tt=t*(.25+.3*h)+.6*sin(t*.5+h*6.);
vec2 q=L-vec2(fract(tt*.21+h)*Lw,.3+2.4*ph(vec2(fi,7.))+.25*sin(tt*1.7+fi));float a=tt*4.*gu+fi;q=mat2(cos(a),sin(a),-sin(a),cos(a))*q;
float lf=step(length(q*vec2(1.,2.1+h)),.045);if(lf>.5){on=1.;c=mix(vec3(.30,.24,.08),vec3(.20,.27,.08),h)*(.7+.6*step(abs(q.y),.004));}}}
else if(pt<2.5){for(int i=0;i<5;i++){float fi=float(i),h=ph(vec2(fi,11.)),a=t*(.11+.05*h)+fi*1.3;
vec2 q=L-vec2(Lw*(.25+.5*h)+9.*cos(a)*(1.+h),14.+5.*h+3.*sin(a*1.3+fi)+2.*sin(a));float fl=.25+.35*abs(sin(t*(2.2+h)+fi*2.));
on=max(on,step(abs(q.y-abs(q.x)*fl+.1),.07)*step(abs(q.x),.62));}c=vec3(.16,.17,.19);}
else{float ph2=fract(t*.9+ph(floor(nwPos.xz)));for(int i=0;i<3;i++){float fi=float(i),f=fract(ph2+fi*.37),dy=7.2*f*f;
on=max(on,step(abs(L.x-.03),.006)*step(abs(L.y-(7.25-dy)),.02+.05*f));}c=vec3(.75,.8,.85);}
if(on<.5)discard;diffuseColor.rgb=c;nwRough=.7;}else{`;

export function buildLife(b, P) {
  const { mid: Y2, top: Y3, court: Y1 } = SC_Y;
  // the flag mast on the west plaza of the top terrace (on the planted island's kerb line, out of the way)
  const mx = -13.2, mz = -38;
  b.add(P.rail, place(cylGeo(0.035, 0.05, 7.5, 8), mx, Y3 + 3.75, mz));
  boxAt(b, P.metalDark, mx - 0.12, Y3, mz - 0.12, mx + 0.12, Y3 + 0.05, mz + 0.12);
  for (const s of [1, -1]) b.add(P.life, fitPanel(LIFE.flag, [mx + (s > 0 ? 0.03 : 1.83), Y3 + 6.05, mz], [s, 0, 0], [0, 1, 0], 1.8, 1.4).translate(0, 0, s * 0.003));
  // leaves: on the top plaza, the walkway and the court terrace
  for (const [x, y, z, w] of [[-34, Y3, -37.5, 9], [20, Y3, -36.8, 9], [-16, Y2, -7.4, 10], [18, Y1, 1.2, 9]]) b.add(P.life, fitPanel(LIFE.leaves, [x, y + 0.02, z + 3], [1, 0, 0], [0, 0, -1], w, 3));
  // gulls over the sea, south of the lower deck
  b.add(P.life, fitPanel(LIFE.birds, [45, 2, 150], [-1, 0, 0], [0, 1, 0], 90, 30));
  // the walkway gutter drips at one of its joints, down past the retaining wall to the court terrace
  const gz = SC_WALK.z[1] + 0.47, gy = SC_WALK.canopyY + 0.08 - 7.25;
  for (const x of [-27.5, 13]) { b.add(P.life, fitPanel(LIFE.drip, [x - 0.03, gy, gz], [1, 0, 0], [0, 1, 0], 0.06, 7.25)); b.add(P.life, fitPanel(LIFE.drip, [x, gy, gz + 0.03], [0, 0, -1], [0, 1, 0], 0.06, 7.25)); }
}
