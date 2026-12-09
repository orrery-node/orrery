import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('orrery doctor and the mcp status tool name the nodes that take longer prompts or give longer answers to $OREY holders', () => {
  it('says how many tokens each takes from or gives holders and others, and whether this wallet gets that many', async () => {
    const { holderLongerSummary, holderRoomSummary } = await import('../src/holder.ts');
    const { holderLimitsStatusText } = await import('../src/mcp.ts');
    const long = { name: 'Long Bench', holderRoom: { models: [{ model: 'qwen3-roomy', upTo: 4_096, others: 1_024 }], youGetIt: true }, holderLonger: { models: [{ model: 'qwen3-long', upTo: 8_192, others: 2_048 }], youGetIt: true } };
    const brook = { address: 'Brook2229xyz', holderRoom: { models: [{ model: 'a', upTo: 32_768, others: 8_192 }, { model: 'b', upTo: 16_384, others: 4_096 }], youGetIt: false } };
    const flat = { name: 'Flat', holderRoom: { models: [{ model: 'c', upTo: 1_024, others: 1_024 }], youGetIt: true }, holderLonger: { models: [], youGetIt: true } };
    assert.equal(holderRoomSummary([long, flat, { name: 'None' }]), 'Long Bench takes up to 4,096 tokens in on qwen3-roomy (1,024 from others); your wallet can send that many at it');
    assert.equal(holderRoomSummary([long, brook]), 'Long Bench takes up to 4,096 tokens in on qwen3-roomy (1,024 from others), Brook222 takes up to 32,768 tokens in on a (8,192 from others) and up to 16,384 tokens in on b (4,096 from others); your wallet can send that many at 1 of them');
    assert.equal(holderRoomSummary([brook]), 'Brook222 takes up to 32,768 tokens in on a (8,192 from others) and up to 16,384 tokens in on b (4,096 from others); your wallet cannot send that many yet');
    assert.equal(holderLongerSummary([long, brook, flat]), 'Long Bench gives up to 8,192 tokens out on qwen3-long (2,048 to others); your wallet gets that many at it');
    assert.equal(holderLongerSummary([{ ...long, holderLonger: { ...long.holderLonger, youGetIt: false } }]), 'Long Bench gives up to 8,192 tokens out on qwen3-long (2,048 to others); your wallet does not get that many yet');
    assert.equal(holderRoomSummary([long, long, long, long, brook]).split('; ')[0].endsWith(' and 2 more'), true);
    assert.equal(holderRoomSummary([flat]) + holderLongerSummary([flat]) + holderRoomSummary(undefined), '');
    assert.equal(holderLimitsStatusText([long]), 'longer prompts for $OREY holders: Long Bench takes up to 4,096 tokens in on qwen3-roomy (1,024 from others); your wallet can send that many at it\nlonger answers for $OREY holders: Long Bench gives up to 8,192 tokens out on qwen3-long (2,048 to others); your wallet gets that many at it');
    assert.equal(holderLimitsStatusText([brook]), 'longer prompts for $OREY holders: Brook222 takes up to 32,768 tokens in on a (8,192 from others) and up to 16,384 tokens in on b (4,096 from others); your wallet cannot send that many yet');
    assert.equal(holderLimitsStatusText([]), '');
  });
});
