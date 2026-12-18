import { checkedAgo } from '../privacy.ts';

/** A request can say how recent the router's check of an enclave must be before its prompt is sealed there. It goes
 * sealed, like `:private`, and only to enclaves the router checked within that many seconds. */
export const MAX_CHECK_AGE_HEADER = 'x-orrery-max-check-age';

export const MAX_CHECK_AGE_LIMIT = 86_400;

export function parseMaxCheckAge(value: string | string[] | undefined): number | null {
  if (value === undefined) return null;
  const s = String(value).trim().replace(/\s*s$/i, '');
  if (!/^\d+$/.test(s) || Number(s) < 1 || Number(s) > MAX_CHECK_AGE_LIMIT) {
    throw new Error(`${MAX_CHECK_AGE_HEADER} is a whole number of seconds from 1 to ${MAX_CHECK_AGE_LIMIT}, such as 30, and nothing was sent`);
  }
  return Number(s);
}

type Offer = { entry: { address: string; manifest: { name: string } | null; tee: { verified: boolean } | null; teeAt?: number } };

export function checkedWithin<T extends Offer>(offers: T[], maxSecs: number, now: number): T[] {
  return offers.filter((o) => !!o.entry.tee?.verified && o.entry.teeAt !== undefined && now - o.entry.teeAt <= maxSecs * 1000);
}

/** Why nothing was sent: the enclave checked most recently, and how long ago, beside how often the router checks. */
export function tooOldLine(model: string, maxSecs: number, offers: Offer[], now: number, refreshSecs: number): string {
  const latest = offers
    .filter((o) => !!o.entry.tee?.verified && o.entry.teeAt !== undefined)
    .sort((a, b) => b.entry.teeAt! - a.entry.teeAt!)[0];
  const head = `no enclave serving ${model} was checked by this router in the last ${maxSecs} s (${MAX_CHECK_AGE_HEADER})`;
  const tail = `this router checks every enclave each time it reads the map, every ${refreshSecs} s, and nothing was sent`;
  if (!latest) return `${head}; ${tail}`;
  const name = latest.entry.manifest?.name ?? latest.entry.address.slice(0, 8);
  return `${head}; the most recent, ${name}, was checked ${checkedAgo(new Date(latest.entry.teeAt!).toISOString(), now)} ago. ${tail[0].toUpperCase()}${tail.slice(1)}`;
}
