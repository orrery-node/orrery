// How private a router's requests are right now, in one sentence: how many nodes take the request and the payment
// sealed to their own key, how many run in an enclave the router verified (where :private can go), whether a proxy keeps
// this computer's address from the nodes and the RPC, and that client IDs never leave. Said by orrery doctor, the
// router's /orrery/status and console, and the status tool of orrery mcp.
export type NodePrivacy = { wire: boolean; inside: boolean; enclave: boolean };

/** How sealed answers come back: the beat this router asks for (0 is none), and of the nodes that answered it sealed
 * since it started, how many paced the answer (pace.ts) and how many were asked. */
export type Pace = { ms: number; paced: number; asked: number };

export function paceClause(p: Pace): string {
  if (p.ms <= 0) return 'sealed answers come back a chunk per frame (--frame-ms turns pacing on)';
  const beat = `sealed answers are asked for one 4 KiB frame every ${p.ms} ms`;
  return p.asked ? `${beat}; ${p.paced} of ${p.asked} node${p.asked === 1 ? '' : 's'} that answered sealed paced ${p.asked === 1 ? 'its' : 'their'} answers` : beat;
}

export function privacySentence(nodes: NodePrivacy[], proxied: boolean, pace?: Pace): string {
  const all = nodes.length;
  const inside = nodes.filter((x) => x.wire && x.inside).length, sealed = nodes.filter((x) => x.wire && !x.inside).length, plain = all - inside - sealed;
  const enclaves = nodes.filter((x) => x.enclave).length;
  return [
    `${inside} of ${all} node${all === 1 ? '' : 's'} take${all === 1 ? 's' : ''} the request and the payment sealed to ${all === 1 ? 'its' : 'their'} own key${sealed ? `, ${sealed} the request only` : ''}${plain ? `, ${plain} plain JSON inside TLS` : ''}`,
    enclaves ? `${enclaves} run${enclaves === 1 ? 's' : ''} in an enclave this computer verified, so :private has somewhere to go` : 'none runs in an enclave this computer verified, so :private would find no node yet',
    proxied ? 'requests leave through your proxy' : 'no proxy, so nodes and the RPC see your address (orrery router --proxy socks5://127.0.0.1:9050 sends it all through Tor)',
    ...(pace ? [paceClause(pace)] : []),
    'client IDs are dropped before anything leaves',
  ].join(' · ');
}

/** What one answer's request was, as it left this computer: sealed to an enclave the router verified, to the node's own
 * key, or plain JSON inside TLS; whether the payment rode inside the seal; how many bytes it was padded to before
 * sealing (its size class); the client IDs dropped from it; the way it went (your proxy, a peer's relay, a node on this
 * network, or straight from here); and the beat the answer was asked to come back on (0 for none). Every answer from
 * the router carries it in x-orrery-privacy; orrery mcp turns it into a sentence and orrery spend adds up the log. */
export type Seal = 'enclave' | 'wire' | 'plain';
export type Path = 'proxy' | 'relay' | 'lan' | 'direct';
export type Receipt = { seal: Seal | 'none'; payment: 'inside' | 'headers' | 'none'; sent: number; withheld: string[]; path: Path | 'local'; paced: number };

const SEALS: readonly Seal[] = ['enclave', 'wire', 'plain'];
const PATHS: readonly Path[] = ['proxy', 'relay', 'lan', 'direct'];

export function receiptHeader(r: Receipt): string {
  return `seal=${r.seal}; payment=${r.payment}; sent=${r.sent}; withheld=${r.withheld.length ? r.withheld.join(',') : 'none'}; path=${r.path}; paced=${r.paced}`;
}

export function parseReceipt(h: string | null | undefined): Receipt | null {
  if (!h) return null;
  const kv = new Map(h.split(';').map((p) => p.trim().split('=') as [string, string | undefined]).filter(([k, v]) => k && v !== undefined).map(([k, v]) => [k, v!.trim()]));
  const seal = kv.get('seal') as Seal, payment = kv.get('payment'), path = kv.get('path') as Path;
  const sent = Number(kv.get('sent')), paced = Number(kv.get('paced'));
  const withheld = kv.get('withheld');
  // A request the model server on this computer answered (orrery router --local) was not sealed, sent or paid.
  if ((path as string) === 'local') return (seal as string) === 'none' && payment === 'none' && sent === 0 && paced === 0 ? { seal: 'none', payment: 'none', sent: 0, withheld: [], path: 'local', paced: 0 } : null;
  if (!SEALS.includes(seal) || (payment !== 'inside' && payment !== 'headers') || !PATHS.includes(path)) return null;
  if (!Number.isInteger(sent) || sent <= 0 || !Number.isInteger(paced) || paced < 0 || withheld === undefined) return null;
  return { seal, payment, sent, withheld: withheld === 'none' ? [] : withheld.split(',').filter(Boolean), path, paced };
}

const size = (n: number) => (n >= 1024 ? `${Math.round(n / 1024)} KiB` : `${n} bytes`);

/** The receipt as one line an agent or a person can read:
 *   sealed to the node’s own key, payment inside the seal · padded to 1 KiB, so its length shows the size class and not
 *   the prompt · dropped user · through your proxy, so the node saw the proxy’s address, not yours · the answer came back
 *   one frame every 100 ms · this router logged the token counts and the price, never the prompt or the answer */
/** How long before an answer the router last checked the enclave it was sealed to, from x-orrery-enclave-checked;
 * null without one. */
export function checkedAgo(checkedAt: string | null | undefined, at: number): string | null {
  if (!checkedAt) return null;
  const t = Date.parse(checkedAt);
  if (!Number.isFinite(t)) return null;
  const s = Math.max(0, Math.round((at - t) / 1000));
  return s < 120 ? `${s} s` : `${Math.round(s / 60)} min`;
}

export function receiptSentence(r: Receipt, enclave?: string | null, checked?: string | null): string {
  if (r.path === 'local') return 'nowhere: the model server on this computer answered it, so no node, relay or proxy saw the prompt, and no channel paid for it';
  const payment = r.payment === 'inside' ? 'payment inside the seal' : 'payment in headers its host can read';
  const sealed = r.seal === 'enclave' ? `sealed to an enclave this computer verified${enclave ? ` (${enclave})` : ''}${checked ? `, last checked ${checked} before this answer` : ''}, ${payment}` : r.seal === 'wire' ? `sealed to the node’s own key, ${payment}` : 'as plain JSON inside TLS, which the node’s host can read';
  const way = r.path === 'proxy' ? 'through your proxy, so the node saw the proxy’s address, not yours'
    : r.path === 'relay' ? 'through a peer’s relay, so the node saw the relay’s address, not yours'
    : r.path === 'lan' ? 'to a node on this network, at its address here'
    : 'straight from this computer, so the node saw your address';
  return [
    sealed,
    `padded to ${size(r.sent)}, so its length shows the size class and not the prompt`,
    r.withheld.length ? `dropped ${r.withheld.join(', ')}` : 'no client IDs to drop',
    way,
    ...(r.seal === 'plain' ? [] : [r.paced > 0 ? `the answer came back one frame every ${r.paced} ms` : 'the answer came back a chunk per frame']),
    'this router logged the token counts and the price, never the prompt or the answer',
  ].join(' · ');
}
