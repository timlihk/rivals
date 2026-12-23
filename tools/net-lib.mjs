// Port helpers for the tools and tests that start server.js (or a fixture server) on a private port.
// They never touch the live relay's 8080: the caller passes `avoid` for that.
//   canBind(port)   true when 127.0.0.1:port can be bound and released right now
//   freePort({ env, avoid })   an ephemeral free port; `env` names an env var that fixes the port instead
import net from 'node:net';

export function canBind(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
}

export function freePort({ env = null, avoid = [] } = {}, tries = 20) {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    const wanted = env && process.env[env] ? Number(process.env[env]) : 0;
    s.listen(wanted, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => {
        if (!avoid.includes(port)) return resolve(port);
        if (tries <= 0) return reject(new Error('no free port outside ' + avoid.join(', ')));
        freePort({ env, avoid }, tries - 1).then(resolve, reject);
      });
    });
  });
}
