// Shared constants and limits for the RIVALS edge relay. Numeric limits can be overridden by
// [vars] in wrangler.jsonc so nothing has to be edited in code to tune them.
export const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/;

export const PROTOCOL = 2;          // relay protocol version (host / join carry v: 2)
export const NAME_MAX = 12;         // member names are trimmed to this many characters

// Same wording as server.js so the client shows the same messages from either relay.
export const MSG = Object.freeze({
  noRoom: 'No match has that code. Check with the host.',
  full2: 'That match already has two players.',
  full: (cap) => `That match is full (${cap} players).`,
  busy: 'The server is busy. Try again in a minute.',
  outdated: 'This page is out of date. Refresh to play.',
  kicked: 'The host removed you from the match.',
  // the host's page is away (another app, a locked screen) and its seat is parked for it: not "no room"
  hostAway: 'The host’s game is not open right now (another app or a locked screen). Ask the host to go back to the game, then join again.',
});

// WebSocket close codes sent to clients.
export const CLOSE = Object.freeze({
  idle: 4001,       // nobody sent anything for IDLE_MINUTES
  kicked: 4003,     // the host removed this member
  refused: 4004,    // host / join refused (the error message went out first)
  tooBig: 1009,     // RFC 6455 "message too big"
  policy: 1008,     // RFC 6455 "policy violation" (rate limit, spent join budget)
});

// Close-frame reasons a page reads, the same strings server.js sends (test/relay_parity.test.mjs).
// 1008 'join limit' is what src/hud_room_feedback.js maps to its "too many wrong codes" text.
export const REASON = Object.freeze({ joinLimit: 'join limit' });

const num = (v, d) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : d;
};

export function limitsFrom(env = {}) {
  return Object.freeze({
    graceMs: num(env.RESUME_MS, 45000),
    // a seat parked while its room has no match running (the host page says, { t: 'phase' }), as server.js
    lobbyGraceMs: num(env.LOBBY_RESUME_MS, 180000),
    heartbeatMs: num(env.HEARTBEAT_MS, 12000), pairMs: num(env.PAIR_MS, 60000),
    maxBytes: num(env.MAX_MESSAGE_BYTES, 262144),       // server.js drops frames over 262144 bytes
    ratePerSec: num(env.RATE_PER_SEC, 256),              // normal play: one frame per state tick (<= 32/s) + 0.5 ping/s
    burst: num(env.RATE_BURST, 512),                    // tokens; ~2 s of 2x normal traffic
    idleMs: num(env.IDLE_MINUTES, 15) * 60000,          // close rooms with no traffic at all for this long
    // A socket that never spoke is dropped after QUOTA.pendingMs. One that has spoken but is not a member
    // yet waits this long instead (a person mistyping a code), as server.js POLICY.notInRoomMs does.
    notInRoomMs: num(env.NOT_IN_ROOM_SECONDS, 60) * 1000,
    checkMs: num(env.IDLE_CHECK_SECONDS, 120) * 1000,   // how often the alarm looks for idleness
    codeTries: num(env.CODE_TRIES, 8),                  // random codes tried before giving up
    maxMembers: Math.max(2, Math.min(8, Math.floor(num(env.MAX_MEMBERS, 8)))), // players per room (host's cap is clamped to it)
  });
}

// Uniform 4-letter code: rejection-sample bytes so every letter is equally likely.
export function randomCode() {
  const limit = 256 - (256 % ALPHA.length);
  let out = '';
  while (out.length < 4) {
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    for (const b of bytes) if (b < limit && out.length < 4) out += ALPHA[b % ALPHA.length];
  }
  return out;
}

// Size of a WebSocket message in bytes without encoding it unless it could be near the limit.
export function messageBytes(msg, max) {
  if (typeof msg !== 'string') return msg.byteLength;
  if (msg.length * 3 <= max) return msg.length;
  return new TextEncoder().encode(msg).byteLength;
}

export function roomStub(env, code) {
  return env.ROOMS.get(env.ROOMS.idFromName(code));
}

// Member name: control characters removed, trimmed to NAME_MAX, or 'PLAYER <id>'.
export function cleanName(n, id) {
  const s = (typeof n === 'string' ? n : '').replace(/[\u0000-\u001f\u007f-\u009f\p{Cf}]/gu, '').trim().slice(0, NAME_MAX).trim();
  return s || 'PLAYER ' + id;
}

// Room size chosen by the host: an integer 2..maxMembers, maxMembers when absent or invalid.
export function capOf(v, maxMembers) {
  const n = typeof v === 'number' ? Math.floor(v) : NaN;
  return Number.isFinite(n) && n >= 2 ? Math.min(n, maxMembers) : maxMembers;
}
