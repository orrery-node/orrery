import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_REFRESH_SECS } from '../src/router/server.ts';
import { staleAfterMs } from '../src/router/stale-check.ts';
import { READS_QUIET_AFTER_MS, ReadGap, readsBackNote, readsQuietNote } from '../src/provider/reach.ts';

// A node in an enclave learns when routers stop reading its hardware report long enough that they stop sealing to it,
// and when reads come back. The limit is the routers' own: a check older than five reads of the map at the default.
describe('a node noticing that routers stopped reading its hardware report', () => {
  it('waits as long as routers do before they stop sealing on an old check', () => {
    assert.equal(READS_QUIET_AFTER_MS, staleAfterMs(DEFAULT_REFRESH_SECS));
    assert.equal(READS_QUIET_AFTER_MS, 300_000);
  });

  it('says nothing before the first read, nor while reads keep coming', () => {
    const g = new ReadGap();
    assert.equal(g.tick(3_600_000), null);
    assert.equal(g.seen(0), null);
    assert.equal(g.tick(300_000), null);
    assert.equal(g.seen(290_000), null);
    assert.equal(g.tick(580_000), null);
  });

  it('says once when reads stop past the limit, and once when they come back, with how long they stopped', () => {
    const g = new ReadGap();
    g.seen(0);
    assert.equal(g.tick(360_000), readsQuietNote(360_000));
    assert.equal(g.tick(420_000), null);
    assert.equal(g.seen(420_000), readsBackNote(420_000));
    assert.equal(g.seen(450_000), null);
    assert.equal(readsQuietNote(360_000),
      "no router has read this node's hardware report for 6 min: routers stop sealing :private requests to an enclave whose last check is older than 5 reads of their map (5 min at the default --refresh), so none come here until a router reads it again");
    assert.equal(readsBackNote(420_000),
      "routers read this node's hardware report again after 7 min without one: they check it each time they read their map and seal :private requests here again while it passes");
  });
});
