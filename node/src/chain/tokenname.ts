// What a token calls itself: its symbol, from the mint when it is a Token-2022 token that carries its own, or from the
// account the Metaplex program keeps for it. Whoever made the token wrote it, so it is a name and proves nothing.
import { PublicKey, type Connection } from '@solana/web3.js';

export const METAPLEX_PROGRAM = new PublicKey('metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s');
/** Where the extensions of a Token-2022 mint begin, and the one that holds its name. */
const EXTENSIONS_AT = 166, TOKEN_METADATA = 19;

/** The second of two strings with their length in front, at `at`: the name comes first, then the symbol. */
function symbolIn(b: Buffer, at: number): string | null {
  for (let i = 0; i < 2; i++) {
    if (at + 4 > b.length) return null;
    const n = b.readUInt32LE(at);
    if (n > 200 || at + 4 + n > b.length) return null;
    if (i === 1) return b.toString('utf8', at + 4, at + 4 + n);
    at += 4 + n;
  }
  return null;
}

/** The symbol inside a Token-2022 mint. */
export function symbolInMint(data: Buffer): string | null {
  for (let at = EXTENSIONS_AT; at + 4 <= data.length; ) {
    const type = data.readUInt16LE(at), n = data.readUInt16LE(at + 2);
    if (!type) return null;
    if (type === TOKEN_METADATA) return symbolIn(data.subarray(at + 4, at + 4 + n), 64);
    at += 4 + n;
  }
  return null;
}

/** A symbol as it may be shown: one short word of letters, digits and a few marks, with a dollar sign in front. */
export function shown(symbol: string | null): string | null {
  const s = (symbol ?? '').replace(/\0/g, '').trim().replace(/^\$+/, '');
  return /^[\p{L}\p{N}._-]{1,16}$/u.test(s) ? `$${s}` : null;
}

/** The symbol of a token, as $NAME, or null when it has none that can be shown. Throws when there is no such token. */
export async function symbolOf(conn: Pick<Connection, 'getMultipleAccountsInfo'>, mint: PublicKey): Promise<string | null> {
  const kept = PublicKey.findProgramAddressSync([Buffer.from('metadata'), METAPLEX_PROGRAM.toBuffer(), mint.toBuffer()], METAPLEX_PROGRAM)[0];
  const [own, other] = await conn.getMultipleAccountsInfo([mint, kept]);
  if (!own || own.data.length < 82) throw new Error(`there is no token ${mint.toBase58()} on this network`);
  return shown(symbolInMint(own.data) ?? (other?.owner.equals(METAPLEX_PROGRAM) ? symbolIn(other.data, 65) : null));
}
