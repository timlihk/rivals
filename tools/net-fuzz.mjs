#!/usr/bin/env node
// Network fuzzer for the RIVALS relay and the game's message checks. Local only: it starts its own server.js on
// the port you give and never talks to anything else.
//
//   node tools/net-fuzz.mjs --target=relay  --port=9780 --secs=20 --seed=1 [--visitors=250] [--out=preview/netfuzz-relay.json]
//   node tools/net-fuzz.mjs --target=client --cases=20000 --seed=1 [--out=preview/netfuzz-client.json]
//   node tools/net-fuzz.mjs --target=all    --port=9780 --secs=20 --cases=20000
//
// relay: hostile traffic (random and malformed frames, huge frames, slow and half-open clients, room churn, odd
// paths) from many fake visitor addresses, while an honest host and guest keep talking. It passes when the
// process stays up, the honest pair kept getting messages, a fresh visitor can host and join afterwards, no path
// leaked a file, and memory settled back. client: see tools/net-fuzz-client.mjs. Exit code 1 on any failure.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { rng } from './net-fuzz-gen.mjs';
import { ATTACKS, honestPair, healthy } from './net-fuzz-relay.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
// settings for the fuzz relay only: a trusted tunnel at 127.0.0.1 so each fake visitor gets its own budget
const FUZZ_ENV = { PUBLIC: '1', HOST: '127.0.0.1', TRUSTED_TUNNEL_IP: '127.0.0.1', PENDING_MS: '2000', HEADER_MS: '2000' };
const RSS_SETTLE_MS = 3000;   // after the attacks stop, before the last memory reading
const RSS_GROWTH_MB = 64;     // settled memory may exceed the start by at most this much
const HONEST_MIN_SHARE = 0.9; // the honest pair must get at least this share of its messages through
const PARALLEL = 6;           // attack loops at once
const VISITORS = 250;         // fake visitor addresses the attacks come from (--visitors, at most 254)

const argv = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? '1']));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const rssMb = (pid) => { try { return Math.round(Number(execFileSync('ps', ['-o', 'rss=', '-p', String(pid)]).toString().trim()) / 1024); } catch { return null; } };

export async function startRelay(port, env = {}) {
  if (port === 8080) throw new Error('never port 8080');
  const proc = spawn(process.execPath, [path.join(ROOT, 'server.js'), String(port)], { stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, ...FUZZ_ENV, ...env } });
  let stderr = '';
  proc.stderr.on('data', (b) => { stderr += b; });
  const exited = new Promise((r) => proc.once('exit', (code, sig) => r({ code, sig })));
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`http://127.0.0.1:${port}/info`)).ok) return { proc, exited, stderr: () => stderr }; } catch { /* not up */ }
    await pause(50);
  }
  proc.kill();
  throw new Error('server.js did not start on ' + port);
}

async function attackLoop(ctx, names) {
  while (Date.now() < ctx.end) {
    const name = ctx.r.pick(names);
    try { await ATTACKS[name](ctx); } catch (e) { ctx.toolErrors.push(name + ': ' + e.message); }
  }
}

export async function fuzzRelay({ port, secs = 10, seed = 1, settleMs = RSS_SETTLE_MS, visitors = VISITORS }) {
  const relay = await startRelay(port);
  let crashed = null;
  relay.exited.then((x) => { crashed = x; });
  const rss = { start: rssMb(relay.proc.pid), peak: 0, settled: null };
  const honest = await honestPair(port);
  const ctx = { port, r: rng(seed), end: Date.now() + secs * 1000, count: Object.fromEntries(Object.keys(ATTACKS).map((k) => [k, 0])), leaks: [], toolErrors: [], visitors: Math.min(254, visitors) };
  const sampler = setInterval(() => { rss.peak = Math.max(rss.peak, rssMb(relay.proc.pid) || 0); }, 250);
  await Promise.all(Array.from({ length: PARALLEL }, () => attackLoop(ctx, Object.keys(ATTACKS))));
  honest.stop();
  await pause(settleMs);
  clearInterval(sampler);
  rss.settled = rssMb(relay.proc.pid);
  const ok = !crashed && (await healthy(port));
  relay.proc.kill();
  const share = honest.stats.sent ? honest.stats.got / honest.stats.sent : 0;
  const pass = ok && !crashed && share >= HONEST_MIN_SHARE && !ctx.leaks.length && rss.settled !== null && rss.settled - rss.start <= RSS_GROWTH_MB;
  return { target: 'relay', pass, secs, seed, crashed, healthyAfter: ok, honest: { ...honest.stats, share: Math.round(share * 1000) / 1000 },
    rssMb: rss, leaks: ctx.leaks, attacks: ctx.count, toolErrors: ctx.toolErrors.slice(0, 10), stderr: relay.stderr().slice(0, 2000) };
}

async function main() {
  const target = argv.target || 'all', seed = +(argv.seed || 1), results = [];
  if (target === 'client' || target === 'all') {
    const { fuzzClient } = await import('./net-fuzz-client.mjs');
    const r = fuzzClient({ cases: +(argv.cases || 20000), seed });
    results.push({ target: 'client', pass: !r.errorCount && !r.grewCount, ...r });
  }
  if (target === 'relay' || target === 'all') {
    const port = +(argv.port || 0);
    if (!(port > 1024) || port === 8080) throw new Error('--port=<free local port, not 8080> is required for the relay fuzz');
    results.push(await fuzzRelay({ port, secs: +(argv.secs || 10), seed, visitors: +(argv.visitors || VISITORS) }));
  }
  const text = JSON.stringify(results, null, 2);
  if (argv.out) { fs.mkdirSync(path.dirname(argv.out), { recursive: true }); fs.writeFileSync(argv.out, text); }
  process.stdout.write(text + '\n');
  process.exit(results.every((r) => r.pass) ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { process.stderr.write(String(e.stack || e) + '\n'); process.exit(2); });
