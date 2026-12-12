// "Academic Editorial" voice for csassignmenthelp.tech — formal, scholarly, reassuring.

module.exports = {
  heroVerbs: ['Master', 'Excel In', 'Understand', 'Complete', 'Perfect'],
  introTemplates: (subject) => [
    `${subject.name} coursework rewards precision and clear reasoning — qualities our academic tutors bring to every assignment we accept. We pair you with a specialist who has formally studied the discipline, not a generalist skimming your brief.`,
    `Our approach to ${subject.name} assignments begins with the rubric, not the deadline. Every submission is researched, structured, and referenced to the standard your institution expects.`,
    `We provide scholarly, well-documented support for ${subject.name} coursework, drawing on tutors with academic training in the subject and a track record of work that withstands close examination.`,
  ],
  whyChooseUs: [
    { title: 'Subject-matter tutors', desc: 'Each assignment is placed with a tutor whose academic background genuinely matches the discipline.' },
    { title: 'Rigorously original work', desc: 'Every submission is composed specifically for your brief and reviewed for originality before it reaches you.' },
    { title: 'Dependable delivery', desc: 'Clear timelines are agreed upfront and honoured, even against demanding academic calendars.' },
    { title: 'Transparent, fair pricing', desc: 'You receive a full quotation before any commitment, with no undisclosed charges.' },
  ],
  process: [
    { step: '1', title: 'Share your brief', desc: 'Send your assignment brief, marking rubric, and submission date via WhatsApp.' },
    { step: '2', title: 'Receive a considered quotation', desc: 'We review the scope carefully and reply with a transparent price and delivery timeline.' },
    { step: '3', title: 'Your tutor prepares the work', desc: 'A subject-matched tutor researches, writes, tests, and documents the submission to a rigorous standard.' },
    { step: '4', title: 'Review and refine', desc: 'You receive the completed work with full documentation, and may request refinements until you are satisfied.' },
  ],
  statLabels: ['assignments completed', 'academic tutors', 'on-time submission rate', 'students supported'],
  ctaText: 'Consult a Tutor on WhatsApp',
  ctaSecondary: 'Submit Your Assignment Brief',
  faqIntro: (subject) => `Considered answers to the questions students most often ask about our ${subject.name} assignment support.`,
  testimonials: [
    { name: 'Ahmed R.', context: 'BSc Computer Science, King Saud University', text: 'My tutor approached the Java assignment methodically and returned thoroughly documented work. The explanation call beforehand made the viva far less stressful.', rating: 5 },
    { name: 'Fatima Z.', context: 'MSc candidate, Data Science', text: 'The statistical rigor in my Data Science submission was genuinely impressive — properly referenced and well beyond what I expected.', rating: 5 },
    { name: 'Omar K.', context: 'Software Engineering student', text: 'Professional communication throughout, and the C++ submission was structured exactly to the marking rubric I provided.', rating: 5 },
    { name: 'Layla H.', context: 'Networking & Security student', text: 'A patient, knowledgeable tutor walked me through every routing decision in my network design assignment before I submitted it.', rating: 4 },
    { name: 'Yusuf M.', context: 'Web Development student', text: 'Considered, well-documented full-stack work delivered ahead of my deadline, with a clear account of the design choices made.', rating: 5 },
  ],
  faqBank: (subject) => [
    { q: `Are your tutors qualified to handle advanced ${subject.name} coursework?`, a: `Yes. Our tutors' academic backgrounds are matched against the difficulty of each ${subject.name} brief before it is accepted, so postgraduate and capstone-level work is placed with someone appropriately experienced.` },
    { q: `What is the typical turnaround for a ${subject.name} assignment?`, a: `Most submissions are completed within 24 to 72 hours depending on scope. Where a submission date is closer than 24 hours, please note this when sharing your brief so it can be prioritised accordingly.` },
    { q: 'How do you ensure the work is original?', a: 'Every assignment is composed anew for your specific brief and reviewed for originality prior to delivery. Nothing is drawn from a pre-existing bank of solutions.' },
    { q: 'Will I be able to explain the submission if questioned by faculty?', a: 'Each delivery includes clear documentation and, on request, a short walkthrough so you can speak to the work with genuine understanding before it is assessed.' },
    { q: 'Is my information kept confidential?', a: 'Your identity, institution, and assignment details are held in strict confidence and are never shared or reused.' },
    { q: 'What happens if revisions are required?', a: 'Revisions within the agreed scope are provided at no additional charge until the work meets your expectations.' },
    { q: 'How is payment arranged?', a: 'Payment details are shared privately over WhatsApp once your quotation is confirmed; no payment information is collected through this website.' },
    { q: 'Can the work follow a specific marking rubric?', a: 'Certainly — share the rubric, brief, or learning-management-system link and the submission will be prepared precisely to those criteria.' },
  ],
};
