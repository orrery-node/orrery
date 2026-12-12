import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const consoleTs = readFileSync(new URL('../src/router/console.ts', import.meta.url), 'utf8');

describe('the console’s table of agents keeps its route and weights columns in view', () => {
  it('wraps the models cell, where the models an agent cannot reach and why are said, within a set width', () => {
    assert.match(consoleTs, /td\.reach\{white-space:normal;min-width:240px;max-width:420px\}/);
    assert.match(consoleTs, /<\/td><td class=reach>'\+\(a\.models&&a\.models\.length/);
  });

  it('wraps only the models cells, the agents\' and the providers\', keeps every other cell of the console on one line, and the reach rule comes after the one-line rule so it wins', () => {
    assert.match(consoleTs, /th,td\{[^}]*white-space:nowrap/);
    assert.ok(consoleTs.indexOf('white-space:nowrap}tbody') < consoleTs.indexOf('td.reach{white-space:normal'));
    assert.equal((consoleTs.match(/class=reach/g) ?? []).length, 2);
    assert.ok(consoleTs.includes("'</td><td class=reach>'+p.models+holderModelsCap(p)+filesRootCap(p,s.providers)+'</td>"));
  });

  it('puts the route and the weights in the two cells after it', () => {
    assert.match(consoleTs, /<td class=reach>[^\n]*'<\/td><td>'\+\(a\.route\?esc\(a\.route\):'as asked'\)\+'<\/td><td>'\+\(a\.weights\?esc\(a\.weights\):'as asked'\)/);
  });
});
