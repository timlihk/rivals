// Building fronts of Headland Park. Same geometry and vertex data as the shared façade batch
// (src/hk_facade.js: colour, and hk = style, seed, floor height, base y), drawn by this map's own material:
// windows sit back in real reveals (the opening is ray-cast, so jambs, sills and heads show and shade the
// glass), each room behind the glass is a small box with its own blind, ceiling and back wall, the glass
// mirrors the sky, and the render carries floor joints, rain streaks under every sill and a dirty foot.
// Roofs are felt with lap seams, ponding stains and grit.
import * as THREE from 'three';
import { withAO } from './materials.js';
import { airU, scattering } from './pier_air.js';
import { parkU } from './oceanpark_uniforms.js';
import { parkNoise } from './oceanpark_noise.js';
import { COMMON, ROUGH, METAL, NORMAL } from './oceanpark_glsl.js';

export const FRONT = Object.freeze({ reveal: 0.22, room: 3.2, glassTint: [0.56, 0.63, 0.67], glassMetal: 0.5, interior: 0.34 });

const DECL = `
varying vec4 vHk; vec3 opGlow=vec3(0.); float opDx=0.;
// opening of the bay under q (metres along the wall, metres above the building's base): distance inside
// the pane (negative on the wall), the bay's size and the point inside the bay
float opWin(vec2 q,float st,float fl,out vec2 cell,out vec2 loc,out vec2 size){
  float col=st<1.?1.5:st<2.?1.8:st<3.?3.1:3.6;
  vec4 r=st<1.?vec4(.03,.97,.02,.98):st<2.?vec4(.03,.97,.36,.90):st<3.?vec4(.2,.78,.3,.82):vec4(.3,.7,.22,.78);
  cell=floor(q/vec2(col,fl)); loc=q-cell*vec2(col,fl); size=vec2(col,fl);
  opDx=min(loc.x-r.x*col,r.y*col-loc.x);
  return min(opDx,min(loc.y-r.z*fl,r.w*fl-loc.y));
}
`;

