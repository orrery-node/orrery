// Every release on npm, built again from the public commit that names it and compared with what npm serves, file by file.
// The numbers are from doing it, so they move only when a release has been through it and its commit has its tag.
export const REBUILT = { from: '0.1.20', last: '1.18.0', releases: 34, files: 3_062, differ: 0 } as const;

/** The same check for one release, for anyone: npm compares what was just built with what it serves, and prints nothing
 * when the two are the same. */
export const checkLines = (version: string): string[] => [
  'git clone https://github.com/orrery-node/orrery',
  `cd orrery/node && git checkout v${version}`,
  'npx -y pnpm@10 install --frozen-lockfile && npm run build',
  `npm diff --diff=orrery-node@${version}`,
];
