// Reads/writes submitted student reviews (data/reviews.json) and blends them
// with each site's seed testimonials for homepage display.

const fs = require('fs');
const path = require('path');

const REVIEWS_FILE = path.join(__dirname, '..', '..', 'data', 'reviews.json');

function readReviews() {
  try {
    return JSON.parse(fs.readFileSync(REVIEWS_FILE, 'utf8'));
  } catch (err) {
    return [];
  }
}

// Hard cap on stored reviews so a spam run cannot fill the disk or the page.
const MAX_STORED_REVIEWS = 500;

function countReviews() {
  return readReviews().length;
}

function appendReview(entry) {
  const reviews = readReviews();
  reviews.push(entry);
  // Write to a temp file then rename, so a crash mid-write cannot corrupt reviews.json.
  fs.mkdirSync(path.dirname(REVIEWS_FILE), { recursive: true });
  const tmp = `${REVIEWS_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(reviews, null, 2));
  fs.renameSync(tmp, REVIEWS_FILE);
}

// Submitted reviews for this domain (newest first), followed by the seed
// testimonials, so real student reviews surface immediately while the
// carousel still has enough content on day one.
function getHomeTestimonials(site, seedTestimonials) {
  const submitted = readReviews()
    .filter((r) => r.domain === site.domain)
    .sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt))
    .map((r) => ({
      name: r.name || 'Anonymous',
      context: r.course || 'Verified Student',
      text: r.review,
      rating: r.rating,
    }));

  const seed = (seedTestimonials || []).map((t) => ({ rating: 5, ...t }));

  return submitted.concat(seed);
}

module.exports = { readReviews, appendReview, countReviews, getHomeTestimonials, MAX_STORED_REVIEWS };
