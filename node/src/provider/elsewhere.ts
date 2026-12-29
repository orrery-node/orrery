// A node is a folder, ~/.orrery: its wallet, its key, its prices and its books. Copied to another computer it is the same
// node there, with the same listing. Two things get in the way: the settings name the wallet by a place on the computer
// they were written on, and the old computer may still be running it.
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expand } from '../keys.ts';

/** The wallet the settings mean. When the place they name is not on this computer and a file of that name lies beside
 * them, that one: the folder came over from a computer with another user name. */
export function walletHere(named: string | undefined, config: string, there: (p: string) => boolean = existsSync): string | undefined {
  if (!named || there(expand(named))) return named;
  const beside = join(dirname(config), named.split(/[\\/]/).pop()!);
  return there(beside) ? beside : named;
}

/** How often the listed address is asked before the node there counts as another: one that is being stopped to make room
 * for this one is gone within seconds. */
const ASKS = 5;

/** Whether the node this folder is answers at its listed address, while this computer is not running it. */
export async function runsElsewhere(o: { endpoint: string; listing: string; health: (url: string) => Promise<{ provider?: unknown } | null>; everyMs?: number }): Promise<boolean> {
  for (let i = 0; i < ASKS; i++) {
    if (i) await new Promise((r) => setTimeout(r, o.everyMs ?? 3_000));
    const said = await o.health(`${o.endpoint.replace(/\/+$/, '')}/health`).catch(() => null);
    if (said?.provider !== o.listing) return false;
  }
  return true;
}

/** What `orrery join` says then. `typed` is the command as this person typed it. */
export const elsewhereLine = (typed: string): string =>
  `this node is running on another computer. Two at once would share its questions out between them, and neither would know what the other is owed. Stop it there first, with Ctrl-C or ${typed} join --always-on off. If it answered anything since you copied its folder, copy the folder again. Then start it here`;

/** The same for a node its computer starts by itself, where nobody reads along: it stays off until it is started again. */
export const elsewhereLog = (typed: string): string =>
  `this node is running on another computer, so it stays off on this one. To have it here again, stop it there and type ${typed} join --always-on. To have this computer leave it alone for good: ${typed} join --always-on off`;
