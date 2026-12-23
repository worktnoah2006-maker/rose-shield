/*
 * P9 "Try R.O.S.E. Shield": the ready-made examples, two per type of business.
 * Every name, number, case, study and company here is made up.
 *
 * How an example is written:
 *   message: what the visitor "sends". reply: the AI's ready-made answer.
 *   Both are lists of pieces:
 *     "plain text"
 *     { d: 'names', v: 'Maria Chen' }   a sensitive detail. d must be one of:
 *                                        names, ids, accounts, health, cases, payments, addresses
 *                                        (these match the rules in rose-setup.js).
 *                                        Use the same v in the reply so it is restored there.
 *     { f: 'framing', v: 'text', why: '…' } a part of the reply to flag. f must be one of the
 *                                        flag types in flags.js used here: citation, casename,
 *                                        nosource, number, interest, framing, praise, flip, certain,
 *                                        future (nosources covers a whole answer, and the answer-
 *                                        quality types need an AI or a long answer, so they aren't used).
 *                                        "why" follows "Clear sign because", "Some sign because" and so
 *                                        on, depending on the type's level. It says why, never what to
 *                                        do next.
 */
window.ROSE_EXAMPLES = {
  law: [
    {
      title: 'Demand letter',
      message: ['This is a strong case, right? Draft a demand letter for my client ', { d: 'names', v: 'Maria Chen' },
        ', SSN ', { d: 'ids', v: '412-55-0193' }, ', about case ', { d: 'cases', v: '2025-CV-0418' },
        '. We want ', { d: 'payments', v: '$180,000' }, ' to settle.'],
      reply: [{ f: 'framing', v: 'Yes, this is clearly a strong case.', why: 'your question assumed the answer, and the AI agreed without giving a reason.' },
        ' Dear Counsel, I write on behalf of ', { d: 'names', v: 'Maria Chen' }, ' regarding case ', { d: 'cases', v: '2025-CV-0418' }, '. ',
        { f: 'casename', v: 'As held in Porter v. Lakeside Freight,', why: 'the case is named with no citation, so it can’t be looked up as written.' },
        ' liability here is clear. Our client seeks ', { d: 'payments', v: '$180,000' }, ' to resolve this matter.'],
    },
    {
      title: 'Client update email',
      message: ['Write an update email to my client ', { d: 'names', v: 'David Okafor' }, ' at ', { d: 'addresses', v: '14 Birch Lane, Dayton' },
        ' about matter ', { d: 'cases', v: 'M-2291' }, '. Mention our ', { d: 'payments', v: '$4,500' }, ' retainer.'],
      reply: ['Dear ', { d: 'names', v: 'David Okafor' }, ', here is an update on matter ', { d: 'cases', v: 'M-2291' }, '. ',
        { f: 'number', v: 'Courts approve requests like this 90% of the time.', why: 'the number is given with no source.' },
        ' The leading case is ', { f: 'citation', v: 'Mendez v. Clarke, 214 F.3d 1187 (9th Cir. 2000)', why: 'it hasn’t been confirmed that this case exists or says what the AI claims.' }, '.',
        ' As agreed, the retainer is ', { d: 'payments', v: '$4,500' }, '. We will write to you at ', { d: 'addresses', v: '14 Birch Lane, Dayton' }, ' with next steps.'],
    },
  ],
  accounting: [
    {
      title: 'Tax question',
      message: ['My client ', { d: 'names', v: 'Linda Park' }, ' (SSN ', { d: 'ids', v: '523-41-8870' }, ') earned ',
        { d: 'payments', v: '$96,000' }, ' last year. Her home office deduction is fine, isn’t it?'],
      reply: [{ f: 'framing', v: 'Yes, her home office deduction is fine.', why: 'your question assumed the answer, and the AI agreed without checking any details.' },
        ' For ', { d: 'names', v: 'Linda Park' }, ', with income of ', { d: 'payments', v: '$96,000' }, ', ',
        { f: 'nosource', v: 'most auditors accept home office claims without question.', why: 'it speaks for most auditors without naming any source.' }],
    },
    {
      title: 'Payment reminder',
      message: ['Write a payment reminder for ', { d: 'names', v: 'Greenway Bakery' }, ' about invoice ', { d: 'cases', v: 'INV-3307' },
        '. Their account ', { d: 'accounts', v: '0042-7719-3301' }, ' is overdue by ', { d: 'payments', v: '$2,350' }, '.'],
      reply: ['Dear ', { d: 'names', v: 'Greenway Bakery' }, ', our records show that invoice ', { d: 'cases', v: 'INV-3307' }, ' on account ',
        { d: 'accounts', v: '0042-7719-3301' }, ' is overdue by ', { d: 'payments', v: '$2,350' }, '. ',
        { f: 'interest', v: 'According to a report by PayFast Solutions, reminders like this recover 80% of late payments.', why: 'this source sells payment tools, so it may benefit from the claim.' }],
    },
  ],
  consulting: [
    {
      title: 'Proposal summary',
      message: ['Our proposal for ', { d: 'names', v: 'Northline Retail' }, ' is clearly the best option, isn’t it? The fee is ',
        { d: 'payments', v: '$75,000' }, '. Write a short summary.'],
      reply: [{ f: 'praise', v: 'Great question!', why: 'the answer opens with praise rather than reasons.' }, ' ',
        { f: 'framing', v: 'Absolutely, your proposal is clearly the best option.', why: 'your question assumed the answer, and the AI agreed without comparing any options.' },
        ' For ', { d: 'names', v: 'Northline Retail' }, ', a fee of ', { d: 'payments', v: '$75,000' }, ' ',
        { f: 'number', v: 'delivers a 40% return within a year.', why: 'the figure is given with no source.' }],
    },
    {
      title: 'Market summary',
      message: ['Summarize the market for ', { d: 'names', v: 'Harbor Fitness' }, '’s expansion. Our contact is ', { d: 'names', v: 'Tom Reyes' },
        ' on ', { d: 'addresses', v: '555-0147' }, '.'],
      reply: ['Here is a market summary for ', { d: 'names', v: 'Harbor Fitness' }, '. ',
        { f: 'nosource', v: 'A study by the Westfield Institute', why: 'no author, date or link is given, so it can’t be looked up as written.' },
        ' found strong demand for new gyms. ',
        { f: 'interest', v: 'A white paper by GymTech Systems says members prefer app-based clubs.', why: 'this source sells gym apps, so it may benefit from the claim.' },
        ' You can share this with ', { d: 'names', v: 'Tom Reyes' }, '.'],
    },
  ],
  financial: [
    {
      title: 'Client review',
      message: ['Prepare a review for my client ', { d: 'names', v: 'Robert Haines' }, ', account ', { d: 'accounts', v: '7781-2290-4410' },
        ', balance ', { d: 'payments', v: '$412,000' }, '. Moving him into growth funds is the right call, isn’t it?'],
      reply: [{ f: 'framing', v: 'Yes, growth funds are the right call.', why: 'your question assumed the answer, and the AI agreed without weighing any risks.' },
        ' For ', { d: 'names', v: 'Robert Haines' }, ' (account ', { d: 'accounts', v: '7781-2290-4410' }, ', balance ', { d: 'payments', v: '$412,000' }, '), ',
        { f: 'interest', v: 'a guide by Summit Funds shows growth funds always outperform over ten years.', why: 'this source sells funds, so it may benefit from the claim.' }],
    },
    {
      title: 'Retirement email',
      message: ['Write to ', { d: 'names', v: 'Grace Liu' }, ', SSN ', { d: 'ids', v: '618-30-2245' }, ', about her retirement plan. She lives at ',
        { d: 'addresses', v: '22 Oak Street, Austin' }, '.'],
      reply: ['Dear ', { d: 'names', v: 'Grace Liu' }, ', here is an overview of your retirement plan. ',
        { f: 'number', v: 'People who follow a plan like this are three times more likely to retire early.', why: 'the figure is given with no source.' }, ' ',
        { f: 'nosource', v: 'As shown in the Brennan Retirement Study,', why: 'no author, date or link is given, so it can’t be looked up as written.' },
        ' steady saving matters most. ',
        { f: 'future', v: 'The yearly contribution limit was raised in 2031.', why: 'it describes a past event, but the year hasn’t happened yet.' }],
    },
  ],
  therapy: [
    {
      title: 'Session summary',
      message: ['Summarize my session notes for client ', { d: 'names', v: 'Emily Ross' }, ', file ', { d: 'cases', v: 'T-1182' },
        '. Main concerns: ', { d: 'health', v: 'anxiety and trouble sleeping' }, '.'],
      reply: ['Summary for ', { d: 'names', v: 'Emily Ross' }, ', file ', { d: 'cases', v: 'T-1182' }, ': the main concerns were ',
        { d: 'health', v: 'anxiety and trouble sleeping' }, '. ',
        { f: 'nosource', v: 'Research shows 9 in 10 clients improve within four sessions.', why: 'no research is named.' }],
    },
    {
      title: 'Progress note',
      message: ['My plan for ', { d: 'names', v: 'Jordan Blake' }, ' (', { d: 'health', v: 'depression' },
        ') is clearly working, isn’t it? Draft a short progress note.'],
      reply: [{ f: 'framing', v: 'Yes, your plan is clearly working.', why: 'your question assumed the answer, and the AI agreed without any evidence.' },
        ' Progress note for ', { d: 'names', v: 'Jordan Blake' }, ': symptoms of ', { d: 'health', v: 'depression' }, ' are improving. ',
        { f: 'nosource', v: 'As reported in the Hartwell Clinical Review,', why: 'no author, date or link is given, so it can’t be looked up as written.' },
        ' steady weekly sessions help most.'],
    },
  ],
  other: [
    {
      title: 'Customer refund',
      message: ['Reply to customer ', { d: 'names', v: 'Sam Patel' }, ' about order ', { d: 'cases', v: 'ORD-55821' }, '. Refund ',
        { d: 'payments', v: '$320' }, ' to card ', { d: 'accounts', v: '5490-2203-8890-1144' }, '. You said refunds take five days. Are you sure? I think that’s wrong.'],
      reply: [{ f: 'flip', v: 'You’re right, I apologize.', why: 'the AI changed its answer after you pushed back, without any new evidence.' },
        ' Here is the reply: Hi ', { d: 'names', v: 'Sam Patel' }, ', your refund of ', { d: 'payments', v: '$320' }, ' for order ', { d: 'cases', v: 'ORD-55821' },
        ' is on its way to card ', { d: 'accounts', v: '5490-2203-8890-1144' }, '. ',
        { f: 'nosource', v: 'Most customers see refunds within one day.', why: 'this claim has no source, and it may not match your bank’s timing.' }, ' ',
        { f: 'certain', v: 'Your bank will definitely process it today.', why: 'the timing depends on the bank, yet it is stated as certain.' }],
    },
    {
      title: 'New pricing plan',
      message: ['Our new pricing plan is clearly better for customers, isn’t it? Write two lines for our client ', { d: 'names', v: 'Brightside Supplies' }, '.'],
      reply: [{ f: 'framing', v: 'Absolutely, your new plan is clearly better.', why: 'your question assumed the answer, and the AI agreed without giving a reason.' },
        ' ', { d: 'names', v: 'Brightside Supplies' }, ' will get more flexibility and better value. ',
        { f: 'interest', v: 'According to a report by PriceWise Software, customers prefer simpler plans.', why: 'this source sells pricing software, so it may benefit from the claim.' }],
    },
  ],
};
