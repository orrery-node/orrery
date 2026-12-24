import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BOX_BYTES } from '../src/ask.ts';
import { bytesOf, CHANNEL_ACCOUNT, DOTS, NODE_ACCOUNT, ON_CHAIN, QUESTION, STOPS, type Field } from '../../web/src/lib/onchain.ts';

const program = readFileSync(new URL('../../program/programs/orrery/src/lib.rs', import.meta.url), 'utf8');
const SIZE: Record<string, number> = { Pubkey: 32, bool: 1, u8: 1, u32: 4, u64: 8, i64: 8 };

/** The fields of an account and their sizes, as the program's source gives them. */
function account(name: string): Map<string, number> {
  const body = program.match(new RegExp(`pub struct ${name} \\{([^}]*)\\}`))?.[1];
  assert.ok(body, `the program has a ${name} account`);
  const out = new Map<string, number>([['discriminator', 8]]);
  for (const m of body.matchAll(/(?:#\[max_len\((\d+)\)\]\s*)?pub (\w+): (?:\[u8; (\d+)\]|(\w+)),/g)) {
    const size = m[3] ? Number(m[3]) : m[4] === 'String' ? 4 + Number(m[1]) : SIZE[m[4]];
    assert.ok(size, `${name}.${m[2]} has a size this test knows`);
    out.set(m[2], size);
  }
  return out;
}

/** A line of the page as the fields it stands for: "a, b" is those two, "a … b" is every field from a to b. */
function covers(line: Field, all: string[]): string[] {
  if (!line.field.includes('…')) return line.field.split(', ');
  const [from, to] = line.field.split(' … ').map((f) => all.indexOf(f));
  assert.ok(from >= 0 && to > from, `${line.field} names fields the program has`);
  return all.slice(from, to + 1);
}

describe('/onchain says what the program keeps on Solana, to the byte', () => {
  for (const [name, lines] of [['Provider', NODE_ACCOUNT], ['Channel', CHANNEL_ACCOUNT]] as const) {
    it(`every field of ${name} is on the page once, in the order it is written, with its size`, () => {
      const real = account(name), all = [...real.keys()], seen: string[] = [];
      for (const line of lines) {
        const named = covers(line, all);
        assert.equal(line.bytes, named.reduce((n, f) => n + (real.get(f) ?? NaN), 0), line.field);
        seen.push(...named);
      }
      assert.deepEqual(seen, all);
      assert.equal(bytesOf(lines), [...real.values()].reduce((a, b) => a + b, 0));
    });
  }

  it('the planet has one dot a byte, and the ring as many as a sealed question', () => {
    assert.equal(ON_CHAIN, 628);
    assert.equal(DOTS.length, ON_CHAIN);
    assert.equal(QUESTION, BOX_BYTES);
    assert.deepEqual(STOPS.map((s) => [s.key, s.bytes]), [['who', 188], ['price', 36], ['money', 264], ['all', 628], ['question', 4096], ['none', 0]]);
  });

  it('neither account has a field a question or an answer could sit in', () => {
    const text = [...program.matchAll(/#\[account\]\s*#\[derive\(InitSpace\)\]\s*pub struct (\w+) \{([^}]*)\}/g)].flatMap((m) => [...m[2].matchAll(/pub (\w+): (?:String|Vec<)/g)].map((f) => `${m[1]}.${f[1]}`));
    assert.deepEqual(text, ['Provider.endpoint']);
  });
});
