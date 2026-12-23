// Relay protocol v2 against server.js: starts it on a free port (never the live 8080) and runs the shared cases.
import { test, before, after } from 'node:test';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { relayCases } from './helpers/relay_cases.mjs';
import { freePort as freePortOn } from '../tools/net-lib.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
let proc, url;
const open = [];
const track = (...cs) => { open.push(...cs); return cs; };

// never the live relay's port, even if the environment or the kernel hands it to us
const freePort = () => freePortOn({ env: 'RIVALS_RELAY_TEST_PORT', avoid: [8080, 8081] });

before(async () => {
  const port = await freePort();
  proc = spawn(process.execPath, [path.join(ROOT, 'server.js'), String(port)], { stdio: 'ignore', env: { ...process.env, PUBLIC: '1', HOST: '127.0.0.1' } });
  url = 'http://127.0.0.1:' + port;
  for (let i = 0; i < 100; i++) { try { if ((await fetch(url + '/info')).ok) return; } catch { /* not up yet */ } await new Promise((r) => setTimeout(r, 50)); }
  throw new Error('server.js did not start');
});
after(async () => { await Promise.all(open.map((c) => c.close())); if (proc) proc.kill(); });

relayCases(test, () => url, track);
