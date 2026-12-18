import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { readsBackNote, readsQuietNote } from '../src/provider/reach.ts';
import { NODE_BACK, NODE_QUIET } from '../../web/src/lib/private-receipt.ts';

// The private inference page quotes what a node in an enclave logs when routers stop reading its hardware report long
// enough to stop sealing there, and when they come back. Both lines are held here to the node's own words.
describe('the private inference page on a node noticing routers stop reading its report', () => {
  it('quotes the node log word for word', () => {
    assert.equal(NODE_QUIET, readsQuietNote(360_000));
    assert.equal(NODE_BACK, readsBackNote(420_000));
  });

  it('shows both under what a node in an enclave sees', () => {
    const page = readFileSync(new URL('../../web/src/app/private/page.tsx', import.meta.url), 'utf8');
    const said = page.indexOf('{NODE_SAYS}');
    const gap = page.indexOf('${NODE_QUIET}');
    assert.ok(said > 0 && gap > said && page.indexOf('${NODE_BACK}') > gap);
  });
});
