import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { bench, benchPrivate, renderBenchPrivate, sealCost, sealStageMs } from '../src/bench.ts';

const vault = { address: 'vault', manifest: { name: 'Vault Nine', models: [{ id: 'qwen3-32b', price: { input: 60_000, output: 240_000 } }] } } as never;
type Head = Record<string, string>;
const answer = (h: Head) => ({ ok: true, status: 200, headers: { get: (k: string) => h[k] ?? null }, json: async () => ({}) });

describe('orrery bench --private', () => {
  it('reads the seal stage from the router Server-Timing', () => {
    assert.equal(sealStageMs('route;dur=0.21, channel;dur=0.05, seal;dur=0.412, node;dur=38'), 0.412);
    assert.equal(sealStageMs('seal;dur=3'), 3);
    assert.ok(Number.isNaN(sealStageMs('route;dur=0.2, node;dur=40')));
    assert.ok(Number.isNaN(sealStageMs(null)));
  });

  it('asks the same node both ways, taking turns and swapping which goes first each round, sealed with :private', async () => {
    const asked: { model: string; pin: string }[] = [];
    let clock = 0;
    const fetchFn = async (_url: string, init: { headers: Record<string, string>; body: string }) => {
      const model = (JSON.parse(init.body) as { model: string }).model;
      asked.push({ model, pin: init.headers['x-orrery-provider'] });
      const sealed = model.endsWith(':private');
      clock += sealed ? 92 : 88;
      return answer({ 'x-orrery-cost': '0.000012', 'x-orrery-ttft-ms': sealed ? '43' : '41', 'server-timing': sealed ? 'route;dur=0.2, seal;dur=0.4, node;dur=40' : 'route;dur=0.2, seal;dur=0.01, node;dur=39', ...(sealed ? { 'x-orrery-sealed': '1' } : {}) });
    };
    const rows = await benchPrivate({ model: 'qwen3-32b', providers: [vault], router: 'http://r', n: 3, fetchFn, now: () => clock });
    assert.deepEqual(asked.map((a) => a.model), ['qwen3-32b', 'qwen3-32b:private', 'qwen3-32b:private', 'qwen3-32b', 'qwen3-32b', 'qwen3-32b:private']);
    assert.ok(asked.every((a) => a.pin === 'vault'));
    const [r] = rows;
    assert.deepEqual([r.plain.answered, r.plain.asked, r.sealed.answered, r.sealed.asked], [3, 3, 3, 3]);
    assert.deepEqual(r.sealed.sealMs, [0.4, 0.4, 0.4]);
    assert.deepEqual(sealCost(r), { ttftMs: 2, totalMs: 4, sealMs: 0.4, plainSealMs: null });
    const text = renderBenchPrivate('qwen3-32b', rows);
    assert.match(text, /^qwen3-32b, sealed and plain on each node in an enclave your router verified, 3 asks each way, through your router\n/);
    assert.match(text, /Vault Nine\s+plain\s+3\/3\s+41 ms\s+88 ms\s+—\s+\$0\.000012/);
    assert.match(text, /\n\s+sealed\s+3\/3\s+43 ms\s+92 ms\s+0\.4 ms\s+\$0\.000012/);
    assert.match(text, /Vault Nine: sealed to its enclave, first token \+2 ms and total \+4 ms against plain; the seal took 0\.4 ms on this machine$/m);
    assert.match(text, /spent \$0\.000072 on this bench$/);
  });

  it('says so when the plain asks went sealed to the node\'s own key, and how long that seal took', async () => {
    const fetchFn = async (_u: string, init: { body: string }) => {
      const sealed = (JSON.parse(init.body) as { model: string }).model.endsWith(':private');
      return answer({ 'x-orrery-cost': '0.000010', 'x-orrery-ttft-ms': '93', 'server-timing': sealed ? 'route;dur=0.2, seal;dur=0.131, node;dur=90' : 'route;dur=0.2, seal;dur=0.117, node;dur=90', ...(sealed ? { 'x-orrery-sealed': '1' } : { 'x-orrery-wire': '1' }) });
    };
    const rows = await benchPrivate({ model: 'qwen3-32b', providers: [vault], router: 'http://r', n: 3, fetchFn, now: () => 0 });
    assert.equal(rows[0].plain.wired, 3);
    assert.equal(rows[0].sealed.wired, 0);
    assert.deepEqual(sealCost(rows[0]), { ttftMs: 0, totalMs: 0, sealMs: 0.131, plainSealMs: 0.117 });
    const text = renderBenchPrivate('qwen3-32b', rows);
    assert.match(text, /Vault Nine\s+plain\s+3\/3\s+93 ms\s+0 ms\s+0\.12 ms\s+\$0\.000010/);
    assert.match(text, /Vault Nine: sealed to its enclave, first token \+0 ms and total \+0 ms against plain; the seal took 0\.13 ms on this machine, and 0\.12 ms for the plain asks, sealed to the node's own key$/m);
  });

  it('does not count a sealed ask the router answered in the clear, or a plain one it had to seal', async () => {
    const clear = await benchPrivate({ model: 'qwen3-32b', providers: [vault], router: 'http://r', n: 2, fetchFn: async () => answer({ 'x-orrery-cost': '0.000012', 'x-orrery-ttft-ms': '40' }), now: () => 0 });
    assert.equal(clear[0].sealed.answered, 0);
    assert.equal(clear[0].sealed.asked, 1);
    assert.equal(clear[0].sealed.error, 'the router answered without sealing it to the enclave');
    assert.equal(clear[0].plain.answered, 2);
    assert.equal(sealCost(clear[0]), null);
    const onlySealed = await benchPrivate({ model: 'qwen3-32b', providers: [vault], router: 'http://r', n: 2, fetchFn: async () => answer({ 'x-orrery-cost': '0.000012', 'x-orrery-sealed': '1' }), now: () => 0 });
    assert.equal(onlySealed[0].plain.error, 'Vault Nine takes only sealed requests, so the router sealed this one too');
    assert.equal(onlySealed[0].sealed.answered, 2);
    assert.match(renderBenchPrivate('qwen3-32b', onlySealed), /plain\s+0\/1\s+did not answer: Vault Nine takes only sealed requests/);
  });

  it('stops asking a way the router refused, and goes on with the other', async () => {
    const fetchFn = async (_u: string, init: { body: string }) =>
      (JSON.parse(init.body) as { model: string }).model.endsWith(':private')
        ? { ok: false, status: 404, headers: { get: () => null }, json: async () => ({ error: { message: 'no provider with a verified enclave serves qwen3-32b' } }) }
        : answer({ 'x-orrery-cost': '0.000012' });
    const [r] = await benchPrivate({ model: 'qwen3-32b', providers: [vault], router: 'http://r', n: 3, fetchFn, now: () => 0 });
    assert.deepEqual([r.sealed.asked, r.sealed.answered, r.plain.answered], [1, 0, 3]);
    assert.equal(r.sealed.error, 'no provider with a verified enclave serves qwen3-32b');
  });

  it('leaves plain orrery bench as it was', async () => {
    const models: string[] = [];
    const rows = await bench({ model: 'qwen3-32b', providers: [vault], router: 'http://r', n: 2, fetchFn: async (_u: string, init: { body: string }) => { models.push((JSON.parse(init.body) as { model: string }).model); return answer({ 'x-orrery-cost': '0.000012', 'x-orrery-ttft-ms': '41' }); }, now: () => 0 });
    assert.deepEqual(models, ['qwen3-32b', 'qwen3-32b']);
    assert.deepEqual([rows[0].answered, rows[0].ttftMs], [2, [41, 41]]);
  });
});
