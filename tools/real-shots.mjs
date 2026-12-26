// Before / after shots of a map's scanned surfaces from a --packs build served locally (the packs need http).
//   node tools/real-shots.mjs --map=school --html=preview/realschool/rivals.html --out=preview/realschool/high
//     [--q=high] [--real=1|0] [--weather=clear|rain|dusk] [--views=all|name,name] [--port=9900] [--w=1600 --h=900]
//   node tools/real-shots.mjs --html=... --port=9901 --serve-only=1   only serves the build (for tools/perf-suite.mjs --url)
// --real=0 opens the page with ?real=0 (the procedural look, the "before"). Views: tools/real/views.mjs, each a
// standing player pose [x, y, z, yawDeg, pitchDeg]; the opponent is parked 15 m ahead in views named 'soldier*'
// and far away otherwise. Also prints __game.realScan (which scans arrived, transcode / upload ms) and the
// console errors. Ports 9900-9979.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openPage, parseArgs, sleep, waitFor, root } from './verify-lib.mjs';
import { REAL_VIEWS } from './real/views.mjs';
import { realExpect } from '../src/real_maps.js';

// page: the build to test (sent as /rivals.html whatever its file name, packs/ from beside it), or a directory (its
// rivals.html). Hand over the page itself: a directory may hold several builds.
export function serve(page, port) {
  const isDir = fs.statSync(page).isDirectory(), dir = isDir ? page : path.dirname(page), html = isDir ? path.join(dir, 'rivals.html') : page;
  const server = http.createServer((req, res) => {
    const name = decodeURIComponent(new URL(req.url, 'http://local').pathname);
    if (name === '/info') { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ port, build: '', addresses: [] })); return; }
    const file = name === '/rivals.html' ? html : /^\/packs\/[a-z0-9.-]+\.(bin|json)$/.test(name) ? path.join(dir, name) : null;
    if (!file || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': file.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream',
      'cache-control': 'no-cache', 'content-length': fs.statSync(file).size });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => { server.on('error', reject); server.listen(port, '127.0.0.1', () => resolve(server)); });
}

const pose = (v, opp) => `(() => { const g = __game, p = g.player, [x, y, z, yaw, pitch] = ${JSON.stringify(v)};
  p.reset(x, y, z, yaw * Math.PI / 180); p.pitch = pitch * Math.PI / 180; p.frozen = true;
  const b = g.bot; if (b) { b.diff = { ...b.diff, reaction: 99, notice: 99, accuracy: 0 };
    // the opponent straight ahead of the camera (three.js yaw: forward = (-sin, -cos)), facing back
    const d = ${JSON.stringify(opp)}; if (d) { const a = yaw * Math.PI / 180; b.reset(x - Math.sin(a) * d, y, z - Math.cos(a) * d, a + Math.PI); b.frozen = true; }
    else b.reset(0, -400, 300, 0); }
  return 1; })()`;

// The page expression that is true once every scan of the map is in (or one failed).
export function readyExpr(map) {
  const e = realExpect(map);
  if (!e) return 'true';
  const parts = [`s.map === ${JSON.stringify(map)}`, `s.surfaces.length >= ${e.surfaces}`];
  if (e.sky) parts.push('s.sky');
  if (e.leaves) parts.push('s.leaves');
  return `(() => { const s = __game.realScan; return !!s && ((${parts.join(' && ')}) || s.failed.length > 0); })()`;
}

export async function realShots(A) {
  const map = A.opt('map', 'peak');
  const views = REAL_VIEWS[map];
  if (!views) throw new Error('no views for map ' + map + ' in tools/real/views.mjs');
  const html = path.resolve(A.opt('html', path.join(root, `preview/real${map}/rivals.html`)));
  const out = path.resolve(A.opt('out', path.join(root, `preview/real${map}/high`)));
  const q = A.opt('q', 'high'), real = A.opt('real', '1') !== '0', weather = A.opt('weather', 'clear');
  const port = +A.opt('port', '9900'), W = +A.opt('w', '1600'), H = +A.opt('h', '900');
  if (!(port >= 9900 && port <= 9979)) throw new Error('port must be within 9900-9979');
  const want = A.opt('views', 'all');
  const names = want === 'all' ? Object.keys(views) : want.split(',');
  const server = await serve(html, port);
  if (A.opt('serve-only', '0') === '1') { process.stdout.write(`serving http://127.0.0.1:${port}/rivals.html\n`); return; }
  fs.mkdirSync(out, { recursive: true });
  const page = await openPage({ html, url: `http://127.0.0.1:${port}/rivals.html`, q, w: W, h: H, query: real ? '' : '&real=0', label: 'real-' + map });
  try {
    await page.ev(`(async () => { const g = __game; g.setSetting('coachDone', true); g.setSetting('mode', 'solo');
      g.setSetting('weather', ${JSON.stringify(weather)}); g.setSetting('primary', 'ar'); g.setSetting('map', ${JSON.stringify(map)}); await g.startMatch(); return 1; })()`);
    await waitFor(page, `__game.state === 'playing' && __game.mapKey === ${JSON.stringify(map)}`, 120000);
    // park the opponent and stop the round clock while the scans arrive: a long wait must not end the match before the first view
    await page.ev(`(() => { const g = __game, b = g.bot; g.player.frozen = true; g.roundTime = 5400; if (b) { b.update = function () {}; b.reset(0, -400, 300, 0); } return 1; })()`);
    if (real) await waitFor(page, readyExpr(map), 120000);
    await sleep(2500);
    for (const name of names) {
      const v = views[name];
      if (!v) continue;
      const opp = name.startsWith('soldier') ? 15 : null;
      await page.ev(pose(v, opp));
      await sleep(1200);
      const shot = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
      if (opp) process.stdout.write('opponent ' + await page.ev(`JSON.stringify((() => { const b = __game.bot, m = b && b.model; return b ? { body: [b.body.x, b.body.y, b.body.z], player: [__game.player.body?.x, __game.player.body?.y, __game.player.body?.z], vis: m?.group?.visible ?? m?.root?.visible, dead: m?.dead } : null; })())`) + '\n');
      fs.writeFileSync(path.join(out, `${name}-${real ? 'after' : 'before'}${weather === 'clear' ? '' : '-' + weather}.jpg`), Buffer.from(shot.result.data, 'base64'));
    }
    const stats = await page.ev('JSON.stringify(__game.realScan || null)');
    process.stdout.write(`realScan ${stats}\nerrors ${JSON.stringify(page.errors.slice(0, 8))}\n`);
  } finally {
    page.close();
    server.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  realShots(parseArgs()).catch((error) => { process.stderr.write('real-shots: ' + (error?.message || error) + '\n'); process.exitCode = 1; });
}
