'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ASSET_FILES = [
  path.resolve(__dirname, '..', '..', 'PALIMPSEST', 'styles.css'),
  path.resolve(__dirname, '..', 'public', 'atelier.css'),
  path.resolve(__dirname, '..', 'public', 'mpa.js')
];
let cachedAssetVer = 'v7';
let lastAssetStatAt = 0;

function assetVersion() {
  const nowMs = Date.now();
  if (nowMs - lastAssetStatAt < 500) return cachedAssetVer;
  lastAssetStatAt = nowMs;
  try {
    const sig = ASSET_FILES.map(f => {
      const st = fs.statSync(f);
      return `${st.mtimeMs}:${st.size}`;
    }).join('|');
    cachedAssetVer = crypto.createHash('sha1').update(sig).digest('hex').slice(0, 8);
  } catch {}
  return cachedAssetVer;
}

const id = prefix => `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
const token = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
const sha256 = s => 'sha256:' + crypto.createHash('sha256').update(String(s), 'utf8').digest('hex');
const now = () => new Date().toISOString();

/** Deterministic JSON: sorted keys, undefined dropped. Used for every hash. */
function canonicalJSON(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return '[' + v.map(canonicalJSON).join(',') + ']';
  return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort()
    .map(k => JSON.stringify(k) + ':' + canonicalJSON(v[k])).join(',') + '}';
}
const hashOf = v => sha256(canonicalJSON(v));

/** Stored manuscript representation: LF line endings only, otherwise byte-exact. */
const normalizeText = t => String(t ?? '').replace(/\r\n?/g, '\n');

class HttpError extends Error {
  constructor(status, code, message, extra = {}) { super(message); this.status = status; this.code = code; this.extra = extra; }
}

const SCRYPT = { N: 16384, r: 8, p: 1 };
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${crypto.scryptSync(String(pw), salt, 32, SCRYPT).toString('hex')}`;
}
function verifyPassword(pw, stored) {
  const [kind, salt, hash] = String(stored || '').split('$');
  if (kind !== 'scrypt' || !salt || !hash) return false;
  const candidate = crypto.scryptSync(String(pw), Buffer.from(salt, 'hex'), 32, SCRYPT);
  const expected = Buffer.from(hash, 'hex');
  return expected.length === candidate.length && crypto.timingSafeEqual(candidate, expected);
}
function safeEqual(a, b) {
  const x = Buffer.from(String(a ?? '')), y = Buffer.from(String(b ?? ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

const estimateTokens = s => Math.ceil(String(s ?? '').length / 4);
const wordCount = t => { t = String(t ?? '').trim(); return t ? t.split(/\s+/u).length : 0; };
const toInt = (v, def = null) => { if (v === '' || v === null || v === undefined) return def; const n = Number(v); return Number.isSafeInteger(n) ? n : def; };
/** Money is integer micro-dollars; never binary floating point in storage. */
const money = micros => { const m = Number(micros || 0); return (m < 0 ? '-' : '') + '$' + (Math.abs(m) / 1e6).toFixed(Math.abs(m) > 0 && Math.abs(m) < 10000 ? 4 : 2); };
const fmtInt = n => Number(n ?? 0).toLocaleString('en-US');
const fmtTime = iso => iso ? String(iso).replace('T', ' ').slice(0, 16) + ' UTC' : '—';

/** Convert a Unicode code-point offset to a UTF-16 offset. */
function fromCodePoint(s, cp) { let i = 0, n = 0; for (const ch of s) { if (n === cp) return i; i += ch.length; n++; } return n === cp ? i : -1; }

module.exports = { id, token, sha256, now, canonicalJSON, hashOf, normalizeText, HttpError, hashPassword, verifyPassword, safeEqual, estimateTokens, wordCount, toInt, money, fmtInt, fmtTime, fromCodePoint, assetVersion };
