// Each rendered water triangle bounds a vertical prism. Clip the flight segment against its three
// edges in barycentric coordinates and against its sloping top and bottom. Cast distances are metres.
import { Vector3 } from 'three';

const CELL = 8, MAX_CELLS = 64, EPS = 1e-7;
const cell = x => Math.floor(x / CELL);
const key = (i, j) => i * 65536 + j;
const a = new Vector3(), b = new Vector3(), c = new Vector3();
let enter, exit;

// Intersect [enter, exit] with the half space value + t * slope >= 0.
function clip(value, slope) {
  if (slope > 0) enter = Math.max(enter, -value / slope);
  else if (slope < 0) exit = Math.min(exit, -value / slope);
  else if (value < -EPS) return false;
  return exit > enter + EPS;
}

export class Water {
  constructor(world, shared) {
    this.large = [];
    this.cells = new Map();
    this.stamp = 0;
    this.result = {};
    this.floor = -30;
    this.highest = -Infinity;
    world?.updateWorldMatrix(true, true);
    world?.traverse(mesh => {
      const mat = mesh.material, data = mat?.userData;
      if (!mesh.isMesh || !data) return;
      if (data.seabed) (this.land ??= new Water())._mesh(mesh, {});
      if (mat === shared || data.waterSurface || data.film) this._mesh(mesh, data);
      if (data.sea) (this.land ??= new Water())._landRect(data.sea);
    });
  }

  _mesh(mesh, data) {
    const g = mesh.geometry, pos = g.attributes.position, index = g.index;
    const vertex = (out, i) => out.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
    for (let i = 0; i < (index?.count ?? pos.count); i += 3) {
      vertex(a, i); vertex(b, i + 1); vertex(c, i + 2);
      this._add(g, i, data);
    }
  }

  // The backdrop terrain leaves a rectangular hole for the playable land above the tide.
  _landRect({minX, maxX, minZ, maxZ, y}) {
    a.set(minX,y,minZ); b.set(maxX,y,minZ); c.set(maxX,y,maxZ);
    this._add(null,0,{});
    b.set(minX,y,maxZ);
    this._add(null,0,{});
  }

