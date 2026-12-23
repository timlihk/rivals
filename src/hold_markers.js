// One world marker per capture point: ground ring, a thin column and a letter billboard, merged into a
// single mesh so a Hold match adds three draw calls. No shadows. The letter's four-to-N vertices are
// rewritten in place each frame to face the camera. Edge chevrons are DOM (src/hud_hold.js), not draws.
import * as THREE from 'three';
import { DOM } from './dom_config.js';
import { HOLD } from './config_hold.js';
import { TEAMS } from './soldier_config.js';
import { resolvePaletteId } from './access_colors.js';
import { setMinimapHoldPainter, worldToRadar } from './hud_minimap_draw.js';

const M = HOLD.marker;
const N = DOM.points;
const LETTER_QUADS = 8;
const LETTER_VERTS = LETTER_QUADS * 6;

const _mm = { n: 0, x: [0, 0, 0], z: [0, 0, 0], owner: [-1, -1, -1], pal: 'standard' };
const _radar = { x: 0, y: 0 };
const _css = ['', '', ''];
const _cssKey = ['', '', ''];
let _font = '';

function seg(dst, x0, y0, x1, y1, w) {
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const px = -dy / len * w, py = dx / len * w;
  const c = [x0 + px, y0 + py, x0 - px, y0 - py, x1 - px, y1 - py, x1 + px, y1 + py];
  // Counter-clockwise in letter space. On this camera that faces the viewer
  // (the clockwise winding was culled and the billboard disappeared).
  const order = [0, 1, 2, 0, 2, 3];
  for (let i = 0; i < order.length; i++) {
    const k = order[i] * 2;
    dst.push(c[k], c[k + 1]);
  }
}

function letterTemplate(draw) {
  const raw = [];
  draw(raw);
  const out = new Float32Array(LETTER_VERTS * 2);
  const n = Math.min(raw.length, out.length);
  for (let i = 0; i < n; i++) out[i] = raw[i];
  return out;
}

const LETTERS = [
  letterTemplate((d) => {
    seg(d, -0.42, -0.7, 0, 0.72, 0.13);
    seg(d, 0.42, -0.7, 0, 0.72, 0.13);
    seg(d, -0.24, -0.02, 0.24, -0.02, 0.1);
  }),
  letterTemplate((d) => {
    seg(d, -0.34, -0.7, -0.34, 0.7, 0.12);
    seg(d, -0.34, 0.58, 0.16, 0.58, 0.1);
    seg(d, -0.34, 0.02, 0.2, 0.02, 0.1);
    seg(d, -0.34, -0.58, 0.16, -0.58, 0.1);
    seg(d, 0.22, 0.58, 0.22, 0.08, 0.1);
    seg(d, 0.26, -0.04, 0.26, -0.58, 0.1);
  }),
  letterTemplate((d) => {
    seg(d, -0.28, -0.7, -0.28, 0.7, 0.12);
    seg(d, -0.28, 0.58, 0.36, 0.58, 0.1);
    seg(d, -0.28, -0.58, 0.36, -0.58, 0.1);
  }),
];

function pushTri(arr, at, ax, ay, az, bx, by, bz, cx, cy, cz) {
  arr[at] = ax; arr[at + 1] = ay; arr[at + 2] = az;
  arr[at + 3] = bx; arr[at + 4] = by; arr[at + 5] = bz;
  arr[at + 6] = cx; arr[at + 7] = cy; arr[at + 8] = cz;
  return at + 9;
}

