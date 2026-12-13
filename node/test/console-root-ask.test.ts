import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { rootSpendHint } from '../src/mcp.ts';
import { consolePage, rootAskRow, rootRows } from '../src/router/console.ts';

const rows = [
  { key: '(no files root stated)', answers: 43, usd: '0.020149' },
  { key: 'llama-3.3-70b:root-e6c16381', answers: 19, usd: '0.011000' },
  { key: 'gpt-oss-120b:root-1db62946', answers: 2, usd: '0.000400' },
];

describe('the router console, under the rows paid by weight files', () => {
  it('ends with the line the spend tool and orrery spend --by root end with', () => {
    assert.equal(rootAskRow(rootSpendHint(rows)),
      '<tr class=empty><td colspan=3>Ask with a row’s name to send to the same weight files again (llama-3.3-70b:root-e6c16381, gpt-oss-120b:root-1db62946): only nodes that state that files root answer.</td></tr>');
  });

  it('adds nothing where no row names a files root, and escapes what a node named its model', () => {
    assert.equal(rootAskRow(rootSpendHint([rows[0]])), '');
    assert.equal(rootAskRow(''), '');
    assert.ok(rootAskRow(rootSpendHint([{ key: 'x<b>:root-1db62946' }])).includes('(x&lt;b&gt;:root-1db62946)'));
  });

  it('runs in the page from the same code, after the rows', () => {
    const page = consolePage();
    assert.ok(page.includes(`const rootRows=${rootRows.toString()};\nconst rootSpendHint=${rootSpendHint.toString()};\nconst rootAskRow=${rootAskRow.toString()};\n`));
    assert.ok(page.includes("const rr=rootRows(sr.rows||[]);document.getElementById('spendroots').innerHTML=rr+rootAskRow(rootSpendHint(sr.rows||[]));"));
  });
});
