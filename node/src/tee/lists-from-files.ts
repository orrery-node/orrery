import { readFileSync } from 'node:fs';
import { parseCrl } from './crl.ts';
import type { TcbSource } from './tcb.ts';

const TCB_HINT = 'copy ~/.orrery/tcb/tdx-<fmspc>.json from a machine that ran orrery enclave verify online';
const CRL_HINT = 'copy ~/.orrery/crl/<maker>-<n>.crl from a machine that ran orrery enclave verify online';

/** Intel's TCB list for one platform family, as orrery keeps it in ~/.orrery/tcb (the body exactly as Intel served it
 * and the issuer chain from its header), read from a file handed over. Its signature is still checked against the
 * pinned Intel root when it is used, so a copy from anywhere counts only as far as Intel signed it. */
export function readTcbFile(path: string): TcbSource {
  let v: Partial<TcbSource> | null = null;
  try {
    v = JSON.parse(readFileSync(path, 'utf8')) as Partial<TcbSource>;
  } catch {
    v = null;
  }
  if (!v || typeof v.body !== 'string' || typeof v.chain !== 'string') throw new Error(`${path} is not an Intel TCB list as orrery keeps it; ${TCB_HINT}`);
  return { body: v.body, chain: v.chain };
}

/** The chip makers' revocation lists, one DER file each, as orrery keeps them in ~/.orrery/crl. Each is checked
 * against its issuer when it is used; a file that is not a revocation list at all is refused here. */
export function readCrlFiles(paths: string[]): Buffer[] {
  return paths.map((path) => {
    let der: Buffer;
    try {
      der = readFileSync(path);
      parseCrl(der);
    } catch {
      throw new Error(`${path} is not a revocation list (DER); ${CRL_HINT}`);
    }
    return der;
  });
}

export type ListGaps = { notChecked: string[]; line: string | null };

/** What a check without the chip maker's lists left out, so a short answer is never read as a full one: revocation
 * needs the revocation lists, and an Intel patch level needs Intel's TCB list. */
export function listGaps(o: { kind: 'Intel TDX' | 'AMD SEV-SNP'; crls: boolean; tcb: boolean }): ListGaps {
  const notChecked = [...(o.crls ? [] : ['revocation']), ...(o.kind === 'Intel TDX' && !o.tcb ? ['patch level'] : [])];
  if (!notChecked.length) return { notChecked, line: null };
  const flags = [...(o.crls ? [] : ['--crl <file,...>']), ...(o.kind === 'Intel TDX' && !o.tcb ? ['--tcb <file>'] : [])];
  return { notChecked, line: `Not checked here: ${notChecked.join(' and ')}. Pass ${flags.join(' and ')} with the lists saved on a machine that was online (~/.orrery/crl, ~/.orrery/tcb) to check ${notChecked.length > 1 ? 'them' : 'it'} offline too.` };
}
