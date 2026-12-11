'use strict';
const crypto = require('node:crypto');

/**
 * AES-256-GCM Encryption Vault for Per-User BYOK API Keys at Rest.
 * Uses PALIMPSEST_KEY_ENCRYPTION_SECRET (or PALIMPSEST_SESSION_SECRET fallback).
 * Transparently decrypts legacy unencrypted rows for zero-downtime migration.
 */

const PREFIX = 'enc:v1:';

function deriveKey() {
  const raw =
    process.env.PALIMPSEST_KEY_ENCRYPTION_SECRET ||
    process.env.PALIMPSEST_SESSION_SECRET ||
    'palimpsest-local-dev-vault-key-change-in-prod';
  return crypto.createHash('sha256').update(String(raw)).digest();
}

function encryptSecret(plaintext) {
  const text = String(plaintext || '').trim();
  if (!text) return '';
  if (text.startsWith(PREFIX)) return text;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(), iv);
  const enc = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${enc.toString('base64url')}`;
}

function decryptSecret(stored) {
  const text = String(stored || '').trim();
  if (!text) return '';
  if (!text.startsWith(PREFIX)) return text; // legacy plaintext compatibility
  try {
    const parts = text.slice(PREFIX.length).split(':');
    if (parts.length !== 3) return '';
    const iv = Buffer.from(parts[0], 'base64url');
    const tag = Buffer.from(parts[1], 'base64url');
    const data = Buffer.from(parts[2], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

module.exports = { encryptSecret, decryptSecret };
