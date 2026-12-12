import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rootQuoteLine } from '../src/router/policy.ts';

describe('a quote held to the very weight files', () => {
  it('says over the rows how many of the nodes serving the model state that files root', () => {
    assert.equal(rootQuoteLine('1db62946', 2, 2), ':root-1db62946: all 2 nodes serving it state a files root starting 1db62946');
    assert.equal(rootQuoteLine('1db62946', 1, 1), ':root-1db62946: all 1 node serving it states a files root starting 1db62946');
    assert.equal(rootQuoteLine('1db62946', 1, 2), ':root-1db62946: priced at the 1 of 2 nodes serving it that state a files root starting 1db62946');
  });

  it('reads :root-… off the model before :open and :original, prices only the nodes that state the root, and refuses in the words a request gets', () => {
    const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
    assert.match(server, /const rootQ = stripRoot\(url\.searchParams\.get\('model'\) \?\? ''\);\n\s*const weightsQ = stripWeights\(rootQ\.raw\);/);
    assert.match(server, /const statesQ = \(e: ProviderEntry\) => \(!weightsAskQ && !rootAskQ\) \|\| [^\n]*\(!rootAskQ \|\| rootFits\(m, rootAskQ\)\)\);/);
    assert.match(server, /const rootRefusedQ = !weightsRefusedQ && rootAskQ && builtQ\.length && !rootCount \? rootRefusal\(model, rootAskQ, builtQ\) : '';/);
    assert.match(server, /text: \(weightsRefusedQ \? weightsRefusedQ : rootRefusedQ \? rootRefusedQ : [^\n]*\(rootAskQ && builtQ\.length \? `\$\{rootQuoteLine\(rootAskQ, rootCount, builtQ\.length\)\}\\n` : ''\)/);
  });
});
