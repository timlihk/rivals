// Everyday traces above head height and against walls: peg lines, vines, shade
// cloth and pasted bills. Nothing changes the footprint of a street or doorway.
import * as THREE from 'three';
import { climberLeaves } from './town_trees.js';
import { WX_UNIFORMS } from './weather_surface.js';
import { boxGeo, cylGeo, rodGeo, place } from './geo.js';
import { makeRng } from './textures.js';
import { facade } from './town_shapes.js';
import { withAO } from './materials.js';
import { tintOf } from './town_tint.js';
import { townU } from './town_history.js';

let posters;
function bills() {
  if (posters) return posters;
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 512;
  const ctx = c.getContext('2d'),
    rnd = makeRng(691),
    w = 256;
  const editions = [
    ['FIERA', 'DI SAN LUCA', '18  SETTEMBRE', '#79503b'],
    ['OLIVA', 'DEI COLLI', 'FRANTOIO CIVICO', '#52604d'],
    ['CINEMA', 'ALL’APERTO', 'OGNI GIOVEDÌ', '#4a5c63'],
  ];
  for (const [j, [title, line, footer, color]] of editions.entries()) {
    ctx.save();
    ctx.translate(j * w, 0);
    ctx.fillStyle = '#d4c6a1';
    ctx.fillRect(0, 0, w, 512);
    const grd = ctx.createLinearGradient(0, 0, 220, 480);
    grd.addColorStop(0, '#e6dac1');
    grd.addColorStop(0.7, '#cbb99b');
    grd.addColorStop(1, '#b6a283');
    ctx.fillStyle = grd;
    ctx.fillRect(2, 2, w - 4, 508);
    ctx.strokeStyle = color;
    ctx.strokeRect(12, 12, w - 24, 485);
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.font = '15px Georgia';
    ctx.fillText('C O M U N E    D I    V A L D O L M O', 128, 45, 222);
    ctx.font = 'bold 52px Georgia';
    ctx.fillText(title, 128, 122, 224);
    ctx.font = '19px Georgia';
    ctx.fillText(line, 128, 155, 222);
    // Woodcut-style half-tone illustration of the campanile and ridgeline.
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(128, 288, 86, 92, 0, 0, Math.PI * 2);
    ctx.clip();
    for (let l = 0; l < 112; l++) {
      const y = 196 + l * 1.67;
      ctx.strokeStyle = color;
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      for (let x = 31; x < 226; x += 2) {
        const hill = 299 + 13 * Math.sin(x * 0.022) + 8 * Math.sin(x * 0.065);
        const tower =
          (x > 106 && x < 132 && y > 240) ||
          (y > 237 - Math.max(0, 1 - Math.abs(x - 119) / 18) * 24 && y < 242 && x > 99 && x < 139);
        if (y > hill || tower) ctx.lineTo(x, y + Math.sin(x * 0.16 + l * 0.17) * 0.75);
        else ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
    ctx.font = 'bold 21px Georgia';
    ctx.fillText(footer, 128, 424, 226);
    ctx.font = '14px Georgia';
    ctx.fillText('PIAZZA DEL MERCATO', 128, 459);
    for (let n = 0; n < 11500; n++) {
      ctx.fillStyle = rnd() > 0.49 ? '#e3d4b5' : '#554d40';
      ctx.globalAlpha = rnd() * 0.17;
      ctx.fillRect(rnd() * w, rnd() * 512, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    ctx.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  posters = withAO(new THREE.MeshStandardMaterial({ map: t, roughness: 0.96 }), 'town-bills');
  posters.userData.noShadow = true;
  posters.name = 'town/printed paper';
  return posters;
}
function bill(F, u, y, id, scale, rot = 0) {
  const g = new THREE.PlaneGeometry(0.45 * scale, 0.77 * scale, 3, 5),
    uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const x = uv.getX(i),
      v = uv.getY(i);
    uv.setXY(i, (id + 0.009 + x * 0.982) / 3, 0.006 + v * 0.988);
    g.attributes.position.setZ(i, 0.006 * Math.sin(v * 21 + x * 6) + Math.max(0, x - v - 0.65) * 0.08);
  }
  g.rotateZ(rot);
  F.add(bills(), g, u, y, 0.039);
}
function wire(b, M, A, B, sag, r = 0.013) {
  const mid = A.clone().lerp(B, 0.5);
  mid.y -= 2 * sag;
  const curve = new THREE.QuadraticBezierCurve3(A, mid, B);
  b.add(M.iron, new THREE.TubeGeometry(curve, 18, r, 5, false));
  return curve;
}
const fabrics = new Map();
function textile(M, color) {
  if (!fabrics.has(color)) {
    const make = (color, vertexColors) => withAO(
      new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.97, vertexColors }),
      'town-laundry' + (vertexColors ? '-v' : ''),
      (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec2 linenUV;')
          .replace('#include <common>', '#include <common>\nuniform float wxTime;')
          // pegged at the line (uv.y = 0); the free hem swings a few centimetres, each cloth out of step
          .replace('#include <begin_vertex>', `#include <begin_vertex>
        linenUV=uv; { float sw=uv.y*uv.y, ph=position.x*.9+position.z*.6;
          transformed.z+=sw*(.07*sin(wxTime*1.1+ph)+.025*sin(wxTime*2.7+ph*3.+uv.x*5.));
          transformed.x+=sw*.03*sin(wxTime*.8+ph*1.7); }`);
        shader.uniforms.wxTime = WX_UNIFORMS.wxTime;
        Object.assign(shader.uniforms, townU);
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform vec2 townWet; varying vec2 linenUV;')
          .replace(
            '#include <map_fragment>',
            `#include <map_fragment>
        float hem=step(.012,min(linenUV.x,abs(1.11-linenUV.x)));
        diffuseColor.rgb*=(.89+.09*wxNoise(linenUV*8.))*(.76+.24*hem)*(1.-.28*wxWet);
        totalEmissiveRadiance+=diffuseColor.rgb*townWet.y*.07;`
          );
      }
    );
    const mat = make(color, false);
    if (!fabrics.has('base')) fabrics.set('base', Object.assign(make(0xffffff, true), { name: 'town/drying linen' }));
    mat.name = 'town/drying linen';
    fabrics.set(color, tintOf(fabrics.get('base'), mat));
  }
  return fabrics.get(color);
}
function washing(b, M, A, B, dips, seed) {
  const curve = wire(b, M, new THREE.Vector3(...A), new THREE.Vector3(...B), dips),
    rnd = makeRng(seed);
  const length = curve.getLength(),
    start = 0.12;
  for (let i = 0; i < 7; i++) {
    const t = start + i * 0.1,
      span = (0.8 + rnd() * 0.63) / length,
      h = 0.58 + rnd() * 0.64,
      pale = [0xe8e0c9, 0xacb4a6, 0xc9b39b, 0xe3d8bf, 0xb99b8d][(i + seed) % 5];
    const nu = 9,
      nv = 6,
      g = new THREE.PlaneGeometry(1, 1, nu, nv),
      uv = g.attributes.uv,
      p = g.attributes.position;
    for (let v = 0; v <= nv; v++)
      for (let u = 0; u <= nu; u++) {
        const k = v * (nu + 1) + u,
          f = u / nu,
          j = v / nv,
          pt = curve.getPoint(t + span * f);
        const fold = 0.036 * Math.sin(f * 31 + j * 3) + 0.032 * Math.sin(f * 15 - j * 3);
        pt.y -= j * h + 0.027 * Math.sin(f * Math.PI) * (1 - j);
        pt.z += j * j * 0.16 + fold * (0.3 + j);
        pt.x += j * j * (0.06 + 0.066 * Math.cos(f * 14 + j));
        p.setXYZ(k, pt.x, pt.y, pt.z);
        uv.setXY(k, f * 1.11, j * h);
      }
    g.computeVertexNormals();
    b.add(textile(M, pale), g);
    for (const f of [0.06, 0.94]) {
      const v = curve.getPoint(t + span * f);
      b.add(M.wood, place(boxGeo(0.024, 0.092, 0.036), v.x, v.y + 0.019, v.z));
    }
  }
}
// A branching Virginia creeper clings to a strip alongside the jamb: six stems of rods, with leaf sprays of the
// shared vegetation at their joints.
function creeper(b, M, F, u, h, dir, seed) {
  const rnd = makeRng(seed);
  for (let j = 0; j < 6; j++) {
    let x = u,
      y = 0.18,
      k = 0.115;
    const dx = (j / 5 - 0.44) * 0.78;
    for (let i = 0; i < 17; i++) {
      const nx = x + (dx + 0.09 * Math.sin(i * 0.69 + j)) * 0.29 * dir + (rnd() - 0.5) * 0.16,
        ny = y + (h / 18) * (0.9 + 0.2 * rnd());
      F.rod(M.darkWood, [x, y, k], [nx, ny, k], i < 6 ? 0.018 : 0.01);
      // leaf sprays of the shared vegetation at each joint (src/town_trees.js), thinning toward the growing tip
      if (i > 2 && rnd() > (i - 11) * 0.12) {
        const o = F.point(0, 0, 0), q = F.point(0, 0, 1);
        for (const f of [0.25, 0.75]) climberLeaves(b, F.point(x + (nx - x) * f + (rnd() - 0.5) * 0.2, y + (ny - y) * f, k), q[0] - o[0], q[2] - o[2], rnd);
      }
      x = nx;
      y = ny;
    }
  }
  // the leaf-card finish stays: the weeds and drifts at the wall feet are drawn with it (src/town_geo.js)
  if (!Object.hasOwn(M, 'vine')) {
    M.vine = withAO(
      new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.93 }),
      'town-vines',
      (shader) => {
        Object.assign(shader.uniforms, townU);
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec2 leafUV;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nleafUV=uv;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform vec2 townWet; varying vec2 leafUV;')
          .replace('#include <map_fragment>', `#include <map_fragment>
        { float lt=clamp(leafUV.y,0.,1.), lw=.46*pow(max(sin(3.1416*pow(lt,.62)),0.),.8)*(1.-.13*step(.5,fract(lt*7.)))*step(.04,lt);
          if(abs(leafUV.x)>max(lw,.035*step(lt,.1))) discard;
          float rib=smoothstep(.05,.0,abs(leafUV.x))+.5*smoothstep(.06,.0,abs(fract(lt*5.-abs(leafUV.x)*2.2)-.5)*.5);
          diffuseColor.rgb*=(.8+.3*step(0.,leafUV.x))*(1.+.28*rib)*(.85+.3*lt)*(1.-.20*wxWet); }`)
          // light through the blade
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*townWet.y*.1;');
      }
    );
    M.vine.name = 'town/creeper';
  }
}
export function townLife(b, M) {
  for (const m of [-1, 1]) {
    const shop = facade(b, -15 * m, 16 * m, m > 0 ? Math.PI : 0);
    creeper(b, M, shop, -4.6, 5.75, 1, m > 0 ? 53 : 82);
    const deli = facade(b, -43 * m, 9 * m, m > 0 ? Math.PI : 0);
    creeper(b, M, deli, -4.5, 5.2, 1, m > 0 ? 32 : 54);
    const back = facade(b, -55.455 * m, 8 * m, (-m * Math.PI) / 2);
    for (let j = 0; j < 4; j++) bill(back, j * 0.39, 1.51 + (j % 2) * 0.14, (j + 1) % 3, 0.91 + j * 0.036, (j - 2) * 0.032);
    const parish = facade(b, -10.5 * m, -27 * m, m > 0 ? 0 : Math.PI);
    bill(parish, -1.66, 1.52, 0, 1.05, 0.025);
    const inner = facade(b, -43 * m, 16.69 * m, m > 0 ? Math.PI : 0);
    bill(inner, 4.05, 1.56, 1, 0.89, -0.015);
    // Wall hooks anchor over the side lanes; the central road stays open to the sun.
    washing(b, M, [-39 * m, 6.61, 16.85 * m], [-42.4 * m, 5.92, 31 * m], 0.68, 82 + (m > 0 ? 1 : 0));
    washing(b, M, [-10.3 * m, 6.63, 23.91 * m], [-8.6 * m, 6.07, 31 * m], 0.48, 77 + (m > 0 ? 1 : 0));
    wire(b, M, new THREE.Vector3(-37 * m, 6.45, -12.04 * m), new THREE.Vector3(-42.4 * m, 6.38, 9.01 * m), 1.08, 0.012);
  }
}
