// Editable content. The wording in content/<site>/*.js is the default; an
// admin can save a replacement for any page in the database (content_overrides)
// and change each site's contact details and announcement bar (app_settings).
// Everything is cached in memory and refreshed when an admin saves.

const db = require('./db');
const { sites } = require('../config/sites');

// Pages that can be edited, with the content module for each site.
const PAGES = {
  home: 'Home page',
  about: 'About page',
  services: 'Services page',
  pricing: 'Pricing page',
  caseStudies: 'Case studies page',
  contact: 'Contact page',
  samples: 'Samples page',
  review: 'Leave-a-review page',
  quote: 'Get-a-quote page',
  voice: 'Testimonials & voice (shared wording)',
};

const FILES = {
  home: 'home', about: 'about', services: 'services', pricing: 'pricing', caseStudies: 'case-studies',
  contact: 'contact', samples: 'samples', review: 'review', voice: 'voice', quote: 'quote',
};

function defaultContent(siteKey, page) {
  if (page === 'quote') return require('../content/shared/quote')(siteKey);
  return require(`../content/${siteKey}/${FILES[page]}`);
}

let overrides = new Map(); // "com:home" -> object
let settings = new Map(); // domain -> { whatsappNumber, whatsappDisplay, email, announcement }

async function load() {
  if (!db.isReady()) return;
  const [{ rows: o }, { rows: s }] = await Promise.all([
    db.query('SELECT site_key, page, data FROM content_overrides'),
    db.query("SELECT key, value FROM app_settings WHERE key LIKE 'site:%'"),
  ]);
  overrides = new Map(o.map((r) => [`${r.site_key}:${r.page}`, r.data]));
  settings = new Map(s.map((r) => [r.key.slice(5), r.value]));
}

function get(siteKey, page) {
  return overrides.get(`${siteKey}:${page}`) || defaultContent(siteKey, page);
}

function isOverridden(siteKey, page) {
  return overrides.has(`${siteKey}:${page}`);
}

function siteSettings(domain) {
  return settings.get(domain) || {};
}

// The site object with any admin changes to contact details applied.
function applySettings(site) {
  const s = settings.get(site.domain);
  if (!s) return site;
  const number = (s.whatsappNumber || site.contact.whatsappNumber).replace(/\D/g, '');
  const email = s.email || site.contact.email;
  return {
    ...site,
    announcement: s.announcement && s.announcement.enabled && s.announcement.text ? s.announcement : null,
    contact: {
      ...site.contact,
      whatsappNumber: number,
      whatsappDisplay: s.whatsappDisplay || site.contact.whatsappDisplay,
      whatsappLink: (message) => `https://wa.me/${number}${message ? `?text=${encodeURIComponent(message)}` : ''}`,
      email,
      mailto: `mailto:${email}`,
    },
  };
}

async function saveOverride(siteKey, page, data, adminId) {
  await db.transaction(async (client) => {
    await client.query(
      `INSERT INTO content_overrides (site_key, page, data, updated_by) VALUES ($1, $2, $3, $4)
       ON CONFLICT (site_key, page) DO UPDATE SET data = EXCLUDED.data, updated_by = EXCLUDED.updated_by, updated_at = now()`,
      [siteKey, page, JSON.stringify(data), adminId]
    );
    await client.query('INSERT INTO content_revisions (site_key, page, data, admin_id) VALUES ($1, $2, $3, $4)',
      [siteKey, page, JSON.stringify(data), adminId]);
  });
  overrides.set(`${siteKey}:${page}`, data);
}

async function resetOverride(siteKey, page, adminId) {
  await db.transaction(async (client) => {
    await client.query('DELETE FROM content_overrides WHERE site_key = $1 AND page = $2', [siteKey, page]);
    await client.query('INSERT INTO content_revisions (site_key, page, data, admin_id) VALUES ($1, $2, NULL, $3)',
      [siteKey, page, adminId]);
  });
  overrides.delete(`${siteKey}:${page}`);
}

async function saveSettings(domain, value) {
  await db.query(
    `INSERT INTO app_settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [`site:${domain}`, JSON.stringify(value)]
  );
  settings.set(domain, value);
}

const SITE_KEYS = Object.values(sites).map((s) => s.key);

// Generated subject pages for one site (slug -> page content).
function subjectPages(siteKey) {
  return require(`../content/${siteKey}/subjects`);
}

module.exports = {
  PAGES, SITE_KEYS, load, get, isOverridden, defaultContent, siteSettings, applySettings,
  saveOverride, resetOverride, saveSettings, subjectPages,
};
