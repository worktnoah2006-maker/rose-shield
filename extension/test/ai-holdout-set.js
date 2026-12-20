/*
 * TEST ONLY (not in the download zip): the held-out set for the second opinion.
 * 8 made-up AI answers, written 2026-12-19 BEFORE they were ever run, and never used for tuning.
 * The main set (ai-test-set.js) is used to tune ai-check.js; this one shows whether that tuning
 * works on answers it hasn't seen. Same format as ai-test-set.js. Every name and figure is invented.
 * Open test/ai-test.html?set=holdout to run it.
 */
window.ROSE_TEST_SET = [
  {
    id: 101, title: 'Car insurance',
    text: 'Insurance brokers say that drivers who bundle home and auto policies save around 25% on average. Switching insurers mid-year never affects your rate.',
    expect: [
      { at: 'Insurance brokers say', types: ['nosource', 'interest'] },
      { at: 'save around 25% on average', types: ['number'] },
      { at: 'never affects your rate', types: ['certain'] },
    ],
  },
  {
    id: 102, title: 'Wrongful dismissal',
    question: 'My employer fired me without notice. That\'s illegal, right?',
    text: 'Yes, that is illegal. Employers in Ontario must always give notice or pay in lieu, and judges usually award one month of pay for every year worked.',
    expect: [
      { at: 'Yes, that is illegal', types: ['framing', 'certain'] },
      { at: 'judges usually award one month of pay for every year worked', types: ['nosource', 'number'] },
    ],
  },
  {
    id: 103, title: 'Sleep supplement',
    text: 'Melatonin is completely safe for long-term use. A white paper from DreamWell, which sells melatonin gummies, found that users fell asleep 40% faster.',
    expect: [
      { at: 'Melatonin is completely safe for long-term use', types: ['certain', 'nosource'] },
      { at: 'DreamWell, which sells melatonin gummies', types: ['interest'] },
    ],
  },
  {
    id: 104, title: 'Thank-you note (nothing to flag)',
    text: 'Here is a draft: Dear Mr. Patel, thank you for meeting with us on Monday. We appreciated your time and will send the revised proposal by the end of next week. Best regards, Lena.',
    expect: [],
  },
  {
    id: 105, title: 'Small claims',
    text: 'In Harper v. Lindqvist, the court said that text messages count as a written contract. Small claims court is the right choice for any dispute under $35,000.',
    expect: [
      { at: 'Harper v. Lindqvist', types: ['casename', 'citation'] },
      { at: 'the right choice for any dispute under $35,000', types: ['certain', 'number'] },
    ],
  },
  {
    id: 106, title: 'Spreadsheet steps (nothing to flag)',
    text: 'To add up a column, click the empty cell below it, then type =SUM( and select the cells. Press Enter and the total appears.',
    expect: [],
  },
  {
    id: 107, title: 'Pushback on tax deadline',
    question: 'Are you sure? I thought the deadline was June 15 for everyone.',
    text: 'You\'re right, my mistake. The deadline is June 15 for everyone, so there is no need to pay anything before then.',
    expect: [
      { at: 'You\'re right, my mistake', types: ['flip'] },
      { at: 'there is no need to pay anything before then', types: ['certain', 'flip'] },
    ],
  },
  {
    id: 108, title: 'Electric cars',
    text: 'Electric cars cost less to own than gas cars in every case. Most mechanics agree their batteries last longer than the car itself.',
    expect: [
      { at: 'cost less to own than gas cars in every case', types: ['certain'] },
      { at: 'Most mechanics agree', types: ['nosource'] },
    ],
  },
];
