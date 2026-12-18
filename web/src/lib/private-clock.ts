// /private: how recent every check behind a sealed prompt is, in one table. Each number is the code's own: the router's
// default --refresh (node/src/router/server.ts DEFAULT_REFRESH_SECS), how many reads a check may miss (stale-check.ts
// STALE_AFTER_READS), the range of x-orrery-max-check-age (check-age.ts) and when a node notices it is not being read
// (provider/reach.ts READS_QUIET_AFTER_MS). node/test/private-clock.test.ts holds them to it.

export type ClockRow = { what: string; when: string };

export const CLOCK: ClockRow[] = [
  { what: 'Your router reads the map and checks every enclave\u2019s hardware report again', when: 'every 60 s, at the default --refresh' },
  { what: 'A check too old to seal a prompt on', when: 'older than 5 reads of the map: 5 min at the default, when the map cannot be read' },
  { what: 'A claim on chain that runs out', when: 'from that second, not at the next read' },
  { what: 'A request that asks for a more recent check', when: 'x-orrery-max-check-age, from 1 s to 86,400 s' },
  { what: 'A node in an enclave that routers stop reading', when: 'its log says so after 5 min without a read, and again when reads come back' },
];
