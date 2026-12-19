import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { RELEASES } from '../../web/src/data/changelog.ts';
import { PRIVATE_STEPS, STEPS_NOTE, privateSteps } from '../../web/src/lib/private-releases.ts';

// The private inference page lists what each release added to private inference. Every line is held here to its
// release's own notes in the changelog, the order to the changelog's, and the list to every release whose headline is
// about enclaves or :private, so a release cannot be left off it.
const notes = (v: string) => {
  const r = RELEASES.find((x) => x.version === v);
  return r ? [r.headline, ...r.changes.map((c) => c.text)].join('\n') : '';
};

describe('the private inference page on what each release added', () => {
  it('names only releases that were made, each by something its own notes say', () => {
    for (const { version, mark } of PRIVATE_STEPS) {
      assert.ok(RELEASES.some((r) => r.version === version), version);
      assert.ok(notes(version).includes(mark), `${version} notes do not say ${mark}`);
    }
  });

  it('keeps the changelog\'s order, newest first, and its dates', () => {
    const order = RELEASES.map((r) => r.version);
    const at = PRIVATE_STEPS.map((s) => order.indexOf(s.version));
    assert.deepEqual(at, [...at].sort((a, b) => a - b));
    for (const s of privateSteps()) assert.equal(s.day, RELEASES.find((r) => r.version === s.version)!.at.slice(0, 10));
    assert.equal(privateSteps()[0].version, PRIVATE_STEPS[0].version);
  });

  it('leaves off no release whose headline is about enclaves or :private', () => {
    const listed = new Set(PRIVATE_STEPS.map((s) => s.version));
    const about = RELEASES.filter((r) => /enclave|:private|private inference/i.test(r.headline)).map((r) => r.version);
    assert.ok(about.length >= 5);
    assert.deepEqual(about.filter((v) => !listed.has(v)), []);
  });

  it('shows it on the page', () => {
    const page = readFileSync(new URL('../../web/src/app/private/page.tsx', import.meta.url), 'utf8');
    assert.match(page, /Release by release/);
    assert.match(page, /\{STEPS_NOTE\}/);
    assert.match(page, /privateSteps\(\)\.map/);
    assert.match(STEPS_NOTE, /as its notes in the changelog say/);
  });
});
