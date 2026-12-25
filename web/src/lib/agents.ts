// One question an agent asked about a file it was never shown, and who got to see what. The lease, the question and the
// answer are from a run of the official MCP client library against this site, on a computer with no wallet.
// node/test/agents-page.test.ts holds the sizes and the commands here against the code that ships.
import { QUESTION } from './onchain.ts';

export const FILE_NAME = 'lease.txt';
export const FILE = `RESIDENTIAL LEASE

Property: Flat 3, 18 Harbour Row
Landlord: Tobias Wren
Tenant: Ada Marsh
Term: 1 February 2027 to 31 January 2029

1. Rent. The tenant pays 1,240 dollars a month, on the first day of the month. Rent that comes more than five days late costs a further 35 dollars.

2. Raises. The landlord may raise the rent once, on 1 February 2028, and by no more than 3 percent. He has to say so in writing at least 60 days before that day. A raise announced later than that does not count.

3. Deposit. The tenant leaves a deposit of 1,860 dollars. It goes back within 21 days of the keys, with a list of anything kept and why. Ordinary wear is not a reason to keep any of it.

4. Leaving early. The tenant may end the lease before its last day with 45 days of notice in writing and a payment of one and a half months of rent. She owes no rent for the time after she leaves.

5. Repairs. The landlord mends the heating within 48 hours and anything else within 14 days. If he does not, the tenant may have it done and take the cost off the next rent, up to 400 dollars at a time.

6. Visits. The landlord comes in only with 24 hours of notice, between 9:00 and 18:00, and not more than twice a month, unless there is water, fire or gas.

7. Pets. One cat lives in the flat. Her name is Pepper and she is allowed.

8. Guests. Guests may stay up to 14 nights in a row. Letting the flat to others for money is not allowed.

9. Quiet. The house is quiet from 22:00 to 7:00. The bakery on the ground floor starts at 4:00 and the tenant knows this.

10. The end. On the last day the flat is swept, the three keys are handed over and the meter is read by both.

Signed on 9 January 2027
Tobias Wren                    Ada Marsh
`;
/** The clause the answer is in. */
export const CLAUSE = '4. Leaving early';

export const RUN = {
  ask: 'Read this lease. What does it cost the tenant to leave six months early? Work it out in dollars. Two sentences.',
  answer: 'If Ada leaves six months early, she must give 45 days’ notice and pay one and a half months’ rent as a fee. This would cost her 1,240 × 1.5 = $1,860.',
  node: 'ModalSphere',
  model: 'qwen3-14b',
  seconds: 2.5,
  usd: 0.000078,
};

/** What leaves the computer for a question with that file in it: the smaller of the two boxes this site carries. */
export const BOX = QUESTION;

export type Eye = { key: 'you' | 'agent' | 'site' | 'node' | 'back'; tag: string };
/** Whose eyes the page is seen through at each stop. */
export const EYES: Eye[] = [
  { key: 'you', tag: 'as you see it' },
  { key: 'agent', tag: 'as your agent sees it' },
  { key: 'site', tag: 'as the site that pays sees it' },
  { key: 'node', tag: 'as the node sees it' },
  { key: 'back', tag: 'as your agent sees it, still' },
];

const SERVE = ['npx', '-y', 'orrery-node', 'mcp', '--paid-by', 'orrerynode.com', '--files'];
const line = (folder: string) => [...SERVE, folder].join(' ');
export const FOR_CLAUDE = `claude mcp add orrery -- ${line('~/Documents/contracts')}`;
export const FOR_CODEX = `codex mcp add orrery -- ${line('~/Documents/contracts')}`;
export const FOR_JSON = `{
  "mcpServers": {
    "orrery": {
      "command": "npx",
      "args": ["-y", "orrery-node", "mcp", "--paid-by", "orrerynode.com",
               "--files", "/path/to/contracts"]
    }
  }
}`;

export const SEES: { who: string; file: string; question: string; answer: string; asker: string }[] = [
  { who: 'Your agent, and the company behind it', file: 'A name and a size', question: 'Yes, it wrote it', answer: 'Yes', asker: 'You' },
  { who: 'orrerynode.com, which pays', file: 'No, a locked box', question: 'No, the same box', answer: 'No, it comes back locked', asker: 'Your internet address, like any site' },
  { who: 'The node that answers', file: 'Yes, to answer', question: 'Yes', answer: 'Yes, it wrote it', asker: 'No, only which site sent it' },
  { who: 'Solana, and anyone reading it', file: 'No', question: 'No', answer: 'No', asker: 'No, only which site paid' },
];
