// Small helpers shared by the admin feature routes.

const { sites } = require('../../config/sites');

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const str = (v, max = 1000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
// Used inside SQL, so only allow characters that appear in IANA zone names.
const TZ = () => {
  const tz = process.env.ADMIN_TIMEZONE || 'Asia/Karachi';
  return /^[A-Za-z_/+-]{1,40}$/.test(tz) ? tz : 'Asia/Karachi';
};

const DOMAINS = Object.keys(sites);

const RANGES = {
  today: { label: 'Today', days: 0 },
  '7d': { label: 'Last 7 days', days: 7 },
  '30d': { label: 'Last 30 days', days: 30 },
  '90d': { label: 'Last 90 days', days: 90 },
  '365d': { label: 'Last 12 months', days: 365 },
};

// Reads ?range= and ?site= and returns SQL pieces for a timestamp column.
// Params start at $1 (since) and $2 (site, or NULL for all sites).
function rangeAndSite(req, defaultRange = '7d') {
  const range = RANGES[req.query.range] ? req.query.range : defaultRange;
  const site = DOMAINS.includes(req.query.site) ? req.query.site : '';
  const days = RANGES[range].days;
  // "today" = since local midnight in the admin time zone.
  const sinceSql = days === 0
    ? `(date_trunc('day', now() AT TIME ZONE '${TZ()}') AT TIME ZONE '${TZ()}')`
    : `now() - interval '${days} days'`;
  return { range, site, days, sinceSql, siteParam: site || null };
}

function qs(params) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) u.set(k, v);
  const s = u.toString();
  return s ? `?${s}` : '';
}

const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);

function duration(ms) {
  if (ms == null) return '—';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m ${s % 60}s` : `${Math.floor(m / 60)}h ${m % 60}m`;
}

const EVENT_LABELS = {
  whatsapp_click: 'WhatsApp click',
  email_click: 'Email click',
  phone_click: 'Phone click',
  quote_submitted: 'Quote form sent',
  quote_cta: 'Clicked “Get a quote”',
  review_submitted: 'Review sent',
  review_cta: 'Clicked “Leave a review”',
  sample_download: 'Sample download',
  sample_preview: 'Sample preview',
  outbound_click: 'Left via link',
};
const LEAD_TYPES = ['whatsapp_click', 'email_click', 'phone_click', 'quote_submitted'];

const ORDER_STATUSES = {
  new: 'New',
  quoted: 'Quoted',
  awaiting_payment: 'Awaiting payment',
  in_progress: 'In progress',
  delivered: 'Delivered',
  revision: 'Revision',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

module.exports = {
  wrap, str, TZ, DOMAINS, RANGES, rangeAndSite, qs, pct, duration, EVENT_LABELS, LEAD_TYPES, ORDER_STATUSES,
};
