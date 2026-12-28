import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { attachWords, clausesOf, FILE_BYTES, isLong, partFor, wentWith } from '../../web/src/lib/attach.ts';
import { clausesIn, KINDS } from '../../web/src/lib/clauses.ts';
import { keepBack } from '../../web/src/lib/findprivate.ts';
import { pdfText } from '../../web/src/lib/papers.ts';
import { worked } from './work.ts';

// The lines of a contract people read too late. Everybody and every firm in these is made up.
const src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');
const LEASE = `RESIDENTIAL LEASE AGREEMENT

This Lease is made between Harbor Row Properties LLC ("Landlord") and Nina Petrova ("Tenant") for the apartment at 18 Harbor Street, Apt 5.

1. Term. The lease begins on February 1, 2027 and ends on January 31, 2028. This Lease shall automatically renew for successive one-year terms unless either party gives sixty (60) days' written notice before the end of the then-current term.

2. Rent. The rent is $1,850.00 a month, due on the first. Landlord may increase the rent on renewal by giving thirty days' written notice.

3. Late payment. A late fee of $75.00 is due if rent is not received by the fifth day of the month. Unpaid sums bear interest at 1.5% a month.

4. Security deposit. Tenant pays a deposit of $1,850.00. The deposit is returned within 30 days after Tenant moves out, less the cost of repairs beyond normal wear.
A cleaning fee of $250.00 is non-refundable.

5. Repairs. Tenant shall, at Tenant's own expense, repair damage caused by Tenant or guests. Landlord keeps the heating, plumbing and roof in working order.

6. Pets. No pets are allowed without Landlord's consent in writing.

7. Leaving early. If Tenant moves out before the end of the term, Tenant pays an early termination fee equal to two months' rent.

8. Entry. Landlord may enter with 24 hours' notice, and without notice in an emergency.

9. Joint tenants. If more than one person signs as Tenant, they are jointly and severally liable for the whole rent.

10. Indemnity. Tenant shall indemnify and hold harmless Landlord from any claim arising out of Tenant's use of the apartment.

11. Disputes. Each party waives the right to a jury trial. This Lease is governed by the laws of the State of Oregon.`;
const TERMS = `Terms of Service
Last updated: December 1, 2026

These Terms of Service are an agreement between you and Papertrail Tools, Inc. By creating an account you agree to them.

Your plan
Plans are billed in advance. Your subscription renews automatically at the end of each billing period at the then-current price, unless you cancel at least 24 hours before it ends. Fees are non-refundable except where the law requires otherwise.

Changes
We may modify these terms or the price of a plan at any time. We reserve the right to suspend an account in our sole discretion and without prior notice.

Your content
You keep what you upload. You grant us a perpetual, irrevocable, worldwide licence to use, copy and display your content in order to run and improve the service.

Liability
Our total liability to you will not exceed the amount you paid us in the twelve months before the claim. You agree to indemnify us against claims from third parties.

Disputes
Any dispute will be settled by binding arbitration in San Mateo County. You waive any right to take part in a class action.`;
const GYM = `Membership contract - Northside Gym
Member: Omar Haddad
The member pays 39.90 a month. Minimum term: 12 months. After the minimum term the contract is extended for another 12 months each time, unless the member cancels three months before it ends.
The cancellation has to be in writing.
If a payment is returned by the bank, the member pays an administration charge of 15.00.
The gym may change its opening hours and may close for up to 14 days a year for maintenance. The fee is owed for that time as well.
The gym is not liable for things lost or stolen from the lockers.`;
const FREELANCE = `INDEPENDENT CONTRACTOR AGREEMENT
between Brightwell Media GmbH (the "Client") and Lea Sommer (the "Contractor").
Section 1. Services. The Contractor will design a website as described in Exhibit A.
Section 2. Fees. The Client pays 9,000 EUR in three parts. If the Client is not satisfied with the work, the Contractor shall refund the first part.
Section 3. Ownership. The Contractor hereby assigns to the Client all right, title and interest in the work product, including all intellectual property rights.
Section 4. Restriction. For 12 months after the end of this Agreement the Contractor shall not, directly or indirectly, solicit any customer of the Client or compete with the Client in the DACH region.
Section 5. Termination. Either party may terminate this Agreement with 14 days' prior written notice. The Client may terminate without notice for good cause.
Section 6. Penalty. For each breach of Section 4 the Contractor pays a contractual penalty of 10,000 EUR.
Section 7. Law. The courts of Hamburg have exclusive jurisdiction.`;
const STORY = `The Tenant
It was a contract of sorts, the way old friends have one. She paid the rent to a landlord she had never met, and the party went on upstairs until three. "You will repay me if you leave," he said, and laughed. The lease of life was hers. She gave a week's notice at the bakery the next day and waived her right to complain. Nobody was liable for anything any more.`;
const README = `# orrery-node
Peer-to-peer AI inference. Install with npx. The router may change the node at any time. Payments are refundable from the channel. MIT License.
Permission is hereby granted, free of charge, to any person obtaining a copy of this software, to deal in the Software without restriction. In no event shall the authors be liable for any claim.`;
const said = (text: string) => clausesIn(text).map((c) => `${c.k}|${c.at}|${c.say}`);
const has = (text: string, k: string, at: string, words: string) => assert.ok(clausesIn(text).some((c) => c.k === k && c.at === at && c.say.includes(words)), `${k} ${at} ${words}\n${said(text).join('\n')}`);

