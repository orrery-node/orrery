import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ENCLAVE_KEY_LOG, ENCLAVE_KEY_REFUSAL, enclaveKeySentence } from '../src/provider/enclave-key.ts';
import { newEnclaveKey, openRequest, sealRequest } from '../src/seal.ts';

const node = readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8');
const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');

test('a request sealed to another enclave key cannot be opened with the key the node holds', () => {
  const held = newEnclaveKey(), other = newEnclaveKey();
  const sealed = JSON.parse(sealRequest(other.publicKey, Buffer.from('{"model":"qwen3-32b"}')).body) as { epk: string; box: string };
  assert.throws(() => openRequest(held, sealed));
  assert.equal(openRequest(other, sealed).plaintext.toString('utf8'), '{"model":"qwen3-32b"}');
});

test('the node refuses it with 409 enclave_key, logs it and counts it, instead of failing on the decryption error', () => {
  const at = node.indexOf('opened = openRequest(this.enclave,');
  assert.ok(at > 0);
  const near = node.slice(at - 200, at + 600);
  assert.match(near, /try \{\s*opened = openRequest\(this\.enclave/);
  assert.match(near, /this\.enclaveKeyMisses = \{ count: this\.enclaveKeyMisses\.count \+ 1, last: new Date\(\)\.toISOString\(\) \}/);
  assert.match(near, /this\.log\(enclaveKeyLog\(this\.claimState\)\)/);
  assert.match(near, /return fail\(res, 409, 'enclave_key', ENCLAVE_KEY_REFUSAL\)/);
  assert.ok(node.indexOf("'enclave_key'") < node.indexOf("if (!address) return fail(res, 402, 'channel_required'"), 'refused before anything is owed');
  assert.match(node, /\.\.\.\(this\.enclave \? \{ enclaveKeyMisses: \{ \.\.\.this\.enclaveKeyMisses \} \} : \{\}\)/);
});

test('what the refusal and the log say', () => {
  assert.equal(ENCLAVE_KEY_REFUSAL, 'this request was sealed to an enclave key this node does not hold; read its hardware report again (/v1/attestation) and seal to the key it names');
  assert.match(node, /url\.pathname === '\/v1\/attestation'/);
  assert.equal(ENCLAVE_KEY_LOG, 'refused a request sealed to an enclave key this node does not hold: the router that sent it read an older hardware report, and reads it again with its map');
});

test('orrery provider status says how many came and when the last one did; nothing until one came', () => {
  const now = Date.parse('2026-12-19T07:00:00Z');
  assert.equal(enclaveKeySentence(null, now), null);
  assert.equal(enclaveKeySentence({ count: 0, last: null }, now), null);
  assert.equal(enclaveKeySentence({ count: 1, last: '2026-12-19T06:59:56Z' }, now),
    '1 request since start came sealed to an enclave key this node does not hold, the last 4 s ago: refused before anything was owed; the routers that sent them seal to the key in this node\'s hardware report once they read it again');
  assert.match(enclaveKeySentence({ count: 1203, last: '2026-12-19T06:48:00Z' }, now)!, /^1,203 requests since start .*, the last 12 min ago:/);
  assert.match(enclaveKeySentence({ count: 2, last: '2026-12-19T04:00:00Z' }, now)!, /, the last 3 h ago:/);
  assert.match(cli, /\[`  enclave key           \$\{enclaveKeySentence\(s\.enclaveKeyMisses, Date\.now\(\), s\.claim\)\}`\]/);
});