const BODY = `
opFrame(vWPosAO);
{ vec3 pos=vWPosAO, base=vColor.rgb;
  float use=floor(vHk.x/8.+.001), st=vHk.x-use*8.+.5, fl=max(vHk.z,2.5), y=pos.y-vHk.w;
  vec4 n1=texture2D(opNoise,opP*.043+vHk.y), n2=texture2D(opNoise,opP*.61);
  vec3 col;
  if(opUp>.5&&opGN.y<0.){                              // soffit of a shelter deck: painted sheet, ribbed at 0.25 m
    float rib=abs(fract(dot(pos.xz,vec2(.8,.6))/.25)-.5), groove=smoothstep(.36,.47,rib);
    col=base*(.86+.10*n1.g)*(1.-.30*groove); col=mix(col,col*vec3(.72,.70,.62),smoothstep(.62,.9,n1.r)*.35);
    opRough=.55; opHgt=-groove*.004;
  } else if(opUp>.5){                                         // roof: felt in 1 m laps, ponding, grit
    vec2 rp=pos.xz; float lap=abs(fract(rp.x)-.5), seam=smoothstep(.492,.5,lap);
    float pond=smoothstep(.52,.70,n1.r), rim=smoothstep(.46,.52,n1.r)*(1.-pond);
    col=base*(.52+.30*n1.g)*(1.-.18*seam);
    col=mix(col,col*vec3(.52,.50,.46),pond*.75); col=mix(col,col*1.25+.03,rim*.5);
    col*=.86+.3*n2.b;
    opRough=mix(.92,.55,pond); opHgt=seam*.004+n2.b*.0015;
  } else if(st>4.||y<0.){                              // plinth and parapet: cast concrete
    // cast concrete in 2.4 x 1.2 m shutter panels: joints, tie holes, a light run under each joint, damp foot
    float streak=smoothstep(.45,.85,texture2D(opNoise,vec2(opP.x*.8,opP.y*.03)).g);
    vec2 pq=vec2(opP.x/2.4,y/1.2), pf=fract(pq), pe=min(pf,1.-pf)*vec2(2.4,1.2);
    float pj=opAA(min(pe.x,pe.y),.006,opPx), tie=opAA(length((fract(pq*vec2(2.,1.)+vec2(.5,.5))-.5)*vec2(1.2,1.2)),.018,opPx)*step(opPx,.02);
    col=base*(.70+.22*n1.r)*(.94+.10*opH1(floor(pq)+vHk.y))*(1.-.13*streak);
    col*=1.-.30*pj-.45*tie;
    col=mix(col,col*vec3(.55,.62,.42),smoothstep(.55,.85,n1.g)*smoothstep(1.4,.0,y)*.6);
    opRough=.9; opHgt=n2.b*.002;
  } else {
    vec3 V=normalize(cameraPosition-pos); float vn=max(dot(V,opGN),.12);
    vec2 vt=vec2(dot(V,opT),V.y)/vn, q0=vec2(opP.x,y), q1=q0-vt*${FRONT.reveal};
    vec2 cell,loc,size,c1,l1,s1;
    float d0=opWin(q0,st,fl,cell,loc,size), dx0=opDx, d1=opWin(q1,st,fl,c1,l1,s1);
    float shop=step(y,4.2)*step(st,3.5)*step(use,4.5)*step(.5,use);
    if(shop>.5){ vec2 sz=vec2(3.,4.2); cell=floor(q0/sz); loc=q0-cell*sz; size=sz;
      d0=min(min(loc.x-.12,2.88-loc.x),min(loc.y-.45,3.25-loc.y));
      c1=floor(q1/sz); l1=q1-c1*sz; d1=min(min(l1.x-.12,2.88-l1.x),min(l1.y-.45,3.25-l1.y)); if(c1!=cell) d1=-1.; }
    else if(c1!=cell) d1=-1.;
    // render: mottled, a joint at every floor, streaks hanging from the sills, dirt at the foot
    float fy=fract(y/fl);
    float streak=smoothstep(.42,.78,texture2D(opNoise,vec2(opP.x*1.1+vHk.y,opP.y*.028)).g);
    // rain runs hang from the sills only (under the opening, fading down the wall); the rest stays clean render
    float under=smoothstep(-.03,.08,dx0)*step(d0,0.)*step(loc.y,size.y*.5)*exp(d0*1.1)*(1.-shop);
    vec3 wallC=base*(.84+.18*n1.r)*(1.-.06*n2.b);
    wallC*=1.-streak*(.03+.34*under);
    wallC*=1.-.22*opAA(abs(fy-.02)*fl,.012,opPx);
    wallC=mix(wallC,wallC*vec3(.60,.62,.52),smoothstep(1.6,.0,y)*(.35+.4*n1.g));
    if(st>3.){ vec2 a=vec2(opP.x/1.2+.5*floor(y/.6),y/.6), af=fract(a), ae=min(af,1.-af)*vec2(1.2,.6);
      wallC*=(.86+.24*opH1(floor(a)))*(1.-.45*opAA(min(ae.x,ae.y),.006,opPx)); }
    if(shop>.5&&loc.y>3.3) wallC=mix(vec3(.10,.22,.25),vec3(.50,.13,.09),step(.5,opH1(cell+vHk.y)))*(.7+.3*n1.r); // fascia band
    col=wallC; opRough=.86; opHgt=n2.b*.0015;
    if(d0>0.){
      if(d1>0.){                                       // glass, the room behind it
        vec2 rd=-vt; float back=${FRONT.room};
        float tx=rd.x>0.?(s1.x-l1.x)/rd.x:rd.x<0.?-l1.x/rd.x:99., ty=rd.y>0.?(s1.y-l1.y)/rd.y:rd.y<0.?-l1.y/rd.y:99.;
        float t=min(min(tx,ty),back); vec2 hit=l1+rd*t; float h=opH1(c1+vHk.y*7.);
        vec3 room=mix(vec3(.30,.27,.23),vec3(.22,.26,.28),step(.5,h))*(.6+.6*opH1(c1+3.));
        vec3 inside=t>=back?room*(.75+.25*step(.5,fract(hit.x*.9+h))):ty<tx?(rd.y>0.?vec3(.50,.50,.47):vec3(.13,.115,.10)):room*.7;
        inside*=exp(-t*.28);
        float blind=step(s1.y*(.86-.5*step(.45,h)*fract(h*7.3)),l1.y)*step(shop,.5);
        inside=mix(inside,vec3(.62,.60,.54)*(.82+.18*step(.5,fract(l1.y*22.))),blind);
        float bar=st>2.&&st<3.&&shop<.5?opAA(abs(l1.x-size.x*.49),.03,opPx):0.;
        float frame=max(1.-smoothstep(.035,.05,d1),bar);
        // the head and jambs shade the glass from the low sun
        float sn=dot(opSun,opGN); vec2 qs=q1+vec2(dot(opSun,opT),opSun.y)/max(sn,.05)*${FRONT.reveal};
        vec2 c2,l2,s2; float lit=sn>0.&&(shop>.5||opWin(qs,st,fl,c2,l2,s2)>0.)?1.:.0;
        col=mix(vec3(${FRONT.glassTint.join(',')})*(.45+.55*lit),vec3(.10,.105,.11),frame);
        opGlow=inside*${FRONT.interior}*(1.-frame)*(.7+.3*lit);
        opRough=mix(.07,.45,frame); opMetal=mix(${FRONT.glassMetal},.3,frame); opHgt=0.;
      } else {                                         // the reveal: jamb, sill or head
        float sideways=step(abs(q1.y-q0.y)*abs(vt.x),abs(q1.x-q0.x)*abs(vt.y)+1.e-5);
        float sx=-sign(vt.x), sy=-sign(vt.y);
        opMN=sideways>.5?vec3(-sx,0.,.25):vec3(0.,-sy,.25); opNK=1.;
        col=wallC*(sideways>.5?.82:(sy<0.?1.05:.5));
      }
    }
  }
  diffuseColor.rgb=col;
}
`;

function compile(s) {
  Object.assign(s.uniforms, parkU, airU);
  s.vertexShader = s.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec4 hk; varying vec4 vHk;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHk = hk;');
  s.fragmentShader = s.fragmentShader
    .replace('#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>\n' + COMMON + DECL)
    .replace('#include <packing>', '#include <packing>\n' + scattering)
    .replace('#include <color_fragment>', '#include <color_fragment>\n' + BODY)
    .replace('#include <roughnessmap_fragment>', ROUGH)
    .replace('#include <metalnessmap_fragment>', METAL)
    .replace('#include <normal_fragment_maps>', NORMAL)
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=opGlow;')
    .replace('#include <fog_fragment>', '#include <fog_fragment>\ngl_FragColor.rgb+=saltAir(normalize(vWPosAO-cameraPosition),length(vViewPosition));');
}

const fronts = new WeakMap();
// One façade material per material library (the test stand-ins stay isolated).
export function parkFacade(M) {
  if (!fronts.has(M)) {
    parkU.opNoise.value = parkNoise();
    const m = withAO(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 }), 'op-facade', compile);
    m.name = 'Headland building fronts';
    fronts.set(M, m);
  }
  return fronts.get(M);
}
