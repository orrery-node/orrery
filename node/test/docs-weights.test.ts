import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const section = (s: string, from: string, to: string) => {
  const at = s.indexOf(from);
  return at < 0 ? '' : s.slice(at, s.indexOf(to, at + from.length));
};
const docs = read('../../web/src/app/docs/page.tsx');

describe('/docs explains the weights a node states', () => {
  it('the table of suffixes has a row for every weights ask the router reads', () => {
    const asks = [...(/export type WeightsAsk = ([^;]+);/.exec(read('../src/router/policy.ts'))?.[1] ?? '').matchAll(/'(\w+)'/g)].map((m) => m[1]);
    assert.deepEqual(asks, ['open', 'original']);
    const table = section(docs, '<th>Suffix</th>', '</tbody>');
    assert.ok(table, 'no table of suffixes');
    assert.deepEqual(asks.filter((a) => !table.includes(`<tr><td><code>:${a}</code></td>`)), []);
  });

  it('the provider.json reference has models[].weights, naming every field a node may state and the commands for it', () => {
    const fields = JSON.parse((/const WEIGHTS_FIELDS = (\[[^\]]+\]);/.exec(read('../src/manifest.ts'))?.[1] ?? '[]').replace(/'/g, '"')) as string[];
    assert.ok(fields.includes('source') && fields.includes('derivedFrom') && fields.includes('root'), `read the fields: ${fields.join(', ')}`);
    const row = section(docs, '<tr><td><code>models[].weights</code>', '</tr>');
    assert.ok(row, 'no models[].weights row');
    assert.deepEqual(fields.filter((f) => !row.includes(`<code>${f}</code>`)), []);
    for (const cmd of ['orrery provider weights &lt;folder&gt;', 'orrery provider check', 'orrery provider status']) assert.ok(row.includes(`<code>${cmd}</code>`), cmd);
  });

  it('the models and routes section says what every answer carries and where spending splits by weights', () => {
    const header = /\{ '(x-orrery-weights)': statedWeights \}/.exec(read('../src/router/server.ts'))?.[1];
    assert.equal(header, 'x-orrery-weights');
    const routes = section(docs, '<H2 id="routes"', '<H2 id="pay"');
    assert.ok(routes.includes(`<code>${header}</code>`) && routes.includes('<code>derivedFrom=…</code>') && routes.includes('<code>orrery spend --by weights</code>') && routes.includes('router console'));
  });
});
