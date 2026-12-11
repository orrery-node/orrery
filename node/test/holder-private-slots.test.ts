import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { holderSlotsAt, holderSlotsNote } from '../src/holder.ts';

type Seen = { off: number; holderSlots?: { kept: number; of: number }; tee: { verified: boolean } | null; manifest: { models: { id: string }[] } };
const node = (models: string[], keeps: boolean, tee: boolean | null, off: number): Seen =>
  ({ off, holderSlots: keeps ? { kept: 1, of: 2 } : undefined, tee: tee === null ? null : { verified: tee }, manifest: { models: models.map((id) => ({ id })) } });

describe('/v1/models on slots kept for $OREY holders at enclave nodes, where :private goes', () => {
  it('counts the nodes that keep slots, where the wallet takes them, and apart, the ones in an enclave the router verified', () => {
    const at = holderSlotsAt([
      node(['qwen3-32b', 'llama-3.3-70b'], true, true, 10),
      node(['qwen3-32b'], true, null, 0),
      node(['qwen3-32b'], false, true, 10),
      node(['qwen3-32b'], true, false, 10),
      node(['gemma-3-27b'], true, null, 10),
    ], (e) => e.off);
    assert.deepEqual(at.get('qwen3-32b'), { nodes: 3, open_to_you: 2, private: { nodes: 1, open_to_you: 1 } });
    assert.deepEqual(at.get('llama-3.3-70b'), { nodes: 1, open_to_you: 1, private: { nodes: 1, open_to_you: 1 } });
    assert.deepEqual(at.get('gemma-3-27b'), { nodes: 1, open_to_you: 1 });
    assert.equal(at.size, 3);
  });

  it('says it in orrery models and the MCP models tool, naming :private only where an enclave node keeps slots', () => {
    assert.equal(holderSlotsNote({ nodes: 3, open_to_you: 2, private: { nodes: 1, open_to_you: 1 } }), '  ·  3 nodes keep slots for $OREY holders: your wallet takes them at 2  ·  for :private, 1 of them runs in a verified enclave, your wallet takes them there');
    assert.equal(holderSlotsNote({ nodes: 1, open_to_you: 1, private: { nodes: 1, open_to_you: 1 } }), '  ·  1 node keeps slots for $OREY holders: your wallet takes them  ·  for :private, it runs in a verified enclave');
    assert.equal(holderSlotsNote({ nodes: 2, open_to_you: 0, private: { nodes: 2, open_to_you: 0 } }), '  ·  2 nodes keep slots for $OREY holders  ·  for :private, all 2 run in verified enclaves');
    assert.equal(holderSlotsNote({ nodes: 4, open_to_you: 4, private: { nodes: 2, open_to_you: 1 } }, '  · '), '  · 4 nodes keep slots for $OREY holders: your wallet takes them  · for :private, 2 of them run in verified enclaves, your wallet takes them at 1 of those');
    assert.equal(holderSlotsNote({ nodes: 2, open_to_you: 1 }), '  ·  2 nodes keep slots for $OREY holders: your wallet takes them at 1');
    assert.equal(holderSlotsNote(undefined), '');
  });
});