  _add(g, index, data) {
    const ux = b.x - a.x, uz = b.z - a.z, vx = c.x - a.x, vz = c.z - a.z;
    const det = ux * vz - uz * vx;
    if (Math.abs(det) < EPS) return;
    const film = data.film, lift = film?.depth ?? 0;
    const authored = data.waterDepth;
    const depth = typeof authored === 'function' ? authored((a.z + b.z + c.z) / 3, a.y) : authored;
    const tri = {
      x: a.x, y: a.y + lift, z: a.z, ux: vz / det, uz: -vx / det, vx: -uz / det, vz: ux / det,
      uy: b.y - a.y, vy: c.y - a.y, depth: film ? lift : depth ?? Infinity,
      top: Math.max(a.y, b.y, c.y) + lift, sea: !!data.sea, film, g, index, stamp: 0,
    };
    this.highest = Math.max(this.highest, tri.top);
    this.floor = Math.min(this.floor, Math.min(a.y, b.y, c.y) - 2);
    const x0 = cell(Math.min(a.x, b.x, c.x)), x1 = cell(Math.max(a.x, b.x, c.x));
    const z0 = cell(Math.min(a.z, b.z, c.z)), z1 = cell(Math.max(a.z, b.z, c.z));
    // The sea is typically just two triangles. Keep it out of thousands of small terrain cells.
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > MAX_CELLS) { this.large.push(tri); return; }
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const k = key(x, z);
      if (!this.cells.has(k)) this.cells.set(k, []);
      this.cells.get(k).push(tri);
    }
  }

  // Subtract the solid intervals below the mainland and island triangles. Both vertical
  // shots through the shallows and horizontal paths across a shoreline use the triangle bed.
  _aboveBed(x,y,z,dx,dy,dz,lo,hi) {
    while (hi-lo > EPS) {
      const land = this.land.cast(x+dx*lo,y+dy*lo,z+dz*lo,dx,dy,dz,hi-lo);
      if (!land || land.start > EPS) {
        enter = lo; exit = land ? lo+land.start : hi;
        this.bedAtEnd = !!land;
        return true;
      }
      lo += land.end;
    }
    return false;
  }

  // First non-empty wet interval. The next cast reuses the result.
  cast(x, y, z, dx, dy, dz, len) {
    const low = Math.min(y, y + dy * len);
    if (!(len > 0) || low > this.highest + EPS) return null;
    this.result.start = Infinity; this.result.end = 0;
    this.stamp++;
    this._scan(this.large, x, y, z, dx, dy, dz, len, low);
    if (this.cells.size) {
      const x1 = cell(x + dx * len), z1 = cell(z + dz * len), x0 = cell(x), z0 = cell(z);
      for (let i = Math.min(x0, x1); i <= Math.max(x0, x1); i++)
        for (let j = Math.min(z0, z1); j <= Math.max(z0, z1); j++)
          this._scan(this.cells.get(key(i, j)), x, y, z, dx, dy, dz, len, low);
    }
    return this.result.start === Infinity ? null : this.result;
  }

  // Total distance submerged and first visible entry along a segment already clipped by solid contacts.
  path(x, y, z, dx, dy, dz, len) {
    let offset = 0, wet = 0;
    this.entry = Infinity; this.endsWet = false;
    while (offset < len) {
      const hit = this.cast(x + dx * offset, y + dy * offset, z + dz * offset, dx, dy, dz, len - offset);
      if (!hit) break;
      if (hit.surface && this.entry === Infinity) {
        this.entry = offset + hit.start;
        this.entryDepth = hit.depth;
      }
      if (!hit.film) wet += hit.end - hit.start;
      offset += hit.end;
      this.endsWet = offset >= len - EPS;
    }
    return wet;
  }

  // A dry road or path ribbon can cover a wet patch on the underlying heightfield.
  _covered(tri, x, z, height) {
    const candidates = this.cells.get(key(cell(x), cell(z)));
    if (!candidates) return false;
    for (const other of candidates) {
      if (!other.film || tri === other) continue;
      const rx = x - other.x, rz = z - other.z;
      const u = rx * other.ux + rz * other.uz, v = rx * other.vx + rz * other.vz;
      if (u >= 0 && v >= 0 && u + v <= 1 && other.y + u * other.uy + v * other.vy > height + EPS) return true;
    }
    return false;
  }

  _scan(list, x, y, z, dx, dy, dz, len, low) {
    if (!list) return;
    const out = this.result;
    for (const tri of list) {
      if (tri.stamp === this.stamp || low > tri.top + EPS) continue;
      tri.stamp = this.stamp;
      const rx = x - tri.x, rz = z - tri.z;
      const u = rx * tri.ux + rz * tri.uz, v = rx * tri.vx + rz * tri.vz;
      const du = dx * tri.ux + dz * tri.uz, dv = dx * tri.vx + dz * tri.vz;
      const below = tri.y + u * tri.uy + v * tri.vy - y, slope = du * tri.uy + dv * tri.vy - dy;
      enter = 0; exit = len;
      if (!clip(below, slope) || !clip(tri.depth - below, -slope) ||
          !clip(u, du) || !clip(v, dv) || !clip(1 - u - v, -du - dv)) continue;
      if (enter > out.start) continue;
      if (tri.sea && !this._aboveBed(x,y,z,dx,dy,dz,enter,exit)) continue;
      if (enter > out.start || (enter === out.start && exit <= out.end)) continue;
      const px = x + dx * enter, pz = z + dz * enter;
      const onSurface = slope > 0 && Math.abs(below + slope * enter) < EPS;
      if (tri.film && (!onSurface || !tri.film.wet(tri, px, pz, u + du * enter, v + dv * enter) ||
          this._covered(tri, px, pz, y + dy * enter))) continue;
      out.start = enter; out.end = exit; out.depth = tri.depth;
      out.bed = tri.sea && this.bedAtEnd;
      if (tri.sea && onSurface) {
        const height = y + dy*out.start;
        out.depth = this.land.cast(px,height,pz,0,-1,0,height-this.floor)?.start ?? Infinity;
      }
      out.surface = onSurface; out.film = !!tri.film;
    }
  }
}
