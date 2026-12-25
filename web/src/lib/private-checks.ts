// The checks a router runs on a node's enclave before it seals a :private prompt to it, as the private inference page
// lists them. Each entry names the checks of the hardware verifiers (node/src/tee/snp.ts and tdx.ts) it explains, so a
// test holds the page to the code: every check a verifier runs is on the page, and the page names none that no
// verifier runs. The last entry is what the router checks against the claim on Solana, around the verifiers.

export type PrivateCheck = { title: string; text: string; names: string[] };

export const PRIVATE_CHECKS: PrivateCheck[] = [
  {
    title: 'The chip is AMD\u2019s or Intel\u2019s',
    text: 'An AMD chip\u2019s certificate chains to AMD\u2019s root for its processor family, an Intel platform\u2019s to Intel\u2019s root. Both roots are pinned in the code by fingerprint.',
    names: ['chip certificate', 'platform certificate'],
  },
  {
    title: 'Its maker has not revoked it',
    text: 'AMD and Intel publish signed lists of the certificates they have withdrawn. The router reads them from the chip maker, checks them against the same pinned roots, and refuses hardware on them.',
    names: ['revocation'],
  },
  {
    title: 'The chip signed this report',
    text: 'A signature over the whole report, checked with the chip\u2019s key. On Intel, Intel\u2019s quoting enclave vouches for that key first. One changed bit and it fails.',
    names: ['signature', 'quoting enclave'],
  },
  {
    title: 'The chip is patched',
    text: 'On Intel, the microcode and TDX module are looked up in Intel\u2019s signed list of patch levels, and a platform missing published fixes is refused. On AMD, the firmware in the report must be the level the chip key was issued for, and at least any minimum you set.',
    names: ['patch level', 'firmware'],
  },
  {
    title: 'The host is locked out',
    text: 'Debugging is off in the VM\u2019s launch policy. With it on, the host could read the VM\u2019s memory, so the router refuses.',
    names: ['debugging'],
  },
  {
    title: 'It runs the image it claims',
    text: 'The measurement in the report equals the image hash the node posted on Solana, and with --enclave-images, one on your own list. On Intel that is the firmware and everything the VM measured as it started, its kernel included. The report cannot say what the image does, so the node passes on GitHub\u2019s record of the build: which public repository, at which release.',
    names: ['image'],
  },
  {
    title: 'The key is the enclave\u2019s',
    text: 'The report names the exact key your prompt is about to be encrypted to.',
    names: ['encryption key'],
  },
  {
    title: 'The claim on Solana still holds',
    text: 'The report hashes to the one the node posted on chain and names the key posted with it, and the claim has not run out. The second it ends, nothing more is sealed to that node.',
    names: [],
  },
];

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];

/** The page's heading over the list: the number of checks in words. */
export const checksHeading = (n = PRIVATE_CHECKS.length) => `${WORDS[n] ?? String(n)} checks, on your machine`;

/** The verifier check names an entry on the page does not explain, and the names on the page no verifier runs. */
export function checksGap(verifierNames: string[], checks: PrivateCheck[] = PRIVATE_CHECKS): { unlisted: string[]; unrun: string[] } {
  const listed = new Set(checks.flatMap((c) => c.names));
  const run = new Set(verifierNames);
  return { unlisted: [...run].filter((n) => !listed.has(n)).sort(), unrun: [...listed].filter((n) => !run.has(n)).sort() };
}
