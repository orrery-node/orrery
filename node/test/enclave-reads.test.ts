import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Reach, enclaveReadLine, firstEnclaveReadNote } from '../src/provider/reach.ts';

// A node in an enclave counts how often routers outside this computer read its hardware report: they do at every read
// of their map, so the count says routers are checking it now.
describe('how often routers read a node\'s hardware report', () => {
  it('says it in the node log the first time, and only then', () => {
    const r = new Reach(0);
    assert.equal(r.note(12_000), true);
    assert.equal(r.note(72_000), false);
    assert.equal(firstEnclaveReadNote(12_000), "a router read this node's hardware report 12 s after starting: routers check it again every time they read their map, and seal :private requests to this node only while it passes");
  });

  it('gives provider status the count of the last hour and the last read', () => {
    const r = new Reach(0);
    for (const t of [10_000, 70_000, 130_000]) r.note(t);
    assert.equal(enclaveReadLine(r.read(150_000), 150_000), '  enclave checked       3 times in the last hour by routers reading the hardware report, the last 20 s ago');
    assert.equal(enclaveReadLine(r.read(3_660_000 + 70_000), 3_660_000 + 70_000), '  enclave checked       1 time in the last hour by routers reading the hardware report, the last 60 min ago');
  });

  it('says not yet soon after a start, and after that what silence means', () => {
    assert.equal(enclaveReadLine(new Reach(0).read(45_000), 45_000), '  enclave checked       not yet, 45 s since this node started');
    assert.match(enclaveReadLine(new Reach(0).read(600_000), 600_000), /not in the last hour: routers read the hardware report every time they read their map, so either none is running or none reaches this node, and none seals :private requests to it$/);
  });
});
