import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { providerConsolePage } from '../src/provider/console.ts';
import { sealedOnlyStatusSentence } from '../src/provider/sealed-only.ts';

const inlined = (page: string) => {
  const at = page.indexOf('const sealedOnlyStatusSentence=') + 'const sealedOnlyStatusSentence='.length;
  return page.slice(at, page.indexOf(';\nconst ', at));
};

describe('the node console on a sealed-only node', () => {
  const page = providerConsolePage();

  it('has a line under the weights line, filled from the node status and hidden when there is nothing to say', () => {
    assert.ok(page.includes('<p class="lede" id="weights" hidden></p><p class="lede" id="sealedonly" hidden></p>'));
    assert.ok(page.includes("const so=sealedOnlyStatusSentence(s.sealedOnly),soe=document.getElementById('sealedonly');soe.textContent=so?'Sealed only: '+so+'.':'';soe.hidden=!so;"));
  });

  it('says in the page what orrery provider status says, with the code the page runs', () => {
    const src = inlined(page);
    assert.ok(src.length > 0);
    for (const c of [{ sealed: 1_204, plain: 2, wire: 1 }, { sealed: 1, plain: 0, wire: 0 }, { sealed: 0, plain: 3, wire: 0 }]) {
      const said = runInNewContext(`(${src})(c)`, { c });
      assert.equal(said, sealedOnlyStatusSentence(c), 'the inlined copy runs on its own');
    }
    assert.equal(`Sealed only: ${runInNewContext(`(${src})(c)`, { c: { sealed: 1_204, plain: 2, wire: 1 } })}.`,
      'Sealed only: 1,204 answers sealed to the enclave key since start; refused 3 that came otherwise (2 in the clear, 1 sealed to the node key only): a router that verifies the enclave sends such a request again, sealed, and one that does not gets nothing here.');
  });

  it('says nothing for a node that is not sealed only', () => {
    const src = inlined(page);
    assert.equal(runInNewContext(`(${src})(c)`, { c: undefined }), null);
    assert.equal(runInNewContext(`(${src})(c)`, { c: null }), null);
  });
});
