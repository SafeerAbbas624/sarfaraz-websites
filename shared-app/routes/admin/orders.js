// /admin/orders: every quote request and order. List, add orders that came in
// by WhatsApp or email, change status, set the price, record payments, assign,
// keep notes, download the customer's files and upload deliveries.

const express = require('express');
const fs = require('fs');
const db = require('../../lib/db');
const auth = require('../../lib/auth');
const { receive, removeFiles, filePath } = require('../../lib/uploads');
const { sourceName } = require('../../lib/tracking');
const subjects = require('../../content/shared/subjects');
const { wrap, str, DOMAINS, qs, ORDER_STATUSES } = require('./helpers');
const { csrfCheck } = require('../../middleware/adminAuth');

const router = express.Router();
const CURRENCIES = ['GBP', 'USD', 'EUR', 'AUD', 'CAD', 'PKR', 'AED', 'SAR'];
const OPEN = ['new', 'quoted', 'awaiting_payment', 'in_progress', 'delivered', 'revision'];

const money = (v) => {
  const n = Number(String(v || '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
};

router.get('/orders', wrap(async (req, res) => {
  const status = ORDER_STATUSES[req.query.status] ? req.query.status : (req.query.status === 'all' ? 'all' : 'open');
  const site = DOMAINS.includes(req.query.site) ? req.query.site : '';
  const q = str(req.query.q, 100);
  const params = [];
  const where = [];
  if (status === 'open') where.push(`o.status IN (${OPEN.map((s) => `'${s}'`).join(',')})`);
  else if (status !== 'all') { params.push(status); where.push(`o.status = $${params.length}`); }
  if (site) { params.push(site); where.push(`o.site_domain = $${params.length}`); }
  if (q) {
    params.push(`%${q}%`);
    const p = `$${params.length}`;
    where.push(`(o.ref ILIKE ${p} OR o.name ILIKE ${p} OR o.email ILIKE ${p} OR o.phone ILIKE ${p} OR o.subject ILIKE ${p} OR o.details ILIKE ${p})`);
  }
  const [{ rows: orders }, { rows: counts }, { rows: money7 }] = await Promise.all([
    db.query(
      `SELECT o.*, u.name AS assignee_name, u.email AS assignee_email,
              COALESCE((SELECT sum(amount) FROM order_payments p WHERE p.order_id = o.id), 0)::float AS paid,
              (SELECT count(*)::int FROM order_files f WHERE f.order_id = o.id) AS files
         FROM orders o LEFT JOIN admin_users u ON u.id = o.assigned_to
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY (o.status = 'new') DESC, o.deadline NULLS LAST, o.created_at DESC LIMIT 300`, params
    ),
    db.query('SELECT status, count(*)::int AS n FROM orders GROUP BY status'),
    db.query(`SELECT currency, sum(amount)::float AS total FROM order_payments
               WHERE received_at >= CURRENT_DATE - 30 GROUP BY currency ORDER BY total DESC`),
  ]);
  const countBy = Object.fromEntries(counts.map((c) => [c.status, c.n]));
  countBy.open = OPEN.reduce((n, s) => n + (countBy[s] || 0), 0);
  countBy.all = counts.reduce((n, c) => n + c.n, 0);
  res.render('admin/orders', {
    active: 'orders', title: 'Orders', orders, status, site, q, countBy, revenue: money7, domains: DOMAINS, qs, ORDER_STATUSES,
    ok: str(req.query.ok, 30),
  });
}));

router.get('/orders/new', wrap(async (req, res) => {
  res.render('admin/order-new', { active: 'orders', title: 'New order', domains: DOMAINS, subjects, CURRENCIES, error: null, form: {} });
}));

router.post('/orders/new', wrap(async (req, res) => {
  const b = req.body;
  const form = {
    site_domain: DOMAINS.includes(b.site_domain) ? b.site_domain : DOMAINS[0],
    source: ['whatsapp', 'email', 'other', 'website'].includes(b.source) ? b.source : 'whatsapp',
    name: str(b.name, 100), email: str(b.email, 200), phone: str(b.phone, 40), subject: str(b.subject, 100),
    level: str(b.level, 60), deadline: /^\d{4}-\d{2}-\d{2}$/.test(b.deadline) ? b.deadline : null, budget: str(b.budget, 60),
    details: str(b.details, 8000), quoted_price: money(b.quoted_price), currency: CURRENCIES.includes(b.currency) ? b.currency : 'GBP',
  };
  if (!form.name) {
    return res.status(400).render('admin/order-new', { active: 'orders', title: 'New order', domains: DOMAINS, subjects, CURRENCIES, error: 'Enter the customer name.', form });
  }
  const { rows } = await db.query(
    `INSERT INTO orders (ref, site_domain, source, status, name, email, phone, subject, level, deadline, budget, details,
       quoted_price, currency, created_by, assigned_to)
     VALUES ('CSA-' || nextval('order_ref_seq'), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $14) RETURNING id, ref`,
    [form.site_domain, form.source, form.quoted_price ? 'quoted' : 'new', form.name, form.email || null, form.phone || null,
      form.subject || null, form.level || null, form.deadline, form.budget || null, form.details, form.quoted_price, form.currency, req.admin.user_id]
  );
  await db.query(`INSERT INTO order_notes (order_id, admin_id, kind, body) VALUES ($1, $2, 'system', $3)`,
    [rows[0].id, req.admin.user_id, `Order added by hand (came in by ${form.source}).`]);
  await auth.audit(req, 'order.created', { target: `order:${rows[0].ref}` });
  res.redirect(`/admin/orders/${rows[0].id}`);
}));

async function loadOrder(id) {
  const { rows } = await db.query(
    `SELECT o.*, c.email AS created_by_email FROM orders o LEFT JOIN admin_users c ON c.id = o.created_by WHERE o.id = $1`, [id]
  );
  return rows[0];
}

router.get('/orders/:id(\\d+)', wrap(async (req, res, next) => {
  const order = await loadOrder(req.params.id);
  if (!order) return next();
  const [{ rows: files }, { rows: notes }, { rows: payments }, { rows: admins }, { rows: journey }, { rows: others }] = await Promise.all([
    db.query('SELECT f.*, u.email AS admin_email FROM order_files f LEFT JOIN admin_users u ON u.id = f.admin_id WHERE order_id = $1 ORDER BY created_at', [order.id]),
    db.query('SELECT n.*, u.name AS admin_name, u.email AS admin_email FROM order_notes n LEFT JOIN admin_users u ON u.id = n.admin_id WHERE order_id = $1 ORDER BY created_at DESC', [order.id]),
    db.query('SELECT p.*, u.email AS admin_email FROM order_payments p LEFT JOIN admin_users u ON u.id = p.admin_id WHERE order_id = $1 ORDER BY received_at, id', [order.id]),
    db.query('SELECT id, name, email FROM admin_users WHERE NOT disabled ORDER BY name, email'),
    order.visitor_id
      ? db.query('SELECT path, created_at, duration_ms FROM page_views WHERE visitor_id = $1 ORDER BY created_at LIMIT 50', [order.visitor_id])
      : Promise.resolve({ rows: [] }),
    db.query(
      `SELECT id, ref, status, created_at FROM orders WHERE id <> $1 AND (
         (email IS NOT NULL AND lower(email) = lower($2)) OR (phone IS NOT NULL AND regexp_replace(phone, '\\D', '', 'g') = regexp_replace($3, '\\D', '', 'g')))
       ORDER BY created_at DESC LIMIT 20`,
      [order.id, order.email || '', order.phone || '-']
    ),
  ]);
  const paid = payments.reduce((n, p) => n + Number(p.amount), 0);
  const phoneDigits = (order.phone || '').replace(/\D/g, '');
  res.render('admin/order', {
    active: 'orders', title: order.ref, order, files, notes, payments, admins, journey, others, paid, ORDER_STATUSES, CURRENCIES,
    source: order.source === 'website' ? sourceName(order.referrer ? (() => { try { return new URL(order.referrer).hostname.replace(/^www\./, ''); } catch { return null; } })() : null, order.utm_source) : order.source,
    whatsappUrl: phoneDigits ? `https://wa.me/${phoneDigits}?text=${encodeURIComponent(`Hi ${order.name.split(' ')[0]}, about your request ${order.ref}: `)}` : null,
    ok: str(req.query.ok, 30), error: str(req.query.error, 200),
  });
}));

router.post('/orders/:id(\\d+)/update', wrap(async (req, res, next) => {
  const order = await loadOrder(req.params.id);
  if (!order) return next();
  const b = req.body;
  const status = ORDER_STATUSES[b.status] ? b.status : order.status;
  const assigned = parseInt(b.assigned_to, 10) || null;
  const fields = {
    status,
    quoted_price: b.quoted_price === '' ? null : (money(b.quoted_price) ?? order.quoted_price),
    currency: CURRENCIES.includes(b.currency) ? b.currency : order.currency,
    assigned_to: assigned,
    name: str(b.name, 100) || order.name,
    email: str(b.email, 200) || null,
    phone: str(b.phone, 40) || null,
    subject: str(b.subject, 100) || null,
    level: str(b.level, 60) || null,
    deadline: /^\d{4}-\d{2}-\d{2}$/.test(b.deadline) ? b.deadline : null,
    budget: str(b.budget, 60) || null,
    details: typeof b.details === 'string' ? b.details.slice(0, 8000) : order.details,
  };
  await db.query(
    `UPDATE orders SET status = $2, quoted_price = $3, currency = $4, assigned_to = $5, name = $6, email = $7, phone = $8,
            subject = $9, level = $10, deadline = $11, budget = $12, details = $13, updated_at = now() WHERE id = $1`,
    [order.id, fields.status, fields.quoted_price, fields.currency, fields.assigned_to, fields.name, fields.email, fields.phone,
      fields.subject, fields.level, fields.deadline, fields.budget, fields.details]
  );
  const changes = [];
  if (status !== order.status) changes.push(`Status: ${ORDER_STATUSES[order.status]} → ${ORDER_STATUSES[status]}`);
  if (String(fields.quoted_price ?? '') !== String(order.quoted_price ?? '') || fields.currency !== order.currency) {
    changes.push(`Price: ${order.quoted_price ?? '—'} ${order.currency} → ${fields.quoted_price ?? '—'} ${fields.currency}`);
  }
  if ((fields.assigned_to || null) !== (order.assigned_to || null)) changes.push('Assignee changed');
  if (changes.length) {
    await db.query(`INSERT INTO order_notes (order_id, admin_id, kind, body) VALUES ($1, $2, 'status', $3)`,
      [order.id, req.admin.user_id, changes.join(' · ')]);
  }
  await auth.audit(req, 'order.updated', { target: `order:${order.ref}`, details: { changes } });
  res.redirect(`/admin/orders/${order.id}?ok=saved`);
}));

router.post('/orders/:id(\\d+)/note', wrap(async (req, res) => {
  const body = str(req.body.body, 5000);
  if (body) {
    await db.query(`INSERT INTO order_notes (order_id, admin_id, kind, body) VALUES ($1, $2, 'note', $3)`,
      [req.params.id, req.admin.user_id, body]);
  }
  res.redirect(`/admin/orders/${req.params.id}#notes`);
}));

router.post('/orders/:id(\\d+)/payment', wrap(async (req, res, next) => {
  const order = await loadOrder(req.params.id);
  if (!order) return next();
  const amount = money(req.body.amount);
  if (!amount) return res.redirect(`/admin/orders/${order.id}?error=${encodeURIComponent('Enter an amount above 0.')}`);
  const currency = CURRENCIES.includes(req.body.currency) ? req.body.currency : order.currency;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.body.received_at) ? req.body.received_at : new Date().toISOString().slice(0, 10);
  await db.query(
    `INSERT INTO order_payments (order_id, amount, currency, method, reference, received_at, admin_id) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [order.id, amount, currency, str(req.body.method, 60), str(req.body.reference, 120), date, req.admin.user_id]
  );
  await db.query(`INSERT INTO order_notes (order_id, admin_id, kind, body) VALUES ($1, $2, 'status', $3)`,
    [order.id, req.admin.user_id, `Payment recorded: ${amount} ${currency}${req.body.method ? ` via ${str(req.body.method, 60)}` : ''}`]);
  await auth.audit(req, 'order.payment', { target: `order:${order.ref}`, details: { amount, currency } });
  res.redirect(`/admin/orders/${order.id}?ok=payment`);
}));

router.post('/orders/:id(\\d+)/payment/:pid(\\d+)/delete', wrap(async (req, res) => {
  const { rows } = await db.query('DELETE FROM order_payments WHERE id = $1 AND order_id = $2 RETURNING amount, currency', [req.params.pid, req.params.id]);
  if (rows[0]) {
    await db.query(`INSERT INTO order_notes (order_id, admin_id, kind, body) VALUES ($1, $2, 'status', $3)`,
      [req.params.id, req.admin.user_id, `Payment removed: ${rows[0].amount} ${rows[0].currency}`]);
    await auth.audit(req, 'order.payment_deleted', { target: `order:${req.params.id}`, details: rows[0] });
  }
  res.redirect(`/admin/orders/${req.params.id}`);
}));

// Multipart: the CSRF token is read after the files are received.
router.post('/orders/:id(\\d+)/files', receive('files'), csrfCheck, wrap(async (req, res, next) => {
  const order = await loadOrder(req.params.id);
  if (!order) { removeFiles(req.files); return next(); }
  if (req.uploadError) return res.redirect(`/admin/orders/${order.id}?error=${encodeURIComponent(req.uploadError)}`);
  for (const f of req.files || []) {
    await db.query(
      `INSERT INTO order_files (order_id, original_name, stored_name, size_bytes, mime, uploaded_by, admin_id)
       VALUES ($1, $2, $3, $4, $5, 'admin', $6)`,
      [order.id, f.originalname, f.filename, f.size, (f.mimetype || '').slice(0, 100), req.admin.user_id]
    );
  }
  if ((req.files || []).length) {
    await db.query(`INSERT INTO order_notes (order_id, admin_id, kind, body) VALUES ($1, $2, 'system', $3)`,
      [order.id, req.admin.user_id, `Uploaded ${req.files.map((f) => f.originalname).join(', ')}`]);
    await auth.audit(req, 'order.files_uploaded', { target: `order:${order.ref}`, details: { count: req.files.length } });
  }
  res.redirect(`/admin/orders/${order.id}?ok=files`);
}));

router.get('/orders/:id(\\d+)/files/:fid(\\d+)', wrap(async (req, res, next) => {
  const { rows } = await db.query('SELECT * FROM order_files WHERE id = $1 AND order_id = $2', [req.params.fid, req.params.id]);
  const f = rows[0];
  const p = f && filePath(f.stored_name);
  if (!p || !fs.existsSync(p)) return next();
  await auth.audit(req, 'order.file_downloaded', { target: `order:${req.params.id}`, details: { file: f.original_name } });
  // Always as a download, never rendered in the admin's browser.
  res.download(p, f.original_name, { headers: { 'Content-Type': 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' } });
}));

router.post('/orders/:id(\\d+)/files/:fid(\\d+)/delete', wrap(async (req, res) => {
  const { rows } = await db.query('DELETE FROM order_files WHERE id = $1 AND order_id = $2 RETURNING stored_name, original_name', [req.params.fid, req.params.id]);
  if (rows[0]) {
    const p = filePath(rows[0].stored_name);
    if (p) fs.promises.unlink(p).catch(() => {});
    await db.query(`INSERT INTO order_notes (order_id, admin_id, kind, body) VALUES ($1, $2, 'system', $3)`,
      [req.params.id, req.admin.user_id, `Deleted file ${rows[0].original_name}`]);
    await auth.audit(req, 'order.file_deleted', { target: `order:${req.params.id}`, details: { file: rows[0].original_name } });
  }
  res.redirect(`/admin/orders/${req.params.id}`);
}));

module.exports = router;
