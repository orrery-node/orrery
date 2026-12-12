import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const section = (s: string, from: string, to: string) => {
  const at = s.indexOf(from);
  return at < 0 ? '' : s.slice(at, s.indexOf(to, at + from.length));
};
const policy = read('../src/router/policy.ts');
const docs = read('../../web/src/app/docs/page.tsx');
const table = section(docs, '<th>Suffix</th>', '</tbody>');
const routesSection = section(docs, '<H2 id="routes"', '<H2 id="pay"');
const rowFor = (suffix: string) => table.includes(`<tr><td><code>:${suffix}</code></td>`);

describe('/docs lists every model suffix the router reads', () => {
  it('has a row for every word the router reads as a route, with the route it picks', () => {
    const words = Object.entries(JSON.parse((/const SUFFIX: Record<string, Route> = (\{[^}]+\});/.exec(policy)?.[1] ?? '{}').replace(/(\w+):/g, '"$1":').replace(/'/g, '"')) as Record<string, string>);
    assert.ok(words.length >= 5, `read the words: ${words.map(([w]) => w).join(', ')}`);
    assert.ok(table, 'no table of suffixes');
    assert.deepEqual(words.filter(([w, route]) => !table.includes(`<tr><td><code>:${w}</code></td><td>${route}</td>`)).map(([w]) => w), []);
  });

  it('names every route, by a row or as a suffix of its own name', () => {
    const routes = [...(/export const ROUTES = \[([^\]]+)\]/.exec(policy)?.[1] ?? '').matchAll(/'(\w+)'/g)].map((m) => m[1]);
    assert.ok(routes.includes('auto') && routes.includes('near'), `read the routes: ${routes.join(', ')}`);
    assert.deepEqual(routes.filter((r) => !table.includes(`</code></td><td>${r}</td>`) && !routesSection.includes(`<code>:${r}</code>`)), []);
  });

  it('has a row for every suffix the router takes off a model name before routing it', () => {
    const stripped = [...policy.matchAll(/export function strip(\w+)\(raw: string\)/g)].map((m) => m[1]);
    assert.ok(stripped.includes('Lan') && stripped.includes('Holder') && stripped.includes('Near') && stripped.includes('Weights'), `read: ${stripped.join(', ')}`);
    const asks = [...(/export type WeightsAsk = ([^;]+);/.exec(policy)?.[1] ?? '').matchAll(/'(\w+)'/g)].map((m) => m[1]);
    const suffixes = stripped.flatMap((s) => (s === 'Weights' ? asks : s === 'Root' ? ['root-1db62946'] : [s.toLowerCase()]));
    assert.deepEqual(suffixes.filter((s) => !rowFor(s)), []);
  });
});
