// Town pieces: enterable two-storey houses (doorways, shootable windows, an inside stair up to a timber
// floor, a flat roof behind a parapet), closed blocks, a church with a bell tower, a fountain and
// house fronts for the skyline. Every walkable surface collides; decoration does not.
import { eaveDrain } from './town_stonework.js';
import { pantry, furnish, lampAndRug } from './town_rooms.js';
import { townBalcony, townAwning, doorSet, casements, rafterTails, stairDress } from './town_dress.js';
import { casementGlass } from './town_panes.js';
import { townRowDress, townBlockDress } from './town_models.js';
import { glazedDoor, shopFront, faceFixtures, SHOP } from './town_fronts.js';
import { dressedOpenings, closedWindow } from './town_facades.js';
import { wallFace, roof as tiledRoof } from './town_shapes.js';
import { boxGeo, place } from './geo.js';
import { wallRun, slab, solidStairs } from './prefabs_large.js';
import { drainpipe, quoins, chimney, cornice } from './props_street.js';
import { SURFACE } from './config_surface.js';
import { houseGeo, blockRoofGeo, blockWindowGeo, rowRoofGeo } from './town_geo.js';

export const HOUSE = { fh: 3.2, t: 0.3, slab: 0.22, parapet: 0.8, stairW: 1.3, door: [1.4, 2.35], win: [1.1, 0.95, 1.25] };
const SIDE_FLIP = { '-x': '+x', '+x': '-x', '-z': '+z', '+z': '-z' };

// o: { mat, trim, m: 1 | -1 (point mirror of the layout), doors: [{ side, c }], stair: 'w' | 'e',
//      parapet: m, shutter: material | null, canopy: [r, g, b] | null, balconies: [{ side, c }], chimney: material }
// Doors and the stair are given for m = 1; m = -1 turns the whole layout by 180 degrees.
export function house(b, M, x, z, w, d, o) {
  const m = o.m || 1, H = HOUSE, x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
  const doors = (o.doors || []).map((dr) => ({ side: m > 0 ? dr.side : SIDE_FLIP[dr.side], c: dr.c * m }));
  // stair along the west wall climbing +z ('w'), or along the east wall climbing -z ('e'); mirrored by m
  const east = (o.stair === 'e') !== (m < 0);
  const stairSide = east ? '+x' : '-x';
  const wallO = { surface: 'concrete', frame: o.trim, c: 0 };
  const groundWall = { ...wallO, skirt: SURFACE.lightSeal.skirt };
  const upperWall = { ...wallO, cover: 'plasterboard' };
  const sides = [['-z', 'x', z0 + H.t / 2, x0, x1, x], ['+z', 'x', z1 - H.t / 2, x0, x1, x], ['-x', 'z', x0 + H.t / 2, z0 + H.t, z1 - H.t, z], ['+x', 'z', x1 - H.t / 2, z0 + H.t, z1 - H.t, z]];
  const par = o.parapet || H.parapet, top = 2 * H.fh + par;
  const balconies = (o.balconies || []).map((bc) => ({ side: m > 0 ? bc.side : SIDE_FLIP[bc.side], c: bc.c * m }));
  for (const [side, axis, at, a0, a1, mid] of sides) {
    const face = at + (side[0] === '-' ? -H.t / 2 : H.t / 2);
    // Run the stone footing between doors. The opening is clear down to the threshold.
    const doorCuts=doors.filter(dr=>dr.side===side).map(dr=>mid+dr.c).sort((a,b)=>a-b);
    let start=a0;
    for(const stop of [...doorCuts.map(c=>c-H.door[0]/2),a1]){
      if(stop>start){const F=wallFace(b,side,face,(stop+start)/2);F.box(M.stone,0,.245,.025,stop-start,.49,.051);}
      start=stop+H.door[0];
    }
    for (let f = 0; f < 2; f++) {
      const ds = f === 0 ? doors.filter((dr) => dr.side === side) : [];
      const ops = openings(a0, a1, mid, ds, f === 0 && side === stairSide);
      wallRun(b, o.mat, axis, at, a0, a1, f * H.fh, H.fh, H.t, ops, f === 1 ? upperWall : groundWall);
      dressedOpenings(b, M, side, face, ops, f * H.fh, f === 1 ? o.shutter : null);
      const seed = Math.abs(Math.round(x * 3 + z * 7)) + f * 5 + side.charCodeAt(1) + (side[0] === '+' ? 2 : 0);
      if(f===0 && side===(m>0?'-z':'+z'))pantry(b,M,side,face,a0,a1,ops,Math.abs(Math.round(x+z)));
      else if (side !== stairSide) furnish(b, M, side, face, a0, a1, ops, f * H.fh + (f ? 0 : 0.02), seed);
      if (o.canopy) for (const dr of ds) townAwning(b, M, side, face, mid + dr.c, o.canopy);
      if (f === 1) for (const bc of balconies) if (bc.side === side) townBalcony(b, M, side, face, nearestOpening(ops, mid + bc.c), H.fh, seed);
      for (const [i, op] of ops.entries()) {
        if (op.y === 0) doorSet(b, M, side, face, op, ops, a0, a1, H.t, seed + i);
        else casements(b, M, side, face, op, f * H.fh, H.t, seed + i * 3, casementGlass(M)); // every window is glazed (src/town_panes.js)
      }
    }
    wallRun(b, o.mat, axis, at, a0, a1, 2 * H.fh, par, H.t, [], { surface: 'concrete' });
  }
  floors(b, M, o, x0, x1, z0, z1, east);
  // string course at the upper floor: a stone band over a smaller fillet
  cornice(b, M.dressed, x, z, w, d, H.fh + 0.02, 0.075, 0.13);
  cornice(b, M.dressed, x, z, w, d, H.fh - 0.075, 0.04, 0.06);
  cornice(b, M.stone, x, z, w, d, top + 0.05, 0.24, 0.18);

  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) quoins(b, M, x + sx * (w / 2 + 0.01), z + sz * (d / 2 + 0.01), -sx, -sz, top);
  drainpipe(b, M, x1 + 0.08, z0 + 0.5, top); drainpipe(b, M, x0 - 0.08, z1 - 0.5, top);
  chimney(b, M, o.chimney || o.mat, x + m * (w / 2 - 1.2), z - m * (d / 2 - 1.0), top - par);
  houseGeo(b, M, { x0, x1, z0, z1, y: top - par, par, m, stairSide, mat: o.mat });
}

