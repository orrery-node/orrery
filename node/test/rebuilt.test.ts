import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { RELEASES } from '../../web/src/data/changelog.ts';
import { checkLines, REBUILT } from '../../web/src/lib/rebuilt.ts';

const at = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('the package on npm is the source anyone can read', () => {
  it('counts every release from the first one checked to the last, and names one that is out', () => {
    const versions = RELEASES.map((r) => r.version), first = versions.indexOf(REBUILT.from), last = versions.indexOf(REBUILT.last);
    assert.ok(first >= 0 && last >= 0 && last <= first, 'both are releases');
    assert.equal(first - last + 1, REBUILT.releases);
    assert.equal(REBUILT.differ, 0);
  });

  it('gives the same four lines everywhere, for one version', () => {
    const lines = checkLines(REBUILT.last);
    assert.equal(lines.length, 4);
    assert.ok(lines[1].endsWith(`git checkout v${REBUILT.last}`) && lines[3].endsWith(`orrery-node@${REBUILT.last}`));
    for (const doc of ['../../README.md', '../README.md']) {
      const text = at(doc), from = text.indexOf(lines[0]);
      assert.ok(from >= 0, `${doc} has the lines`);
      // In the docs the version is whatever release is being read about: `<version>` stands for it.
      assert.deepEqual(text.slice(from).split('\n').slice(0, 4).map((l) => l.trim()), checkLines('<version>'));
    }
  });

  it('can be the same to the byte: one pinned compiler, one pinned bundler, nothing run before npm packs it', () => {
    const pkg = JSON.parse(at('../package.json')) as { scripts: Record<string, string>; devDependencies: Record<string, string> };
    for (const name of ['typescript', 'esbuild', '@solana/web3.js', 'bs58']) assert.match(pkg.devDependencies[name]!, /^\d+\.\d+\.\d+$/, `${name} is one exact version`);
    assert.match(pkg.scripts.build, /^rm -rf dist && tsc -p tsconfig\.build\.json && tsx devtools\/vendor\.ts dist && chmod \+x dist\/cli\.js$/);
    for (const s of ['preinstall', 'install', 'postinstall', 'prepack', 'prepare']) assert.equal(pkg.scripts[s], undefined, s);
    // The versions behind those are the ones in the lock file, so the lines that build it take that file as it is.
    assert.match(checkLines('<version>')[2]!, /pnpm@10 install --frozen-lockfile/);
  });
});