function buildStatic(arr) {
  const seg = M.ringSeg;
  const ri = DOM.radius - M.ringWidth / 2, ro = DOM.radius + M.ringWidth / 2;
  const y = M.lift;
  let at = 0;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    at = pushTri(arr, at, c0 * ri, y, s0 * ri, c1 * ro, y, s1 * ro, c0 * ro, y, s0 * ro);
    at = pushTri(arr, at, c0 * ri, y, s0 * ri, c1 * ri, y, s1 * ri, c1 * ro, y, s1 * ro);
  }
  const r = M.columnR, y0 = M.lift, y1 = M.lift + M.columnH;
  const corner = [[r, r], [-r, r], [-r, -r], [r, -r]];
  for (let i = 0; i < 4; i++) {
    const a = corner[i], b = corner[(i + 1) % 4];
    // Outward. The previous order faced inward, and a double-sided column around the
    // camera tinted the whole view from inside the point.
    at = pushTri(arr, at, a[0], y0, a[1], b[0], y1, b[1], b[0], y0, b[1]);
    at = pushTri(arr, at, a[0], y0, a[1], a[0], y1, a[1], b[0], y1, b[1]);
  }
  return at / 3;
}

const STATIC_VERTS = M.ringSeg * 6 + 24;
const TOTAL = STATIC_VERTS + LETTER_VERTS;

// The ring's front face points up. The column's front face points outward, so a player
// standing inside the point does not look through the back of the column.
export function markerFaces() {
  const pos = new Float32Array(TOTAL * 3);
  buildStatic(pos);
  const ax = pos[0], ay = pos[1], az = pos[2];
  const bx = pos[3], by = pos[4], bz = pos[5];
  const cx = pos[6], cy = pos[7], cz = pos[8];
  const ringUp = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
  const o = M.ringSeg * 6 * 3;
  const dx = pos[o], dy = pos[o + 1], dz = pos[o + 2];
  const ex = pos[o + 3], ey = pos[o + 4], ez = pos[o + 5];
  const fx = pos[o + 6], fy = pos[o + 7], fz = pos[o + 8];
  const columnOut = (ex - dx) * (fy - dy) - (ey - dy) * (fx - dx);
  return { ringUp: ringUp > 0 && ay === by && by === cy, columnOut: columnOut > 0 && dz > 0 && ez > 0 && fz > 0 };
}

function paletteColor(owner, name) {
  if (owner !== 0 && owner !== 1) return M.neutral;
  const id = resolvePaletteId(name);
  const pal = (TEAMS.palettes && (TEAMS.palettes[id] || TEAMS.palettes.standard)) || TEAMS.palettes.standard;
  return owner === 0 ? pal.blue : pal.red;
}

function paintColor(attr, owner, name) {
  const c = paletteColor(owner, name);
  const a = attr.array;
  for (let i = 0; i < STATIC_VERTS; i++) {
    a[i * 3] = c[0]; a[i * 3 + 1] = c[1]; a[i * 3 + 2] = c[2];
  }
  // The letter sits against the sky. White reads there; the ring and the column keep the owner colour.
  for (let i = STATIC_VERTS; i < TOTAL; i++) {
    a[i * 3] = 1; a[i * 3 + 1] = 1; a[i * 3 + 2] = 1;
  }
  attr.needsUpdate = true;
}

const _basis = { rx: 1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0 };

function readBasis(camera) {
  const e = camera && camera.matrixWorld && camera.matrixWorld.elements;
  if (!e) return false;
  _basis.rx = e[0]; _basis.ry = e[1]; _basis.rz = e[2];
  _basis.ux = e[4]; _basis.uy = e[5]; _basis.uz = e[6];
  return true;
}

export function setHoldMinimap(points, owner, pal) {
  _mm.n = points ? N : 0;
  _mm.pal = pal || 'standard';
  if (!points) return;
  for (let i = 0; i < N; i++) {
    _mm.x[i] = points[i][0];
    _mm.z[i] = points[i][2];
    _mm.owner[i] = owner[i];
  }
}

function cssColor(i, owner, colorblind) {
  const id = typeof colorblind === 'string' ? resolvePaletteId(colorblind) : colorblind === true ? 'deutan' : resolvePaletteId(_mm.pal);
  const key = owner + ':' + id;
  if (_cssKey[i] === key) return _css[i];
  _cssKey[i] = key;
  const c = paletteColor(owner, id);
  _css[i] = 'rgb(' + ((c[0] * 255) | 0) + ',' + ((c[1] * 255) | 0) + ',' + ((c[2] * 255) | 0) + ')';
  return _css[i];
}

