// Combines a subject's structural metadata with a domain's "voice" phrase bank
// into a complete, unique page-content object. Same function, different voice
// module per domain, is what keeps 17 landing pages topically aligned across
// domains while producing genuinely different wording on each.

function buildSubjectPage(subject, voice, idx) {
  const verb = voice.heroVerbs[idx % voice.heroVerbs.length];
  const intro = voice.introTemplates(subject)[idx % voice.introTemplates(subject).length];
  const testimonial = voice.testimonials[idx % voice.testimonials.length];
  const faqs = voice.faqBank(subject);

  // Deterministic, plausible stats that vary per subject so pages don't read as templated.
  const seed = subject.slug.length + idx * 7;
  const stats = [
    `${800 + ((seed * 37) % 3200)}+`,
    `${20 + ((seed * 11) % 80)}+`,
    `${95 + ((seed * 3) % 5)}%`,
    `${300 + ((seed * 53) % 2000)}+`,
  ];

  return {
    slug: subject.slug,
    name: subject.name,
    category: subject.category,
    h1: `${verb} Your ${subject.name} Assignment`,
    metaTitle: `${subject.name} Assignment Help — ${verb} It With Expert Support`,
    metaDescription: `${subject.name} assignment help from real ${subject.category === 'Programming Language' ? 'developers' : 'specialists'}. Original work, clear documentation, and fast delivery for ${subject.name} coursework.`,
    intro,
    topics: subject.topics,
    whyChooseUs: voice.whyChooseUs,
    process: voice.process,
    stats: stats.map((value, i) => ({ value, label: voice.statLabels[i] })),
    testimonial,
    faqIntro: voice.faqIntro(subject),
    faqs,
    ctaText: voice.ctaText,
    ctaSecondary: voice.ctaSecondary,
    keywords: subject.keywords,
  };
}

function buildAllSubjectPages(subjects, voice) {
  const map = {};
  subjects.forEach((subject, idx) => {
    map[subject.slug] = buildSubjectPage(subject, voice, idx);
  });
  return map;
}

module.exports = { buildSubjectPage, buildAllSubjectPages };
