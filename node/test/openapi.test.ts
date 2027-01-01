// orrerynode.com/openapi.json: what a program with a wallet reads before it buys an answer. It keeps to the discovery spec
// (agentcash 1.0), says the price and the limits the site really has, and describes a body the site really takes.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ASKS, PAID_USD } from '../../web/src/lib/free.ts';
import { LLMS_TXT } from '../../web/src/lib/llms.ts';
import { BUY_MANY, BUY_ONE, OPENAPI } from '../../web/src/lib/openapi.ts';
import { priceFor } from '../../web/src/lib/paiddesk.ts';
import { LONGEST, readSealed } from '../../web/src/lib/passon.ts';
import { PAYMENT_HEADER, PRICE_HEADER } from '../src/x402.ts';

const at = (p: string) => fileURLToPath(new URL(`../../web/src/${p}`, import.meta.url)), read = (p: string) => readFileSync(at(p), 'utf8');
type Op = { summary?: string; security?: unknown; responses?: Record<string, unknown>; 'x-payment-info'?: { price: { mode: string; currency: string; amount: string }; protocols: object[] } };
const ops = Object.entries(OPENAPI.paths).flatMap(([path, by]) => Object.entries(by).map(([method, op]) => ({ path, method, op: op as Op })));

describe('openapi.json', () => {
  it('has what the discovery spec asks for, and no address the site does not have', () => {
    assert.match(OPENAPI.openapi, /^3\./);
    assert.ok(OPENAPI.info.title && OPENAPI.info.version && OPENAPI.info['x-guidance']);
    for (const { path, method, op } of ops) {
      assert.match(path, /^\/\S*[^/?#]$/);
      assert.ok(op.summary && Array.isArray(op.security) && op.responses, `${method} ${path}`);
      assert.match(read(`app${path}/route.ts`), new RegExp(`export async function ${method.toUpperCase()}\\b`));
    }
    for (const u of JSON.stringify(OPENAPI).matchAll(/https:\/\/orrerynode\.com\/([\w.]+)/g)) assert.ok(existsSync(at(`app/${u[1]}`)), u[0]);
  });
  it('names the price once, on the one thing that costs, and the numbers the site keeps to', () => {
    const paid = ops.filter((o) => o.op['x-payment-info']);
    assert.deepEqual(paid.map((o) => `${o.method} ${o.path}`), ['post /api/try']);
    assert.deepEqual(paid[0].op['x-payment-info'], { price: { mode: 'fixed', currency: 'USD', amount: PAID_USD.slice(1) }, protocols: [{ x402: {} }] });
    assert.match(PAID_USD, /^\$\d+\.\d\d$/);
    const says = OPENAPI.paths['/api/try'].post.description;
    for (const n of [`${ASKS.questions} questions every ${ASKS.minutes} minutes`, `${LONGEST.question / 1024} KB`, `${LONGEST.answer.toLocaleString('en-US')} tokens`, PRICE_HEADER.toUpperCase(), PAYMENT_HEADER.toUpperCase()]) assert.ok(says.includes(n), n);
    assert.ok(PRICE_HEADER.toUpperCase() in OPENAPI.paths['/api/try'].post.responses[402].headers);
  });
  it('describes the box the site reads: every field it needs, and none it would turn away', () => {
    const shape = OPENAPI.paths['/api/try'].post.requestBody.content['application/json'].schema.oneOf.find((o) => o.title === 'Ask') as unknown as { properties: { sealed: { properties: object; required: string[] } } }, { properties, required } = shape.properties.sealed;
    const b64 = (n: number) => Buffer.alloc(n, 7).toString('base64'), sizes = [4_096, 8_192, 16_384, 32_768].flatMap((n) => [n, n + 16, n + 28, n + 32]);
    const box = sizes.map(b64).find((x) => readSealed({ to: 'a', model: 'm', epk: b64(32), box: x }));
    assert.ok(box, 'a box of a size the site takes');
    const whole: Record<string, string> = { to: 'a', model: 'm', epk: b64(32), kem: b64(1_088), box };
    assert.deepEqual(Object.keys(properties).sort(), Object.keys(whole).sort());
    assert.deepEqual(readSealed(whole), whole);
    for (const k of Object.keys(whole)) assert.equal(readSealed(Object.fromEntries(Object.entries(whole).filter(([n]) => n !== k))) === null, required.includes(k), k);
  });
  it('shows the request that is told the price first, which is what a list of paid services sends', async () => {
    const body = OPENAPI.paths['/api/try'].post.requestBody.content['application/json'], sent: unknown[] = [];
    assert.deepEqual(body.example, {});
    assert.deepEqual([body.schema.oneOf[0].title, 'required' in body.schema.oneOf[0], body.schema.oneOf.slice(1).every((o) => 'required' in o && !!o.required?.length)], ['Ask what an answer costs', false, true]);
    const tag = Buffer.from(JSON.stringify({ x402Version: 2, resource: { url: 'http://desk' }, accepts: [] })).toString('base64');
    const r = await priceFor(new URL('http://desk/api/try'), body.example, { payment: null, visitor: 'x', at: 'https://orrerynode.com/api/try' }, async (_, init) => {
      sent.push(init.body);
      return Response.json({ error: 'It costs.' }, { status: 402, headers: { [PRICE_HEADER]: tag } });
    });
    assert.deepEqual([r?.status, sent], [402, ['{}']]);
  });
  it('gives the commands the docs give, and is named where an assistant reads', () => {
    const docs = read('app/docs/page.tsx');
    for (const line of [BUY_ONE, BUY_MANY]) {
      assert.ok(OPENAPI.info['x-guidance'].includes(line));
      assert.ok(docs.includes(line.replace('npx -y orrery-node ', 'orrery ')), line);
    }
    assert.ok(LLMS_TXT.includes('https://orrerynode.com/openapi.json'));
    assert.match(read('app/openapi.json/route.ts'), /Response\.json\(OPENAPI/);
  });
});
