// Sketchfab search helper for the real-vehicle asset pipeline.
//   node tools/vehicle-asset-search.mjs "<query>" [--license=cc0|by] [--max=150000] [--n=24]
//   node tools/vehicle-asset-search.mjs --info=<uid>     -> licence, author, face count of one model
// Reads the API token from ~/.config/rivals/sketchfab-token at run time; never prints or stores it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const API = 'https://api.sketchfab.com/v3';
const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find((x) => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };

export function token() {
  const t = fs.readFileSync(path.join(os.homedir(), '.config/rivals/sketchfab-token'), 'utf8').trim();
  if (!t) throw new Error('empty Sketchfab token file');
  return t;
}
export async function api(url) {
  const res = await fetch(url.startsWith('http') ? url : API + url, { headers: { Authorization: 'Token ' + token() } });
  if (!res.ok) throw new Error(`Sketchfab ${res.status} for ${url.split('?')[0]}`);
  return res.json();
}
const row = (m) => [m.uid, m.license?.label ?? m.license?.slug ?? '?', m.faceCount, m.user?.username, JSON.stringify(m.name)].join('\t');

async function main() {
  const info = opt('info');
  if (info) {
    const m = await api('/models/' + info);
    console.log(JSON.stringify({ uid: m.uid, name: m.name, user: m.user?.username, displayName: m.user?.displayName, license: m.license,
      faceCount: m.faceCount, vertexCount: m.vertexCount, url: m.viewerUrl, tags: m.tags?.map((t) => t.name), isDownloadable: m.isDownloadable,
      thumb: m.thumbnails?.images?.sort((a, b) => b.width - a.width).find((i) => i.width <= 1024)?.url, description: m.description?.slice(0, 400) }, null, 1));
    return;
  }
  const q = args.find((a) => !a.startsWith('--'));
  const p = new URLSearchParams({ type: 'models', downloadable: 'true', q, count: opt('n', '24') });
  if (opt('license')) p.set('license', opt('license'));
  if (opt('max')) p.set('max_face_count', opt('max'));
  if (opt('min')) p.set('min_face_count', opt('min'));
  if (opt('sort')) p.set('sort_by', opt('sort'));
  const r = await api('/search?' + p);
  for (const m of r.results) console.log(row(m));
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message); process.exit(1); });
