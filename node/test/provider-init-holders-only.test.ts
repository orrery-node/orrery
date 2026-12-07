import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { draftConfig, holdersOnlyInitNote, holdersOnlyModels, type Found } from '../src/provider/init.ts';

const found: Found = { name: 'Ollama', baseUrl: 'http://127.0.0.1:11434/v1', models: ['llama3.1:8b', 'qwen2.5:7b', 'nomic-embed-text'] };

describe('orrery provider init --holders-only', () => {
  it('takes a model by the server\'s own name or its id on the network, once each', () => {
    assert.deepEqual(holdersOnlyModels('qwen2.5:7b', found, true), ['qwen2.5-7b']);
    assert.deepEqual(holdersOnlyModels('qwen2.5:7b, llama3.1-8b,QWEN2.5-7B', found, true), ['qwen2.5-7b', 'llama3.1-8b']);
  });

  it('refuses a model the server does not serve, naming what it does', () => {
    assert.throws(() => holdersOnlyModels('gemma-3-27b', found, true), { message: '--holders-only: gemma-3-27b is not a model Ollama serves here; it serves llama3.1-8b, qwen2.5-7b, nomic-embed-text' });
  });

  it('refuses no model at all, and holder prices left out', () => {
    assert.throws(() => holdersOnlyModels(undefined, found, true), /names the models to keep for \$OREY holders/);
    assert.throws(() => holdersOnlyModels(' , ', found, true), /names the models to keep for \$OREY holders/);
    assert.throws(() => holdersOnlyModels('qwen2.5:7b', found, false), { message: '--holders-only opens those models to wallets that get your holder price: leave out --no-holder-prices' });
  });

  it('writes holdersOnly on those models alone, with the holder prices that open them', () => {
    const cfg = draftConfig(found, { holdersOnly: ['qwen2.5-7b'] });
    assert.deepEqual(cfg.models.map((m) => [m.id, (m as { holdersOnly?: true }).holdersOnly ?? null]), [['llama3.1-8b', null], ['qwen2.5-7b', true], ['nomic-embed-text', null]]);
    assert.ok(cfg.holder?.tiers.length);
    assert.ok(draftConfig(found).models.every((m) => !('holdersOnly' in m)));
  });

  it('says what it kept', () => {
    assert.equal(holdersOnlyInitNote(['qwen2.5-7b'], 'provider.json'), 'holders only: qwen2.5-7b answers only wallets that get your $OREY holder price; anyone else is told so before anything is owed (drop "holdersOnly" from it in provider.json to open it to every wallet)');
    assert.equal(holdersOnlyInitNote(['qwen2.5-7b', 'llama3.1-8b', 'nomic-embed-text'], 'p.json'), 'holders only: qwen2.5-7b, llama3.1-8b and nomic-embed-text answer only wallets that get your $OREY holder price; anyone else is told so before anything is owed (drop "holdersOnly" from them in p.json to open them to every wallet)');
  });
});
