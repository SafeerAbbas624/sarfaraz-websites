// Default wording for the /get-a-quote/ page, slightly adapted per site.
// Editable from the admin panel (Content → Get-a-quote page).

const tone = {
  com: { headline: 'Get a Free Quote', sub: 'Tell us what you need, attach the brief, and we\'ll reply with a price and timeline, usually within the hour.' },
  tech: { headline: 'Request a Quotation', sub: 'Share your assignment brief and requirements. A specialist will review it and reply with a price and timeline.' },
  hub: { headline: 'Get Your Free Quote', sub: 'Send us the details and any files. We\'ll get back to you quickly with a fair price.' },
};

module.exports = (siteKey) => ({
  metaTitle: 'Get a Quote | CS Assignment Help',
  metaDescription: 'Send your computer science assignment details and files to get a free, no-obligation quote.',
  hero: tone[siteKey] || tone.com,
  levels: ['Undergraduate', 'Masters', 'PhD / Research', 'Professional / Other'],
  budgets: ['Under £50', '£50–£100', '£100–£250', '£250–£500', '£500+', 'Not sure'],
  successTitle: 'Thanks, we\'ve got your request',
  successMessage: 'We\'ll reply by email or WhatsApp soon. For a faster answer, send us your reference on WhatsApp now.',
  errorMessage: 'Please add your name, a way to contact you (email or WhatsApp) and a few words about the task.',
  privacyNote: 'We only use these details to reply to your request.',
});
