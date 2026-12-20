import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { SERVE_CONFIG, SERVE_ROWS } from '../../web/src/lib/private-serve.ts';

// The private inference page sets dataDir in the provider.json it shows and says why it belongs on the VM's own disk:
// the node keeps its enclave key there. The check line it quotes is held in private-serve-check-lines.test.ts.
describe('the private inference page on where the enclave key is kept', () => {
  const cfg = JSON.parse(SERVE_CONFIG) as { dataDir: string };

  it('sets a data folder, and says the enclave key lives there', () => {
    assert.equal(cfg.dataDir, '/var/lib/orrery');
    const row = SERVE_ROWS.find((r) => r.key === 'dataDir');
    assert.ok(row);
    assert.match(row!.does, /keeps enclave\.key there, the key that opens prompts sealed to it/);
    const nodeTs = readFileSync(new URL('../src/provider/node.ts', import.meta.url), 'utf8');
    assert.match(nodeTs, /const keyPath = `\$\{this\.dir\}\/enclave\.key`;/);
  });

});
