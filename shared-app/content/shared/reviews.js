// Student reviews. Stored in PostgreSQL (table reviews) and held for approval
// before they show on the site. If the database is not available, new reviews
// are kept in data/reviews.json as "pending" and imported into the database
// the next time it starts.

const fs = require('fs');
const path = require('path');
const db = require('../../lib/db');

const REVIEWS_FILE = path.join(__dirname, '..', '..', 'data', 'reviews.json');

// Hard cap on stored reviews so a spam run cannot fill the disk.
const MAX_STORED_REVIEWS = 2000;

function readReviews() {
  try {
    return JSON.parse(fs.readFileSync(REVIEWS_FILE, 'utf8'));
  } catch (err) {
    return [];
  }
}

function writeReviewsFile(reviews) {
  // Write to a temp file then rename, so a crash mid-write cannot corrupt it.
  fs.mkdirSync(path.dirname(REVIEWS_FILE), { recursive: true });
  const tmp = `${REVIEWS_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(reviews, null, 2));
  fs.renameSync(tmp, REVIEWS_FILE);
}

async function countReviews() {
  if (db.isReady()) {
    const { rows } = await db.query('SELECT count(*)::int AS n FROM reviews');
    return rows[0].n;
  }
  return readReviews().length;
}

async function addReview(entry) {
  if (db.isReady()) {
    const { rows } = await db.query(
      `INSERT INTO reviews (site_domain, name, course, rating, body, status, ip, user_agent, visitor_id)
       VALUES ($1, $2, $3, $4, $5, 'pending', $6, $7, $8) RETURNING id`,
      [entry.domain, entry.name, entry.course, entry.rating, entry.review, entry.ip, entry.userAgent, entry.visitorId]
    );
    return rows[0].id;
  }
  const reviews = readReviews();
  reviews.push({ ...entry, status: 'pending', imported: false });
  writeReviewsFile(reviews);
  return null;
}

// One-time import of data/reviews.json. Reviews already on the live site
// before moderation existed (no status field) come in as approved; ones saved
// while the database was down come in as pending. Each is marked imported.
async function importLegacyReviews() {
  const reviews = readReviews();
  const todo = reviews.filter((r) => !r.imported);
  if (!todo.length) return 0;
  await db.transaction(async (client) => {
    for (const r of todo) {
      await client.query(
        `INSERT INTO reviews (site_domain, name, course, rating, body, status, ip, user_agent, submitted_at, moderated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $6 = 'approved' THEN now() END)`,
        [r.domain, r.name || 'Anonymous', r.course || '', Math.max(1, Math.min(5, Number(r.rating) || 5)),
          r.review || '', r.status === 'pending' ? 'pending' : 'approved', r.ip || null, r.userAgent || null,
          r.submittedAt || new Date().toISOString()]
      );
      r.imported = true;
    }
  });
  writeReviewsFile(reviews);
  return todo.length;
}

// Approved reviews for this domain (featured first, then newest), followed by
// the site's seed testimonials.
async function getHomeTestimonials(site, seedTestimonials) {
  let submitted = [];
  if (db.isReady()) {
    try {
      const { rows } = await db.query(
        `SELECT name, course, rating, body, admin_reply FROM reviews
          WHERE site_domain = $1 AND status = 'approved'
          ORDER BY featured DESC, submitted_at DESC LIMIT 30`,
        [site.domain]
      );
      submitted = rows.map((r) => ({
        name: r.name || 'Anonymous', context: r.course || 'Verified Student', text: r.body, rating: r.rating, reply: r.admin_reply,
      }));
    } catch (err) {
      console.error('[reviews] read failed', err.message);
    }
  } else {
    // Database down: show only reviews that were public before moderation.
    submitted = readReviews()
      .filter((r) => r.domain === site.domain && r.status !== 'pending')
      .sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt))
      .map((r) => ({ name: r.name || 'Anonymous', context: r.course || 'Verified Student', text: r.review, rating: r.rating }));
  }
  const seed = (seedTestimonials || []).map((t) => ({ rating: 5, ...t }));
  return submitted.concat(seed);
}

module.exports = { readReviews, addReview, countReviews, importLegacyReviews, getHomeTestimonials, MAX_STORED_REVIEWS };
