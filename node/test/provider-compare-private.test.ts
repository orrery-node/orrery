import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { comparePrivate, ownEnclave, renderComparePrivate } from '../src/provider/compare.ts';

type M = { id: string; price: { input: number; output: number } };
const listing = (address: string, models: M[], tee: { verified: boolean; reason: string } | null, teeKind = tee ? 2 : 0) =>
  ({ address, account: { teeKind, active: true }, manifest: { name: address, models }, problem: null, tee: tee ? { ...tee, dev: false, enclaveKey: Buffer.alloc(32) } : null }) as never;

const mine = [{ id: 'qwen3-32b', price: { input: 200_000, output: 450_000 } }, { id: 'llama-3.3-70b', price: { input: 300_000, output: 600_000 } }, { id: 'gpt-oss-120b', price: { input: 100_000, output: 400_000 } }];
const net = [
  listing('me', mine, { verified: true, reason: 'hardware report verified' }),
  listing('vault', [{ id: 'qwen3-32b', price: { input: 100_000, output: 300_000 } }, { id: 'llama-3.3-70b', price: { input: 400_000, output: 800_000 } }], { verified: true, reason: 'hardware report verified' }),
  listing('fake', [{ id: 'qwen3-32b', price: { input: 0, output: 0 } }], { verified: false, reason: 'report does not match the on-chain hash' }),
  listing('plain', [{ id: 'gpt-oss-120b', price: { input: 0, output: 0 } }, { id: 'qwen3-32b', price: { input: 1, output: 1 } }], null),
  listing('elsewhere', [{ id: 'mistral', price: { input: 0, output: 0 } }], null),
];

describe('orrery provider compare --private', () => {
  it('ranks each model only among the other listings whose enclave verified here, and counts the ones left out', () => {
    const { rows, outside } = comparePrivate(mine, net, 'me');
    assert.deepEqual(rows.map((r) => [r.model, r.others, r.cheaper]), [['qwen3-32b', 1, 1], ['llama-3.3-70b', 1, 0], ['gpt-oss-120b', 0, 0]]);
    assert.equal(rows[0].lowestCost, 350n);
    assert.equal(outside, 2);
  });

  it('reads this node\'s own listing: verified, claimed but failing, no enclave, or not listed', () => {
    assert.deepEqual(ownEnclave(net[0]), { state: 'verified', reason: 'hardware report verified' });
    assert.deepEqual(ownEnclave(net[2]), { state: 'failed', reason: 'report does not match the on-chain hash' });
    assert.deepEqual(ownEnclave(listing('claims', mine, null, 1)), { state: 'failed', reason: 'not checked yet' });
    assert.deepEqual(ownEnclave(net[3]), { state: 'none' });
    assert.deepEqual(ownEnclave(undefined), { state: 'unlisted' });
  });

  it('says where each model stands among verified enclaves, and what a node in one gets alone', () => {
    const { rows, outside } = comparePrivate(mine, net, 'me');
    const lines = renderComparePrivate('Vault Nine', rows, { state: 'verified', reason: 'hardware report verified' }, outside).split('\n');
    assert.ok(lines[0].startsWith('"Vault Nine" against the nodes a :private request can go to · listings whose enclave this machine verified as a router does'));
    assert.match(lines[1], /where it stands$/);
    assert.match(lines[2], /^qwen3-32b .*\$0\.000625 {3}1 of 1 in a verified enclave cheaper; lowest \$0\.10\/M \/ \$0\.30\/M \(\$0\.000350\)$/);
    assert.match(lines[3], /^llama-3\.3-70b .*\$0\.000900 {3}cheapest of 2 in a verified enclave, \$0\.000300 under the next$/);
    assert.match(lines[4], /^gpt-oss-120b .*no other verified enclave lists it: a :private request for it can only come to you$/);
    assert.equal(lines[5], "this node's own enclave passes the same check (hardware report verified), so routers that check it the same way can send it :private requests");
    assert.equal(lines[6], '2 other listings of these models are outside a verified enclave and get no :private request');
  });

  it('tells a node outside an enclave, or one whose enclave fails, why no :private request comes, and where it would stand', () => {
    const { rows } = comparePrivate(mine, net.slice(1), 'plain');
    const none = renderComparePrivate('Ironbridge', rows, { state: 'none' }, 1).split('\n');
    assert.match(none[1], /where it would stand$/);
    assert.match(none[4], /no verified enclave lists it: a :private request for it finds no node today$/);
    assert.equal(none[5], '"Ironbridge" claims no enclave, so no :private request comes to it at any price; orrery provider attest posts the claim from a node that runs in one');
    assert.equal(none[6], '1 other listing of these models is outside a verified enclave and gets no :private request');
    const failed = renderComparePrivate('Vault Nine', rows, { state: 'failed', reason: 'dev report, not hardware' }, 0).split('\n');
    assert.equal(failed.at(-1), "this node's listing claims an enclave, but it does not pass here (dev report, not hardware): routers send it no :private request until it does");
    assert.equal(renderComparePrivate('New', rows, { state: 'unlisted' }, 0).split('\n').at(-1), '"New" is not listed yet: orrery provider register lists it, and orrery provider attest posts an enclave claim from a node that runs in one');
  });
});
