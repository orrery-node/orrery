// /private: what each release added to private inference, one line each, newest first. The versions and their dates
// come from the changelog (web/src/data/changelog.ts RELEASES), so the table cannot name a release that was not made
// or date it wrongly; node/test/private-releases.test.ts holds every line to its release's own notes.
import { RELEASES } from '../data/changelog';

export type PrivateStep = { version: string; added: string; mark: string };

export const PRIVATE_STEPS: PrivateStep[] = [
  { version: '1.24.0', added: 'an answer as a link that stands after the #, so the site it opens on never gets it, and answers of a key as a present that says nothing of who gave it', mark: '--link' },
  { version: '1.23.0', added: 'every answer signed by the computer that gave it, so whoever gets it from you can check that no word was changed, and web pages opened on the computer that asks, without telling the model which page it was', mark: 'orrery verify' },
  { version: '1.22.0', added: 'a whole folder searched on the computer that asks, with only the parts close to the question sent', mark: 'orrery ask --folder' },
  { version: '1.21.0', added: 'a bank statement, a blood test or a hospital bill is gone through on the computer that asks, and the node gets what was found in it instead of the pages, and two versions of a contract are compared there too', mark: 'statement.csv' },
  { version: '1.20.0', added: 'every request is sealed to two keys, one of them for ML-KEM-768, the names the computer that asks finds stay on it, in the terminal and in an agent\'s folder, and a router checks the kernel an Intel enclave booted', mark: 'ML-KEM-768' },
  { version: '1.19.0', added: 'a token\'s holders ask with a pass that does not say which holder it is, a guess at somebody else\'s prompt is answered no sooner for being right, Python agents seal every prompt, and a PDF or a Word file is read on the computer that asks', mark: 'AsyncOpenAI' },
  { version: '1.18.0', added: 'AI SDKs, Python programs, coding tools and agents seal each request on the computer that asks, with no wallet on it, and an agent asks about files it never sees', mark: 'sealedFetch' },
  { version: '1.13.0', added: 'which channel pays stays inside the seal at every end: for one request, a whole router, or a node that takes payment no other way', mark: 'x-orrery-payment: inside' },
  { version: '1.12.0', added: 'every sealed answer names the enclave key it was sealed to, and a prompt, an agent job or a set of weight files can be held to one enclave', mark: 'x-orrery-enclave-key' },
  { version: '1.11.0', added: 'every sealed answer says when its enclave was last checked, a request can ask for a more recent check, and the whole check runs on a computer with no network', mark: 'x-orrery-max-check-age' },
  { version: '1.10.0', added: 'stops sealing to an enclave the second its claim on chain ends, and names the models no verified enclave serves yet', mark: 'orrery enclaves' },
  { version: '1.9.0', added: ':private on any client, requests sealed by what they carry, and the signed hardware report kept behind every sealed answer', mark: '--private-models' },
  { version: '1.8.0', added: 'private jobs pinned to the enclave builds you trust, and a file of where every private answer ran', mark: 'x-orrery-task-images' },
  { version: '1.7.0', added: 'a job marked private once stays private for every later request', mark: 'x-orrery-task-private' },
  { version: '1.6.0', added: 'whole agent jobs kept on nodes in an enclave, the plan and every step', mark: '--private' },
  { version: '0.1.28', added: 'sealed answers come back on a fixed beat, so the connection does not spell out their tokens', mark: '100 ms' },
  { version: '0.1.27', added: 'a quote that prices :private, and a bill that shows the enclave part of each answer', mark: 'prices :private' },
  { version: '0.1.16', added: 'payment travels inside the seal, so a node\'s host no longer sees which channel pays', mark: 'inside the seal' },
  { version: '0.1.11', added: 'every request encrypted to the node itself, and the chip makers\' revocation lists read', mark: 'revocation lists' },
  { version: '0.1.10', added: 'a receipt on every private answer, and a router locked to private only', mark: 'private only' },
  { version: '0.1.9', added: 'Intel TDX joins AMD SEV-SNP in the built-in verifier', mark: 'Intel TDX' },
  { version: '0.1.8', added: 'your computer checks the chip: the built-in enclave verifier', mark: 'enclave verifier' },
];

export const STEPS_NOTE = 'What each release of orrery-node added to private inference, newest first, as its notes in the changelog say.';

export function privateSteps(): { version: string; day: string; added: string }[] {
  const at = new Map(RELEASES.map((r) => [r.version, r.at]));
  return PRIVATE_STEPS.map(({ version, added }) => ({ version, day: (at.get(version) ?? '').slice(0, 10), added }));
}
