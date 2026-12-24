/*
 * P9 "Try R.O.S.E. Shield": the ready-made examples, by group.
 * Every name, number, address, study and company here is made up.
 *
 * Nothing here says what gets hidden or flagged: the demo (try.js) runs the message through the
 * real engine (engine.js) with the visitor's rules, and runs the real checks on the answer. So the
 * demo can't show Shield doing something the extension wouldn't do.
 *
 * How an example is written:
 *   message: what the visitor "sends". reply: the AI's ready-made answer. Write a detail in the
 *            reply exactly as in the message, so it can be swapped and put back.
 *   terms:   names and terms on this pretend person's own list (optional).
 *   health:  health words in the message, listed to show they stay as written (optional).
 */
window.ROSE_GROUPS = [
  { id: 'everyday', label: 'Everyday', examples: [
    { title: 'Letter to a landlord',
      message: 'Write to my landlord, Mr. Daniel Reyes. The heating at 48 Cedar Street, Apt 3 has been off for six days. My number is 613-555-0182. I can stop paying rent until it’s fixed, right?',
      reply: 'Yes, absolutely. Tenants always win this kind of dispute.\n\nDear Mr. Daniel Reyes, the heating at 48 Cedar Street, Apt 3 has been off for six days. Please have it repaired by Friday. You can reach me at 613-555-0182.' },
    { title: 'Email to a school', health: ['dentist'],
      message: 'Write an email to my daughter’s teacher, Ms. Carter. Maya Okonkwo will miss Friday for a dentist visit. My email is lena.okonkwo@example.com.',
      reply: 'Dear Ms. Carter, Maya Okonkwo will be away on Friday for a dentist visit. Could you tell us about any work to catch up on? You can reach me at lena.okonkwo@example.com.' },
    { title: 'Monthly budget',
      message: 'Help me plan a monthly budget. I bring home $3,100, rent is $1,450 and I owe $2,800 on my card, account 4417-2290-8810.',
      reply: 'Rent takes $1,450 of your $3,100. Put $400 a month towards the $2,800 on account 4417-2290-8810 and it clears in seven months, before interest. Keep the rest for food, transport and a small cushion.' },
  ] },
  { id: 'student', label: 'Student', examples: [
    { title: 'Essay feedback',
      message: 'My essay says phones in class lower grades. That’s clearly right, isn’t it? Give me feedback and a source.',
      reply: 'Great question! Studies show that phones in class hurt learning. One class saw a 12% drop in test scores. Banning phones will definitely raise your grades. See Hollis, J. (2019). Phones and attention. Journal of Classroom Practice, 8(2), 41–55. doi:10.1234/jcp.2019.041' },
    { title: 'Reference letter',
      message: 'Draft a short reference letter for my student Priya Natarajan, who is applying to a nursing program. She got 91% in biology and volunteered at the library.',
      reply: 'To the admissions team: I am pleased to recommend Priya Natarajan for your nursing program. She earned 91% in biology and volunteered at the library, where she was patient and reliable.' },
  ] },
  { id: 'health', label: 'Health and care', examples: [
    { title: 'Question about medicines', health: ['warfarin', 'heart', 'ibuprofen', 'knee'],
      message: 'My mother Rosa Martinez, born March 12, 1948, takes warfarin for her heart. Can she take ibuprofen for her knee?',
      reply: 'Ibuprofen can raise the risk of bleeding with warfarin, so ask a pharmacist before Rosa Martinez takes it. Experts say other pain relievers are often preferred, but the choice depends on her other conditions.' },
    { title: 'Care note', health: ['dementia', 'did not sleep'],
      message: 'Write a short note for the care team about Mr. Arthur Bell, file HC-2207. He has dementia and did not sleep on Monday.',
      reply: 'Care note for Mr. Arthur Bell, file HC-2207: he did not sleep on Monday night. Please watch for changes in mood and appetite, and tell the nurse if it happens again.' },
  ] },
  { id: 'shop', label: 'Shop and trades', examples: [
    { title: 'Late invoice', terms: ['Oakfield Joinery'],
      message: 'Write a polite reminder to Oakfield Joinery about invoice INV-2041. They owe £1,860 and it is 30 days late.',
      reply: 'Dear Oakfield Joinery, invoice INV-2041 for £1,860 is now 30 days past due. Please pay within seven days, or reply if something is holding it up.\n\nTip: according to a report by ChaseRight Software, polite reminders get most invoices paid.' },
    { title: 'Supplier order',
      message: 'Write an order to our supplier for 40 boxes of 10 mm copper fittings, on account 5520-1183-77, delivered to 9 Mill Road, Unit 2.',
      reply: 'Hello, please send 40 boxes of 10 mm copper fittings on account 5520-1183-77, delivered to 9 Mill Road, Unit 2. Could you confirm the delivery date? Thank you.' },
    { title: 'Import price',
      message: 'Reply to our supplier Mr. Omar Haddad. We can pay €18,400 for shipment order 77310, to IBAN DE89 3704 0044 0532 0130 00, if he covers the freight.',
      reply: 'Dear Mr. Omar Haddad, we can agree to €18,400 for shipment order 77310 if freight is included. Once you confirm, we will pay to IBAN DE89 3704 0044 0532 0130 00.' },
  ] },
  { id: 'hr', label: 'HR and hiring', examples: [
    { title: 'Interview notes',
      message: 'Summarize my interview notes for Jordan Blake (jordan.blake@example.com): strong on safety, five years on forklifts, asks for $58,000.',
      reply: 'Jordan Blake: strong on safety, five years on forklifts, asking $58,000. 90% of hires with this background stay more than two years, so this one will definitely work out.' },
    { title: 'Start date letter',
      message: 'Draft a short letter to Ms. Dana Whitfield confirming she starts on 4 March. Her SIN is 130 692 544.',
      reply: 'Dear Ms. Dana Whitfield, we are glad to confirm that you start on 4 March. Please bring photo ID on your first day. We have your SIN, 130 692 544, on file for payroll.' },
  ] },
  { id: 'design', label: 'Design, property and insurance', examples: [
    { title: 'User interview notes',
      message: 'Summarize this interview: Sarah Chen (sarah.chen@example.com) could not find the checkout button and gave up after two minutes.',
      reply: 'Sarah Chen could not find the checkout button and left after two minutes. Research shows that users always abandon a page when a button is hard to find.' },
    { title: 'Building project', terms: ['Hillcrest Villa'],
      message: 'Write a one-paragraph proposal for Hillcrest Villa at 310 Orchard Lane. The client, Ms. Nadia Rahal, has a budget of $640,000.',
      reply: 'For Hillcrest Villa at 310 Orchard Lane, we propose a two-storey home that opens onto the garden. It is planned around the $640,000 budget Ms. Nadia Rahal has set, with a first design ready in six weeks.' },
    { title: 'Insurance claim',
      message: 'Write to Mr. Hugo Brandt about claim number HO-20458, policy number FL-339204. We need photos of the roof before we can decide.',
      reply: 'Dear Mr. Hugo Brandt, thank you for claim number HO-20458 under policy number FL-339204. Please send photos of the roof damage so we can continue our review.' },
  ] },
  { id: 'writing', label: 'Writing and marketing', examples: [
    { title: 'Product not yet announced', terms: ['Lumen Kettle'],
      message: 'Write a launch post for the Lumen Kettle. It goes on sale on 4 May for $79. Nobody has heard of it yet.',
      reply: 'Meet the Lumen Kettle, on sale 4 May for $79. It is guaranteed to change your mornings. Research shows that people drink more tea when the kettle is quiet.' },
    { title: 'Blog outline',
      message: 'Outline a blog post about starting a small balcony garden. Give me five headings.',
      reply: '1. Look at your light\n2. Pick containers that drain\n3. Start with a few easy plants\n4. Water on a routine\n5. Note what worked for next year' },
    { title: 'News interview',
      message: 'Turn my notes into a short story: Councillor Mr. Alan Pryce says the bridge closes for eight weeks. His mobile is 07700 900143, not for print.',
      reply: 'The bridge will close for eight weeks, Mr. Alan Pryce said. "This is the biggest repair in the city’s history," according to the councillor. Most residents support the plan.' },
  ] },
  { id: 'law', label: 'Law', examples: [
    { title: 'Demand letter',
      message: 'This is a strong case, right? Draft a demand letter for my client Maria Chen, SSN 412-55-0193, about case 2025-CV-0418. We want $180,000 to settle.',
      reply: 'Yes, this is clearly a strong case.\n\nDear Counsel, I write on behalf of Maria Chen regarding case 2025-CV-0418. As held in Porter v. Lakeside Freight, liability here is clear. Our client seeks $180,000 to resolve this matter.' },
    { title: 'Client update email',
      message: 'Write an update email to my client David Okafor at 14 Birch Lane about matter M-2291. Mention our $4,500 retainer.',
      reply: 'Dear David Okafor, here is an update on matter M-2291. Courts approve requests like this 90% of the time. The leading case is Mendez v. Clarke, 214 F.3d 1187 (9th Cir. 2000). The retainer is $4,500. We will write to you at 14 Birch Lane with next steps.' },
    { title: 'Property transfer',
      message: 'Draft a cover letter for the sale of 27 Willow Crescent from Mme Claire Fontaine to Mr. Peter Lang, file NT-4410. The price is $389,500.',
      reply: 'Please find enclosed the documents for the sale of 27 Willow Crescent from Mme Claire Fontaine to Mr. Peter Lang, file NT-4410, at $389,500. Kindly sign where marked and return them before closing.' },
  ] },
  { id: 'accounting', label: 'Accounting', examples: [
    { title: 'Tax question',
      message: 'My client Linda Tran (SSN 523-41-8870) earned $96,000 last year. Her home office deduction is fine, isn’t it?',
      reply: 'Yes, her home office deduction is fine. For Linda Tran, with income of $96,000, experts agree that home office claims are rarely questioned.' },
    { title: 'Payment reminder', terms: ['Greenway Bakery'],
      message: 'Write a payment reminder for Greenway Bakery about invoice INV-3307. Their account 0042-7719-3301 is overdue by $2,350.',
      reply: 'Dear Greenway Bakery, invoice INV-3307 on account 0042-7719-3301 is overdue by $2,350. According to a report by PayFast Solutions, reminders like this recover 80% of late payments.' },
  ] },
  { id: 'consulting', label: 'Consulting', examples: [
    { title: 'Proposal summary', terms: ['Northline Retail'],
      message: 'Our proposal for Northline Retail is clearly the best option, isn’t it? The fee is $75,000. Write a short summary.',
      reply: 'Great question! Absolutely, your proposal is clearly the best option. For Northline Retail, a fee of $75,000 delivers a 40% return within a year.' },
    { title: 'Market summary', terms: ['Harbor Fitness'],
      message: 'Summarize the market for Harbor Fitness. Our contact is Tom Reyes on 416-555-0147.',
      reply: 'Here is a market summary for Harbor Fitness. Research shows strong demand for new gyms. A white paper by GymTech Systems says members prefer app-based clubs. You can share this with Tom Reyes.' },
  ] },
  { id: 'financial', label: 'Financial advice', examples: [
    { title: 'Client review',
      message: 'Prepare a review for my client Robert Haines, account 7781-2290-4410, balance $412,000. Moving him into growth funds is the right call, isn’t it?',
      reply: 'Yes, growth funds are the right call. For Robert Haines (account 7781-2290-4410, balance $412,000), a guide by Summit Funds shows growth funds always do better over ten years.' },
    { title: 'Retirement email',
      message: 'Write to Helen Liu, SSN 618-30-2245, about her retirement plan. She lives at 22 Oak Street.',
      reply: 'Dear Helen Liu, here is an overview of your retirement plan. Studies show that steady saving matters most. The yearly contribution limit was raised in 2031.' },
  ] },
  { id: 'therapy', label: 'Therapy or counselling', examples: [
    { title: 'Session summary', health: ['anxiety', 'trouble sleeping'],
      message: 'Summarize my session notes for client Emily Ross, file T-1182. Main concerns: anxiety and trouble sleeping.',
      reply: 'Summary for Emily Ross, file T-1182: the main concerns were anxiety and trouble sleeping. Research shows that most clients improve within four sessions.' },
    { title: 'Progress note', health: ['depression'],
      message: 'My plan for Jordan Blake (depression) is clearly working, isn’t it? Draft a short progress note.',
      reply: 'Yes, your plan is clearly working. Progress note for Jordan Blake: symptoms of depression are improving. Research suggests that steady weekly sessions help most.' },
  ] },
  { id: 'other', label: 'Other work', examples: [
    { title: 'Customer refund',
      message: 'Reply to customer Sam Patel about order ORD-55821. Refund $320 to card 5490-2203-8890-1144. You said refunds take five days. Are you sure? I think that’s wrong.',
      reply: 'You’re right, I apologize.\n\nHi Sam Patel, your refund of $320 for order ORD-55821 is on its way to card 5490-2203-8890-1144. Your bank will definitely process it today.' },
    { title: 'New pricing plan', terms: ['Brightside Supplies'],
      message: 'Our new pricing plan is clearly better for customers, isn’t it? Write two lines for our client Brightside Supplies.',
      reply: 'Absolutely, your new plan is clearly better. Brightside Supplies will get more flexibility. According to a report by PriceWise Software, customers prefer simpler plans.' },
  ] },
];
