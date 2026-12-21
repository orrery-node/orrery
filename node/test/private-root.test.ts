import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { privateRootRefusal } from '../src/router/policy.ts';

const INSIDE = '6f1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d69d0e';
const OTHER = '9f3c00aa11bb22cc33dd44ee55ff66778899aabbccddeeff0011223344e1a2';

describe(':private with :root-… when no verified enclave states those weight files', () => {
  it('names what the enclave serving the model states and the node outside one that states the files asked for', () => {
    assert.equal(privateRootRefusal('gpt-oss-120b', '3f2a1b4c', [{ name: 'Vault Nine', root: INSIDE }], [{ name: 'Ironbridge Compute' }]),
      'no enclave this router verified serves gpt-oss-120b with a files root starting 3f2a1b4c: the one enclave serving it, Vault Nine, states the files root 6f1a2b3c\u20269d0e, and the one node that states 3f2a1b4c\u2026, Ironbridge Compute, runs in no enclave this router verified, so nothing was sent. Without :root-3f2a1b4c, :private goes sealed to Vault Nine');
  });

  it('lists every enclave and every node outside one, an enclave that states no files root included', () => {
    assert.equal(privateRootRefusal('gpt-oss-120b', '3f2a1b4c', [{ name: 'Vault Nine', root: INSIDE }, { name: 'Aurora' }, { name: 'Quartz', root: OTHER }], [{ name: 'Ironbridge Compute' }, { name: 'Halden' }]),
      'no enclave this router verified serves gpt-oss-120b with a files root starting 3f2a1b4c: the 3 enclaves serving it state other files: Vault Nine states the files root 6f1a2b3c\u20269d0e, Aurora states no files root and Quartz states the files root 9f3c00aa\u2026e1a2, and the 2 nodes that state 3f2a1b4c\u2026, Ironbridge Compute and Halden, run in no enclave this router verified, so nothing was sent. Without :root-3f2a1b4c, :private goes sealed to Vault Nine, Aurora and Quartz');
  });

  it('is used by the router only for a :private request whose files root no verified enclave states, ahead of the line that no enclave serves the model, and is not counted as one', () => {
    const server = readFileSync(new URL('../src/router/server.ts', import.meta.url), 'utf8');
    assert.match(server, /private refusedPrivate\(model: string, e: Unserved\): Unserved \{\n\s*if \(!NOT_COUNTED\.has\(e\)\) this\.privateRefused\.note\(model, e\.message\);/);
    assert.match(server, /const filesRefused = new Unserved\(privateRootRefusal\(model, rootAsked\.root, [^\n]*503, 'no_provider'\);\n\s*NOT_COUNTED\.add\(filesRefused\);\n\s*throw this\.refusedPrivate\(model, filesRefused\);\n\s*\}\n\s*if \(!ranked\.length && route === 'privacy'\) throw/);
    assert.match(server, /rootSplit = \{ enclaves: offers\.filter\(\(o\) => o\.entry\.tee\?\.verified && !rootFits\(o\.offer, prefix\)\), holding \};/);
    assert.match(server, /if \(!ranked\.length && route === 'privacy' && rootAsked\.root && rootSplit\?\.enclaves\.length && !rootSplit\.holding\.some\(\(o\) => o\.entry\.tee\?\.verified\)\) \{[\s\S]{0,400}privateRootRefusal\(model, rootAsked\.root, [\s\S]{0,600}\n\s*\}\n\s*if \(!ranked\.length && route === 'privacy'\) throw this\.refusedPrivate\(model, new Unserved\(`no provider with a verified enclave serves \$\{model\}\$\{whyNotPrivate\(offers\)\}`/);
  });
});