// window opening nearest to along-wall position c (balconies sit in front of a real window)
function nearestOpening(ops, c) {
  let best = c, bd = 1e9;
  for (const op of ops) if (op.y > 0 && Math.abs(op.c - c) < bd) { bd = Math.abs(op.c - c); best = op.c; }
  return best;
}

// Windows every ~2.6 m along a wall, a door replacing the nearest window; none on the stair wall
// downstairs (the steps run along it).
function openings(a0, a1, mid, doors, stairWall) {
  const H = HOUSE, len = a1 - a0, n = Math.max(1, Math.floor((len - 1.2) / 2.6)), ops = [];
  for (let i = 0; i < n; i++) {
    const c = a0 + (len * (i + 0.5)) / n;
    if (stairWall) continue;
    if (doors.some((dr) => Math.abs(mid + dr.c - c) < H.door[0] / 2 + H.win[0] / 2 + 0.3)) continue;
    ops.push({ c, w: H.win[0], y: H.win[1], h: H.win[2] });
  }
  for (const dr of doors) ops.push({ c: mid + dr.c, w: H.door[0], y: 0, h: H.door[1] });
  return ops;
}

// Timber upper floor with a stairwell, the stair, a rail round the well, the roof slab, floor finishes.
function floors(b, M, o, x0, x1, z0, z1, east) {
  const H = HOUSE, ix0 = x0 + H.t, ix1 = x1 - H.t, iz0 = z0 + H.t, iz1 = z1 - H.t, run = 0.28, n = Math.round(H.fh / 0.2), len = n * run;
  const sx = east ? ix1 - H.stairW / 2 : ix0 + H.stairW / 2, zs = east ? iz1 - 0.4 : iz0 + 0.4, dir = east ? '-z' : '+z', s = east ? -1 : 1;
  solidStairs(b, M.wall, sx, zs, 0, H.fh, dir, H.stairW, { surface: 'concrete' });
  stairDress(b, M, sx, zs, s, H.stairW, n, run, H.fh / n, east ? 1 : -1);
  for (const f of [0, 1]) lampAndRug(b, M, (x0 + x1) / 2 + (east ? -1 : 1) * 1.0, (z0 + z1) / 2, f * H.fh + (f ? 0 : 0.02), (f + 1) * H.fh - H.slab, Math.round(x0 + z0) + f);
  // stairwell: open from the second step to the top, wide enough for a climbing body. A climber's
  // back edge trails a body width behind the riser it steps onto, so the opening must start well
  // before the first tread where standing height would reach the floor slab (1.2 m here).
  const hw = H.stairW + 0.4, hz0 = zs + s * 0.4, hz1 = zs + s * len;
  const wx0 = east ? ix1 - hw : ix0, wx1 = east ? ix1 : ix0 + hw, wz0 = Math.min(hz0, hz1), wz1 = Math.max(hz0, hz1);
  const y0 = H.fh - H.slab, y1 = H.fh, fo = { surface: 'wood', c: 0.01 };
  slab(b, M.planks, ix0, y0, iz0, ix1, y1, wz0, fo);
  slab(b, M.planks, ix0, y0, wz1, ix1, y1, iz1, fo);
  slab(b, M.planks, east ? ix0 : wx1, y0, wz0, east ? wx0 : ix1, y1, wz1, fo);
  const railX = east ? wx0 : wx1, railZ = east ? wz1 : wz0;
  rail(b, o.trim, railX, H.fh, wz0, railX, wz1);
  rail(b, o.trim, wx0, H.fh, railZ, wx1, railZ);
  slab(b, M.wall, ix0, 2 * H.fh - H.slab, iz0, ix1, 2 * H.fh, iz1, { surface: 'concrete' });
  b.add(M.planks, place(boxGeo(ix1 - ix0, 0.02, iz1 - iz0, 0, (ix0 + ix1) / 2, 0, (iz0 + iz1) / 2), (ix0 + ix1) / 2, 0.01, (iz0 + iz1) / 2));
}

