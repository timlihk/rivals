// The atrium of Hillside School (the canteen hall, the map's centre): what its walls and floor carry beyond the
// room finishes of src/school_surface.js. Shader text only, switched on by where the pixel is (the hall's box).
//   walls  a dado of glazed tiles SC_ATRIUM_LOOK.tile square to SC_ATRIUM_LOOK.dado above each floor, pale with
//          lots and the odd replaced tile, under a capping course in the school's blue: the hard-wearing finish a
//          Hong Kong school gives the hall every class crosses, where the rooms have paint.
//   floor  the lanes feet take between the doors, the stairs and the servery: stone worn paler and smoother along
//          them, the grout darker, and the dirt left where nobody walks.
import { SC_ATRIUM } from './school_config.js';

const [X0, X1, Y0, , Z0, Z1] = SC_ATRIUM.hall, A = SC_ATRIUM;
export const SC_ATRIUM_LOOK = { tile: 0.15, dado: 1.65, lane: 1.5 };
const f = (v) => { const s = String(+(+v).toFixed(3)); return s.includes('.') ? s : s + '.'; };
const IN = `abs(nwPos.x)<${f(X1 + 0.15)}&&nwPos.z>${f(Z0 - 0.15)}&&nwPos.z<${f(Z1 + 0.15)}&&nwPos.y>${f(Y0 - 0.1)}`;
// The lanes, in |x| (the hall is symmetric): south door -> round the lift core -> servery, the side doors, the stairs.
export const SC_ATRIUM_LANES = [[0, Z1, 0, A.core[3] + 1.6], [0, A.core[3] + 1.6, A.core[1] + 2.4, A.core[3] + 1.6], [A.core[1] + 2.4, A.core[3] + 1.6, A.core[1] + 2.4, A.core[2] - 2.4],
  [A.core[1] + 2.4, A.core[2] - 2.4, 0, -23], [A.core[1] + 2.4, A.core[3] - 2, X1, -18], [0, A.core[3] + 1.6, A.stairX, A.stairZ + 0.6]];

export const SC_ATRIUM_WALL_GLSL = `
if(${IN}&&abs(nwN.y)<.5&&nwAbove>.105&&nwAbove<${f(SC_ATRIUM_LOOK.dado)}){
  vec2 tq=vec2(nwSt.x,nwAbove)/${f(SC_ATRIUM_LOOK.tile)},ti=floor(tq),tf=min(fract(tq),1.-fract(tq))*${f(SC_ATRIUM_LOOK.tile)};
  float vis=1.-smoothstep(.02,.07,nwPix),gr=(1.-smoothstep(.0012,.003+nwPix,min(tf.x,tf.y)))*vis,th=ph(ti+nwP.w*5.),cap=step(${f(SC_ATRIUM_LOOK.dado - SC_ATRIUM_LOOK.tile - 0.001)},nwAbove);
  vec3 tc=mix(vec3(.74,.79,.74),vec3(.80,.83,.77),mix(.5,th,vis))*(.95+.08*pf(nwSt*vec2(.5,.9)+2.));
  tc=mix(tc,vec3(.86,.86,.80),step(.965,th)*vis);                               // a replacement from another batch
  tc=mix(tc,vec3(.11,.27,.38)*(.9+.2*th*vis),cap);
  tc*=1.-.16*smoothstep(.5,.12,nwAbove)*pf(nwSt*vec2(1.3,7.)+4.);               // mop water and shoes low down
  diffuseColor.rgb=mix(tc,vec3(.42,.43,.41),gr*.8);
  nwRough=mix(.16+.10*pn(nwSt*33.),.7,gr);nwHt=-.0012*gr*nwNear;
}`;

export const SC_ATRIUM_FLOOR_GLSL = `
if(${IN}&&nwN.y>.9&&nwPos.y<${f(Y0 + 0.2)}){
  vec2 a=vec2(abs(nwPos.x),nwPos.z);float d=9.;
  ${SC_ATRIUM_LANES.map(([x0, z0, x1, z1]) => `{vec2 pa=a-vec2(${f(x0)},${f(z0)}),ba=vec2(${f(x1 - x0)},${f(z1 - z0)});d=min(d,length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.)));}`).join('')}
  float wn=pf(nwPos.xz*.55+3.),lane=smoothstep(${f(SC_ATRIUM_LOOK.lane)},.25,d+.7*(wn-.5)),off=1.-lane;
  diffuseColor.rgb=mix(diffuseColor.rgb*(1.-.14*off*pf(nwPos.xz*1.7+8.)),diffuseColor.rgb*1.07+.012,lane*.55);
  diffuseColor.rgb*=1.-.22*jt*lane;
  nwRough=mix(nwRough,nwRough*.62,lane*.8);
}`;
