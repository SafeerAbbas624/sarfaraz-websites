const express = require('express');
const router = express.Router();
const subjects = require('../content/shared/subjects');

const STATIC_PATHS = ['/', '/services/', '/pricing/', '/samples/', '/case-studies/', '/about/', '/contact/', '/get-a-quote/', '/leave-a-review/'];

router.get('/sitemap.xml', (req, res) => {
  const site = res.locals.site;
  const urls = [
    ...STATIC_PATHS.map((p) => ({ path: p, priority: p === '/' ? '1.0' : '0.8' })),
    ...subjects.map((s) => ({ path: `/${s.slug}/`, priority: '0.7' })),
  ];

  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url>\n    <loc>${site.baseUrl}${u.path}</loc>\n    <changefreq>weekly</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`)
    .join('\n')}\n</urlset>`;

  res.type('application/xml').send(body);
});

router.get('/robots.txt', (req, res) => {
  const site = res.locals.site;
  const body = `User-agent: *\nAllow: /\nDisallow: /admin/\n\nSitemap: ${site.baseUrl}/sitemap.xml\n`;
  res.type('text/plain').send(body);
});

router.get('/llms.txt', (req, res) => {
  const site = res.locals.site;
  const subjectLines = subjects.map((s) => `- ${s.name}: ${site.baseUrl}/${s.slug}/`).join('\n');

  const body = `# ${site.brandName} (${site.domain})\n\n` +
    `> ${site.tagline}\n\n` +
    `${site.brandName} provides computer science assignment help for students: programming languages (Python, Java, C/C++, PHP & SQL, JavaScript, MATLAB) and computer science subjects (AI & ML, data science, web development, mobile app development, networking & security, cybersecurity, database & storage, cloud computing, software engineering, ethical hacking, information security, teachable machine & scratch AI game). Work is written to order by real developers/tutors, documented, and delivered within an agreed timeframe.\n\n` +
    `## Contact\n- WhatsApp: ${site.contact.whatsappDisplay} (${site.contact.whatsappLink()})\n- Email: ${site.contact.email}\n\n` +
    `## Key pages\n- Home: ${site.baseUrl}/\n- Services: ${site.baseUrl}/services/\n- Pricing: ${site.baseUrl}/pricing/\n- Case Studies: ${site.baseUrl}/case-studies/\n- About: ${site.baseUrl}/about/\n- Contact: ${site.baseUrl}/contact/\n\n` +
    `## Subject & language pages\n${subjectLines}\n`;

  res.type('text/plain').send(body);
});

module.exports = router;
