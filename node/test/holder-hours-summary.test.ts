import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('orrery doctor, the mcp status tool and orrery providers name the nodes that keep every model for $OREY holders at set hours', () => {
  it('says each node\'s hours in UTC, whether it is in them now, and whether this wallet gets in then', async () => {
    const { holderHoursNodeText, holderHoursSummary } = await import('../src/holder.ts');
    const { holderHoursStatusText } = await import('../src/mcp.ts');
    const at1410 = Date.UTC(2026, 11, 10, 14, 10);
    const glass = { name: 'Hour Glass', holderHours: { from: '13:00', to: '15:00', youGetIn: true } };
    const night = { address: 'Night2229xyz', holderHours: { from: '22:00', to: '02:00', youGetIn: false } };
    const bad = { name: 'Bad', holderHours: { from: '25:00', to: '02:00', youGetIn: true } };
    assert.equal(holderHoursSummary([glass, { name: 'None' }, bad], at1410), 'Hour Glass keeps every model for $OREY holders from 13:00 to 15:00 UTC every day (in them now); your wallet gets in then');
    assert.equal(holderHoursSummary([night], at1410), 'Night222 keeps every model for $OREY holders from 22:00 to 02:00 UTC every day; your wallet does not get in then yet');
    assert.equal(holderHoursSummary([night], Date.UTC(2026, 11, 10, 1, 30)), 'Night222 keeps every model for $OREY holders from 22:00 to 02:00 UTC every day (in them now); your wallet does not get in then yet');
    assert.equal(holderHoursSummary([glass, night], at1410), '2 nodes keep every model for $OREY holders at set hours of every day: Hour Glass from 13:00 to 15:00 UTC (in them now), Night222 from 22:00 to 02:00 UTC; your wallet gets in at 1 of them');
    assert.equal(holderHoursSummary([glass, glass, glass, glass, glass], at1410).endsWith(' and 2 more; your wallet gets in at all of them'), true);
    assert.equal(holderHoursSummary([night, night], at1410).endsWith('; your wallet does not get in at any of them yet'), true);
    assert.equal(holderHoursSummary([glass], Date.UTC(2026, 11, 10, 15, 0)).includes('(in them now)'), false);
    assert.equal(holderHoursSummary([bad]) + holderHoursSummary(undefined) + holderHoursSummary([]), '');
    assert.equal(holderHoursStatusText([glass], at1410), 'holder hours: Hour Glass keeps every model for $OREY holders from 13:00 to 15:00 UTC every day (in them now); your wallet gets in then');
    assert.equal(holderHoursStatusText([{ name: 'None' }], at1410), '');
    assert.equal(holderHoursNodeText(glass.holderHours, at1410), 'keeps every model for $OREY holders from 13:00 to 15:00 UTC every day (in them now), your wallet gets in  ');
    assert.equal(holderHoursNodeText(night.holderHours, at1410), 'keeps every model for $OREY holders from 22:00 to 02:00 UTC every day, not open to your wallet then  ');
    assert.equal(holderHoursNodeText(undefined) + holderHoursNodeText(bad.holderHours), '');
  });
});
