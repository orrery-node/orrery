import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rootFits, rootRefusal, stripRoot, stripWeights } from '../src/router/policy.ts';

const ROOT = '1db62946e6b45b09c6a42fc9bdea93b341f07f43ad90fb8eeb348b1e100c3262';
const OTHER = '9f3c00aa11bb22cc33dd44ee55ff66778899aabbccddeeff0011223344e1a2';
const at = (root?: string) => (root ? { weights: { source: 'huggingface.co/openai/gpt-oss-120b', root } } : {});

describe(':root-… holds a request to the very weight files', () => {
  it('takes the root off the model name, wherever it sits among the other suffixes', () => {
    assert.deepEqual(stripRoot('gpt-oss-120b:root-1db62946'), { raw: 'gpt-oss-120b', root: '1db62946' });
    assert.deepEqual(stripRoot('gpt-oss-120b:root-1DB62946:cheap'), { raw: 'gpt-oss-120b:cheap', root: '1db62946' });
    assert.deepEqual(stripRoot(`gpt-oss-120b:original:root-${ROOT}:holder`), { raw: 'gpt-oss-120b:original:holder', root: ROOT });
    assert.deepEqual(stripWeights(stripRoot('gpt-oss-120b:open:root-1db62946').raw), { raw: 'gpt-oss-120b', weights: 'open' });
    assert.deepEqual(stripRoot('qwen3:32b:root-1db62946:lan'), { raw: 'qwen3:32b:lan', root: '1db62946' });
  });

  it('leaves alone a name with too few or too many digits, digits that are not hex, or a part after it that is no suffix', () => {
    for (const raw of ['gpt-oss-120b:root-1db6294', `gpt-oss-120b:root-${ROOT}0`, 'gpt-oss-120b:root-1db6294g', 'gpt-oss-120b:root-1db62946:q4', 'root-1db62946', 'gpt-oss-120b']) assert.deepEqual(stripRoot(raw), { raw, root: null });
  });

  it('fits the nodes whose stated files root starts with the digits, and no node that states none', () => {
    assert.equal(rootFits(at(ROOT), '1db62946'), true);
    assert.equal(rootFits(at(ROOT), ROOT), true);
    assert.equal(rootFits(at(OTHER), '1db62946'), false);
    assert.equal(rootFits(at(), '1db62946'), false);
  });

  it('says which roots the nodes serving the model state when none is the one asked for, and that nothing was sent', () => {
    assert.equal(rootRefusal('gpt-oss-120b', 'deadbeef', [at(ROOT), at(ROOT)]),
      'none of the 2 nodes serving gpt-oss-120b states a files root starting deadbeef (they state 1db62946…3262 at 2 nodes), so :root-deadbeef has no node to ask; without it the request goes to any of them');
    assert.equal(rootRefusal('gpt-oss-120b', 'deadbeef', [at(ROOT), at(OTHER), at()]),
      'none of the 3 nodes serving gpt-oss-120b states a files root starting deadbeef (they state 1db62946…3262 at 1 node, 9f3c00aa…e1a2 at 1 node), so :root-deadbeef has no node to ask; without it the request goes to any of them');
    assert.equal(rootRefusal('gpt-oss-120b', '1db62946', [at(), at()]),
      'none of the 2 nodes serving gpt-oss-120b states a files root, so :root-1db62946 has no node to ask; without it the request goes to any of them');
    assert.equal(rootRefusal('qwen3-32b', '1db62946', [at()]), 'the one node serving qwen3-32b states no files root, so :root-1db62946 has no node to ask; without it the request goes to it');
    assert.equal(rootRefusal('qwen3-32b', '1db62946', [at(OTHER)]), 'the one node serving qwen3-32b states the files root 9f3c00aa…e1a2, not one starting 1db62946, so :root-1db62946 has no node to ask; without it the request goes to it');
  });

  it('is read off a request before the router picks a node, after :open and :original, and refuses with weights_not_stated', () => {
    const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
    assert.match(server, /const rootAsked = typeof body\.model === 'string' \? stripRoot\(body\.model\)[^\n]*\n\s*const weightsAsked = typeof rootAsked\.raw === 'string' \? stripWeights\(rootAsked\.raw\)/);
    assert.match(server, /offers = stating;\n\s*\}\n\s*\/\/ :root-[^\n]*\n\s*if \(rootAsked\.root\) \{[\s\S]{0,200}rootRefusal\(model, prefix, offers\.map\(\(o\) => o\.offer\)\), 404, 'weights_not_stated'\);\n\s*rootSplit = \{ enclaves: offers\.filter\(\(o\) => o\.entry\.tee\?\.verified && !rootFits\(o\.offer, prefix\)\), holding \};\n\s*offers = holding;/);
  });
});
