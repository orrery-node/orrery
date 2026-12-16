import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { providerConsolePage } from '../src/provider/console.ts';
import { enclaveAnswersSentence } from '../src/provider/sealed-only.ts';

const inlined = (page: string) => {
  const at = page.indexOf('const enclaveAnswersSentence=');
  if (at < 0) return '';
  const from = at + 'const enclaveAnswersSentence='.length;
  return page.slice(from, page.indexOf(';\nconst ', from));
};

describe('the node console on a node in an enclave', () => {
  const page = providerConsolePage();

  it('has a private inference line under the sealed-only line, filled from the node status and hidden when there is nothing to say', () => {
    assert.ok(page.includes('<p class="lede" id="sealedonly" hidden></p><p class="lede" id="private" hidden></p>'));
    assert.ok(page.includes("const pa=enclaveAnswersSentence(s.enclaveAnswers),pae=document.getElementById('private');pae.textContent=pa?'Private inference: '+pa+'.':'';pae.hidden=!pa;"));
  });

  it('says in the page what orrery provider status says, with the code the page runs', () => {
    const src = inlined(page);
    assert.ok(src.length > 0);
    for (const c of [{ enclave: 412, wire: 790, plain: 2 }, { enclave: 3, wire: 0, plain: 0 }, { enclave: 0, wire: 0, plain: 0 }]) {
      assert.equal(runInNewContext(`(${src})(c)`, { c }), enclaveAnswersSentence(c), 'the inlined copy runs on its own');
    }
    assert.equal(`Private inference: ${runInNewContext(`(${src})(c)`, { c: { enclave: 412, wire: 790, plain: 2 } })}.`,
      'Private inference: 412 of 1,204 answers since start came sealed to the enclave key, as a :private request does; 790 sealed to the node key only, 2 in the clear (with tee.sealedOnly in provider.json, only the first kind is answered).');
  });

  it('says nothing for a node outside an enclave or a sealed-only one, whose status has no such count', () => {
    const src = inlined(page);
    assert.equal(runInNewContext(`(${src})(c)`, { c: undefined }), null);
    assert.equal(runInNewContext(`(${src})(c)`, { c: null }), null);
  });
});
