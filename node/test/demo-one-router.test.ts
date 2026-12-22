import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('the demo router behind /try and /run', () => {
  it('is one router for the whole server, however many copies of its file are loaded', async () => {
    const kept = [process.env.DEMO_WALLET_KEY, process.env.SOLANA_RPC_URL];
    delete process.env.DEMO_WALLET_KEY;
    delete process.env.SOLANA_RPC_URL;
    try {
      const load = (copy: string) => import(`../../web/src/lib/demo.ts?copy=${copy}`) as Promise<{ demo: () => Promise<unknown> }>;
      const [page, route] = [await load('page'), await load('route')];
      assert.notEqual(page.demo, route.demo, 'two copies of the file, as a page and an API route each load their own');
      assert.equal(page.demo(), route.demo(), 'and the same start behind both');
    } finally {
      if (kept[0] !== undefined) process.env.DEMO_WALLET_KEY = kept[0];
      if (kept[1] !== undefined) process.env.SOLANA_RPC_URL = kept[1];
    }
  });
});
