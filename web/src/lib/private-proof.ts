// /private: the proof a router keeps behind its sealed answers, and the commands that read it back. The folder is the
// router's own (node/src/router/server.ts keepSealedReport, router/reports.ts keepReport), and each command says what
// its help says (node/src/cli.ts). node/test/private-proof.test.ts holds them to it.

export const PROOF_DIR = '~/.orrery/router/reports';

export const PROOF_NOTE = `Your router keeps the hardware report behind every sealed answer, as the node served it, in ${PROOF_DIR}: one file per report, named by its sha-256, the hash the node put on chain. A report is kept the first time an answer is sealed under it and never written over.`;

export type ProofRow = { cmd: string; does: string };

export const PROOF: ProofRow[] = [
  { cmd: 'orrery sealed', does: 'every private answer your router paid for: the enclave it verified, the image, the verdict' },
  { cmd: 'orrery sealed --verify', does: 'every hardware report those answers were sealed under, checked again from the file your router kept, with the answers each covers. It exits 1 when one does not check out' },
  { cmd: 'orrery enclave verify --kept <file>', does: 'one kept report, checked with nothing but the file and the chip maker\u2019s roots and lists. No router, node or attestation service is asked' },
];
