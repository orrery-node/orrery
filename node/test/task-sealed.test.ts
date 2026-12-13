import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { TaskBook } from '../src/router/tasks.ts';
import { jobRows } from '../src/router/console.ts';

describe('each job counts how many of its answers went sealed to an enclave the router verified', () => {
  it('counts a sealed answer only when the router says it went sealed', () => {
    const b = new TaskBook();
    b.open('private-job', 50_000n);
    b.spend('private-job', 9n, 1, true);
    b.spend('private-job', 9n, 2, true);
    b.spend('private-job', 9n, 3);
    const t = b.list()[0];
    assert.equal(t.answers, 3);
    assert.equal(t.sealed, 2);
    b.open('fresh', 1n);
    assert.equal(b.list()[0].sealed, 0);
  });

  it('keeps the count on disk with the budget, and reads a book written before it as none', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'orrery-tasks-sealed-')), 'router', 'tasks.json');
    const first = new TaskBook(1_000, path, 1_000);
    first.open('private-job', 50_000n, 1_000);
    first.spend('private-job', 9n, 2_000, true);
    assert.equal(new TaskBook(1_000, path, 3_000).list()[0].sealed, 1);

    const old = join(mkdtempSync(join(tmpdir(), 'orrery-tasks-old-')), 'router', 'tasks.json');
    mkdirSync(dirname(old), { recursive: true });
    writeFileSync(old, JSON.stringify({ 'old-job': { budget: '50000', spent: '18', answers: 2, firstAt: 1_000, lastAt: 2_000 } }));
    const read = new TaskBook(1_000, old, 3_000).list()[0];
    assert.equal(read.answers, 2);
    assert.equal(read.sealed, 0);
  });

  it('the console’s Jobs table says it as “4 of 4”, a dash when none, and keeps names as text', () => {
    const html = jobRows([
      { name: 'rehearsal-agent-private', budget: '0.050000', spent: '0.000033', left: '0.049967', answers: 4, sealed: 4 },
      { name: '<b>x</b>', budget: '0.010000', spent: '0.010000', left: '0.000000', answers: 1200, sealed: 0 },
    ]);
    const [first, second] = html.split('</tr>');
    assert.equal(first, '<tr><td>rehearsal-agent-private</td><td class=go>$0.000033 of $0.050000</td><td>$0.049967</td><td>4</td><td><button type=button class=sealedbtn data-sealed="rehearsal-agent-private" aria-expanded=false><span class=go>4 of 4</span></button></td>');
    assert.equal(second, '<tr><td>&lt;b&gt;x&lt;/b&gt;</td><td class=go>$0.010000 of $0.010000</td><td><span class=stop>spent</span></td><td>1,200</td><td>—</td>');
    assert.equal(jobRows([]), '');
  });
});
