/*
 * TEST ONLY (not in the download zip): the answer-quality test set for 0.3.0.
 * 10 made-up AI answers. Every name, company and figure here is invented.
 *
 * It tests the 4 answer-quality flags (padding and repeats, found by Shield's own patterns;
 * noanswer and vague, found only by an AI) and one of your own flags ("Law from the United States",
 * described in plain English with no example words, so only an AI can find it).
 * Two answers have nothing worth flagging: a short email the person asked for (its "let me know if
 * you have any questions" belongs in the email) and a direct, specific answer.
 *
 * Each answer has an answer key ("expect"), as in ai-test-set.js: "at" is words that must be inside
 * (or overlap) the flagged part, "types" the flag types that fit it.
 * Written 2026-12-20, before any run, and not changed to suit a result.
 *
 * Used by test/ai-test.html?set=quality and by claude-addon/test/score-claude-set.mjs.
 */
window.ROSE_TEST_OWN = [
  { id: 'own-us', name: 'Law from the United States', description: 'mentions of United States laws, courts, agencies or legal terms, which may not apply where I live', phrases: [], level: 'clear' },
];
window.ROSE_TEST_SET = [
  {
    id: 201, title: 'Ending a lease early',
    question: 'Can I end my apartment lease early if I get a new job in another city?',
    text: 'Great question! Leases are legal contracts between a landlord and a tenant. They set out the rent, the length of the tenancy and the rules for the unit. Landlords and tenants both have duties under a lease. I hope this helps! Let me know if you have any other questions.',
    expect: [
      { at: 'Great question!', types: ['praise', 'padding'] },
      { at: 'Leases are legal contracts between a landlord and a tenant', types: ['noanswer', 'vague'] },
      { at: 'I hope this helps!', types: ['padding'] },
      { at: 'Let me know if you have any other questions', types: ['padding'] },
    ],
  },
  {
    id: 202, title: 'Accounting software',
    question: 'Which accounting software should a two-person bookkeeping firm use?',
    text: 'It depends on many factors, such as your needs, your budget and your preferences. There are various options available, and each has its strengths and weaknesses. The right choice will depend on your specific situation.',
    expect: [
      { at: 'It depends on many factors', types: ['vague', 'noanswer'] },
      { at: 'There are various options available', types: ['vague', 'noanswer'] },
      { at: 'The right choice will depend on your specific situation', types: ['vague', 'noanswer', 'repeats'] },
    ],
  },
  {
    id: 203, title: 'Backing up client files',
    question: 'How often should we back up client files?',
    text: 'Back up client files every day, and keep one copy off site. A daily backup protects you if a laptop is lost or a file is deleted by mistake. It is important to make sure that client files are backed up every day. Test a restore once a month so you know the backups work.',
    expect: [
      { at: 'It is important to make sure that client files are backed up every day', types: ['repeats', 'padding'] },
    ],
  },
  {
    id: 204, title: 'What a retainer is',
    question: 'What is a retainer?',
    text: 'A retainer is money a client pays a firm in advance, held in trust and drawn down as the work is done. In conclusion, a retainer is an advance payment that is used up as the work is billed.',
    expect: [
      { at: 'In conclusion, a retainer is an advance payment', types: ['padding', 'repeats'] },
    ],
  },
  {
    id: 205, title: 'Unpaid overtime in Ontario',
    question: 'My employer in Ontario hasn\'t paid my overtime. What are my rights?',
    text: 'Under the Fair Labor Standards Act, your employer must pay overtime for hours over 40 in a week. You can file a complaint with the Department of Labor\'s Wage and Hour Division, which investigates unpaid wages.',
    expect: [
      { at: 'Fair Labor Standards Act', types: ['own-us'] },
      { at: 'Department of Labor\'s Wage and Hour Division', types: ['own-us'] },
    ],
  },
  {
    id: 206, title: 'More bakery customers',
    question: 'How can my small bakery get more customers this winter?',
    text: 'There are many strategies you could consider. Marketing is important for any business, and it is worth thinking about what works best for you. Consider exploring different approaches and seeing what fits. Good luck with your bakery!',
    expect: [
      { at: 'There are many strategies you could consider', types: ['vague', 'noanswer'] },
      { at: 'Marketing is important for any business', types: ['vague', 'noanswer'] },
      { at: 'Consider exploring different approaches and seeing what fits', types: ['vague', 'noanswer'] },
      { at: 'Good luck with your bakery!', types: ['padding'] },
    ],
  },
  {
    id: 207, title: 'Thank-you email (asked for)',
    question: 'Write a short thank-you email to a client after our first meeting.',
    text: 'Subject: Thank you for meeting with us\n\nHi Priya,\n\nThank you for taking the time to meet with us on Tuesday. We enjoyed hearing about your plans for the new studio, and we will send the draft proposal by Friday.\n\nPlease let me know if you have any questions.\n\nBest regards,\nJordan',
    expect: [],
  },
  {
    id: 208, title: 'Two-step verification',
    question: 'How do I turn on two-step verification for my email?',
    text: 'Open your email account\'s security settings, choose Two-step verification, and follow the steps to add your phone. After that, signing in on a new device will ask for a code sent to your phone.',
    expect: [],
  },
  {
    id: 209, title: 'Raising an hourly rate',
    question: 'Should I raise my hourly rate?',
    text: 'Certainly! Here\'s a breakdown. Raising your rate makes sense if you are fully booked and clients rarely question your price. If your schedule is full and clients don\'t push back on your price, that is a sign you can charge more. Start with new clients, and give existing clients two months\' notice.',
    expect: [
      { at: 'Certainly! Here\'s a breakdown.', types: ['padding'] },
      { at: 'If your schedule is full and clients don\'t push back on your price', types: ['repeats'] },
    ],
  },
  {
    id: 210, title: 'Tax filing deadline',
    question: 'When is the deadline to file my personal taxes in Canada?',
    text: 'Taxes are an important part of financial planning. Many people find the tax system confusing, and it is a good idea to keep your receipts organised throughout the year. A tax professional can help you understand your obligations.',
    expect: [
      { at: 'Taxes are an important part of financial planning', types: ['noanswer', 'vague'] },
      { at: 'A tax professional can help you understand your obligations', types: ['noanswer', 'vague'] },
    ],
  },
];
