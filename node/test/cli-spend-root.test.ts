import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { rootSpendHint } from '../src/mcp.ts';

const GPT = '1db62946e6b45b09c6a42fc9bdea93b341f07f43ad90fb8eeb348b1e100c3262';
const at = Date.now() - 60_000;
const trip = (model: string, filesRoot: string, cost: string) => JSON.stringify({ at, model, provider: 'Iron1111', providerName: 'Ironbridge Compute', inputTokens: 100, outputTokens: 50, cost, filesRoot });

function spend(home: string, ...args: string[]): string[] {
  const out = execFileSync(process.execPath, ['--import', 'tsx', fileURLToPath(new URL('../src/cli.ts', import.meta.url)), 'spend', '--since', '7d', ...args], { env: { ...process.env, ORRERY_HOME: home }, encoding: 'utf8' });
  return out.trim().split('\n');
}

describe('orrery spend --by root, at the command line', () => {
  const home = mkdtempSync(join(tmpdir(), 'orrery-cli-root-'));
  mkdirSync(join(home, 'router'), { recursive: true });
  writeFileSync(join(home, 'router', 'trips.jsonl'), [trip('gpt-oss-120b', GPT, '0.002'), trip('gpt-oss-120b', GPT, '0.003'), trip('llama-3.3-70b', 'none', '0.001')].join('\n') + '\n');

  it('ends by saying a row\u2019s name asks for the same weight files again', () => {
    const lines = spend(home, '--by', 'root');
    assert.equal(lines[0], 'last 7d, by root');
    assert.ok(lines.some((l) => l.startsWith('gpt-oss-120b:root-1db62946 ')));
    assert.equal(lines[lines.length - 1], rootSpendHint([{ key: 'gpt-oss-120b:root-1db62946' }]));
    assert.equal(lines[lines.length - 1], 'ask with a row\u2019s name to send to the same weight files again (gpt-oss-120b:root-1db62946): only nodes that state that files root answer');
  });

  it('says nothing of it by model, or where no answer came from a node that states a files root', () => {
    assert.ok(!spend(home, '--by', 'model').some((l) => l.startsWith('ask with a row')));
    const none = mkdtempSync(join(tmpdir(), 'orrery-cli-root-none-'));
    mkdirSync(join(none, 'router'), { recursive: true });
    writeFileSync(join(none, 'router', 'trips.jsonl'), trip('llama-3.3-70b', 'none', '0.001') + '\n');
    assert.ok(!spend(none, '--by', 'root').some((l) => l.startsWith('ask with a row')));
  });
});
