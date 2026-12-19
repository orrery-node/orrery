import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { ENCLAVE_KEY_MOVED, keyMovedAgainLine, keyMovedStillLine } from '../src/router/enclave-moved.ts';
import { privateChangeLines, settledKeyMoves, type EnclaveAtStart } from '../src/router/private-start.ts';

// A node that answers 409 enclave_key is said at once, and gets nothing more sealed until the next read of the map
// checks it again. That read says how it came out: passing again, or still not and why. Until then nothing more is said.
const vault: EnclaveAtStart = { address: 'Vault111', name: 'Vault Nine', models: ['llama-3.3-70b', 'qwen3-32b'], tee: { verified: true } };
const lark: EnclaveAtStart = { address: 'Lark111', name: 'Larkspur', models: ['gpt-oss-120b'], tee: { verified: true } };
const as = (e: EnclaveAtStart, reason: string): EnclaveAtStart => ({ ...e, tee: { verified: false, reason } });
const moved = new Set(['Vault111']);

describe('what the next read of the map says about a node that answered 409 enclave_key', () => {
  it('says it passes again when its claim names the key its report shows, where it used to say nothing', () => {
    assert.deepEqual(privateChangeLines([vault, lark], [vault, lark]), []);
    assert.deepEqual(privateChangeLines([vault, lark], [vault, lark], moved), [
      "private inference: Vault Nine passes this router's checks again since its 409 enclave_key: its claim on chain names the key its report shows, so :private requests for its 2 models can be sealed to it again",
      'private inference: now 2 enclave nodes verified (Larkspur, Vault Nine), sealing 3 models: gpt-oss-120b, llama-3.3-70b, qwen3-32b',
    ]);
    assert.deepEqual(settledKeyMoves(moved, [vault, lark]), ['Vault111']);
  });

  it('says it still does not pass, and what clears a report that names another key, not as a new failure', () => {
    const lines = privateChangeLines([vault, lark], [as(vault, 'report names another key'), lark], moved);
    assert.deepEqual(lines, [
      "private inference: Vault Nine still does not pass this router's checks since its 409 enclave_key (report names another key), so nothing is sealed to it; that clears once it posts a claim for the key it runs with",
      'private inference: now 1 enclave node verified (Larkspur), sealing 1 model: gpt-oss-120b',
    ]);
    assert.ok(!lines.some((l) => l.includes('no longer passes')));
    assert.equal(keyMovedStillLine('Vault Nine', 'it is no longer listed on chain'), "private inference: Vault Nine still does not pass this router's checks since its 409 enclave_key (it is no longer listed on chain), so nothing is sealed to it");
    assert.deepEqual(privateChangeLines([vault, lark], [lark], moved)[0], keyMovedStillLine('Vault Nine', 'it is no longer listed on chain'));
  });

  it('says nothing more about it until a read checks it again', () => {
    const pending = [as(vault, ENCLAVE_KEY_MOVED), lark];
    assert.deepEqual(privateChangeLines([vault, lark], pending, moved), []);
    assert.deepEqual(settledKeyMoves(moved, pending), []);
    assert.deepEqual(privateChangeLines(pending, [vault, lark], moved), [keyMovedAgainLine('Vault Nine', 2), 'private inference: now 2 enclave nodes verified (Larkspur, Vault Nine), sealing 3 models: gpt-oss-120b, llama-3.3-70b, qwen3-32b']);
    assert.deepEqual(privateChangeLines(pending, [as(vault, 'report names another key'), lark], moved).slice(0, 1), [keyMovedStillLine('Vault Nine', 'report names another key')]);
  });

  it('is wired: the registry keeps the node until a read says it, without reading the chain for it', () => {
    const registry = readFileSync(new URL('../src/router/registry.ts', import.meta.url), 'utf8');
    const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
    const method = registry.slice(registry.indexOf('  enclaveKeyMoved(address: string): boolean {'));
    const body = method.slice(0, method.indexOf('\n  }\n'));
    assert.match(body, /reason: ENCLAVE_KEY_MOVED, enclaveKey: e\.tee\.enclaveKey \};\n\s+this\.keyMoved\.add\(address\);\n\s+return true;/);
    assert.doesNotMatch(body, /getAccountInfo|connection|fetch/);
    assert.match(registry, /keyMoved = new Set<string>\(\);/);
    assert.match(server, /privateChangeLines\(this\.privSeen, now, this\.o\.registry\.keyMoved\)/);
    assert.match(server, /for \(const k of settledKeyMoves\(this\.o\.registry\.keyMoved, now\)\) this\.o\.registry\.keyMoved\.delete\(k\);\n\s+this\.privSeen = now;/);
  });
});
