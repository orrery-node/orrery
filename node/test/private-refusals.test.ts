import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { MAX_CHECK_AGE_HEADER, tooOldLine } from '../src/router/check-age.ts';
import { ENCLAVE_IMAGE_HEADER, imagePinRefusedLine } from '../src/router/image-pin.ts';
import { ENCLAVE_KEY_HEADER, keyPinRefusedLine } from '../src/router/key-pin.ts';
import { privateRootRefusal } from '../src/router/policy.ts';
import { refusedForLine, refusedForListedLine } from '../src/router/secrets.ts';
import { ENCLAVE_KEY_REFUSAL } from '../src/provider/enclave-key.ts';
import { SEALED_ONLY_REFUSAL } from '../src/provider/sealed-only.ts';
import { REFUSALS, REFUSALS_NOTE } from '../../web/src/lib/private-refusals.ts';

// The private inference page lists what comes back when a request that has to go sealed cannot be. Each row is held
// to the router's and the node's own code: the status and code, the header that names the rule, and nothing sent.
describe('the private inference page on refusals', () => {
  const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
  const node = readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8');
  const row = (start: string) => {
    const r = REFUSALS.find((x) => x.when.startsWith(start));
    assert.ok(r, `no row for ${start}`);
    return r!;
  };

  it('every router refusal lists the models a private prompt can reach now', () => {
    assert.match(server, /private refusedPrivate\(model: string, e: Unserved\): Unserved \{/);
    assert.match(server, /'x-orrery-private-models': reach\.models\.join\(','\)/);
    assert.match(REFUSALS_NOTE, /x-orrery-private-models/);
    assert.match(REFUSALS_NOTE, /never sent in the clear instead/);
    assert.match(REFUSALS_NOTE, /nothing was sent, nothing is owed/);
  });

  it('names :private and why not', () => {
    assert.match(server, /if \(!ranked\.length && route === 'privacy'\) throw this\.refusedPrivate\(model, new Unserved\(`no provider with a verified enclave serves \$\{model\}\$\{whyNotPrivate\(offers\)\}`, 503, 'no_provider'\)\)/);
    assert.equal(row('the model is named with :private').back, '503 no_provider');
  });

  it('echoes the check age it was asked for', () => {
    assert.equal(MAX_CHECK_AGE_HEADER, 'x-orrery-max-check-age');
    assert.match(server, /throw this\.refusedPrivate\(model, new Unserved\(tooOldLine\([^)]*\), 503, 'no_provider', \{ \[MAX_CHECK_AGE_HEADER\]: String\(maxCheckAge\) \}\)\)/);
    assert.match(tooOldLine('qwen3-32b', 10, [], Date.now(), 60), /nothing was sent$/);
    const r = row('x-orrery-max-check-age');
    assert.equal(r.back, '503 no_provider');
    assert.match(r.says, /^x-orrery-max-check-age, echoed/);
  });

  it('echoes the enclave image it was held to', () => {
    assert.equal(ENCLAVE_IMAGE_HEADER, 'x-orrery-enclave-image');
    assert.match(server, /throw this\.refusedPrivate\(model, new Unserved\(imagePinRefusedLine\(model, imagePin\), 503, 'no_provider', \{ \[ENCLAVE_IMAGE_HEADER\]: imagePin\.join\(','\) \}\)\)/);
    assert.match(imagePinRefusedLine('qwen3-32b', ['ab'.repeat(16)]), /so nothing was sent$/);
    const r = row('x-orrery-enclave-image');
    assert.equal(r.back, '503 no_provider');
    assert.match(r.says, /^x-orrery-enclave-image, echoed: send back the one a sealed answer carried/);
    assert.ok(REFUSALS.indexOf(r) === REFUSALS.indexOf(row('x-orrery-max-check-age')) + 1);
  });

  it('echoes the enclave key it was held to', () => {
    assert.equal(ENCLAVE_KEY_HEADER, 'x-orrery-enclave-key');
    assert.match(server, /throw this\.refusedPrivate\(model, new Unserved\(keyPinRefusedLine\(model, keyPin\), 503, 'no_provider', \{ \[ENCLAVE_KEY_HEADER\]: keyPin\.join\(','\) \}\)\)/);
    assert.match(keyPinRefusedLine('qwen3-32b', ['ab'.repeat(32)]), /so nothing was sent$/);
    const r = row('x-orrery-enclave-key');
    assert.equal(r.back, '503 no_provider');
    assert.match(r.says, /^x-orrery-enclave-key, echoed: send back the one a sealed answer carried/);
    assert.ok(REFUSALS.indexOf(r) === REFUSALS.indexOf(row('x-orrery-enclave-image')) + 1);
  });

  it('names what each enclave states when a private prompt is held to weight files only nodes outside one state', () => {
    assert.match(server, /const filesRefused = new Unserved\(privateRootRefusal\(model, rootAsked\.root, [^\n]*\), 503, 'no_provider'\);\n\s*NOT_COUNTED\.add\(filesRefused\);\n\s*throw this\.refusedPrivate\(model, filesRefused\);/);
    const said = privateRootRefusal('gpt-oss-120b', 'cdc1090e', [{ name: 'Vault Nine', root: 'ab'.repeat(32) }], [{ name: 'Ironbridge Compute' }]);
    assert.match(said, /Vault Nine, states the files root abababab\u2026abab/);
    assert.match(said, /Ironbridge Compute, runs in no enclave this router verified, so nothing was sent/);
    assert.match(said, /Without :root-cdc1090e, :private goes sealed to Vault Nine$/);
    const r = row('the model is named with :private:root-');
    assert.equal(r.back, '503 no_provider');
    assert.match(r.says, /^the files root each enclave serving the model states, the nodes outside an enclave that state yours, and that without :root- the prompt goes sealed to those enclaves$/);
    assert.ok(REFUSALS.indexOf(r) === REFUSALS.indexOf(row('x-orrery-enclave-key')) + 1);
  });

  it('names the kind of secret and the line of the list, never the value or the term', () => {
    assert.match(server, /new Unserved\(refusedForLine\(credential, model\), 503, 'no_provider', \{ 'x-orrery-credential': credential\.id \}\)/);
    assert.match(server, /new Unserved\(refusedForListedLine\(listed, model\), 503, 'no_provider', \{ 'x-orrery-seal-words-line': String\(listed\) \}\)/);
    const secret = refusedForLine({ id: 'openai', name: 'an OpenAI API key' }, 'qwen3-32b');
    assert.match(secret, /so nothing was sent$/);
    assert.doesNotMatch(secret, /sk-/);
    assert.match(refusedForListedLine(4, 'qwen3-32b'), /the term on line 4 of your --seal-words list: .* so nothing was sent$/);
    assert.match(row('with --seal-secrets').says, /^x-orrery-credential: .* never the value$/);
    assert.match(row('with --seal-words').says, /^x-orrery-seal-words-line: .* never the term$/);
  });

  it('refuses a private task or agent the same way', () => {
    assert.match(server, /and task \$\{taskName\} is private: every answer of it goes sealed to an enclave this router verified or not at all, so nothing was sent`, 503, 'no_provider'/);
    assert.match(server, /goes sealed to an enclave this router verified or not at all \(--agent-route \$\{agentAsked\}=private\), so nothing was sent`/);
    assert.equal(row('a private task').back, '503 no_provider');
  });

  it('gives the two refusals of a node in an enclave and what the router does with the first', () => {
    assert.match(node, /return fail\(res, 403, 'sealed_only', SEALED_ONLY_REFUSAL\);/);
    assert.match(node, /return fail\(res, 409, 'enclave_key', ENCLAVE_KEY_REFUSAL\);/);
    assert.match(server, /if \(r\.status === 403 && code === 'sealed_only' && !cand\.sealed && !retried && cand\.entry\.tee\?\.verified\) \{/);
    assert.match(server, /return this\.forward\(\{ \.\.\.cand, sealed: true \}/);
    assert.match(SEALED_ONLY_REFUSAL, /^this node answers only requests sealed to the enclave key its hardware report names/);
    assert.match(ENCLAVE_KEY_REFUSAL, /read its hardware report again \(\/v1\/attestation\) and seal to the key it names$/);
    assert.equal(row('a node that answers sealed only').back, '403 sealed_only');
    assert.match(row('a node that answers sealed only').says, /sends it again, sealed to that enclave if it verified it, or asks another node$/);
    const key = row('a request reaches a node sealed to an enclave key');
    assert.equal(key.back, '409 enclave_key');
    assert.match(key.says, /^nothing to you: your router seals nothing more to that node until its next read of the map, and asks the next enclave it verified; nothing is owed$/);
    assert.match(server, /if \(code === 'enclave_key' && cand\.sealed\) \{/);
  });

  it('shows the note and the table on the page', () => {
    const page = readFileSync(new URL('../../web/src/app/private/page.tsx', import.meta.url), 'utf8');
    assert.match(page, /When nothing can be sealed/);
    assert.match(page, /\{REFUSALS_NOTE\}/);
    assert.match(page, /REFUSALS\.map/);
    assert.equal(REFUSALS.length, 10);
  });
});
