// Admin authentication: password hashing (scrypt), database-backed sessions
// and the audit log.
// Uses only Node's built-in crypto module.

const crypto = require('crypto');
const { promisify } = require('util');
const db = require('./db');

const scrypt = promisify(crypto.scrypt);

// ---------- settings ----------
const SESSION_COOKIE = 'admin_sid';
const SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000; // absolute lifetime: 12 hours
const SESSION_IDLE_MS = 2 * 60 * 60 * 1000; // signed out after 2 hours idle
const MAX_FAILED_LOGINS = 5; // per account, then locked
const LOCK_MS = 15 * 60 * 1000;
const MIN_PASSWORD_LENGTH = 12;

// ---------- passwords ----------
const SCRYPT = { N: 32768, r: 8, p: 1, keylen: 64 };

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p, saltB64, keyB64] = parts;
  const expected = Buffer.from(keyB64, 'base64');
  const key = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(N), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024,
  });
  return crypto.timingSafeEqual(key, expected);
}

// A real hash to compare against when the email is unknown, so a wrong email
// takes as long as a wrong password and does not reveal which accounts exist.
let dummyHashPromise = null;
function dummyHash() {
  if (!dummyHashPromise) dummyHashPromise = hashPassword(crypto.randomBytes(16).toString('hex'));
  return dummyHashPromise;
}

function passwordProblem(password) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (password.length > 200) return 'Password is too long.';
  return null;
}

// ---------- sessions ----------
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

async function createSession(userId, { ip, userAgent }) {
  const token = crypto.randomBytes(32).toString('base64url');
  const csrf = crypto.randomBytes(32).toString('base64url');
  await db.query(
    `INSERT INTO admin_sessions (id_hash, user_id, csrf_token, ip, user_agent, expires_at)
     VALUES ($1, $2, $3, $4, $5, now() + ($6 || ' milliseconds')::interval)`,
    [sha256(token), userId, csrf, ip, (userAgent || '').slice(0, 400), String(SESSION_MAX_AGE_MS)]
  );
  return token;
}

async function loadSession(token) {
  if (!token) return null;
  const { rows } = await db.query(
    `SELECT s.id_hash, s.csrf_token, s.created_at, s.last_seen_at, s.expires_at,
            u.id AS user_id, u.email, u.name, u.role, u.disabled, u.must_change_password
       FROM admin_sessions s JOIN admin_users u ON u.id = s.user_id
      WHERE s.id_hash = $1`,
    [sha256(token)]
  );
  const s = rows[0];
  if (!s) return null;
  const idleFor = Date.now() - new Date(s.last_seen_at).getTime();
  if (s.disabled || new Date(s.expires_at) < new Date() || idleFor > SESSION_IDLE_MS) {
    await db.query('DELETE FROM admin_sessions WHERE id_hash = $1', [s.id_hash]);
    return null;
  }
  // Only write last_seen once a minute, not on every request.
  if (idleFor > 60 * 1000) {
    await db.query('UPDATE admin_sessions SET last_seen_at = now() WHERE id_hash = $1', [s.id_hash]);
  }
  return s;
}

async function destroySession(idHash) {
  await db.query('DELETE FROM admin_sessions WHERE id_hash = $1', [idHash]);
}

async function destroyOtherSessions(userId, keepIdHash) {
  await db.query('DELETE FROM admin_sessions WHERE user_id = $1 AND id_hash <> $2', [userId, keepIdHash || '']);
}

async function purgeExpiredSessions() {
  await db.query(
    `DELETE FROM admin_sessions WHERE expires_at < now() OR last_seen_at < now() - ($1 || ' milliseconds')::interval`,
    [String(SESSION_IDLE_MS)]
  );
}

function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/admin',
    maxAge: SESSION_MAX_AGE_MS,
  };
}

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      try { return decodeURIComponent(part.slice(idx + 1).trim()); } catch { return null; }
    }
  }
  return null;
}

// ---------- audit log ----------
async function audit(req, action, { user, target, details } = {}) {
  const u = user || (req.admin && { id: req.admin.user_id, email: req.admin.email });
  try {
    await db.query(
      `INSERT INTO audit_log (user_id, actor_email, action, target, details, ip, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [u ? u.id : null, u ? u.email : null, action, target || null, JSON.stringify(details || {}),
        req.ip, (req.get('user-agent') || '').slice(0, 400)]
    );
  } catch (err) {
    console.error('[audit] failed to write', action, err.message);
  }
}

module.exports = {
  SESSION_COOKIE, SESSION_IDLE_MS, MAX_FAILED_LOGINS, LOCK_MS, MIN_PASSWORD_LENGTH,
  hashPassword, verifyPassword, dummyHash, passwordProblem,
  createSession, loadSession, destroySession, destroyOtherSessions, purgeExpiredSessions,
  sessionCookieOptions, readCookie, sha256,
  audit,
};
