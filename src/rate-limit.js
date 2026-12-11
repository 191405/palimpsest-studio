'use strict';

/**
 * Lightweight zero-dependency sliding-window rate limiter for auth & AI endpoints.
 * Automatically disabled when PALIMPSEST_DISABLE_RATE_LIMIT=1 or NODE_ENV=test.
 */

const buckets = new Map();

function getClientIp(req) {
  const xff = String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  return xff || req.socket?.remoteAddress || '127.0.0.1';
}

function checkRateLimit(req, scope, { limit = 60, windowMs = 60_000 } = {}) {
  if (process.env.PALIMPSEST_DISABLE_RATE_LIMIT === '1' || process.env.NODE_ENV === 'test') {
    return { allowed: true, remaining: limit };
  }
  const ip = getClientIp(req);
  const key = `${scope}:${ip}`;
  const nowMs = Date.now();
  const cutoff = nowMs - windowMs;
  const list = (buckets.get(key) || []).filter((ts) => ts > cutoff);
  if (list.length >= limit) {
    const retryAfterSec = Math.max(1, Math.ceil((list[0] + windowMs - nowMs) / 1000));
    buckets.set(key, list);
    return { allowed: false, remaining: 0, retryAfterSec };
  }
  list.push(nowMs);
  buckets.set(key, list);
  if (buckets.size > 5000) {
    // Periodic cleanup to keep memory bounded
    for (const [k, arr] of buckets.entries()) {
      if (!arr.length || arr[arr.length - 1] <= cutoff) buckets.delete(k);
    }
  }
  return { allowed: true, remaining: Math.max(0, limit - list.length) };
}

module.exports = { checkRateLimit, getClientIp };
