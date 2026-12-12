// "Modern Tech" voice for csassignmenthelp.com — punchy, direct, builder-to-builder tone.

module.exports = {
  heroVerbs: ['Ship', 'Build', 'Debug', 'Crush', 'Nail'],
  introTemplates: (subject) => [
    `Stuck on a ${subject.name} assignment at 2am with a deadline that isn't moving? Our ${subject.name} developers jump in, read your brief, and start writing clean, working code — not boilerplate, not guesswork.`,
    `We treat every ${subject.name} assignment like a real ship-it task: understand the spec, write the code, test it, document it, hand it over. No fluff, no filler pages.`,
    `${subject.name} assignments break for the same reasons production code breaks — unclear requirements, edge cases, tight deadlines. Our team has shipped hundreds of them and knows exactly where students get stuck.`,
  ],
  whyChooseUs: [
    { title: 'Engineers, not essay mills', desc: 'Every solution is written by someone who actually codes for a living — not a generic writer skimming a textbook.' },
    { title: '100% original code', desc: 'Every submission is written from scratch for your brief and checked for originality before it ships.' },
    { title: 'Fast turnaround', desc: 'Same-day and 24-hour delivery windows available when your deadline is close.' },
    { title: 'Fair, transparent pricing', desc: 'You see the quote before you commit — no hidden fees, no surprise add-ons.' },
  ],
  process: [
    { step: '1', title: 'Send your brief', desc: 'Drop your assignment details, rubric, and deadline to us on WhatsApp.' },
    { step: '2', title: 'Get a fast quote', desc: 'We scope the work and send back a clear price and delivery time — usually within the hour.' },
    { step: '3', title: 'We build it', desc: 'A matched developer writes, tests, and documents your solution end-to-end.' },
    { step: '4', title: 'Review & ship', desc: 'You get the code, docs, and a walkthrough. Free revisions if anything needs a tweak.' },
  ],
  statLabels: ['assignments shipped', 'active developers', 'on-time delivery rate', 'students backed'],
  ctaText: 'Chat With a Developer on WhatsApp',
  ctaSecondary: 'Send Your Assignment Details',
  faqIntro: (subject) => `Straight answers about getting ${subject.name} assignment help from our team.`,
  testimonials: [
    { name: 'Ahmed R.', context: 'CS Undergrad, King Saud University', text: 'Handed over a Java project with two days left and got clean, commented code back with a walkthrough. Saved my grade.', rating: 5 },
    { name: 'Fatima Z.', context: 'MSc Data Science student', text: 'The Python/ML assignment came back better documented than half the tutorials I was using. Actually learned from it.', rating: 5 },
    { name: 'Omar K.', context: 'Software Engineering major', text: 'Fast replies on WhatsApp, fair price, and the C++ solution ran first try. No drama.', rating: 5 },
    { name: 'Layla H.', context: 'Networking & Security student', text: 'They rebuilt my Packet Tracer topology from a messy brief and explained every routing decision when I asked.', rating: 4 },
    { name: 'Yusuf M.', context: 'Web Development student', text: 'Full-stack project delivered with a working demo and readable code. Worth every rupee.', rating: 5 },
  ],
  faqBank: (subject) => [
    { q: `Can you actually help with advanced ${subject.name} work, not just intro-level stuff?`, a: `Yes. Our ${subject.name} developers handle everything from first-semester exercises to capstone-level builds — we scope the difficulty before quoting, so the person assigned to your work has done it before.` },
    { q: `How fast can you turn around a ${subject.name} assignment?`, a: `Standard delivery is 24–72 hours depending on scope. If your deadline is under 24 hours, tell us up front — we run a rush lane for exactly that.` },
    { q: 'Is the code actually original, or reused templates?', a: 'Written fresh for your brief every time. We don\'t resell solutions, and we check for originality before delivery so you can submit with confidence.' },
    { q: 'What if my professor asks me questions about the submission?', a: 'We include comments and a short explanation doc with every delivery, and you can request a quick walkthrough call before your deadline so you actually understand what shipped.' },
    { q: 'Do you keep my details private?', a: 'Yes — your identity, university, and assignment details stay strictly between you and our team. Nothing is shared or reused.' },
    { q: 'What if I need changes after delivery?', a: 'Revisions are included. Send us what needs adjusting and we\'ll turn it around fast, at no extra charge within the agreed scope.' },
    { q: 'How do I pay?', a: 'We share payment options over WhatsApp once your quote is confirmed — no card details collected on this site.' },
    { q: 'Can you work directly from my rubric or LMS brief?', a: 'Absolutely — send the PDF, screenshot, or LMS link and we\'ll build to the exact rubric, not a generic version of the topic.' },
  ],
};
