import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ACTION_HEADERS, ACTIONS_RULES, askCard, askModels, graceWords, SOLANA_MAINNET } from '../../web/src/lib/actions.ts';

const entry = (address: string, models: { id: string; kind?: string; holdersOnly?: true; holdersFirstUntil?: string }[]) =>
  ({ address, account: { endpoint: `http://${address}` }, manifest: { name: address, models: models.map((m) => ({ ...m, price: { input: 100_000, output: 400_000 } })) } });

describe('the ask card a blink unfurls from a link to the try page', () => {
  it('lists chat models by how many nodes serve them, leaving out what a node keeps for $OREY holders and what is not chat', () => {
    const now = Date.parse('2026-12-11T12:00:00Z');
    const models = askModels([
      entry('A', [{ id: 'qwen3-32b' }, { id: 'llama-3.3-70b' }, { id: 'whisper-large-v3', kind: 'transcription' }]),
      entry('B', [{ id: 'qwen3-32b' }, { id: 'gemma-3-27b-early', holdersOnly: true }]),
      entry('C', [{ id: 'qwen3-32b', holdersFirstUntil: '2026-12-12T00:00:00Z' }, { id: 'deepseek-v3', holdersFirstUntil: '2026-12-10T00:00:00Z' }, { id: 'deepseek-v3', kind: 'chat' }]),
    ], now);
    assert.deepEqual(models, [{ id: 'qwen3-32b', nodes: 2 }, { id: 'deepseek-v3', nodes: 1 }, { id: 'llama-3.3-70b', nodes: 1 }]);
    assert.equal(askModels([entry('A', Array.from({ length: 12 }, (_, i) => ({ id: `m${String(i).padStart(2, '0')}` })))], now).length, 8);
  });

  it('is one model picker, one question and one button, with the grace the program sets in words', () => {
    const card = askCard({ site: 'https://orrerynode.com', models: [{ id: 'qwen3-32b', nodes: 2 }, { id: 'deepseek-v3', nodes: 1 }], graceSecs: 3_600 });
    assert.equal(card.icon, 'https://orrerynode.com/og.jpg');
    assert.equal(card.title, 'Ask an open model, paid per answer');
    assert.equal(card.description, 'Pick a model and ask. One signature opens a payment channel to a node that serves it, with a small deposit. The node is paid only what it bills, and the rest goes back to your wallet on its own about an hour later.');
    assert.equal(card.disabled, undefined);
    const action = card.links!.actions[0];
    assert.equal(action.type, 'transaction');
    assert.equal(action.href, '/api/actions/ask?model={model}&question={question}');
    assert.deepEqual(action.parameters[0].options, [{ label: 'qwen3-32b (2 nodes)', value: 'qwen3-32b', selected: true }, { label: 'deepseek-v3 (1 node)', value: 'deepseek-v3' }]);
    assert.equal(action.parameters[1].name, 'question');
    assert.ok(new RegExp(action.parameters[1].pattern!).test('What is 2+2?\nShow your work.'));
    assert.ok(!new RegExp(action.parameters[1].pattern!).test('x'.repeat(2_001)));
  });

  it('says nothing about a grace it could not read, and turns the button off when no node serves a chat model', () => {
    assert.match(askCard({ site: 'https://orrerynode.com', models: [{ id: 'qwen3-32b', nodes: 1 }], graceSecs: null }).description, /on its own after the channel closes\.$/);
    const none = askCard({ site: 'https://orrerynode.com', models: [], graceSecs: 3_600 });
    assert.equal(none.disabled, true);
    assert.deepEqual(none.error, { message: 'No node serves a chat model right now.' });
    assert.equal(none.links, undefined);
    assert.equal(graceWords(1_800), 'about 30 minutes');
    assert.equal(graceWords(7_200), 'about 2 hours');
  });

  it('carries the Actions headers and maps the try page to the card', () => {
    assert.equal(ACTION_HEADERS['access-control-allow-origin'], '*');
    assert.equal(ACTION_HEADERS['x-action-version'], '2.4');
    assert.equal(ACTION_HEADERS['x-blockchain-ids'], SOLANA_MAINNET);
    assert.match(ACTION_HEADERS['access-control-expose-headers'], /X-Action-Version, X-Blockchain-Ids/);
    assert.deepEqual(ACTIONS_RULES.rules[0], { pathPattern: '/try', apiPath: '/api/actions/ask' });
  });
});
