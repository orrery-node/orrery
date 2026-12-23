// How a node looks when its operator posts it: its place on Solana's list, the words of the link, the picture's lines
// and where the lights of that picture stand. No reads here.

export type Seat = { address: string; registeredAt: number };
export type Face = { address: string; name: string | null; models: readonly string[]; redeems: number; registeredAt: number; place: number; listed: number };

/** A node's place, oldest listing first: the order of the list on /run. The list may have been read before this node was
 * on it, so the node is counted either way. */
export function placeOf(seats: readonly Seat[], me: Seat): { place: number; listed: number } {
  const all = new Map(seats.map((s) => [s.address, s.registeredAt]));
  all.set(me.address, me.registeredAt);
  const before = [...all].filter(([a, at]) => at < me.registeredAt || (at === me.registeredAt && a < me.address)).length;
  return { place: before + 1, listed: all.size };
}

/** Whether an account read on its own is a node of the program: held by the program and of the listing's type. */
export function isListing(info: { owner: string; data: readonly [string, string] } | null | undefined, program: string, type: Uint8Array): boolean {
  return !!info && info.owner === program && Buffer.from(info.data[0], 'base64').subarray(0, type.length).equals(Buffer.from(type));
}

const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}\u2026` : t);
const short = (a: string) => `${a.slice(0, 4)}\u2026${a.slice(-4)}`;
const day = (s: number) => new Date(s * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
export const faceName = (f: Pick<Face, 'name' | 'address'>) => f.name?.trim() || `Node ${short(f.address)}`;
const serves = (models: readonly string[], n: number) => `${clip(models[0], n)}${models.length > 1 ? ` and ${models.length - 1} more` : ''}`;

/** What a link to a node's page says of itself. */
export function faceWords(f: Face): { title: string; description: string } {
  return {
    title: `${faceName(f)}: node no. ${f.place} on Orrery`,
    description: `${f.models.length ? `An AI node serving ${serves(f.models, 60)}.` : 'An AI node anyone can use.'} It is paid for every answer in USDC on Solana, and the program takes 0%.`,
  };
}

/** The picture's bottom row. A node nobody has paid yet says what it is paid in, never a zero. */
export function faceFacts(f: Face): [string, string][] {
  return [
    ...(f.models.length ? [['Serves', f.models.length > 1 ? `${clip(f.models[0], 16)} +${f.models.length - 1}` : clip(f.models[0], 22)] as [string, string]] : []),
    f.redeems > 0 ? ['Paid on Solana', f.redeems === 1 ? 'once' : `${f.redeems.toLocaleString('en-US')} times`] : ['Paid in', 'USDC on Solana'],
    ['Listed', day(f.registeredAt)],
    ['Program fee', '0%'],
  ];
}

/** Type size of the name on the picture: one line for a short name, smaller the longer it is. */
export const nameSize = (name: string) => (name.length <= 13 ? 92 : name.length <= 22 ? 72 : name.length <= 36 ? 58 : 46);

export type Light = { x: number; y: number; r: number; me: boolean };
export const RINGS = [{ rx: 118, ry: 46 }, { rx: 206, ry: 82 }, { rx: 302, ry: 122 }, { rx: 404, ry: 164 }] as const;
export const LIGHTS_MOST = 40;
/** The rings' lean, in degrees. */
export const LEAN = -19.5;
/** How far below the middle a light may stand: under that is the node's name. */
export const LOWEST = 88;
const MINE = { ring: 2, turn: 0.62 };

/** One light for each node on the list: this one always in the same seat, the others around the rings. */
export function lights(listed: number): Light[] {
  const tilt = (LEAN * Math.PI) / 180;
  const at = (ring: number, turn: number) => {
    const { rx, ry } = RINGS[ring];
    const x = rx * Math.cos(turn * 2 * Math.PI), y = ry * Math.sin(turn * 2 * Math.PI);
    return { x: x * Math.cos(tilt) - y * Math.sin(tilt), y: x * Math.sin(tilt) + y * Math.cos(tilt) };
  };
  const out: Light[] = [{ ...at(MINE.ring, MINE.turn), r: 11, me: true }];
  const seats = Math.min(Math.max(listed, 1), LIGHTS_MOST);
  for (let i = 0; out.length < seats && i < 400; i++) {
    const p = at([1, 3, 0, 2][i % 4], 0.11 + i * 0.38197);
    if (p.y <= LOWEST && out.every((o) => Math.hypot(o.x - p.x, o.y - p.y) > (o.me ? 46 : 16))) out.push({ ...p, r: 5, me: false });
  }
  return out;
}

const post = (text: string, address: string) =>
  `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(`https://orrerynode.com/address/${address}`)}`;

/** The link that opens a post about this node, with its page. */
export function shareNode(f: Face): string {
  return post(`Node no. ${f.place} on @OrreryNode: ${faceName(f)}${f.models.length ? `, serving ${serves(f.models, 60)}` : ''}.`, f.address);
}

/** The same, from the operator who has just seen the node paid for an answer. */
export function sharePaid(address: string, paid: string): string {
  return post(`My computer answers AI questions on @OrreryNode now. It just earned $${paid} for one, in USDC on Solana.`, address);
}
