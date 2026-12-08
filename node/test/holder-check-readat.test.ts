import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('the holder check says when the router read the wallet on chain', () => {
  it('the answer carries the time of the read it was decided on', async () => {
    const { holderCheckAnswer } = await import('../src/router/holdercheck.ts');
    const check = { wallet: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM', app: 'notes-app', at: 0, signature: '', minShareBp: 1 };
    const s = { mint: 'm', balance: 20_000_000n, supply: 1_000_000_000n };
    assert.equal(holderCheckAnswer(check, s, Date.parse('2026-12-08T20:41:07.000Z')).readAt, '2026-12-08T20:41:07.000Z');
    assert.equal('readAt' in holderCheckAnswer(check, s, null), false);
    assert.equal('readAt' in holderCheckAnswer(check, null, Date.parse('2026-12-08T20:41:07.000Z')), false);
  });

  it('checkHolder hands an app the time the router read the wallet', async () => {
    const { checkHolder } = await import('../src/embed.ts');
    const answerWith = (extra: Record<string, unknown>) => (async () => new Response(JSON.stringify({ wallet: 'W', app: 'notes-app', holder: true, share: '2.00%', needs: '0.01%', ...extra }), { status: 200 })) as unknown as typeof fetch;
    const proof = { wallet: 'W', app: 'notes-app', at: 0, signature: 's' };
    assert.equal((await checkHolder('http://127.0.0.1:7171', proof, { fetch: answerWith({ readAt: '2026-12-08T20:41:07.000Z' }) })).readAt, '2026-12-08T20:41:07.000Z');
    assert.equal('readAt' in (await checkHolder('http://127.0.0.1:7171', proof, { fetch: answerWith({ readAt: 'soon' }) })), false);
    assert.equal('readAt' in (await checkHolder('http://127.0.0.1:7171', proof, { fetch: answerWith({}) })), false);
  });

  it('orrery holder-check says when, and how long before its answer', async () => {
    const { holderCheckText } = await import('../src/router/holdercheck.ts');
    const a = { wallet: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM', app: 'notes-app', holder: true, share: '2.00%', needs: '0.01%', readAt: '2026-12-08T20:41:07.000Z' };
    assert.equal(holderCheckText(a, 'OREY', Date.parse('2026-12-08T20:41:19.400Z')).split('\n')[1],
      "The router read this wallet's $OREY on chain at 20:41:07 UTC, 12 s before this answer, and answers from what it read until it reads again.");
  });
});
