// Security fencing: chain-link between galvanised posts with a top rail and two tension wires, the lower
// part of every post sleeved in hazard stripes. The mesh is one quad a bay; the wires are drawn per pixel
// and settle to their mean coverage once a diamond is smaller than a pixel, so a distant run is an even
// veil and does not crawl. It hangs outboard of the handrail or stands on the quays: nobody can reach it.
import * as THREE from 'three';
import { field } from './pier_surface.js';

let link, stripe;
function linkMaterial() {
  if (link) return link;
  link = new THREE.MeshStandardMaterial({ color: 0x9aa1a1, roughness: .42, metalness: .55, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  link.name = 'Pier chain-link';
  link.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 linkUV;').replace('#include <uv_vertex>', '#include <uv_vertex>\nlinkUV=uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + field + '\nvarying vec2 linkUV;')
      .replace('#include <map_fragment>', `#include <map_fragment>
      vec2 g=linkUV/.058, d=vec2(g.x+g.y,g.x-g.y), f=abs(fract(d)-.5), aa=fwidth(d);
      float wire=.062, a=max(1.-smoothstep(wire-aa.x,wire+aa.x,f.x),1.-smoothstep(wire-aa.y,wire+aa.y,f.y));
      float mean=1.-(1.-2.*wire)*(1.-2.*wire), far=smoothstep(.30,1.1,max(aa.x,aa.y));
      // the weave: each wire dips under the one it crosses, and the galvanising has gone dull and rusty in places
      float weave=.72+.28*sin((d.x+d.y)*3.14159);
      float tired=pf(linkUV*vec2(.7,1.3)+3.);
      diffuseColor.rgb*=mix(weave,.86,far)*(.62+.6*tired);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.20,.095,.045),smoothstep(.62,.86,tired+.25*pn(linkUV*9.))*.7);
      diffuseColor.a=mix(a,mean*1.35,far)*(1.-.5*smoothstep(.5,.9,pn(linkUV*vec2(.35,.5)+9.))*far);`);
  };
  link.customProgramCacheKey = () => 'pier-chainlink';
  link.userData.noShadow = link.userData.noAOMesh = link.userData.noMirror = true;
  return link;
}
function stripeMaterial() {
  if (stripe) return stripe;
  stripe = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .6 });
  stripe.name = 'Pier hazard';
  stripe.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 hazP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nhazP=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + field + '\nvarying vec3 hazP;')
      .replace('#include <map_fragment>', `#include <map_fragment>
      float t=(hazP.x+hazP.z)*.9+hazP.y, band=abs(fract(t/.24)-.5)*2., aa=fwidth(t)/.12;
      float yellow=smoothstep(.5-aa,.5+aa,band), worn=pn(hazP.xz*31.+hazP.y*37.), grime=pf(hazP.xz*3.+hazP.y*2.);
      vec3 c=mix(vec3(.022,.022,.024),vec3(.52,.36,.035),yellow);
      c=mix(c,vec3(.19,.19,.18),smoothstep(.60,.82,worn+.25*grime));
      c=mix(c,vec3(.15,.062,.028),smoothstep(.70,.92,grime+.2*worn)*.8);
      diffuseColor.rgb=c*(.7+.5*grime)*(1.-.5*exp(-max(hazP.y,0.)*6.));`);
  };
  stripe.customProgramCacheKey = () => 'pier-hazard';
  stripe.userData.noMirror = stripe.userData.noShadow = true;
  return stripe;
}
export const hazardPaint = stripeMaterial;

// A run from a to b ([x, z]) standing on y. o: { h, bracket: metres the posts are held off a deck edge (0 = stands on the ground), side: +1 / -1 }
export function fenceRun(b, M, a, c, y, o = {}) {
  const h = o.h || 2.3, len = Math.hypot(c[0] - a[0], c[1] - a[1]), bays = Math.max(1, Math.round(len / 2.9));
  const ux = (c[0] - a[0]) / len, uz = (c[1] - a[1]) / len, zinc = M.steel, f = o.fixture;
  const at = (t, yy) => [a[0] + ux * t, yy, a[1] + uz * t];
  for (let i = 0; i <= bays; i++) {
    const t = i * len / bays, p = at(t, y);
    f.pipe(zinc, [p[0], y - (o.bracket ? .3 : 0), p[2]], [p[0], y + h + .06, p[2]], .032, 6);
    f.box(stripeMaterial(), p[0], y + .43, p[2], .12, .86, .12);
    if (o.bracket) f.beam(zinc, [p[0], y - .2, p[2]], [p[0] - uz * o.bracket * (o.side || 1), y - .2, p[2] + ux * o.bracket * (o.side || 1)], .07, .1);
    else f.box(M.wall, p[0], y + .09, p[2], .46, .18, .46, .03);
  }
  f.pipe(zinc, at(0, y + h), at(len, y + h), .022, 5);
  for (const yy of [y + .12, y + h * .52]) f.pipe(zinc, at(0, yy), at(len, yy), .006, 3);
  const g = new THREE.BufferGeometry(), p0 = at(0, y + .06), p1 = at(len, y + .06);
  g.setAttribute('position', new THREE.Float32BufferAttribute([...p0, ...p1, p1[0], y + h, p1[2], p0[0], y + h, p0[2]], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, len, 0, len, h, 0, h], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals();
  f.add(linkMaterial(), g);
}
