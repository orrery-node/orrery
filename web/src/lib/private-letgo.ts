// /private: how fast a running router stops sealing prompts to a node that no longer passes its checks, and what it
// says when it does. The numbers are the router's defaults (node/src/router/server.ts DEFAULT_REFRESH_SECS,
// node/src/router/stale-check.ts, node/src/tee/crl.ts and tcb.ts), the two that come between reads of the map are
// registry.ts lapseClaims and enclaveKeyMoved, and the lines are what it logs; node/test/private-letgo.test.ts and
// private-letgo-stale.test.ts hold both to them.

export const REFRESH_SECS = 60;
export const LIST_HOURS = 12;
export const STALE_READS = 5;

export type LetGo = { when: string; stops: string; says: string };

const atRefresh = `at its next read of the map: every ${REFRESH_SECS} seconds unless you set --refresh`;

export const LET_GO: LetGo[] = [
  {
    when: 'The node\u2019s claim on Solana runs out',
    stops: 'the second it ends: the end is in the claim your router already read, so nothing is read for it',
    says: "Vault Nine's enclave claim on chain ran out at 18 Dec 09:00 UTC: nothing more is sealed to it until it posts a new one",
  },
  {
    when: 'The node leaves the chain',
    stops: atRefresh,
    says: "private inference: Vault Nine no longer passes this router's checks (it is no longer listed on chain), so nothing more is sealed to it",
  },
  {
    when: 'Its report stops matching its claim, as after a restart with a new key',
    stops: atRefresh,
    says: "private inference: Vault Nine no longer passes this router's checks (report names another key), so nothing more is sealed to it",
  },
  {
    when: 'It answers a prompt sealed to it with 409 enclave_key, as right after its enclave starts again with a new key',
    stops: 'at once, and that prompt goes on to the next enclave your router verified. Its next read of the map checks the node again',
    says: 'Vault Nine holds another enclave key than the claim this router read (409 enclave_key): nothing more is sealed to it until the next read of the map checks its claim and report again, and the request goes to the next enclave this router verified; nothing is counted against the node',
  },
  {
    when: 'AMD or Intel revokes the chip',
    stops: `once your router\u2019s copy of the chip maker\u2019s list names it: it fetches the list again at most every ${LIST_HOURS} hours and keeps it in ~/.orrery/crl`,
    says: "private inference: Vault Nine no longer passes this router's checks (AMD has revoked a certificate in this chip's chain), so nothing more is sealed to it",
  },
  {
    when: 'Your router cannot read the map, so its last check of the node grows old',
    stops: `once that check is older than ${STALE_READS} reads of the map: ${(STALE_READS * REFRESH_SECS) / 60} minutes at the default --refresh. The next read that works checks the node again`,
    says: "private inference: Vault Nine no longer passes this router's checks (its last check was 6 min ago and the map could not be read since), so nothing more is sealed to it",
  },
];

export const LAST_ONE = "private inference: no enclave passes this router's checks now, so :private requests are refused until one does";

export const BETWEEN_READS = 'Only two of these come between reads of the map: a claim that runs out, which your router sees in the claim it already holds, and a 409 enclave_key from the node itself. Neither reads the chain. Between reads, nothing else is logged.';
