// Triangle collector of the Nam Wai house builder (src/namwai_houses.js).
import * as THREE from 'three';

// Collects triangles into one geometry per material (metre UVs, outward normals).
export class Quads {
  // tag [a, b]: every vertex carries (a, b) instead of a UV (the packed materials of src/namwai_pack.js);
  // off [du, dv]: added to the UVs (the film and sheet kinds keep theirs and carry a kind number on top).
  constructor(k = 1) { this.pos = []; this.nor = []; this.uv = []; this.idx = []; this.k = k; this.tag = null; this.off = null; this.rgb = null; this.col = []; }
  // corners a, b, c, d in order round the face; n is the outward normal and only picks the winding
  quad(a, b, c, d, n, u0, v0, u1, v1) {
    const i = this.pos.length / 3;
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
    for (let k = 0; k < 4; k++) this.nor.push(n[0], n[1], n[2]);
    const t = this.tag, o = this.off, m = this.rgb;
    if (m) this.col.push(m[0], m[1], m[2], m[0], m[1], m[2], m[0], m[1], m[2], m[0], m[1], m[2]);
    if (t) this.uv.push(t[0], t[1], t[0], t[1], t[0], t[1], t[0], t[1]);
    else if (o) this.uv.push(u0 + o[0], v0 + o[1], u1 + o[0], v0 + o[1], u1 + o[0], v1 + o[1], u0 + o[0], v1 + o[1]);
    else this.uv.push(u0 * this.k, v0 * this.k, u1 * this.k, v0 * this.k, u1 * this.k, v1 * this.k, u0 * this.k, v1 * this.k);
    const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], fx = d[0] - a[0], fy = d[1] - a[1], fz = d[2] - a[2];
    const gx = ey * fz - ez * fy, gy = ez * fx - ex * fz, gz = ex * fy - ey * fx;
    if (gx * n[0] + gy * n[1] + gz * n[2] >= 0) this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    else this.idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
  }
  tri(a, b, c, n) {
    const i = this.pos.length / 3;
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], fx = c[0] - a[0], fy = c[1] - a[1], fz = c[2] - a[2];
    let gx = ey * fz - ez * fy, gy = ez * fx - ex * fz, gz = ex * fy - ey * fx;
    const l = Math.hypot(gx, gy, gz) || 1;
    gx /= l; gy /= l; gz /= l;
    for (let k = 0; k < 3; k++) this.nor.push(gx, gy, gz);
    const t = this.tag, m = this.rgb;
    if (m) this.col.push(m[0], m[1], m[2], m[0], m[1], m[2], m[0], m[1], m[2]);
    if (t) this.uv.push(t[0], t[1], t[0], t[1], t[0], t[1]); else this.uv.push(a[0], -a[2], b[0], -b[2], c[0], -c[2]);
    if (gx * n[0] + gy * n[1] + gz * n[2] >= 0) this.idx.push(i, i + 1, i + 2); else this.idx.push(i, i + 2, i + 1);
  }
  get empty() { return this.idx.length === 0; }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    // the tone the planar mirror draws a packed face in (it knows one tint per material otherwise)
    if (this.col.length === this.pos.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return g;
  }
}

// A view of one batch that draws with a fixed tag or UV offset: what c.q(name) hands out for the packed kinds.
export class Tagged {
  constructor(raw, tag, off, rgb = null) { this.raw = raw; this.tag = tag; this.off = off; this.rgb = rgb; }
  quad(...a) { const r = this.raw; r.tag = this.tag; r.off = this.off; r.rgb = this.rgb; r.quad(...a); }
  tri(...a) { const r = this.raw; r.tag = this.tag; r.off = this.off; r.rgb = this.rgb; r.tri(...a); }
}
