import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { ROUTER_PORT } from '../src/brand.ts';
import { ORRERY_ROUTER, orreryPlugin, type Zod } from '../src/agent-kit.ts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const between = (s: string, from: string, to: string) => s.slice(s.indexOf(from), s.indexOf(to, s.indexOf(from)));
const constOf = (src: string, name: string) => between(src, `const ${name} = \``, '`;\n').slice(`const ${name} = \``.length);

type Leaf = { describe(d: string): Leaf; optional(): Leaf; int(): Leaf; positive(): Leaf };
const leaf = (): Leaf => ({ describe: () => leaf(), optional: () => leaf(), int: () => leaf(), positive: () => leaf() });
const z = { object: (shape: Record<string, unknown>) => ({ shape }), string: leaf, number: leaf, boolean: leaf } as unknown as Zod;
const reply = (headers: Record<string, string> = {}) => ({ ok: true, status: 200, headers: { get: (n: string) => headers[n] ?? null }, json: async () => ({ model: 'phi-4-glass', choices: [{ message: { content: 'hi' } }], data: [] }) });

describe('Orrery for Solana Agent Kit finds the router', () => {
  it('asks where `orrery router` listens, or at ORRERY_ROUTER_URL when set, the same as `orrery mcp`', async () => {
    const was = process.env.ORRERY_ROUTER_URL;
    try {
      delete process.env.ORRERY_ROUTER_URL;
      assert.equal(ORRERY_ROUTER, `http://127.0.0.1:${ROUTER_PORT}`);
      const asked: string[] = [];
      const fetch = async (url: string) => { asked.push(url); return reply(); };
      await orreryPlugin({ z, fetch }).actions[0].handler(null, { model: 'phi-4-glass', prompt: 'hi' });
      process.env.ORRERY_ROUTER_URL = 'http://127.0.0.1:9123/';
      await orreryPlugin({ z, fetch }).actions[1].handler(null, {});
      await orreryPlugin({ z, fetch, router: 'http://127.0.0.1:9124' }).actions[1].handler(null, {});
      assert.deepEqual(asked, [`http://127.0.0.1:${ROUTER_PORT}/v1/chat/completions`, 'http://127.0.0.1:9123/v1/models', 'http://127.0.0.1:9124/v1/models']);
    } finally {
      if (was === undefined) delete process.env.ORRERY_ROUTER_URL; else process.env.ORRERY_ROUTER_URL = was;
    }
  });
});

describe('the Solana Agent Kit part of /docs', () => {
  const page = read('../../web/src/app/docs/page.tsx');
  const part = between(page, '<H2 id="agent-kit"', '<H2 id="routes"');
  const plugin = orreryPlugin({ z });

  it('is in the contents, and names every action and every input the plugin has', () => {
    assert.ok(page.includes("['agent-kit', 'Solana Agent Kit']"), 'no contents entry');
    assert.ok(part.length > 0, 'no Solana Agent Kit part');
    for (const a of plugin.actions) assert.ok(part.includes(`<code>${a.name}</code>`), `${a.name} is not named`);
    const inputs = Object.keys((plugin.actions[0].schema as { shape: Record<string, unknown> }).shape);
    const missing = inputs.filter((k) => !part.includes(`<code>${k}</code>`));
    assert.deepEqual(missing, [], `inputs not named: ${missing.join(', ')}`);
    assert.ok(part.includes(`http://127.0.0.1:${ROUTER_PORT}`) && part.includes('ORRERY_ROUTER_URL'), 'does not say where the plugin finds the router');
  });

  it('shows code that imports a file the package ships and calls what the plugin has, and an answer shaped as ORRERY_ASK gives it', async () => {
    const code = constOf(page, 'AGENT_KIT_TS');
    const path = /from '\$\{PKG\}\/dist\/([\w-]+)\.js'/.exec(code)?.[1];
    assert.ok(path && existsSync(new URL(`../src/${path}.ts`, import.meta.url)), `imports ${path ?? 'nothing'} from the package`);
    assert.ok(code.includes('orreryPlugin({ z })'), 'does not add the plugin');
    for (const m of [...code.matchAll(/agent\.methods\.(\w+)\(/g)].map((x) => x[1])) assert.ok(m in plugin.methods, `calls ${m}, which the plugin does not have`);
    const shown = JSON.parse(constOf(page, 'AGENT_KIT_OUT').replaceAll('${TICKER}', 'OREY')) as Record<string, unknown>;
    const given = await orreryPlugin({ z, router: 'http://127.0.0.1:9125', fetch: async () => reply({ 'x-orrery-provider-name': 'Hour%20Glass', 'x-orrery-cost': '0.000003', 'x-orrery-holder-off': '3500', 'x-orrery-holder-saved': '0.000001', 'x-orrery-holders-only': '1', 'x-orrery-holder-hours-until': '2026-12-10T09:00:00.000Z' }) }).actions[0].handler(null, { model: 'phi-4-glass', prompt: 'hi' });
    assert.deepEqual(Object.keys(shown).sort(), Object.keys(given).sort());
    assert.equal(shown.holder, given.holder);
  });
});
