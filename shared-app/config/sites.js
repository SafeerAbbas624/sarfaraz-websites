// Per-hostname site configuration: theme, brand copy tone, and contact details.
// Both new domains share one brand and one contact set, but render with different themes.

const WHATSAPP_NUMBER = '923038634769'; // +92 303 8634769
const EMAIL = 'admin@csassignmenthelp.com';

const baseContact = {
  whatsappDisplay: '+92 303 8634769',
  whatsappNumber: WHATSAPP_NUMBER,
  whatsappLink: (message) =>
    `https://wa.me/${WHATSAPP_NUMBER}${message ? `?text=${encodeURIComponent(message)}` : ''}`,
  email: EMAIL,
  mailto: `mailto:${EMAIL}`,
};

const sites = {
  'csassignmenthelp.com': {
    key: 'com',
    domain: 'csassignmenthelp.com',
    baseUrl: 'https://csassignmenthelp.com',
    theme: 'modern-tech',
    themeLabel: 'Modern Tech',
    logo: '/img/logo-modern-tech.svg',
    brandName: 'CS Assignment Help',
    tagline: 'Ship working code. Ace the grade.',
    metaSuffix: 'CS Assignment Help | Programming & Computer Science Experts',
    ogImage: '/img/og-modern-tech.png',
    themeColor: '#f7f9fd',
    contact: baseContact,
  },
  'csassignmenthelp.tech': {
    key: 'tech',
    domain: 'csassignmenthelp.tech',
    baseUrl: 'https://csassignmenthelp.tech',
    theme: 'academic-editorial',
    themeLabel: 'Academic Editorial',
    logo: '/img/logo-academic-editorial.svg',
    brandName: 'CS Assignment Help',
    tagline: 'Scholarly rigor for every computer science assignment.',
    metaSuffix: 'CS Assignment Help | Academic Computer Science Tutors',
    ogImage: '/img/og-academic-editorial.png',
    themeColor: '#faf6ee',
    contact: baseContact,
  },
  'myassignmentshub.com': {
    key: 'hub',
    domain: 'myassignmentshub.com',
    baseUrl: 'https://myassignmentshub.com',
    theme: 'fresh-minimal',
    themeLabel: 'Fresh Minimal',
    logo: '/img/logo-fresh-minimal.svg',
    brandName: 'CS Assignment Help',
    tagline: 'Friendly, reliable help for every CS assignment.',
    metaSuffix: 'CS Assignment Help | Your Computer Science Study Hub',
    ogImage: '/img/og-fresh-minimal.png',
    themeColor: '#0f9d78',
    contact: baseContact,
  },
};

// Local/dev fallback so `localhost` or an unrecognized host still renders (defaults to .com theme).
const DEFAULT_SITE_KEY = 'csassignmenthelp.com';

function resolveSite(hostname) {
  const clean = (hostname || '').replace(/^www\./, '').split(':')[0];
  return sites[clean] || sites[DEFAULT_SITE_KEY];
}

module.exports = { sites, resolveSite };
