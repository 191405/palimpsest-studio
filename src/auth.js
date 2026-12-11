'use strict';
const { id, token, now, hashPassword, verifyPassword, safeEqual, HttpError } = require('./util');

const COOKIE_NAME = 'palimpsest_sid';
const SESSION_TTL_MS = 7 * 24 * 3600 * 1000;

const PERMISSIONS = {
  read: ['Owner', 'Editor', 'Reviewer', 'Reader'],
  edit_draft: ['Owner', 'Editor'],
  run_generation: ['Owner', 'Editor', 'Reviewer'],
  stage_changeset: ['Owner', 'Editor', 'Reviewer'],
  approve: ['Owner', 'Reviewer'],
  commit: ['Owner', 'Reviewer'],
  manage_rules: ['Owner', 'Reviewer'],
  manage_team: ['Owner'],
  replay_projection: ['Owner', 'Reviewer']
};

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function createSession(db, userId) {
  const sid = token(32);
  const csrf = token(24);
  const created = now();
  const expires = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(created);
  db.prepare('INSERT INTO sessions (token,user_id,csrf_token,created_at,expires_at) VALUES (?,?,?,?,?)')
    .run(sid, userId, csrf, created, expires);
  return { token: sid, csrf_token: csrf, expires_at: expires };
}

function shouldUseSecureCookie(req) {
  const proto = String(req?.headers?.['x-forwarded-proto'] || '').toLowerCase();
  const host = String(req?.headers?.host || '').toLowerCase();
  const isLocal = host.startsWith('127.0.0.1') || host.startsWith('localhost');
  if (proto === 'https' || req?.socket?.encrypted) return true;
  return process.env.NODE_ENV === 'production' && !isLocal;
}

function sessionCookie(sid, maxAge = Math.floor(SESSION_TTL_MS / 1000), req = null) {
  const sec = shouldUseSecureCookie(req) ? '; Secure' : '';
  return `${COOKIE_NAME}=${encodeURIComponent(sid)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${sec}`;
}

function clearSessionCookie(req = null) {
  const sec = shouldUseSecureCookie(req) ? '; Secure' : '';
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${sec}`;
}

function authenticate(db, req) {
  const cookies = parseCookies(req);
  const sid = cookies[COOKIE_NAME];
  if (!sid) return null;
  const row = db.prepare(`
    SELECT s.token, s.csrf_token, s.expires_at, u.id, u.email, u.name, u.initials, u.default_role
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token = ?
  `).get(sid);
  if (!row) return null;
  if (row.expires_at < now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(sid);
    return null;
  }
  return row;
}

function loginWithPassword(db, email, password) {
  const user = db.prepare('SELECT * FROM users WHERE lower(email) = lower(?)').get(String(email || '').trim());
  if (!user || !verifyPassword(password, user.password_hash)) return null;
  return { user, session: createSession(db, user.id) };
}

function registerUser(db, { name, email, password, role = 'Owner' }) {
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPw = String(password || '');
  if (!cleanName) throw new HttpError(422, 'NAME_REQUIRED', 'Full name is required.');
  if (!cleanEmail || !cleanEmail.includes('@')) throw new HttpError(422, 'INVALID_EMAIL', 'A valid email address is required.');
  if (cleanPw.length < 6) throw new HttpError(422, 'WEAK_PASSWORD', 'Password must be at least 6 characters.');
  const existing = db.prepare('SELECT id FROM users WHERE lower(email) = lower(?)').get(cleanEmail);
  if (existing) throw new HttpError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');

  const parts = cleanName.split(/\s+/);
  const initials = ((parts[0]?.[0] || '') + (parts[1]?.[0] || parts[0]?.[1] || '')).toUpperCase() || 'U';
  const uid = id('usr');
  const cleanRole = ['Owner', 'Reviewer', 'Editor', 'Reader'].includes(role) ? role : 'Owner';
  db.prepare('INSERT INTO users (id,email,name,initials,password_hash,default_role,created_at) VALUES (?,?,?,?,?,?,?)')
    .run(uid, cleanEmail, cleanName, initials, hashPassword(cleanPw), cleanRole, now());
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(uid);
  return { user, session: createSession(db, uid) };
}

function logout(db, req) {
  const sid = parseCookies(req)[COOKIE_NAME];
  if (sid) db.prepare('DELETE FROM sessions WHERE token = ?').run(sid);
}

function getProjectRole(db, projectId, userId) {
  const row = db.prepare('SELECT role FROM memberships WHERE project_id = ? AND user_id = ?').get(projectId, userId);
  return row ? row.role : null;
}

function requirePermission(db, projectId, user, perm) {
  if (!user) throw new HttpError(401, 'UNAUTHENTICATED', 'Sign in to continue.');
  const role = getProjectRole(db, projectId, user.id);
  if (!role) throw new HttpError(403, 'FORBIDDEN', 'You do not have access to this project.');
  const allowed = PERMISSIONS[perm] || [];
  if (!allowed.includes(role)) {
    throw new HttpError(403, 'FORBIDDEN', `Role "${role}" is not permitted to perform "${perm}". Required: ${allowed.join(' or ')}.`);
  }
  return role;
}

function verifyCsrf(session, submitted) {
  if (!session || !submitted || !safeEqual(session.csrf_token, submitted)) {
    throw new HttpError(403, 'INVALID_CSRF', 'Invalid or missing CSRF token. Reload the page and try again.');
  }
}

module.exports = {
  COOKIE_NAME, PERMISSIONS, parseCookies, createSession, sessionCookie,
  clearSessionCookie, authenticate, loginWithPassword, registerUser, logout,
  getProjectRole, requirePermission, verifyCsrf
};
