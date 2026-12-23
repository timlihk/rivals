// Hand-lettered shop boards, enamel street plaques, clocks and paper labels.
// One procedurally drawn atlas for the whole quarter, including every clock face.
import * as THREE from 'three';
import { makeRng } from './textures.js';
import { withAO } from './materials.js';

const boards = {
  forno: ['FORNO  A  LEGNA', 'PANE   •   BISCOTTI   •   FOCACCE', '#45392c', '#e5c591'],
  vino: ['VINI  E  OLI', 'VINO SFUSO   •   OLIO NUOVO', '#414c40', '#e1c99b'],
  drogheria: ['DROGHERIA', 'CAFFÈ   ·   SPEZIE   ·   COLONIALI', '#775044', '#efe0bf'],
  fiori: ['FIORI  E  PIANTE', 'SEMI   ·   BULBI   ·   VASI', '#5c6760', '#f3debd'],
  fruit: ['ORTOFRUTTA', 'PRODOTTI DI STAGIONE', '#f2dfb7', '#534e3c'],
  pesche: ['PESCHE', '2,80   /   kg', '#2d3733', '#f4e8ce'],
  limoni: ['LIMONI', '1,90   /   kg', '#303d36', '#f1dfa5'],
  pomodori: ['POMODORI', '2,40   /   kg', '#373a32', '#f1dfc0'],
  piazza: ['PIAZZA DEL MERCATO', 'RIONE ALTO', '#dfd7bc', '#37465a'],
  via: ['VICOLO DEL POZZO', 'COMUNE DI VALDOLMO', '#dfd7bc', '#37465a'],
  via2: ['VIA DEL FORNO', 'COMUNE DI VALDOLMO', '#dfd7bc', '#37465a'],
  anno: ['A · D · MDCCXII', 'FONS CIVITATIS', '#998a6d', '#473e31'],
  olive: ['OLIO  NUOVO', 'FRANTOIO SOCIALE', '#a78954', '#3b352c'],
  sacco: ['FARINA  00', 'MACINATA A PIETRA', '#c0ac7a', '#413e31'],
  fresco: ['MERCATO COPERTO', 'ERBE   •   GRANAGLIE   •   LEGUMI', '#82634d', '#edd4a1'],
};
const rows = 8,
  cols = 2,
  cw = 512,
  ch = 160,
  slots = new Map();
let ink;
function makeAtlas() {
  const c = document.createElement('canvas');
  c.width = cw * cols;
  c.height = ch * rows;
  const g = c.getContext('2d'),
    rnd = makeRng(2219);
  Object.entries(boards).forEach(([key, [name, sub, bg, fg]], i) => {
    const x = (i % cols) * cw,
      y = Math.floor(i / cols) * ch;
    slots.set(key, [x, y]);
    g.save();
    g.translate(x, y);
    g.fillStyle = bg;
    g.fillRect(0, 0, cw, ch);
    g.strokeStyle = fg;
    g.lineWidth = 1.5;
    g.strokeRect(9, 9, cw - 18, ch - 18);
    g.strokeRect(14, 14, cw - 28, ch - 28);
    for (const a of [21, cw - 21])
      for (const b of [21, ch - 21]) {
        g.beginPath();
        g.arc(a, b, 2.4, 0, Math.PI * 2);
        g.fillStyle = '#524b3e';
        g.fill();
      }
    g.fillStyle = fg;
    g.textAlign = 'center';
    const fascia = i < 4;
    g.save();
    g.translate(cw / 2, 0);
    g.scale(fascia ? 0.43 : 1, 1);
    g.font = fascia ? 'bold 76px Georgia' : 'bold 51px Georgia';
    g.fillText(name, 0, fascia ? 99 : 84, fascia ? 1040 : cw - 64);
    g.restore();
    g.font = fascia ? '14px Georgia' : '19px Georgia';
    g.fillText(sub, cw / 2, fascia ? 131 : 122, fascia ? 174 : cw - 48);
    for (let k = 0; k < 850; k++) {
      g.globalAlpha = rnd() * 0.21;
      g.fillStyle = k % 3 ? '#413b30' : '#fff0cc';
      g.fillRect(rnd() * cw, rnd() * ch, 1 + rnd() * 4, 1 + rnd() * 2);
    }
    g.restore();
  });
  const x = cw,
    y = 7 * ch;
  slots.set('clock', [x, y]);
  g.save();
  g.translate(x + cw / 2, y + ch / 2);
  g.scale(cw / ch, 1);
  g.fillStyle = '#ccbd96';
  g.fillRect(-80, -80, 160, 160);
  for (const r of [74, 70, 54]) {
    g.strokeStyle = '#544633';
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.stroke();
  }
  for (let j = 0; j < 60; j++) {
    g.save();
    g.rotate((j * Math.PI) / 30);
    g.fillStyle = '#574b38';
    g.fillRect(-0.8, -68, 1.6, j % 5 ? 3 : 6);
    g.restore();
  }
  const roman = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  for (let j = 0; j < 12; j++) {
    g.save();
    g.rotate((j * Math.PI) / 6);
    g.fillStyle = '#41372a';
    g.font = 'bold 14px Georgia';
    g.textAlign = 'center';
    g.fillText(roman[j], 0, -47);
    g.restore();
  }
  g.fillStyle = '#292a26';
  for (const [a, l] of [
    [2.17, 38],
    [-1.46, 55],
  ]) {
    g.save();
    g.rotate(a);
    g.beginPath();
    g.moveTo(-2, 8);
    g.lineTo(-3, -l * 0.65);
    g.lineTo(0, -l);
    g.lineTo(3, -l * 0.65);
    g.lineTo(2, 8);
    g.fill();
    g.restore();
  }
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  ink = withAO(new THREE.MeshStandardMaterial({ map: t, roughness: 0.83 }), 'town-ink');
  ink.name = 'town/lettering';
  ink.userData.noShadow = true;
}
// Local front is +Z. Rectangular stock or the circular bezel of the clock.
let ghost;
// The same lettering painted straight on a wall long ago: thin, bleached, the wall showing through.
export function inscriptionFaded(b, key, x, y, z, w, h, rotation) {
  if (!ink) makeAtlas();
  if (!ghost) {
    ghost = withAO(new THREE.MeshStandardMaterial({ map: ink.map, roughness: 0.95, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), 'town-ink-faded', (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  { vec2 gq=vWPosAO.xy*3.1+vWPosAO.zy*2.3; float gn=fract(sin(dot(floor(gq*7.),vec2(12.99,78.23)))*43758.5)*.5+fract(sin(dot(floor(gq*1.7),vec2(39.3,11.1)))*4375.8)*.5;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.7,.55),.35); diffuseColor.a*=smoothstep(.18,.62,gn); }`);
    });
    ghost.name = 'town/painted wall sign';
    ghost.userData.noShadow = true;
  }
  inscription(b, key, x, y, z, w, h, rotation, false, ghost);
}
export function inscription(b, key, x, y, z, w, h, rotation, circular = false, mat = null) {
  if (!ink) makeAtlas();
  const [u, v] = slots.get(key);
  const g = circular ? new THREE.CircleGeometry(0.5, 48).scale(w, h, 1) : new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, (u + 2 + uv.getX(i) * (cw - 4)) / (cols * cw), 1 - (v + ch - 2 - uv.getY(i) * (ch - 4)) / (rows * ch));
  g.rotateY(rotation);
  g.translate(x, y, z);
  b.add(mat || ink, g);
}
