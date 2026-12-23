// Scanned-asset downloads (every map): plain HTTPS GETs with a generic client string (no project or personal details),
// cached outside the repository. Each asset's licence is read from its own Poly Haven page first; an asset
// whose page does not state CC0 is refused before any of its files is fetched.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const UA = 'Mozilla/5.0';
const API = 'https://api.polyhaven.com';
const PAGE = 'https://polyhaven.com/a/';
const CC0 = /CC0 1\.0 Universal/;

// The raw sources stay out of git: the external SSD when it is mounted, else the OS cache directory. One folder
// per map ('peakreal' for The Peak, 'real<map>' for the others: tools/real/maps.mjs); REAL_CACHE (or the
// pilot's PEAKREAL_CACHE) overrides it. setCacheName picks the map before the first download.
let cacheName = 'peakreal';
export const setCacheName = (name) => { cacheName = name; };
export function cacheDir() {
  const base = process.env.REAL_CACHE || process.env.PEAKREAL_CACHE ||
    path.join(os.homedir(), '.cache', cacheName);
  fs.mkdirSync(path.join(base, 'src'), { recursive: true });
  return base;
}

async function get(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
      return res;
    } catch (error) {
      if (attempt >= 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
    }
  }
}

export const json = async (url) => (await get(url)).json();

// The licence statement on the asset's own page (not the site-wide licence page).
export async function verifyLicence(id) {
  const html = await (await get(PAGE + id)).text();
  if (!CC0.test(html)) throw new Error(`${id}: its page does not state CC0 1.0 Universal; not used`);
  return { licence: 'CC0 1.0', page: PAGE + id, checked: new Date().toISOString().slice(0, 10) };
}

// Name, authors and real-world size (mm) from the API, plus the file listing.
export async function describe(id) {
  const [info, files] = await Promise.all([json(`${API}/info/${id}`), json(`${API}/files/${id}`)]);
  return { info, files };
}

// Downloads once into <cache>/src/<id>/ and returns the local path.
export async function download(id, url) {
  const dir = path.join(cacheDir(), 'src', id);
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, decodeURIComponent(path.basename(new URL(url).pathname)));
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) return dest;
  const body = Buffer.from(await (await get(url)).arrayBuffer());
  fs.writeFileSync(dest + '.part', body);
  fs.renameSync(dest + '.part', dest);
  return dest;
}

// One map of a texture or model listing at a resolution, preferring the formats in order.
export function pick(files, map, res, formats = ['png', 'jpg']) {
  const entry = files[map]?.[res];
  if (!entry) throw new Error(`no ${map} at ${res}`);
  for (const f of formats) if (entry[f]) return entry[f].url;
  throw new Error(`no ${formats.join('/')} for ${map} at ${res}`);
}
