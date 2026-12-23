// Downloads Sketchfab models (glb archive) for the real-vehicle pipeline into a scratch cache.
//   node tools/vehicle-asset-fetch.mjs --dir=<cache dir> <uid> [<uid> ...]
// Writes <dir>/<uid>/model.glb and <dir>/<uid>/info.json (licence, author, url as the API returns them).
// Refuses any model whose licence is not CC0 or CC-BY (slug cc0 / by). Token: see vehicle-asset-search.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { api } from './vehicle-asset-search.mjs';

const OK = new Set(['cc0', 'by']);
const args = process.argv.slice(2);
const dir = args.find((a) => a.startsWith('--dir='))?.slice(6);
if (!dir) { console.error('usage: --dir=<cache> <uid>...'); process.exit(2); }

async function fetchOne(uid) {
  const out = path.join(dir, uid);
  if (fs.existsSync(path.join(out, 'model.glb'))) return console.log('cached', uid);
  const m = await api('/models/' + uid);
  const slug = m.license?.slug;
  if (!OK.has(slug)) return console.log('REJECT licence', uid, slug);
  const dl = await api(`/models/${uid}/download`);
  const src = dl.glb ?? null;
  if (!src) return console.log('no glb for', uid, Object.keys(dl));
  fs.mkdirSync(out, { recursive: true });
  const res = await fetch(src.url); // temporary signed URL, no token sent
  if (!res.ok) throw new Error('download ' + res.status);
  fs.writeFileSync(path.join(out, 'model.glb'), Buffer.from(await res.arrayBuffer()));
  fs.writeFileSync(path.join(out, 'info.json'), JSON.stringify({ uid, name: m.name, author: m.user?.username, displayName: m.user?.displayName,
    profile: m.user?.profileUrl, url: m.viewerUrl, license: m.license, faceCount: m.faceCount, vertexCount: m.vertexCount, fetched: new Date().toISOString() }, null, 1));
  console.log('ok', uid, m.name, (src.size / 1e6).toFixed(1) + ' MB');
}
for (const uid of args.filter((a) => !a.startsWith('--'))) await fetchOne(uid).catch((e) => console.log('FAIL', uid, e.message));
