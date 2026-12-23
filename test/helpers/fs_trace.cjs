// Preload for test/server_startup.test.mjs: `node -r fs_trace.cjs server.js` prints one line per file opened, per
// compression call and per hash created, until the server listens. The test reads those lines to prove that
// startup does not read, hash or compress the packs. Lines start with TRACE so they never mix with server output.
const fs = require('fs'), zlib = require('zlib'), crypto = require('crypto'), net = require('net');
let listening = false;
const note = (kind, what) => { if (!listening) process.stderr.write('TRACE ' + kind + ' ' + String(what) + '\n'); };
const wrap = (owner, name, kind, label = (a) => a) => {
  const original = owner[name];
  if (typeof original !== 'function') return;
  owner[name] = function traced(...args) { note(kind, label(args[0])); return original.apply(this, args); };
};
for (const name of ['openSync', 'open', 'readFileSync', 'readFile', 'createReadStream']) wrap(fs, name, 'open');
for (const name of ['open', 'readFile']) wrap(fs.promises, name, 'open');
for (const name of ['brotliCompressSync', 'gzipSync', 'deflateSync', 'brotliCompress', 'gzip', 'createBrotliCompress', 'createGzip'])
  wrap(zlib, name, 'compress', () => name);
wrap(crypto, 'createHash', 'hash');
const listen = net.Server.prototype.listen;
net.Server.prototype.listen = function tracedListen(...args) {
  this.once('listening', () => { note('listening', Math.round(process.uptime() * 1000)); listening = true; });
  return listen.apply(this, args);
};
