import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { enclavesReport, endingModels } from '../src/router/enclaves.ts';
import { enclavesHtml } from '../src/router/console.ts';
import { enclavesStatusText } from '../src/mcp.ts';

const NOW = Date.parse('2026-12-17T07:00:00Z');
const H = 3_600_000;
const node = (name: string, models: string[], end: number | null, verified = true) => ({
  tee: { verified },
  account: end === null ? {} : { teeExpiresAt: BigInt(Math.floor(end / 1000)) },
  manifest: { name, models: models.map((id) => ({ id })) },
});

describe('the router says a day ahead when a model is about to lose its last verified enclave', () => {
  it('names a model whose every verified enclave has a claim running out within a day, with when the last one does', () => {
    const r = endingModels([node('Vault Nine', ['qwen3-32b', 'gpt-oss-120b'], NOW + 5 * H), node('Edge Vault', ['gpt-oss-120b'], NOW + 3 * 24 * H)], NOW);
    assert.deepEqual(r.models, [{ model: 'qwen3-32b', at: '2026-12-17T12:00:00.000Z' }]);
    assert.equal(r.line, 'qwen3-32b loses its last verified enclave at 17 Dec 12:00 UTC, when every claim on chain behind it runs out. From then a :private request for it is refused until a node in an enclave posts a new claim.');
  });

  it('takes the latest end among a model\'s enclaves, lists several soonest first, and leaves out refused nodes and claims with no end', () => {
    const r = endingModels([
      node('Vault Nine', ['qwen3-32b', 'bge-m3'], NOW + 5 * H),
      node('Night Vault', ['qwen3-32b'], NOW + 9 * H),
      node('Edge Vault', ['bge-m3'], NOW + 2 * H),
      node('Quiet Vault', ['llama-3.3-70b'], null),
      node('Refused Vault', ['llama-3.3-70b', 'flux-schnell'], NOW + H, false),
    ], NOW);
    assert.deepEqual(r.models.map((m) => [m.model, m.at]), [['bge-m3', '2026-12-17T12:00:00.000Z'], ['qwen3-32b', '2026-12-17T16:00:00.000Z']]);
    assert.equal(r.line, 'Within a day 2 models lose their last verified enclave, as every claim on chain behind them runs out: bge-m3 at 17 Dec 12:00 UTC and qwen3-32b at 17 Dec 16:00 UTC. From then a :private request for one is refused until a node in an enclave posts a new claim.');
  });

  it('says nothing when every model has a verified enclave holding its claim past the next day', () => {
    const r = endingModels([node('Vault Nine', ['qwen3-32b'], NOW + 24 * H + 60_000)], NOW);
    assert.deepEqual(r, { models: [], line: null });
    assert.equal(endingModels([node('Vault Nine', ['qwen3-32b'], NOW + 24 * H)], NOW).models.length, 1, 'a claim that runs out at exactly a day counts');
  });

  it('puts the line under the table in orrery enclaves, the console and the status tool of orrery mcp', () => {
    const line = 'qwen3-32b loses its last verified enclave at 17 Dec 12:00 UTC, when every claim on chain behind it runs out. From then a :private request for it is refused until a node in an enclave posts a new claim.';
    const served = { line: 'The one enclave on this router\'s map passed its own check: Vault Nine.', rows: [], noEnclave: { line: 'No enclave this router verified serves deepseek-v3, so a :private request for it is refused until one does.' }, ending: { models: [], line }, refused: { line: '' } };
    assert.deepEqual(enclavesReport(served).slice(1), [served.noEnclave.line, line]);
    assert.ok(enclavesHtml(served).includes(`<p class="lede">${line}</p>`));
    assert.ok(enclavesStatusText(served).endsWith(`\nrunning out: ${line}`));
    assert.deepEqual(enclavesReport({ ...served, ending: { models: [], line: null } }).slice(1), [served.noEnclave.line]);
  });
});