function rail(b, mat, xa, y, za, xb, zb) {
  const alongX = Math.abs(xb - xa) > Math.abs(zb - za), len = Math.abs(alongX ? xb - xa : zb - za), mx = (xa + xb) / 2, mz = (za + zb) / 2;
  b.box(mat, mx, y + 1.0, mz, alongX ? len : 0.06, 0.06, alongX ? 0.06 : len, { collide: false });
  for (let a = 0; a <= len + 0.01; a += 0.9) b.box(mat, alongX ? Math.min(xa, xb) + a : mx, y + 0.5, alongX ? mz : Math.min(za, zb) + a, 0.05, 1.0, 0.05, { collide: false });
  b.collider(alongX ? Math.min(xa, xb) : mx - 0.04, y, alongX ? mz - 0.04 : Math.min(za, zb), alongX ? Math.max(xa, xb) : mx + 0.04, y + 1.05, alongX ? mz + 0.04 : Math.max(za, zb), { bulletPass: true, surface: 'wood' });
}

function sashGlass(b,M,x,y,z,w,d,hh=1.3){
  const g=b.box(M.sash,x,y,z,w,hh,d,{collide:false}),p=g.attributes.position,uv=g.attributes.uv;
  for(let j=0;j<p.count;j++)uv.setXY(j,(w<d?p.getZ(j)-z:p.getX(j)-x)/Math.max(w,d)+.5,(p.getY(j)-y)/hh+.5);
}

