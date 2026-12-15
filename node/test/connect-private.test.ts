import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { instructions, privateLine, privateModel, routerNote } from '../src/connect.ts';

describe('orrery connect --private', () => {
  it('names the model with :private once', () => {
    assert.equal(privateModel('gpt-oss-120b'), 'gpt-oss-120b:private');
    assert.equal(privateModel('gpt-oss-120b:private'), 'gpt-oss-120b:private');
    assert.equal(privateModel('llama-3.3-70b:cheap'), 'llama-3.3-70b:cheap:private');
  });

  it('puts the :private model in every client’s settings and says what it does under them', () => {
    const r = 'http://127.0.0.1:7171';
    const m = 'gpt-oss-120b:private';
    const line = privateLine(m);
    assert.equal(line, 'private: every request for gpt-oss-120b:private goes sealed to an enclave your router verified, or is refused; nothing goes in the clear');
    const openai = instructions('openai', r, m, '');
    assert.ok(openai.includes('\nmodel: gpt-oss-120b:private   (Chat Completions and Responses both work)\n'));
    assert.ok(openai.endsWith(`\n${line}`));
    assert.ok(instructions('codex', r, m, '/home/me/.codex/orrery.config.toml').includes('model = "gpt-oss-120b:private"'));
    assert.ok(instructions('aider', r, m, '').startsWith('OPENAI_API_BASE=http://127.0.0.1:7171/v1 OPENAI_API_KEY=orrery aider --model openai/gpt-oss-120b:private\n'));
    assert.ok(instructions('opencode', r, m, '').includes('"model": "orrery/gpt-oss-120b:private"'));
    const claude = instructions('claude', r, m, '');
    assert.ok(claude.includes("--alias 'claude-*=gpt-oss-120b:private'"));
    assert.ok(claude.includes('run claude --private --budget 0.25'));
    assert.ok(claude.endsWith(`\n${line}`));
    assert.ok(instructions('anthropic', r, m, '').endsWith(`\n${line}`));
  });

  it('leaves the settings of a model without :private as they were', () => {
    const r = 'http://127.0.0.1:7171';
    for (const c of ['openai', 'anthropic', 'aider', 'claude', 'codex', 'opencode', 'mcp'] as const) assert.ok(!instructions(c, r, 'gpt-oss-120b', '').includes('private'));
  });

  it('says before anything is sent when no verified enclave serves the model, and which models have one', () => {
    const models = [{ id: 'gpt-oss-120b', private_providers: 1 }, { id: 'qwen3-32b', private_providers: 2 }, { id: 'deepseek-v3', private_providers: 0 }];
    const base = { client: 'openai' as const, router: 'http://127.0.0.1:7171', models, asked: true, hasWallet: true };
    assert.equal(routerNote({ ...base, model: 'gpt-oss-120b:private' }), null);
    assert.equal(routerNote({ ...base, model: 'deepseek-v3:private' }), 'note: no node serving deepseek-v3 runs in an enclave your router verified yet, so a request with these settings would be refused and nothing sent. Private nodes serve gpt-oss-120b (1), qwen3-32b (2)');
    assert.equal(routerNote({ ...base, models: [{ id: 'deepseek-v3' }], model: 'deepseek-v3:private' }), 'note: no node on your router runs in an enclave it verified yet, so a request with these settings would be refused and nothing sent');
    assert.match(routerNote({ ...base, model: 'nope-1:private' }) ?? '', /^note: your router does not list nope-1 right now/);
    assert.equal(routerNote({ ...base, asked: false, models: [{ id: 'gpt-oss-120b' }, { id: 'qwen3-32b', private_providers: 2 }], model: 'qwen3-32b:private' }), 'note: no node serving gpt-oss-120b runs in an enclave your router verified yet, so these settings name qwen3-32b, which one serves.');
    assert.equal(routerNote({ ...base, asked: false, models: [{ id: 'qwen3-32b', private_providers: 2 }], model: 'qwen3-32b:private' }), 'note: gpt-oss-120b is not on the network right now, so these settings name qwen3-32b, which your router lists.');
  });
});
