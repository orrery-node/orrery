import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { KEEP_NONE_LINE, keepNoneFrom } from '../src/router/kept.ts';
import { Router } from '../src/router/server.ts';

type Keeping = { keepAnswer(t: unknown): void; keepUnanswered(u: unknown): void; answersKept(): unknown[]; unansweredKept(): unknown[] };
const answer = (task: string) => ({ at: Date.now(), model: 'llama-3.3-70b', provider: 'P', providerName: 'node', inputTokens: 12, outputTokens: 3, cost: '0.000004', task });
const router = (keep?: string) => new Router({ port: 0, route: 'price', minReputation: 0.2, registry: { entries: new Map() }, channels: {}, conn: {}, refreshSecs: 60, ...(keep !== undefined ? { keep } : {}), log: () => {} } as unknown as ConstructorParameters<typeof Router>[0]);

describe('orrery router --keep none', () => {
  it('takes only none, and refuses anything else saying what none does', () => {
    assert.equal(keepNoneFrom(undefined), false);
    assert.equal(keepNoneFrom(''), false);
    assert.equal(keepNoneFrom('none'), true);
    assert.throws(() => keepNoneFrom('all'), /^Error: --keep takes none: the router then writes no record of requests to disk \(got all\)$/);
    assert.throws(() => router('everything'), /--keep takes none/);
  });

  it('holds answers and unanswered requests in memory and writes no file, where a router that keeps writes its log', () => {
    const before = process.env.ORRERY_HOME;
    process.env.ORRERY_HOME = mkdtempSync(join(tmpdir(), 'orrery-keep-'));
    try {
      const none = router('none') as unknown as Keeping;
      none.keepAnswer(answer('a'));
      none.keepAnswer(answer('b'));
      none.keepUnanswered({ at: Date.now(), model: 'gone', asked: 2 });
      assert.equal(none.answersKept().length, 2);
      assert.equal(none.unansweredKept().length, 1);
      assert.equal(existsSync(join(process.env.ORRERY_HOME, 'router', 'trips.jsonl')), false);
      assert.equal(existsSync(join(process.env.ORRERY_HOME, 'router', 'unanswered.jsonl')), false);
      const keeps = router() as unknown as Keeping;
      keeps.keepAnswer(answer('c'));
      assert.equal(existsSync(join(process.env.ORRERY_HOME, 'router', 'trips.jsonl')), true);
      assert.deepEqual(keeps.answersKept().map((t) => (t as { task: string }).task), ['c']);
    } finally {
      if (before === undefined) delete process.env.ORRERY_HOME;
      else process.env.ORRERY_HOME = before;
    }
  });

  it('says at start what it does not write, and that the channels holding the money are still kept', () => {
    assert.equal(KEEP_NONE_LINE, 'keeping nothing about requests: no answer, price, task or count of what each node was sent is written to disk; spend, task budgets and agent caps count in memory until the router stops, and its channels are still kept, since they hold your money');
  });
});
