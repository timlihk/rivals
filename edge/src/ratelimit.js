// Token bucket per client socket. Returns a new bucket state each call (no mutation).
//   allowed: deliver the message;  kill: the socket has kept flooding and should be closed.
export function newBucket(limits, now) {
  return { tokens: limits.burst, t: now, drops: 0 };
}

export function take(bucket, limits, now, cost = 1) {
  const refill = ((now - bucket.t) / 1000) * limits.ratePerSec;
  const tokens = Math.min(limits.burst, bucket.tokens + refill);
  if (tokens >= cost) {
    const drops = tokens >= limits.burst ? 0 : bucket.drops;
    return { bucket: { tokens: tokens - cost, t: now, drops }, allowed: true, kill: false };
  }
  const drops = bucket.drops + 1;
  return { bucket: { tokens, t: now, drops }, allowed: false, kill: drops > limits.burst };
}