function paintHoldMinimap(ctx, cx, cy, state, scale, colorblind) {
  if (!_mm.n || !state) return;
  if (_font !== '11') { ctx.font = '700 11px sans-serif'; _font = '11'; }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < N; i++) {
    worldToRadar(_mm.x[i], _mm.z[i], state.px, state.pz, state.yaw, scale, _radar);
    const x = cx + _radar.x, y = cy + _radar.y;
    ctx.fillStyle = cssColor(i, _mm.owner[i], colorblind);
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#071016';
    ctx.fillText('ABC'[i], x, y + 0.5);
  }
}

setMinimapHoldPainter(paintHoldMinimap);

export class HoldMarkers {
  constructor(game) {
    this.game = game;
    this.group = null;
    this.meshes = [];
    this.pos = [];
    this.col = [];
    this.colorKey = ['', '', ''];
    this.time = 0;
  }

  _ensure() {
    if (this.group) return;
    this.group = new THREE.Group();
    this.group.name = 'holdPoints';
    this.group.visible = false;
    for (let i = 0; i < N; i++) {
      const pos = new Float32Array(TOTAL * 3);
      buildStatic(pos);
      const col = new Float32Array(TOTAL * 3);
      const geo = new THREE.BufferGeometry();
      const pa = new THREE.BufferAttribute(pos, 3);
      const ca = new THREE.BufferAttribute(col, 3);
      geo.setAttribute('position', pa);
      geo.setAttribute('color', ca);
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, M.lift + M.columnH * 0.5, 0), DOM.radius + 2);
      const mat = new THREE.MeshBasicMaterial({
        vertexColors: true, transparent: true, opacity: M.alpha,
        depthWrite: false, fog: false, toneMapped: false, side: THREE.FrontSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = true;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.userData.noAO = true;
      this.group.add(mesh);
      this.meshes.push(mesh);
      this.pos.push(pa);
      this.col.push(ca);
    }
    if (this.game.scene) this.game.scene.add(this.group);
  }

  sync(state, dt, contested) {
    if (!state) { this.hide(); return; }
    this._ensure();
    if (this.group.parent == null && this.game.scene) this.game.scene.add(this.group);
    this.group.visible = true;
    this.time += dt || 0;
    const pal = (this.game.hudTeam && this.game.hudTeam.palette) || TEAMS.palette || 'standard';
    const cam = this.game.camera;
    const faced = readBasis(cam);
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 7);
    const yLetter = M.lift + M.columnH + M.letterGap + M.letter * 0.5;
    const scale = M.letter / 1.42;
    for (let i = 0; i < N; i++) {
      const p = state.points[i];
      const mesh = this.meshes[i];
      if (mesh.position.x !== p[0] || mesh.position.y !== p[1] || mesh.position.z !== p[2]) mesh.position.set(p[0], p[1], p[2]);
      const key = state.owner[i] + pal;
      if (this.colorKey[i] !== key) { this.colorKey[i] = key; paintColor(this.col[i], state.owner[i], pal); }
      const fight = contested && contested[i];
      const opacity = fight ? M.alpha + (M.alphaFight - M.alpha) * pulse : M.alpha;
      if (mesh.material.opacity !== opacity) mesh.material.opacity = opacity;
      if (!faced) continue;
      const arr = this.pos[i].array;
      const tmpl = LETTERS[i];
      const base = STATIC_VERTS * 3;
      for (let v = 0; v < LETTER_VERTS; v++) {
        const lx = tmpl[v * 2] * scale, ly = tmpl[v * 2 + 1] * scale;
        const o = base + v * 3;
        arr[o] = _basis.rx * lx + _basis.ux * ly;
        arr[o + 1] = yLetter + _basis.ry * lx + _basis.uy * ly;
        arr[o + 2] = _basis.rz * lx + _basis.uz * ly;
      }
      this.pos[i].needsUpdate = true;
    }
    setHoldMinimap(state.points, state.owner, pal);
  }

  hide() {
    if (this.group) this.group.visible = false;
    setHoldMinimap(null);
  }
}
