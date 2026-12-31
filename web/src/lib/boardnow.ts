// Server only. What /network shows, from what the site already holds: the hourly read of every provider account
// (providers.ts), the ways in (doors.ts) and the answers the demo router keeps in memory. It reads nothing more.
import { boardRows, landed, type Answered, type BoardEntry, type BoardRow, type Landed } from './board';
import { askableModels } from './askable';
import { demo } from './demo';
import { doors } from './doors';
import { waysIn, type RegEntry } from './genesis-rows';
import { providers } from './providers';
import { called } from './called';
import { asSeen, notAnswering } from './seen';

/** `asks`: the models this site pays for when a visitor asks, or null while its own router is away. `last`: the model each
 * computer last answered it with. */
export type Board = { checked: boolean; at: string; now: number; rows: BoardRow[]; landed: Landed[]; asks: string[] | null; last: Record<string, string> };

const within = <T,>(p: Promise<T>, ms: number): Promise<T | null> => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);

export async function board(nowMs = Date.now()): Promise<Board> {
  const none: Board = { checked: false, at: new Date(nowMs).toISOString(), now: nowMs, rows: [], landed: [], asks: null, last: {} };
  const url = process.env.SOLANA_RPC_URL;
  if (!url) return none;
  try {
    const listed = [...(await providers<{ entries: Map<string, BoardEntry> }>(url)).entries.values()], d = await within(demo().catch(() => null), 1500);
    const entries = called(asSeen(listed as unknown as RegEntry[], d?.registry.entries)) as unknown as BoardEntry[];
    const open = await within(doors(entries as unknown as RegEntry[], nowMs).catch(() => null), 1500);
    const answered: Answered[] = d ? d.router.trips : [];
    const away = new Map((entries as unknown as RegEntry[]).map((e) => [e.address, notAnswering(e, d ? d.notNow.away(e.address) : []).map((a) => a.model)]));
    const rows = boardRows(entries, answered, nowMs, waysIn(entries as unknown as RegEntry[], open ?? new Map()), undefined, away);
    const read = Math.max(0, ...listed.map((e) => e.checkedAt ?? 0)) || nowMs;
    return { checked: true, at: new Date(read).toISOString(), now: nowMs, rows, landed: landed(rows), asks: d && askableModels(d, nowMs), last: Object.fromEntries((d?.router.trips ?? []).filter((t) => t.outputTokens > 0).map((t) => [t.provider, t.model])) };
  } catch {
    return none;
  }
}
