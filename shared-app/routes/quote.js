// /get-a-quote/: public order request form with file attachments.
// Requests become orders (status "new") in the admin panel.

const express = require('express');
const db = require('../lib/db');
const content = require('../lib/content');
const { receive, removeFiles, MAX_FILES, ALLOWED_EXT } = require('../lib/uploads');
const { visitorId, referrerHost } = require('../lib/tracking');
const { notify } = require('../lib/notify');
const { recordServerEvent } = require('./track');
const subjects = require('../content/shared/subjects');
const { organizationSchema, breadcrumbSchema } = require('../content/shared/schema');

const router = express.Router();

// At most 5 quote requests per IP per hour.
const WINDOW_MS = 60 * 60 * 1000;
const MAX = 5;
const posts = new Map();
function limited(ip) {
  const now = Date.now();
  const list = (posts.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  list.push(now);
  posts.set(ip, list);
  return list.length > MAX;
}
setInterval(() => {
  const now = Date.now();
  for (const [ip, list] of posts) if (!list.some((t) => now - t < WINDOW_MS)) posts.delete(ip);
}, 10 * 60 * 1000).unref();

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function render(res, extra = {}) {
  const site = res.locals.site;
  res.render('pages/quote', {
    page: content.get(site.key, 'quote'),
    subjects,
    maxFiles: MAX_FILES,
    accept: [...ALLOWED_EXT].join(','),
    form: {},
    error: null,
    done: null,
    jsonLd: [organizationSchema(site), breadcrumbSchema(site, [{ name: 'Home', path: '/' }, { name: 'Get a Quote', path: '/get-a-quote/' }])],
    ...extra,
  });
}

router.get('/get-a-quote/', (req, res) => {
  const ref = typeof req.query.ref === 'string' && /^CSA-\d{4,}$/.test(req.query.ref) ? req.query.ref : null;
  render(res, { done: ref, form: { subject: str(req.query.subject, 100) } });
});

router.post('/get-a-quote/', receive('files'), async (req, res, next) => {
  const site = res.locals.site;
  const page = content.get(site.key, 'quote');
  const b = req.body || {};
  const form = {
    name: str(b.name, 100), email: str(b.email, 200), phone: str(b.phone, 40), subject: str(b.subject, 100),
    level: str(b.level, 60), deadline: str(b.deadline, 10), budget: str(b.budget, 60), details: str(b.details, 8000),
  };
  try {
    if (b.hp_check) {
      removeFiles(req.files);
      return res.redirect('/get-a-quote/?ref=CSA-0000');
    }
    if (req.uploadError) return render(res.status(400), { form, error: req.uploadError });
    const emailOk = !form.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email);
    if (!form.name || (!form.email && !form.phone) || !emailOk || form.details.length < 5) {
      removeFiles(req.files);
      return render(res.status(400), { form, error: page.errorMessage });
    }
    if (!db.isReady()) {
      removeFiles(req.files);
      return render(res.status(503), {
        form,
        error: 'Our form is having a problem right now. Please message us on WhatsApp or email instead. Sorry!',
      });
    }
    if (limited(req.ip)) {
      removeFiles(req.files);
      return render(res.status(429), { form, error: 'You have sent several requests already. Please message us on WhatsApp instead.' });
    }

    const deadline = /^\d{4}-\d{2}-\d{2}$/.test(form.deadline) ? form.deadline : null;
    const vid = await visitorId(req, site.domain);
    // Where this visitor came from today: their first page view.
    const { rows: firstView } = await db.query(
      `SELECT path, referrer, utm_source, utm_medium, utm_campaign FROM page_views
        WHERE visitor_id = $1 ORDER BY created_at LIMIT 1`, [vid]
    );
    const fv = firstView[0] || {};

    const order = await db.transaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO orders (ref, site_domain, source, name, email, phone, subject, level, deadline, budget, details,
           visitor_id, landing_path, referrer, utm_source, utm_medium, utm_campaign, ip, user_agent)
         VALUES ('CSA-' || nextval('order_ref_seq'), $1, 'website', $2, $3, $4, $5, $6, $7, $8, $9,
           $10, $11, $12, $13, $14, $15, $16, $17)
         RETURNING id, ref`,
        [site.domain, form.name, form.email || null, form.phone || null, form.subject || null, form.level || null,
          deadline, form.budget || null, form.details, vid, fv.path || null, fv.referrer || null,
          fv.utm_source || null, fv.utm_medium || null, fv.utm_campaign || null, req.ip, (req.get('user-agent') || '').slice(0, 400)]
      );
      for (const f of req.files || []) {
        await client.query(
          `INSERT INTO order_files (order_id, original_name, stored_name, size_bytes, mime, uploaded_by)
           VALUES ($1, $2, $3, $4, $5, 'customer')`,
          [rows[0].id, f.originalname, f.filename, f.size, (f.mimetype || '').slice(0, 100)]
        );
      }
      await client.query(`INSERT INTO order_notes (order_id, kind, body) VALUES ($1, 'system', $2)`,
        [rows[0].id, `Request received from ${site.domain}/get-a-quote/ with ${(req.files || []).length} file(s).`]);
      return rows[0];
    });

    await recordServerEvent(req, 'quote_submitted', order.ref);
    notify(`🆕 New quote request ${order.ref} on ${site.domain}\n${form.name} · ${form.email || ''} ${form.phone || ''}\n${form.subject || ''} · deadline ${deadline || '—'} · ${form.budget || ''}\n${form.details.slice(0, 600)}\nFrom: ${referrerHost(fv.referrer, site.domain) || fv.utm_source || 'direct'}`);
    res.redirect(`/get-a-quote/?ref=${encodeURIComponent(order.ref)}`);
  } catch (err) {
    removeFiles(req.files);
    next(err);
  }
});

module.exports = router;
