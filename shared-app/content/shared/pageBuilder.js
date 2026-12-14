// Combines a subject's metadata with a domain's "voice" phrase bank into the
// content of one subject page. Each domain has its own voice, so the same
// subject reads differently on each site.

function buildSubjectPage(subject, voice, idx) {
  const intro = voice.introTemplates(subject)[idx % voice.introTemplates(subject).length];
  const faqs = voice.faqBank(subject);
  const who = subject.category === 'Programming Language' ? 'developers' : 'specialists';

  return {
    slug: subject.slug,
    name: subject.name,
    category: subject.category,
    h1: `${subject.name} assignment help`,
    metaTitle: `${subject.name} Assignment Help | Expert ${subject.name} Tutors`,
    metaDescription: `${subject.name} assignment help from working ${who}. Original work, clear documentation and on-time delivery for ${subject.name} coursework.`,
    intro,
    topics: subject.topics,
    whyChooseUs: voice.whyChooseUs,
    process: voice.process,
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
