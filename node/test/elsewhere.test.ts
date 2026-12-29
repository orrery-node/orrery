import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { elsewhereLine, elsewhereLog, runsElsewhere, walletHere } from '../src/provider/elsewhere.ts';
import { readProviderConfig } from '../src/provider/config-file.ts';

describe('a node that moves to another computer', () => {
  it('finds its wallet beside its settings when the place they name was on the old computer', () => {
    const there = (...files: string[]) => (p: string) => files.includes(p);
    const here = '/Users/new/.orrery/provider.json', beside = '/Users/new/.orrery/wallet.json';
    assert.equal(walletHere('/Users/old/.orrery/wallet.json', here, there(beside)), beside);
    assert.equal(walletHere('C:\\Users\\old\\.orrery\\wallet.json', here, there(beside)), beside);
    // One that is where the settings say stays, whatever lies beside them.
    assert.equal(walletHere('/keys/wallet.json', here, there('/keys/wallet.json', beside)), '/keys/wallet.json');
    // A wallet of another name is not that wallet: it is still asked for by the name the settings have.
    assert.equal(walletHere('/Users/old/keys/node.json', here, there(beside)), '/Users/old/keys/node.json');
    assert.equal(walletHere('/Users/old/.orrery/wallet.json', here, there()), '/Users/old/.orrery/wallet.json');
    assert.equal(walletHere(undefined, here, there(beside)), undefined);
  });

  it('and so does every command that reads them, with the file left as it was', () => {
    const dir = mkdtempSync(join(tmpdir(), 'orrery-moved-')), folder = join(dir, '.orrery');
    mkdirSync(folder);
    const at = join(folder, 'provider.json'), text = JSON.stringify({ name: 'Porch', wallet: '/Users/nobody-here/.orrery/wallet.json' });
    writeFileSync(at, text);
    assert.equal(readProviderConfig(at, at, 'orrery').wallet, '/Users/nobody-here/.orrery/wallet.json');
    writeFileSync(join(folder, 'wallet.json'), '[]');
    assert.equal(readProviderConfig(at, at, 'orrery').wallet, join(folder, 'wallet.json'));
    assert.equal(readFileSync(at, 'utf8'), text);
  });

  it('knows whether the old computer still runs it: the same listing, asked more than once', async () => {
    const asked: string[] = [];
    const run = (answers: ({ provider?: unknown } | null)[]) => {
      let i = 0;
      return runsElsewhere({ endpoint: 'https://way.in/n/Key/', listing: 'L1st', everyMs: 1, health: async (url) => { asked.push(url); return answers[Math.min(i++, answers.length - 1)]; } });
    };
    assert.equal(await run([{ provider: 'L1st' }]), true);
    assert.deepEqual([...new Set(asked)], ['https://way.in/n/Key/health']);
    assert.equal(asked.length, 5);
    // Its own last run, on its way out, is gone by the second look; nobody there, or somebody else, is no copy of it.
    assert.equal(await run([{ provider: 'L1st' }, null]), false);
    assert.equal(await run([null]), false);
    assert.equal(await run([{ provider: 'An0ther' }]), false);
    assert.equal(await runsElsewhere({ endpoint: 'https://gone', listing: 'L1st', everyMs: 1, health: async () => { throw new Error('refused'); } }), false);
  });

  it('says what to do in the command this person typed', () => {
    const line = elsewhereLine('npx orrery-node');
    assert.match(line, /^this node is running on another computer\./);
    assert.ok(line.includes('npx orrery-node join --always-on off') && line.includes('copy the folder again'));
    assert.ok(elsewhereLog('npx orrery-node').includes('it stays off on this one'));
  });
});
