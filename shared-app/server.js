const express = require('express');
const compression = require('compression');
const path = require('path');

const siteResolver = require('./middleware/siteResolver');
const seoRoutes = require('./routes/seo');
const pageRoutes = require('./routes/pages');
const samplesRoutes = require('./routes/samples');
const reviewsRoutes = require('./routes/reviews');
const subjectRoutes = require('./routes/subjects');
const adminRoutes = require('./routes/admin');
const trackRoutes = require('./routes/track');
const quoteRoutes = require('./routes/quote');
const content = require('./lib/content');
const gsc = require('./lib/gsc');
const { importLegacyReviews } = require('./content/shared/reviews');
const db = require('./lib/db');
const auth = require('./lib/auth');

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.disable('x-powered-by');
// Added to CSS/JS links (?v=...) so browsers fetch new files after each deploy.
app.locals.assetVersion = Date.now().toString(36);

// nginx on the same machine is the only proxy: trust its X-Forwarded-For so
// req.ip is the visitor's real IP (used by the review rate limit), but never
// trust that header from anyone else.
app.set('trust proxy', 'loopback');

// Basic security headers for every response.
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
  });
  if (process.env.NODE_ENV === 'production') {
    res.set('Strict-Transport-Security', 'max-age=31536000');
  }
  next();
});

app.use(compression());
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1d' }));
app.use(express.urlencoded({ extended: false }));
app.use(siteResolver);

app.use('/admin', adminRoutes);
app.use(trackRoutes);
app.use(quoteRoutes);
app.use(seoRoutes);
app.use(pageRoutes);
app.use(samplesRoutes);
app.use(reviewsRoutes);
app.use(subjectRoutes);

app.use((req, res) => {
  res.status(404);
  res.type('text/plain').send('404 — page not found. Head back to the homepage: /');
});

// Last-resort error handler: log it, show a plain page, never leak details.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[app] error on', req.method, req.originalUrl, err);
  res.status(500).type('text/plain').send('500 — something went wrong. Please try again.');
});

const PORT = process.env.PORT || 3000;
// Listen on localhost only: nginx proxies to 127.0.0.1:3000, so nothing else
// needs to reach the app directly. Set HOST=0.0.0.0 to override.
const HOST = process.env.HOST || '127.0.0.1';

async function start() {
  // The public sites must keep working even if the database is down, so a
  // database failure only disables /admin.
  try {
    if (await db.init()) {
      await auth.purgeExpiredSessions();
      await content.load();
      const imported = await importLegacyReviews();
      if (imported) console.log(`[reviews] imported ${imported} review(s) from data/reviews.json`);
      setInterval(() => {
        auth.purgeExpiredSessions().catch(() => {});
        // Privacy: drop visitors' IP addresses after 90 days (visits stay, anonymous).
        db.query("UPDATE page_views SET ip = NULL WHERE ip IS NOT NULL AND created_at < now() - interval '90 days'").catch(() => {});
        db.query("UPDATE events SET ip = NULL WHERE ip IS NOT NULL AND created_at < now() - interval '90 days'").catch(() => {});
      }, 60 * 60 * 1000).unref();
      gsc.startSchedule();
      console.log('[db] connected, admin panel enabled');
    }
  } catch (err) {
    console.error('[db] could not start, admin panel disabled:', err.message);
  }
  app.listen(PORT, HOST, () => {
    console.log(`csassignmenthelp-sites listening on http://${HOST}:${PORT}`);
  });
}

start();