// Closed building: one collider (none with collide = false), glass panes set into every facade.
export function closedBlock(b, M, x, z, w, d, h, mat, roofMat, collide = true, chimMat = null) {
  const L = SURFACE.lightSeal;
  b.box(mat, x, h / 2, z, w, h, d, { surface: 'concrete', c: 0.03, collide });
  b.box(mat, x, (L.overlap - L.skirt) / 2, z, Math.max(0.1, w - 2 * L.inset), L.skirt + L.overlap, Math.max(0.1, d - 2 * L.inset), { collide: false, lightSkirt: true });
  b.box(roofMat || mat, x, h + 0.3, z, w + 0.3, 0.6, d + 0.3, { collide: false, c: 0.03 });
  cornice(b, M.stone, x, z, w, d, h - 0.1, 0.22, 0.2);
  cornice(b, M.stone, x, z, w, d, 0.3, 0.05, 0.6);
  if (h > 4) {
    const lip = .32;
    tiledRoof(b,M,x,z,w+lip*2,d+lip*2,h+.62,Math.min(2.1,d*.18));
    eaveDrain(b,M,x,z,w,d,h+.62);
    blockRoofGeo(b, M, x, z, w, d, h + 0.62, h + 0.62 + Math.min(2.1, d * 0.18), collide);
    if (collide) for (const sd of [-1, 1]) rafterTails(b, M, x - w / 2, x + w / 2, h + 0.62, z + sd * d / 2, sd);
  }
  if (chimMat) chimney(b, M, chimMat, x - w * 0.25, z + d * 0.2, h + 0.6, 1.4);
  if (collide || h > 6) townBlockDress(b, M, x, z, w, d, h, collide);
  const floorsN = Math.max(1, Math.floor(h / 3.2));
  for (let f = 0; f < floorsN; f++) {
    const y = f * 3.2 + 1.6;
    for (const [len, along, at, axis] of [[w, x, z - d / 2 - 0.01, 'x'], [w, x, z + d / 2 + 0.01, 'x'], [d, z, x - w / 2 - 0.01, 'z'], [d, z, x + w / 2 + 0.01, 'z']]) {
      const n = Math.max(1, Math.floor((len - 1) / 2.6));
      const side = axis === 'x' ? (at > z ? '+z' : '-z') : (at > x ? '+x' : '-x'), seed0 = f * 7 + Math.round(x + z) + side.charCodeAt(1) + (side[0] === '+' ? 3 : 0);
      const street = f === 0 && collide && h > 4, door = n >> 1, shop = n >= 3 ? door - 1 + 2 * (Math.abs(seed0) % 2) : -1;
      if (street) faceFixtures(b, M, side, at, along - len / 2, along + len / 2, h, seed0, Math.abs(seed0) % 2 ? ['fresco', 'olive'][Math.abs(seed0 >> 1) % 2] : null);
      for (let i = 0; i < n; i++) {
        const c = along - len / 2 + (len * (i + 0.5)) / n, wide = street && i === shop, pw = wide ? SHOP.w : 1, py = wide ? SHOP.y : y, ph = wide ? SHOP.h : 1.3;
        if (axis === 'x') sashGlass(b,M,c,py,at,pw,.04,ph);
        else sashGlass(b,M,at,py,c,.04,pw,ph);
        if (wide) shopFront(b, M, side, at, c, seed0 + i);
        else if (street && i === door) glazedDoor(b, M, side, at, c, seed0 + i);
        else {
          closedWindow(b, M, side, at, c, y, i + f*7 + Math.round(x+z), collide);
          if (collide) blockWindowGeo(b, M, side, at, c, y, i + f * 7 + Math.round(x + z));
        }
      }
    }
  }
}

// Row of house fronts with pitched roofs beyond the play area (visual only), along x at z.
export function rowFronts(b, M, x0, x1, z, depth, mats, roof, seed = 0, chimMat = null) {
  let x = x0, i = seed;
  while (x < x1 - 4) {
    const w = Math.min(7 + ((i * 37) % 5), x1 - x), h = 6.4 + ((i * 53) % 3) * 1.6, mat = mats[i % mats.length], cx = x + w / 2;
    b.box(mat, cx, h / 2, z, w - 0.1, h, depth, { collide: false });
    tiledRoof(b, M, cx, z, w+.05, depth+.65, h, depth*.38);
    rowRoofGeo(b, M, cx, z, w, depth, h, h + depth * 0.38);
    eaveDrain(b,M,cx,z,w,depth,h);
    rafterTails(b, M, cx - w / 2 + 0.1, cx + w / 2 - 0.1, h, z - Math.sign(z) * depth / 2, -Math.sign(z));
    if (chimMat && i % 2 === 0) chimney(b, M, chimMat, cx + w * 0.22, z + depth * 0.12, h + depth * 0.18, 1.5);
    townRowDress(b, M, cx, w, h, z - Math.sign(z) * (depth / 2 + 0.01), Math.sign(z), i);
    for (let f = 0; f < Math.floor(h / 3.2); f++) for (let k = 0; k < Math.floor(w / 2.6); k++) {
      for (const side of [-1,1]) {
        const c=x+1.5+k*2.6, y=f*3.2+1.7, face=z+side*(depth/2+.01);
        sashGlass(b,M,c,y,face,1,.04);
        if(side!==-Math.sign(z)) continue;
        if (f === 0 && k === 1) glazedDoor(b, M, side>0?'+z':'-z', face, c, i + k, true);
        else closedWindow(b,M,side>0?'+z':'-z',face,c,y,i+k+f,false);
      }
    }
    x += w; i++;
  }
}
