// misses: wrong codes and failed resumes per address per window (server.js POLICY.addressMisses; players on one
// home address shares it). attempts: every upgrade per address, resumes included (>= server.js POLICY.resumes).
export const QUOTA = Object.freeze({ rooms: 200, sockets: 500, address: 24, attempts: 96, misses: 12,
  windowMs: 60000, sessionMs: 4 * 3600000, pendingMs: 10000 });
