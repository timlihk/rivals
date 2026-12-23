// Mipmapped linear textile & leather swatch (256x256, tileable):
//   R = fine 2x2 diagonal twill / stretch-knit yarn weave
//   G = periodic Voronoi cellular leather pebble grain with inter-pebble creases
//   B = multi-octave organic leather creases & fibre slub noise
//   A = coarse dye / handling wear mottling
import * as THREE from 'three';

let tile;

function hash2(ix, iy, seed) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function periodicNoise(u, v, p, seed) {
  const x = u * p, y = v * p;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const ix0 = ((x0 % p) + p) % p, ix1 = (ix0 + 1) % p;
  const iy0 = ((y0 % p) + p) % p, iy1 = (iy0 + 1) % p;
  const a = hash2(ix0, iy0, seed), b = hash2(ix1, iy0, seed);
  const c = hash2(ix0, iy1, seed), d = hash2(ix1, iy1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

export function gloveSwatch() {
  if (tile) return tile;
  const size = 256, pixels = new Uint8Array(size * size * 4);
  const cells = 32; // 32x32 periodic Voronoi leather pebbles
  const cx = new Float32Array(cells * cells);
  const cy = new Float32Array(cells * cells);
  const ch = new Float32Array(cells * cells);
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const k = j * cells + i;
      cx[k] = 0.18 + 0.64 * hash2(i, j, 9101);
      cy[k] = 0.18 + 0.64 * hash2(i, j, 9202);
      ch[k] = hash2(i, j, 9303);
    }
  }
  const smoothstep = (a, b, t) => {
    const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
    return u * u * (3 - 2 * u);
  };
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const fleck = hash2(x, y, 19247);

      // R: 2x2 diagonal twill weave (8-px thread pitch so the yarn stays readable at arm's length,
      // rounded yarn crowns, shadow troughs)
      const wx = x * Math.PI * 0.25, wy = y * Math.PI * 0.25;
      const diag = (((x >> 2) + (y >> 2)) & 3) < 2;
      const strand = diag ? Math.cos(wx + 0.42 * Math.sin(wy)) : Math.cos(wy + 0.42 * Math.sin(wx));
      const cross = diag ? Math.cos(wy * 0.25) : Math.cos(wx * 0.25);
      const crown = Math.max(0, strand);
      const twill = 0.12 + 0.78 * Math.pow(crown, 0.68) * (0.76 + 0.24 * cross) + 0.06 * (fleck - 0.5);
      pixels[idx] = Math.min(255, Math.max(0, Math.round(twill * 255)));

      // G: Voronoi cellular leather pebble grain
      const gx = u * cells, gy = v * cells;
      const ix = Math.floor(gx), iy = Math.floor(gy);
      let d1 = 9, d2 = 9, h1 = 0.5;
      for (let oy = -1; oy <= 1; oy++) {
        const jy = ((iy + oy) % cells + cells) % cells;
        for (let ox = -1; ox <= 1; ox++) {
          const jx = ((ix + ox) % cells + cells) % cells;
          const k = jy * cells + jx;
          const px = ix + ox + cx[k], py = iy + oy + cy[k];
          const d = Math.hypot(gx - px, gy - py);
          if (d < d1) { d2 = d1; d1 = d; h1 = ch[k]; }
          else if (d < d2) { d2 = d; }
        }
      }
      const edge = smoothstep(0.02, 0.22, d2 - d1);
      const dome = Math.max(0, 1 - (d1 / 0.68) * (d1 / 0.68));
      const pore = fleck > 0.986 ? 0.68 : 1.0;
      const pebble = Math.min(1, Math.max(0, (0.12 + 0.72 * edge * (0.55 + 0.45 * dome) * (0.82 + 0.32 * h1)) * pore));
      pixels[idx + 1] = Math.round(pebble * 255);

      // B: multi-octave organic leather creases & fibre variation
      const crease = periodicNoise(u, v, 8, 4101) * 0.50
        + periodicNoise(u, v, 16, 4202) * 0.30
        + periodicNoise(u, v, 32, 4303) * 0.20;
      pixels[idx + 2] = Math.round(Math.min(1, Math.max(0, crease)) * 255);

      // A: macro dye / wear mottling
      const dye = periodicNoise(u, v, 4, 5101) * 0.62 + periodicNoise(u, v, 8, 5202) * 0.38;
      pixels[idx + 3] = Math.round(Math.min(1, Math.max(0, 0.15 + 0.7 * dye)) * 255);
    }
  }
  tile = new THREE.DataTexture(pixels, size, size);
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.magFilter = THREE.LinearFilter;
  tile.minFilter = THREE.LinearMipmapLinearFilter;
  tile.anisotropy = 4;
  tile.generateMipmaps = true;
  tile.needsUpdate = true;
  return tile;
}