describe('the lines of a contract people read too late', () => {
  it('are found in a lease, each with the number it stands under', () => {
    has(LEASE, 'It goes on by itself', '1', 'automatically renew');
    has(LEASE, 'Money you lose', '4', 'cleaning fee of $250.00');
    has(LEASE, 'A fee or a penalty', '7', 'early termination fee equal to two months');
    has(LEASE, 'What they decide alone', '2', 'Landlord may increase the rent');
    has(LEASE, 'Who pays when it goes wrong', '9', 'jointly and severally');
    has(LEASE, 'Where a fight would go', '11', 'waives the right to a jury trial');
  });
  it('are found in terms with headings and no numbers, without the heading stuck to the line', () => {
    has(TERMS, 'It goes on by itself', '', 'Your subscription renews automatically');
    has(TERMS, 'What they decide alone', '', 'We may modify these terms');
    has(TERMS, 'Who owns what you make', '', 'perpetual, irrevocable');
    assert.ok(clausesIn(TERMS).every((c) => !/^(?:Changes|Your plan|Liability) /.test(c.say)), said(TERMS).join('\n'));
  });
  it('are found in a gym\u2019s contract and a freelancer\u2019s, and a heading is not one of them', () => {
    has(GYM, 'It goes on by itself', '', 'extended for another 12 months');
    has(GYM, 'What it takes to leave', '', 'Minimum term: 12 months');
    has(GYM, 'Who pays when it goes wrong', '', 'not liable for things lost');
    has(FREELANCE, 'Money to give back', '2', 'shall refund the first part');
    has(FREELANCE, 'What you may not do later', '4', 'solicit any customer');
    has(FREELANCE, 'Who owns what you make', '3', 'hereby assigns');
    assert.ok(clausesIn(FREELANCE).every((c) => c.say !== 'Penalty.'));
  });
  it('are none in a story with a tenant in it, a program\u2019s notes, a chat or an email', () => {
    assert.deepEqual([clausesIn(STORY), clausesIn(README), clausesIn('')], [[], [], []]);
    assert.deepEqual(clausesOf({ ...attachWords('a', LEASE), mail: [] }), []);
    assert.deepEqual(clausesOf({ ...attachWords('a', LEASE), chat: true }), []);
    assert.ok(clausesOf(attachWords('a', LEASE)).length >= 8);
  });
  it('are at most ten, two of a kind, and every kind there is keeps its first', () => {
    const all = `Agreement\n\n${[LEASE, TERMS, GYM, FREELANCE].join('\n\n')}`, found = clausesIn(all), by = new Map<string, number>();
    for (const c of found) by.set(c.k, (by.get(c.k) ?? 0) + 1);
    assert.equal(found.length, 10);
    assert.equal(by.size, KINDS.length, [...by.keys()].join(', '));
  });
  it('are the text\u2019s own words, and a line that starts with a number of days is no clause of its own', () => {
    const flat = (s: string) => s.replace(/\s+/g, ' ');
    for (const t of [LEASE, TERMS, GYM, FREELANCE]) for (const c of clausesIn(t)) assert.ok(flat(t).includes(c.say), c.say);
    const wrapped = 'Service agreement\n\n4. Leaving. The customer may cancel by giving a notice of termination\n30 days before the end. It renews automatically\n1.5 months later. The fee is non-refundable.';
    assert.ok(clausesIn(wrapped).length >= 2 && clausesIn(wrapped).every((c) => c.at === '4'), said(wrapped).join('\n'));
    assert.ok(clausesIn(wrapped).some((c) => c.say.includes('automatically 1.5 months later')));
  });
  it('are cut to the part that matters when a sentence never ends', () => {
    const long = `Lease\n\n1. ${'The tenant keeps the garden and the path in front of the house tidy, '.repeat(12)}and pays an early termination fee of $900 and nothing else ${'whatever the weather may be, '.repeat(9)}as agreed.\n2. The deposit is non-refundable.`;
    const fee = clausesIn(long).find((c) => c.k === 'A fee or a penalty')!;
    assert.ok(fee.say.length < 300 && fee.say.includes('early termination fee of $900') && fee.say.startsWith('\u2026 ') && fee.say.endsWith(' \u2026'), fee.say);
  });
  it('are found in a long text at once', () => {
    const t0 = worked();
    assert.ok(clausesIn(`${LEASE}\n${'9.9 The tenant shall keep the windows clean and the hall free of bicycles at all times.\n'.repeat(11_000)}`).length > 5);
    assert.ok(worked() - t0 < 1_500, `${Math.round(worked() - t0)} ms`);
  });
});

