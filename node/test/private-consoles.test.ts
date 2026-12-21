import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { CONSOLE_NODE_SAYS, CONSOLE_ROUTER_SAYS, CONSOLES_NOTE, NODE_MARKS, consoleNodeSentence } from '../../web/src/lib/private-consoles.ts';
import { consolePage } from '../src/router/console.ts';
import { nodeSealCap, providerConsolePage } from '../src/provider/console.ts';
import { traveledLine } from '../src/spend.ts';
import { ROUTER_PORT } from '../src/brand.ts';

// The private inference page on seeing how answers traveled in the two consoles: the router line held to the code that
// writes it, each node mark to the note the node console puts on an answer, and the node sentence to what it counts.
describe('the private inference page on seeing it in the consoles', () => {
  const page = readFileSync(new URL('../../web/src/app/private/page.tsx', import.meta.url), 'utf8');

  it('quotes the router console line as the code writes it for the rehearsal\u2019s counts', () => {
    assert.equal(CONSOLE_ROUTER_SAYS, traveledLine({ answers: 288, known: 288, enclave: 82, wire: 206, plain: 0, inside: 287, away: 26, lan: 8, direct: 254, withheld: 4 }));
  });

  it('says where the router console is and under which heading the line sits', () => {
    assert.ok(CONSOLES_NOTE.includes(`http://127.0.0.1:${ROUTER_PORT}`));
    assert.ok(consolePage().includes('<h2>Last 24 hours, by model</h2>') && CONSOLES_NOTE.includes('under Last 24 hours, by model'));
    assert.ok(consolePage().includes('id="spendway"'), 'the router console has the line');
  });

  it('lists the marks a node console puts on an answer, in the order it writes them', () => {
    const notes = [...providerConsolePage().matchAll(/<span class=go>(sealed)<\/span>/g)].map((m) => m[1]).slice(0, 1)
      .concat([...nodeSealCap({ wire: true, inside: true }).matchAll(/<span class=go>([^<]+)<\/span>/g)].map((m) => m[1]));
    assert.deepEqual(NODE_MARKS.map((m) => m.mark), notes);
    assert.deepEqual(NODE_MARKS.map((m) => m.mark), ['sealed', 'sealed to your node key', 'paid inside the seal']);
  });

  it('counts the node sentence from what a node listed, saying all only when every answer was paid inside', () => {
    assert.equal(CONSOLE_NODE_SAYS, 'In the rehearsal, Vault Nine\u2019s console listed its latest 50 answers: 35 marked sealed, 15 sealed to your node key, and all 50 paid inside the seal.');
    assert.equal(consoleNodeSentence({ name: 'Ironbridge Compute', rows: 50, enclave: 0, wire: 49, inside: 48 }), 'In the rehearsal, Ironbridge Compute\u2019s console listed its latest 50 answers: 0 marked sealed, 49 sealed to your node key, and 48 paid inside the seal.');
  });

  it('sits on the page after keeping payment inside the seal and before what sealed prompts earn', () => {
    const at = page.indexOf('<h2 className="brn__h2">See it in the consoles</h2>');
    assert.ok(at > page.indexOf('<h2 className="brn__h2">Keep payment inside the seal</h2>') && at < page.indexOf('<h2 className="brn__h2">What sealed prompts earn</h2>'));
    for (const name of ['CONSOLES_NOTE', 'CONSOLE_ROUTER_SAYS', 'NODE_MARKS', 'CONSOLE_NODE_SAYS']) assert.ok(page.slice(at).includes(`{${name}`), name);
  });
});
