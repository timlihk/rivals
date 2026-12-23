import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';

const fixture = path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures', 'reaper_child.mjs');
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// runs the fixture, returns { pid of its sleeper, exit code } once it has ended
function run(how) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [fixture, how], { stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    child.stdout.on('data', (d) => {
      out += d;
      if (how === 'signal' && out.includes('\n')) child.kill('SIGTERM');
    });
    child.on('error', reject);
    child.on('exit', (code) => resolve({ pid: Number(out.trim()), code }));
  });
}

for (const [how, code] of [['signal', 143], ['throw', 1], ['reject', 1], ['exit', 3]]) {
  test(`child-reaper kills tracked children when the tool ends by ${how}`, async () => {
    const r = await run(how);
    assert.ok(r.pid > 0, 'fixture printed its sleeper pid');
    assert.equal(r.code, code);
    for (let i = 0; i < 20 && alive(r.pid); i++) await sleep(50);
    assert.equal(alive(r.pid), false, `sleeper ${r.pid} still running`);
  });
}
