// /docs, the router's flags table: the switches that decide which enclaves a router seals to and how strictly it checks
// them. Each is one `orrery router` reads (node/src/cli.ts, router/registry.ts), with the environment variable it also
// takes; node/test/docs-enclave-flags.test.ts holds the rows to the code.

export type EnclaveFlag = { flag: string; def: string; does: string; env: string | null };

export const ENCLAVE_FLAGS: EnclaveFlag[] = [
  { flag: '--private-only', def: 'off', env: 'ORRERY_PRIVATE_ONLY=1', does: 'seal every request to an enclave your router verified, or refuse it; no model suffix or header turns it off, and /v1/models lists only the models such an enclave serves (?private_only=0 for all)' },
  { flag: '--full-check', def: 'off', env: 'ORRERY_FULL_CHECK=1', does: 'seal only to enclaves whose every check ran: one whose revocation or Intel patch level could not be checked, because the chip maker\u2019s list could not be read, is refused instead of passed and named' },
  { flag: '--allow-outdated', def: 'off', env: null, does: 'accept Intel enclaves that Intel lists as out of date; they are refused by default' },
  { flag: '--min-firmware', def: 'none', env: 'ORRERY_SNP_MIN_FIRMWARE', does: 'refuse AMD enclaves below this firmware level, four numbers for boot loader, trusted OS, SNP and microcode, e.g. 3.0.8.115' },
];
