// "Friendly Helper" voice for myassignmentshub.com — warm, plain-spoken, peer-to-peer tone.

module.exports = {
  heroVerbs: ['Finish', 'Wrap Up', 'Get Help With', 'Tackle', 'Power Through'],
  introTemplates: (subject) => [
    `${subject.name} assignment eating up your week? You're not alone — it's one of the topics we help students with most, and we're happy to jump in wherever you're stuck.`,
    `Whether you're just starting to learn ${subject.name} or you're knee-deep in a tricky project, our team is here to help you get it done properly and understand it along the way.`,
    `We know ${subject.name} assignments can pile up fast. Send us what you're working on and we'll help you get it finished, well before your deadline.`,
  ],
  whyChooseUs: [
    { title: 'Friendly, real people', desc: 'You\'ll always be talking to an actual person who knows the subject — never a bot, never a black box.' },
    { title: '100% original work', desc: 'Everything is written fresh for your assignment and checked before it reaches you.' },
    { title: 'On time, every time', desc: 'We agree a delivery window upfront and stick to it, even for tight deadlines.' },
    { title: 'Prices that make sense', desc: 'Clear quotes with no hidden extras — you know the cost before you say yes.' },
  ],
  process: [
    { step: '1', title: 'Tell us what you need', desc: 'Share your assignment, rubric, and deadline over WhatsApp — takes two minutes.' },
    { step: '2', title: 'Get a friendly quote', desc: 'We\'ll come back with a clear price and timeline, usually within the hour.' },
    { step: '3', title: 'We get to work', desc: 'A tutor who knows the subject writes, tests, and documents your solution.' },
    { step: '4', title: 'You review it', desc: 'We walk you through it and make any tweaks you need, free of charge.' },
  ],
  statLabels: ['assignments completed', 'friendly tutors', 'on-time rate', 'happy students'],
  ctaText: 'Message Us on WhatsApp',
  ctaSecondary: 'Tell Us About Your Assignment',
  faqIntro: (subject) => `Here's what students usually want to know before getting ${subject.name} help from us.`,
  faqBank: (subject) => [
    { q: `Can you really help with harder ${subject.name} topics, not just the basics?`, a: `Yes, definitely. We match your assignment to a tutor who's genuinely comfortable with ${subject.name} at that level, whether it's an intro exercise or a final-year project.` },
    { q: `How long will my ${subject.name} assignment take?`, a: `Usually 24 to 72 hours depending on how big it is. If your deadline is closer than that, just tell us and we'll see what we can do.` },
    { q: 'Is the work actually original?', a: 'Always. We write everything fresh for your specific assignment and double-check it before sending it over — nothing recycled.' },
    { q: 'What if my teacher asks me about it?', a: 'Every assignment comes with clear notes explaining what was done, and you can ask us to walk you through it before you submit — so you\'re never caught off guard.' },
    { q: 'Will anyone know I used this service?', a: 'No — we keep everything about you and your assignment completely private, always.' },
    { q: 'Can I ask for changes after I get it back?', a: 'Of course. Revisions are included, and we\'ll keep adjusting until you\'re happy with it.' },
    { q: 'How do I pay?', a: 'We\'ll sort out payment details over WhatsApp once you\'re happy with the quote — nothing to fill in on this site.' },
    { q: 'What if I\'m in a real hurry?', a: 'Tell us your deadline upfront and we\'ll let you know right away if we can make it work.' },
  ],
  testimonials: [
    { name: 'Ahmed R.', context: 'CS student', text: 'They genuinely felt like they cared about my grade, not just getting paid. Explained everything patiently too.', rating: 5 },
    { name: 'Fatima Z.', context: 'Data Science student', text: 'Super easy to talk to on WhatsApp, and the work came back way better than I expected.', rating: 5 },
    { name: 'Omar K.', context: 'Software Engineering student', text: 'Quick, friendly, and my C++ code just worked. Would use them again in a heartbeat.', rating: 5 },
    { name: 'Layla H.', context: 'Networking student', text: 'They didn\'t just hand over the file — they actually explained the network design to me before my deadline.', rating: 4 },
    { name: 'Yusuf M.', context: 'Web Dev student', text: 'Felt like getting help from a friend who\'s just really good at coding. Highly recommend.', rating: 5 },
  ],
};