describe('a contract too long for one question', () => {
  const filler = Array.from({ length: 220 }, (_, i) => `${i + 20}. Garden. The tenant waters bed number ${i} on every second morning of the summer months and sweeps the path beside it.`).join('\n\n');
  const file = keepBack(attachWords('lease.pdf', `${LEASE}\n\n${filler}\n\n300. End. If Nina Petrova leaves early, she shall repay the whole welcome discount.`));
  it('goes with those lines in front, whatever is asked, and within what the box holds', () => {
    assert.ok(isLong(file));
    const part = wentWith(file, 'How often do I water the garden?');
    assert.ok(part.startsWith('Lines picked out of all of it:\n1 This Lease shall automatically renew'), part.slice(0, 200));
    assert.ok(part.includes('early termination fee') && part.includes('repay the whole welcome discount') && part.includes('waters bed number'));
    assert.ok(new TextEncoder().encode(JSON.stringify(part)).length <= FILE_BYTES + 200, `${part.length}`);
  });
  it('and the names in them stay here too', () => {
    const part = wentWith(file, 'What could cost me money?');
    assert.ok(!part.includes('Petrova') && /If Person [A-Z] leaves early/.test(part), part.slice(0, 1_500));
  });
  it('while a short one goes as it is', () => {
    const short = keepBack(attachWords('lease.pdf', LEASE));
    assert.equal(partFor('What should worry me?', { ...short, hidden: [] }), LEASE);
  });
});

describe('the page about contracts', () => {
  const page = src('app/contract/page.tsx'), box = src('components/TryBox.tsx'), add = src('components/Attach.tsx');
  it('asks for the contract first, and lists what the browser looks for out of the code that looks', () => {
    assert.match(page, /<TryBox contract \/>/);
    assert.match(page, /\{KINDS\.map/);
    assert.match(page, /Ten kinds of lines/);
    assert.equal(KINDS.length, 10);
    assert.match(box, /contract && !file \? \(\s*<AddContract onFiles=\{addFiles\}/);
    assert.match(src('components/KeptBack.tsx'), /clausesOf\(file\)/);
  });
  it('says what it is not', () => {
    assert.match(page, /It isn\u2019t a lawyer/);
    assert.match(page, /can miss one/);
    assert.match(page, /it can be wrong/);
  });
  it('has a made-up job offer to try it on, and the browser finds in it what is there', async () => {
    assert.match(add, /m\.sampleOffer\(\)/);
    assert.match(src('lib/samplecontract.ts'), /await fetch\(at\);/, 'with nothing in the request');
    assert.match(src('lib/samplecontract.ts'), /fetched\('\/samples\/job-offer\.pdf', SAMPLE_OFFER, 1\)/);
    const text = await pdfText(new Uint8Array(readFileSync(new URL('../../web/public/samples/job-offer.pdf', import.meta.url))));
    has(text, 'Money to give back', '4.3', 'repays the whole of the signing payment');
    has(text, 'Money to give back', '12.3', 'less one twenty-fourth for each full month');
    has(text, 'What they decide alone', '4.4', 'decided by the Company alone');
    has(text, 'What you may not do later', '15.1', 'will not approach a client');
    has(text, 'Where a fight would go', '17.2', 'before the courts');
  });
  it('sends nothing for it', () => assert.doesNotMatch(src('lib/clauses.ts'), /fetch\(|localStorage|sessionStorage/));
});
