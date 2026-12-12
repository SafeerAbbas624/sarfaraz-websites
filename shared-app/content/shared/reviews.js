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

function appendReview(entry) {
  const reviews = readReviews();
  reviews.push(entry);
  fs.writeFileSync(REVIEWS_FILE, JSON.stringify(reviews, null, 2));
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

module.exports = { readReviews, appendReview, getHomeTestimonials };
