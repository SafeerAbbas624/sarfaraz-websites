// Helpers for first-party, cookie-free visitor tracking.
//
// A visitor ID is a hash of (daily secret + IP + browser + domain): the same
// person keeps one ID for the day, nothing is stored in their browser, and IDs
// cannot be linked across days. The secret rotates daily.

const crypto = require('crypto');
const db = require('./db');

let salt = { day: null, value: null };

async function dailySalt() {
  const day = new Date().toISOString().slice(0, 10);
  if (salt.day === day) return salt.value;
  // Keep the salt in the database so a restart mid-day does not split visitors.
  const { rows } = await db.query("SELECT value FROM app_settings WHERE key = 'visitor_salt'");
  if (rows[0] && rows[0].value.day === day) {
    salt = rows[0].value;
    return salt.value;
  }
  const fresh = { day, value: crypto.randomBytes(16).toString('hex') };
  await db.query(
    `INSERT INTO app_settings (key, value) VALUES ('visitor_salt', $1)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [JSON.stringify(fresh)]
  );
  salt = fresh;
  return salt.value;
}

async function visitorId(req, domain) {
  const s = await dailySalt();
  return crypto.createHash('sha256').update(`${s}|${req.ip}|${req.get('user-agent') || ''}|${domain}`).digest('hex').slice(0, 16);
}

const BOT_RE = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|facebookexternalhit|embedly|curl|wget|python-|go-http|java\/|httpclient|axios|node-fetch|monitor|uptime/i;

function isBot(ua) {
  return !ua || BOT_RE.test(ua);
}

// Small user-agent parser: good enough for browser / OS / device type.
function parseUserAgent(ua = '') {
  let browser = 'Other';
  if (/Edg\//.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/.test(ua)) browser = 'Opera';
  else if (/SamsungBrowser/.test(ua)) browser = 'Samsung Internet';
  else if (/Firefox\//.test(ua)) browser = 'Firefox';
  else if (/Chrome\//.test(ua)) browser = 'Chrome';
  else if (/Safari\//.test(ua)) browser = 'Safari';

  let os = 'Other';
  if (/Windows NT/.test(ua)) os = 'Windows';
  else if (/Android/.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/.test(ua)) os = 'iOS';
  else if (/Mac OS X/.test(ua)) os = 'macOS';
  else if (/CrOS/.test(ua)) os = 'ChromeOS';
  else if (/Linux/.test(ua)) os = 'Linux';

  let device = 'Desktop';
  if (/iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) device = 'Tablet';
  else if (/Mobi|iPhone|iPod|Android/.test(ua)) device = 'Mobile';

  return { browser, os, device };
}

function referrerHost(ref, ownDomain) {
  if (!ref) return null;
  try {
    const host = new URL(ref).hostname.replace(/^www\./, '').toLowerCase();
    return host === ownDomain ? null : host;
  } catch {
    return null;
  }
}

// Turn a referrer host into a friendly source name.
function sourceName(host, utmSource) {
  if (utmSource) return utmSource;
  if (!host) return 'Direct';
  if (/google\./.test(host)) return 'Google';
  if (/bing\./.test(host)) return 'Bing';
  if (/duckduckgo/.test(host)) return 'DuckDuckGo';
  if (/yahoo\./.test(host)) return 'Yahoo';
  if (/chatgpt|openai/.test(host)) return 'ChatGPT';
  if (/perplexity/.test(host)) return 'Perplexity';
  if (/facebook|fb\./.test(host)) return 'Facebook';
  if (/instagram/.test(host)) return 'Instagram';
  if (/t\.co$|twitter|x\.com/.test(host)) return 'X / Twitter';
  if (/linkedin|lnkd/.test(host)) return 'LinkedIn';
  if (/reddit/.test(host)) return 'Reddit';
  if (/youtube/.test(host)) return 'YouTube';
  if (/whatsapp/.test(host)) return 'WhatsApp';
  return host;
}

function countryFrom(req) {
  // Filled only if a CDN in front (e.g. Cloudflare) or nginx GeoIP sets it.
  const c = req.get('cf-ipcountry') || req.get('x-country-code') || '';
  return /^[A-Z]{2}$/.test(c) && c !== 'XX' ? c : null;
}

module.exports = { visitorId, isBot, parseUserAgent, referrerHost, sourceName, countryFrom };
