import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { consolePage, rootRows } from '../src/router/console.ts';

const rows = [
  { key: '(no files root stated)', answers: 43, usd: '0.020149' },
  { key: 'llama-3.3-70b:root-e6c16381', answers: 19, usd: '0.011000' },
  { key: 'gpt-oss-120b:root-1db62946', answers: 2, usd: '0.000400' },
];

describe('the router console, paid by weight files', () => {
  it('gives a row per files root, named the way an agent asks for those files again, and keeps the rest on their own row', () => {
    assert.equal(rootRows(rows),
      '<tr><td>(no files root stated)</td><td>43</td><td class=go>$0.020149</td></tr>'
      + '<tr><td><code>llama-3.3-70b:root-e6c16381</code></td><td>19</td><td class=go>$0.011000</td></tr>'
      + '<tr><td><code>gpt-oss-120b:root-1db62946</code></td><td>2</td><td class=go>$0.000400</td></tr>');
  });

  it('shows nothing until an answer came from a node that states a files root', () => {
    assert.equal(rootRows([{ key: '(no files root stated)', answers: 9, usd: '0.001' }, { key: '(not logged)', answers: 3, usd: '0.0005' }]), '');
    assert.equal(rootRows([]), '');
    assert.equal(rootRows([{ key: 'x<b>:root-1db62946', answers: 1, usd: '0.1' }]), '<tr><td><code>x&lt;b&gt;:root-1db62946</code></td><td>1</td><td class=go>$0.1</td></tr>');
  });

  it('puts the section after the week of spending, from /orrery/spend?by=root, fetched with the rows by build', () => {
    const page = consolePage();
    assert.ok(page.includes(`const rootRows=${rootRows.toString()};`));
    assert.ok(page.includes('<tbody id="spendbuilds"></tbody></table></div></section>\n<section id="rootsec" hidden><h2>Paid by weight files, last 7 days</h2><div class="wrap"><table><thead><tr><th>weight files, by the name that asks for them</th><th>answers</th><th>paid</th></tr></thead><tbody id="spendroots"></tbody></table></div></section>\n<section id="cardsec" hidden>'));
    assert.ok(page.includes("fetch('/orrery/spend?since=7d&by=root')") && page.includes("document.getElementById('rootsec').hidden=!swl||!window.__srr;"));
  });
});
