// The three token instructions a node sends, and nothing more of the token program. They are written out here because
// @solana/spl-token brings some thirty packages along that a node never runs; test/token.test.ts makes each of them
// with that library too and compares every key, flag and byte.
import { PublicKey, SystemProgram, TransactionInstruction } from '@solana/web3.js';
import { ATA_PROGRAM, pda, TOKEN_PROGRAM } from './program.ts';

const checked = (instruction: number, units: bigint, decimals: number): Buffer => {
  const b = Buffer.alloc(10);
  b.writeUInt8(instruction, 0);
  b.writeBigUInt64LE(units, 1);
  b.writeUInt8(decimals, 9);
  return b;
};
const at = (pubkey: PublicKey, isWritable: boolean, isSigner = false) => ({ pubkey, isSigner, isWritable });

/** Opens the owner's account for this token, and does nothing when it is open already. */
export const openTokenAccount = (o: { payer: PublicKey; owner: PublicKey; mint: PublicKey; program?: PublicKey }): TransactionInstruction => {
  const program = o.program ?? TOKEN_PROGRAM;
  return new TransactionInstruction({
    programId: ATA_PROGRAM,
    keys: [at(o.payer, true, true), at(pda.ata(o.owner, o.mint, program), true), at(o.owner, false), at(o.mint, false), at(SystemProgram.programId, false), at(program, false)],
    data: Buffer.from([1]),
  });
};

/** Moves tokens between two token accounts. The program refuses it when the mint or the decimals are not the token's. */
export const transferChecked = (o: { from: PublicKey; mint: PublicKey; to: PublicKey; owner: PublicKey; units: bigint; decimals: number; program?: PublicKey }): TransactionInstruction =>
  new TransactionInstruction({
    programId: o.program ?? TOKEN_PROGRAM,
    keys: [at(o.from, true), at(o.mint, false), at(o.to, true), at(o.owner, false, true)],
    data: checked(12, o.units, o.decimals),
  });

/** Burns tokens out of a token account: the supply goes down by exactly that much. */
export const burnChecked = (o: { from: PublicKey; mint: PublicKey; owner: PublicKey; units: bigint; decimals: number; program?: PublicKey }): TransactionInstruction =>
  new TransactionInstruction({
    programId: o.program ?? TOKEN_PROGRAM,
    keys: [at(o.from, true), at(o.mint, true), at(o.owner, false, true)],
    data: checked(15, o.units, o.decimals),
  });
