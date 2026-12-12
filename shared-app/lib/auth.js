// Admin authentication: password hashing (scrypt), TOTP two-factor codes,
// encryption of stored 2FA secrets, database-backed sessions and the audit log.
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

// ---------- encryption of 2FA secrets (AES-256-GCM) ----------
function encryptionKey() {
  const hex = process.env.ADMIN_ENCRYPTION_KEY || '';
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) return null;
  return Buffer.from(hex, 'hex');
}

function encrypt(plain) {
  const key = encryptionKey();
  if (!key) throw new Error('ADMIN_ENCRYPTION_KEY is missing or not 64 hex characters');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return `v1:${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${data.toString('base64')}`;
}

function decrypt(blob) {
  const key = encryptionKey();
  if (!key) throw new Error('ADMIN_ENCRYPTION_KEY is missing or not 64 hex characters');
  const [v, ivB64, tagB64, dataB64] = String(blob).split(':');
  if (v !== 'v1') throw new Error('unknown secret format');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8');
}

// ---------- TOTP (RFC 6238, SHA-1, 6 digits, 30 s) ----------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buf) {
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(str) {
  const clean = String(str).toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function generateTotpSecret() {
  return base32Encode(crypto.randomBytes(20));
}

function totpAt(secretB32, counter) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', base32Decode(secretB32)).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 15;
  const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1000000;
  return String(code).padStart(6, '0');
}

// Returns the matching time counter (allowing one step of clock drift either
// way), or null. The caller stores the counter to block reuse of a code.
function verifyTotp(secretB32, code, lastCounter) {
  const clean = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(clean)) return null;
  const now = Math.floor(Date.now() / 1000 / 30);
  for (const c of [now - 1, now, now + 1]) {
    if (lastCounter != null && c <= Number(lastCounter)) continue;
    const expected = totpAt(secretB32, c);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(clean))) return c;
  }
  return null;
}

function totpUri(secretB32, email, issuer) {
  const label = encodeURIComponent(`${issuer}:${email}`);
  return `otpauth://totp/${label}?secret=${secretB32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

// ---------- sessions ----------
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

async function createSession(userId, { mfaPassed, ip, userAgent }) {
  const token = crypto.randomBytes(32).toString('base64url');
  const csrf = crypto.randomBytes(32).toString('base64url');
  await db.query(
    `INSERT INTO admin_sessions (id_hash, user_id, csrf_token, mfa_passed, ip, user_agent, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, now() + ($7 || ' milliseconds')::interval)`,
    [sha256(token), userId, csrf, Boolean(mfaPassed), ip, (userAgent || '').slice(0, 400), String(SESSION_MAX_AGE_MS)]
  );
  return token;
}

async function loadSession(token) {
  if (!token) return null;
  const { rows } = await db.query(
    `SELECT s.id_hash, s.csrf_token, s.mfa_passed, s.created_at, s.last_seen_at, s.expires_at,
            u.id AS user_id, u.email, u.name, u.role, u.totp_enabled, u.disabled, u.must_change_password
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

async function markMfaPassed(idHash) {
  await db.query('UPDATE admin_sessions SET mfa_passed = true WHERE id_hash = $1', [idHash]);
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
  encrypt, decrypt, encryptionKey,
  generateTotpSecret, verifyTotp, totpUri, totpAt,
  createSession, loadSession, markMfaPassed, destroySession, destroyOtherSessions, purgeExpiredSessions,
  sessionCookieOptions, readCookie, sha256,
  audit,
};
