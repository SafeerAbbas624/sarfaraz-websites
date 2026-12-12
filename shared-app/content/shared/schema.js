// schema.org JSON-LD builders shared by both domains.

function organizationSchema(site, opts) {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: site.brandName,
    url: site.baseUrl,
    logo: `${site.baseUrl}${site.logo}`,
    email: site.contact.email,
    telephone: `+${site.contact.whatsappNumber}`,
    contactPoint: [{
      '@type': 'ContactPoint',
      telephone: `+${site.contact.whatsappNumber}`,
      email: site.contact.email,
      contactType: 'customer support',
      availableLanguage: ['English'],
    }],
  };
  if (opts && opts.aggregateRating) schema.aggregateRating = opts.aggregateRating;
  if (opts && opts.reviews && opts.reviews.length) schema.review = opts.reviews;
  return schema;
}

// A single submitted/seed testimonial as a schema.org Review — only ever attached
// to a page that actually displays that review, so markup matches visible content.
function reviewSchema(review) {
  return {
    '@type': 'Review',
    author: { '@type': 'Person', name: review.name },
    reviewRating: {
      '@type': 'Rating',
      ratingValue: review.rating || 5,
      bestRating: 5,
      worstRating: 1,
    },
    reviewBody: review.text,
  };
}

// Averages a list of {rating} testimonials into a schema.org AggregateRating —
// used on the home page, where the full set of reviews is visibly listed.
function aggregateRatingSchema(reviews) {
  if (!reviews || !reviews.length) return null;
  const total = reviews.reduce((sum, r) => sum + (r.rating || 5), 0);
  return {
    '@type': 'AggregateRating',
    ratingValue: Number((total / reviews.length).toFixed(1)),
    reviewCount: reviews.length,
    bestRating: 5,
    worstRating: 1,
  };
}

function faqPageSchema(faqs) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
}

function serviceSchema(site, subjectPage, opts) {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'Service',
    serviceType: `${subjectPage.name} Assignment Help`,
    provider: { '@type': 'Organization', name: site.brandName, url: site.baseUrl },
    areaServed: 'Worldwide',
    audience: { '@type': 'Audience', audienceType: 'Students' },
    description: subjectPage.metaDescription,
  };
  if (opts && opts.review) schema.review = opts.review;
  if (opts && opts.aggregateRating) schema.aggregateRating = opts.aggregateRating;
  return schema;
}

function breadcrumbSchema(site, items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: `${site.baseUrl}${item.path}`,
    })),
  };
}

module.exports = { organizationSchema, faqPageSchema, serviceSchema, breadcrumbSchema, reviewSchema, aggregateRatingSchema };
