// Google Search Console: sign in with a service-account key, find the
// properties for our 3 domains (the key may see other sites too; those are
// ignored) and copy daily search data into gsc_rows.
//
// Key file: GSC_CREDENTIALS_FILE, default secrets/gsc.json (never committed).
// The service account's email must be added as a user on each property in
// Search Console. No Google SDK needed: JWT signing uses Node's crypto.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('./db');
const { sites } = require('../config/sites');

const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';
const API = 'https://searchconsole.googleapis.com/webmasters/v3';
const OUR_DOMAINS = Object.keys(sites);

function credentialsPath() {
  return process.env.GSC_CREDENTIALS_FILE || path.join(__dirname, '..', 'secrets', 'gsc.json');
}

function loadCredentials() {
  try {
    const c = JSON.parse(fs.readFileSync(credentialsPath(), 'utf8'));
    if (c.type !== 'service_account' || !c.client_email || !c.private_key) return null;
    return c;
  } catch {
    return null;
  }
}

function isConfigured() {
  return Boolean(loadCredentials());
}

function serviceAccountEmail() {
  const c = loadCredentials();
  return c ? c.client_email : null;
}

let cachedToken = null;

async function accessToken() {
  if (cachedToken && cachedToken.expires > Date.now() + 60000) return cachedToken.token;
  const c = loadCredentials();
  if (!c) throw new Error(`No service-account key at ${credentialsPath()}`);
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: c.client_email, scope: SCOPE, aud: c.token_uri || 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  })}`;
  const signature = crypto.createSign('RSA-SHA256').update(unsigned).sign(c.private_key).toString('base64url');
  const res = await fetch(c.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`Google sign-in failed: ${body.error_description || body.error || res.status}`);
  cachedToken = { token: body.access_token, expires: Date.now() + body.expires_in * 1000 };
  return cachedToken.token;
}

async function api(method, url, payload) {
  const res = await fetch(url, {
    method,
    headers: { authorization: `Bearer ${await accessToken()}`, 'content-type': 'application/json' },
    body: payload ? JSON.stringify(payload) : undefined,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Search Console API ${res.status}: ${(body.error && body.error.message) || 'request failed'}`);
  return body;
}

// Domain a property belongs to: "sc-domain:example.com" or "https://www.example.com/".
function propertyDomain(siteUrl) {
  if (siteUrl.startsWith('sc-domain:')) return siteUrl.slice(10).toLowerCase();
  try { return new URL(siteUrl).hostname.replace(/^www\./, '').toLowerCase(); } catch { return null; }
}

// Our 3 domains mapped to the best property for each (domain property
// preferred, as it covers http/https and www). Other sites are skipped.
async function ourProperties() {
  const { siteEntry = [] } = await api('GET', `${API}/sites`);
  const usable = siteEntry.filter((s) => s.permissionLevel !== 'siteUnverifiedUser');
  const map = {};
  for (const domain of OUR_DOMAINS) {
    const matches = usable.filter((s) => propertyDomain(s.siteUrl) === domain);
    const best = matches.find((s) => s.siteUrl.startsWith('sc-domain:'))
      || matches.find((s) => s.siteUrl === `https://${domain}/`)
      || matches[0];
    if (best) map[domain] = best.siteUrl;
  }
  return { map, otherCount: usable.length - Object.keys(map).length };
}

const isoDate = (d) => d.toISOString().slice(0, 10);

async function queryAll(siteUrl, startDate, endDate, dimensions) {
  const rows = [];
  for (let startRow = 0; ; startRow += 25000) {
    const body = await api('POST', `${API}/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`, {
      startDate, endDate, dimensions, rowLimit: 25000, startRow, dataState: 'all',
    });
    const batch = body.rows || [];
    rows.push(...batch);
    if (batch.length < 25000) break;
  }
  return rows;
}

let syncing = false;

// Copy data for the last `days` days (re-fetching recent days, since Google
// keeps updating them for about 3 days).
async function sync({ days } = {}) {
  if (syncing) throw new Error('A sync is already running.');
  syncing = true;
  const { rows: logRows } = await db.query('INSERT INTO gsc_sync_log DEFAULT VALUES RETURNING id');
  const logId = logRows[0].id;
  let saved = 0;
  try {
    const { rows: anyData } = await db.query('SELECT 1 FROM gsc_rows LIMIT 1');
    const span = days || (anyData.length ? 7 : Number(process.env.GSC_INITIAL_DAYS || 480));
    const end = new Date();
    const start = new Date(Date.now() - span * 86400000);
    const { map } = await ourProperties();
    if (!Object.keys(map).length) throw new Error('The key cannot see any of our 3 domains in Search Console.');

    for (const [domain, siteUrl] of Object.entries(map)) {
      for (const dim of ['total', 'query', 'page', 'country', 'device']) {
        const dims = dim === 'total' ? ['date'] : ['date', dim];
        const rows = await queryAll(siteUrl, isoDate(start), isoDate(end), dims);
        await db.transaction(async (client) => {
          await client.query('DELETE FROM gsc_rows WHERE site_domain = $1 AND dim = $2 AND date >= $3', [domain, dim, isoDate(start)]);
          for (let i = 0; i < rows.length; i += 500) {
            const chunk = rows.slice(i, i + 500);
            const values = [];
            const params = [];
            chunk.forEach((r, j) => {
              const b = j * 8;
              values.push(`($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8})`);
              params.push(domain, r.keys[0], dim, dim === 'total' ? '' : String(r.keys[1]).slice(0, 1000),
                r.clicks, r.impressions, r.ctr, r.position);
            });
            await client.query(
              `INSERT INTO gsc_rows (site_domain, date, dim, key, clicks, impressions, ctr, position) VALUES ${values.join(',')}
               ON CONFLICT (site_domain, date, dim, key) DO UPDATE SET clicks = EXCLUDED.clicks,
                 impressions = EXCLUDED.impressions, ctr = EXCLUDED.ctr, position = EXCLUDED.position`,
              params
            );
          }
        });
        saved += rows.length;
      }
    }
    const message = `Synced ${Object.keys(map).join(', ')} (${span} days)`;
    await db.query('UPDATE gsc_sync_log SET finished_at = now(), ok = true, message = $2, rows_saved = $3 WHERE id = $1', [logId, message, saved]);
    return { saved, properties: map };
  } catch (err) {
    await db.query('UPDATE gsc_sync_log SET finished_at = now(), ok = false, message = $2, rows_saved = $3 WHERE id = $1', [logId, err.message.slice(0, 500), saved]);
    throw err;
  } finally {
    syncing = false;
  }
}

function isSyncing() {
  return syncing;
}

// Sync every 6 hours while the app runs (the first run copies past data).
function startSchedule() {
  if (!isConfigured()) return;
  const run = () => sync().catch((err) => console.error('[gsc] sync failed:', err.message));
  setTimeout(run, 30 * 1000).unref();
  setInterval(run, 6 * 60 * 60 * 1000).unref();
}

module.exports = { isConfigured, serviceAccountEmail, ourProperties, sync, isSyncing, startSchedule, OUR_DOMAINS };
