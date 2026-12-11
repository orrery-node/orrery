import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { consolePage, weightsRows } from '../src/router/console.ts';

const META = 'huggingface.co/meta-llama/Llama-3.3-70B-Instruct';
const AWQ = 'huggingface.co/casperhansen/llama-3.3-70b-instruct-awq';

describe('the router console says which weights gave your answers', () => {
  const rows = [{ key: `original: ${META}`, answers: 1234, usd: '0.000900' }, { key: `derived: ${AWQ}`, answers: 1, usd: '0.000200' }, { key: '(none stated)', answers: 2, usd: '0.000100' }];

  it('one row a build, as its node states it, with what it cost', () => {
    assert.equal(weightsRows(rows), `<tr><td>original: ${META}</td><td>1,234</td><td class=go>$0.000900</td></tr><tr><td>derived: ${AWQ}</td><td>1</td><td class=go>$0.000200</td></tr><tr><td>(none stated)</td><td>2</td><td class=go>$0.000100</td></tr>`);
    assert.equal(weightsRows([{ key: 'original: <b>"x"&y</b>', answers: 1, usd: '<i>' }]), '<tr><td>original: &lt;b&gt;&quot;x&quot;&amp;y&lt;/b&gt;</td><td>1</td><td class=go>$&lt;i&gt;</td></tr>');
    assert.equal(weightsRows([]), '');
  });

  it('works inlined in the page, on its own, and the page has its place under the week of spending', () => {
    const inlined = (0, eval)(`(${weightsRows.toString()})`) as typeof weightsRows;
    assert.equal(inlined(rows), weightsRows(rows));
    const page = consolePage();
    assert.ok(page.includes(`const weightsRows=${weightsRows.toString()};`));
    assert.ok(page.includes('<p class="lede" id="spendlan" hidden></p><p class="lede" id="spendweights" hidden></p><div class="wrap" id="spendbuildswrap" hidden><table><thead><tr><th>weights, as each node states them</th><th>answers</th><th>paid</th></tr></thead><tbody id="spendbuilds"></tbody></table></div></section>'));
    assert.ok(page.includes("swl=sd.weights&&sd.weights.line?sd.weights.line:''") && page.includes("fetch('/orrery/spend?since=7d&by=weights')") && page.includes("document.getElementById('spendbuildswrap').hidden=!swl;"));
  });
});
