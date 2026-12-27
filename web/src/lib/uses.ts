// What /uses shows: five things somebody asked a node about for real, recorded, with what this site paid for each answer.
// The papers in them are ours, written for the recording: the lease, the shop, the clinic and the letter are nobody's.
import type { TAKES } from './take.ts';

export type Use = { id: string; take: keyof typeof TAKES; lead: string; rest: string; said: string; usd: string; line: string; note?: string; more?: { to: string; says: string } };

const ASK = 'npx -y orrery-node ask --paid-by orrerynode.com';

export const USES: Use[] = [
  {
    id: 'lease',
    take: 'terminal',
    lead: 'A lease,',
    rest: 'before you sign it.',
    said: '1,633 words and one question: what does it cost to leave after four months? Two months\u2019 rent and the notice, says clause 32. The recording ends on the clause itself, so you can check.',
    usd: '0.001731',
    line: `${ASK} "What does it cost me to leave early? Name the clause." < lease.txt`,
    more: { to: '/contract', says: 'Or drop it on a page that shows you the lines to read first' },
  },
  {
    id: 'log',
    take: 'log',
    lead: 'A crash log,',
    rest: 'customers and all.',
    said: 'A shop took its last order at 23:58. The Christmas coupon ran out at midnight, and line 9 still looks for its discount.',
    usd: '0.001454',
    line: `tail -60 app.log | sed -E 's/[^ ]+@[^ ]+/someone/g' | ${ASK} "What broke, and what do I change?"`,
    note: 'In the recording the log went as it was, email addresses included. This line takes them out on your computer first.',
  },
  {
    id: 'database',
    take: 'sql',
    lead: 'A database,',
    rest: 'without one row of it.',
    said: '`pg_dump -s` prints how the tables are laid out and nothing that is in them. That is all the node got. It wrote the query, and the query ran at home: eleven unpaid bills, biggest first.',
    usd: '0.000896',
    line: `pg_dump -s mydb | ${ASK} "Every unpaid bill, biggest first. SQL only." > bills.sql`,
    note: 'A small model writes this. Read the query before you run it.',
  },
  {
    id: 'review',
    take: 'review',
    lead: 'A pull request,',
    rest: 'before you merge it.',
    said: 'Three steps of a checkout became one, and it looked fine. The comment under it says who gets a receipt when the card is refused.',
    usd: '0.000559',
    line: `git diff main | ${ASK} "What breaks if a step fails? Two sentences."`,
    more: { to: '/integrations', says: 'On every pull request, by itself' },
  },
  {
    id: 'letter',
    take: 'python',
    lead: 'A letter to your boss,',
    rest: 'made calm.',
    said: 'A short Python program written for OpenAI\u2019s client. One import changed, and the same program asked a computer that was never told who you are.',
    usd: '0.000471',
    line: `${ASK} "Make this calm. Keep what I am asking for." < letter.txt`,
    more: { to: '/try#python', says: 'Or the one import that changes, in Python' },
  },
];

/** All of them together, added up in millionths so that nothing is rounded on the way. */
export const USES_USD = (USES.reduce((a, u) => a + Math.round(Number(u.usd) * 1e6), 0) / 1e6).toFixed(6);
