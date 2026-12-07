import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair } from '@solana/web3.js';
import { checkHolder, holderCheckProof, type HolderProof } from '../src/embed.ts';
import { readHolderCheck } from '../src/router/holdercheck.ts';
import { signerOf } from '../src/keys.ts';

const AT = 1_800_000_000_000;
const accepted = (p: HolderProof) => readHolderCheck(p as unknown as Record<string, unknown>, AT);

describe('the holder check from JavaScript', () => {
  it('signs a proof the router accepts, with a Keypair', async () => {
    const kp = Keypair.generate();
    const read = accepted(await holderCheckProof(kp, 'notes-app', AT));
    assert.ok('check' in read, JSON.stringify(read));
    assert.equal(read.check.wallet, kp.publicKey.toBase58());
    assert.equal(read.check.app, 'notes-app');
  });

  it('signs with a browser wallet, whether signMessage gives the bytes or { signature }', async () => {
    const kp = Keypair.generate();
    const sign = signerOf(kp);
    const bytes = await holderCheckProof({ publicKey: kp.publicKey, signMessage: async (m) => sign(m) }, 'notes-app', AT);
    const wrapped = await holderCheckProof({ publicKey: kp.publicKey.toBase58(), signMessage: async (m) => ({ signature: sign(m) }) }, 'notes-app', AT);
    assert.ok('check' in accepted(bytes));
    assert.ok('check' in accepted(wrapped));
    assert.equal(wrapped.wallet, kp.publicKey.toBase58());
  });

  it('a proof signed for one app does not pass for another', async () => {
    const p = await holderCheckProof(Keypair.generate(), 'chat-app', AT);
    const read = accepted({ ...p, app: 'notes-app' });
    assert.ok('status' in read && read.status === 401);
  });

  it('refuses an app name the router would refuse, before asking the wallet to sign', async () => {
    let asked = false;
    await assert.rejects(holderCheckProof({ publicKey: Keypair.generate().publicKey, signMessage: (m) => { asked = true; return m; } }, 'notes app', AT), /1 to 64 letters, digits, dots, dashes or underscores/);
    assert.equal(asked, false);
  });

  it('asks the router at its own address or its /v1 address, with a bigger share only when asked', async () => {
    const seen: { url: string; body: Record<string, unknown> }[] = [];
    const fetchFn = (async (url: string, init: { body: string }) => {
      seen.push({ url, body: JSON.parse(init.body) });
      return new Response(JSON.stringify({ wallet: 'W', app: 'notes-app', holder: true, share: '2.00%', needs: '0.1%' }), { status: 200 });
    }) as unknown as typeof fetch;
    const proof = { wallet: 'W', app: 'notes-app', at: AT, signature: 's' };
    assert.deepEqual(await checkHolder('http://127.0.0.1:7171/v1', proof, { minShareBp: 10, fetch: fetchFn }), { wallet: 'W', app: 'notes-app', holder: true, share: '2.00%', needs: '0.1%' });
    await checkHolder('http://127.0.0.1:7171/', proof, { fetch: fetchFn });
    assert.equal(seen[0].url, 'http://127.0.0.1:7171/orrery/holder-check');
    assert.equal(seen[0].body.minShareBp, 10);
    assert.equal(seen[0].body.signature, 's');
    assert.equal(seen[1].url, 'http://127.0.0.1:7171/orrery/holder-check');
    assert.equal('minShareBp' in seen[1].body, false);
  });

  it('throws with the router\'s reason when the proof does not hold', async () => {
    const fetchFn = (async () => new Response(JSON.stringify({ error: { code: 'bad_proof', message: 'the signed time is more than two minutes from now; sign a new one' } }), { status: 401 })) as unknown as typeof fetch;
    await assert.rejects(checkHolder('http://r', { wallet: 'W', app: 'a', at: AT, signature: 's' }, { fetch: fetchFn }), /refused \(401 bad_proof\): the signed time is more than two minutes from now; sign a new one/);
  });
});
