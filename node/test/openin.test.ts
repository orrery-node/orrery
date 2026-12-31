// The page opened in a wallet's own browser from a phone: the addresses the three wallets document, and what is in them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { openIn, WALLET_APPS } from '../../web/src/lib/openin.ts';

const O = 'https://orrerynode.com', src = (p: string) => readFileSync(new URL(`../../web/src/${p}`, import.meta.url), 'utf8');

describe('a page opened in the wallet on a phone', () => {
  it('has the address each wallet documents', () => {
    assert.deepEqual(WALLET_APPS.map((a) => [a.name, openIn(a, '/key', O)]), [
      ['Phantom', 'https://phantom.com/ul/browse/https%3A%2F%2Forrerynode.com%2Fkey?ref=https%3A%2F%2Forrerynode.com'],
      ['Solflare', 'https://solflare.com/ul/v1/browse/https%3A%2F%2Forrerynode.com%2Fkey?ref=https%3A%2F%2Forrerynode.com'],
      ['Backpack', 'https://backpack.app/ul/v1/browse/https%3A%2F%2Forrerynode.com%2Fkey?ref=https%3A%2F%2Forrerynode.com'],
    ]);
  });
  it('carries the page and nothing that was written on it', () => {
    for (const a of WALLET_APPS) for (const odd of ['/try?q=my%20diagnosis', '/try#box=SECRET', '/try?q=a#b']) {
      const u = new URL(openIn(a, odd, O)), page = decodeURIComponent(u.pathname.split('/browse/')[1]);
      assert.deepEqual([page, [...u.searchParams.keys()], u.hash], [`${O}/try`, ['ref'], '']);
    }
  });
  it('stands wherever a wallet is missing and one is needed to sign', () => {
    for (const f of ['KeyShop', 'HolderAsk', 'NewList']) assert.match(src(`components/${f}.tsx`), /looked && \(?\s*<OpenInWallet /, f);
  });
});
