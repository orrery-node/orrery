// The provider's own page at http://127.0.0.1:<port>/ — what this node served, what routers signed for it, what is
// already redeemed on chain and what is waiting. Read from /orrery/status, which answers only on this computer.
import { sealedPathStatusSentence, type SealedPath } from './sealed-path.ts';
import type { KeyRest } from './key-rest.ts';
import { lanEarnedSentence } from '../spend.ts';
import { firstAnswerConsole, type FirstAnswer, unpaidConsole } from './firstanswer.ts';
import type { Slept } from './awake.ts';
import { turnsAwaySentence, type TurnsAway } from './turns-away.ts';
import { nextPayoutSentence, noticeSentence, payoutFailedSentence, payoutRows, type Held, type NextPayout, type NoticeSent, type PayoutSummary } from './payouts.ts';
import { enclaveReadSentence, reachSentence, type ReachNow } from './reach.ts';
import { lanAnsweredSentence, lanLastAskedSentence, lanLeaningSentence, lanSentence, listensOnlySentence } from '../lan.ts';
import { knowsSentence } from '../known.ts';
import type { ThroughState } from './through.ts';
import type { CarryState } from './carry.ts';
import { enclaveAnswersSentence, sealedOnlyStatusSentence } from './sealed-only.ts';
import { paymentInsideOnlyStatusSentence } from './payment-inside-only.ts';
import { claimStateSentence, type ClaimState } from './claim-renew.ts';
import { enclaveKeySentence, heldKeySentence, staleClaimCause } from './enclave-key.ts';
import { slotsSentence, type SlotState } from './slots.ts';
import { beginsSentence, LONG_MS, secs, type Begins } from './begins.ts';
import { walletCapSentence, type WalletCapState } from './wallet-cap.ts';
import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { NAME } from '../brand.ts';
import { consoleHead } from '../router/console.ts';

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
/** Host names that address this computer; a page that points its own domain here (DNS rebinding) still sends its own. */
const LOCAL_NAMES = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** A request from this computer, addressed to this computer. One relayed by a proxy on the same machine carries forwarding
 * headers and is not; nor is one whose Host names another domain. */
export function isLocal(req: Pick<IncomingMessage, 'headers'> & { socket: { remoteAddress?: string } }): boolean {
  if (!LOOPBACK.has(req.socket.remoteAddress ?? '')) return false;
  if (req.headers['x-forwarded-for'] || req.headers.forwarded || req.headers['x-real-ip']) return false;
  return LOCAL_NAMES.has(String(req.headers.host ?? '').replace(/:\d+$/, '').toLowerCase());
}

/** Whether a request carries the key this node keeps on its disk (console.key), by header or by ?key=. A front on the
 * same machine can make a request look local (nginx by default rewrites Host to 127.0.0.1 and adds no forwarding
 * header); it cannot read the node's disk. */
export function hasConsoleKey(req: Pick<IncomingMessage, 'headers'>, url: URL, key: string): boolean {
  const given = String(req.headers['x-orrery-console-key'] ?? url.searchParams.get('key') ?? '');
  const a = Buffer.from(given), b = Buffer.from(key);
  return a.length === b.length && b.length > 0 && timingSafeEqual(a, b);
}

/** The console with its key, for the person at this computer. */
export const consoleUrl = (port: number, key: string): string => `http://127.0.0.1:${port}/?key=${key}`;

/** The line provider start prints for its console. The key goes only to a terminal: output that is not one usually
 * lands in a log a host keeps, so that line names the command that prints the key instead. */
export function consoleLine(port: number, key: string, toTerminal: boolean, configPath: string): string {
  const at = `your console, on this computer only: http://127.0.0.1:${port}/`;
  return toTerminal ? `${at}?key=${key}` : `${at} (orrery provider console --config ${configPath} prints it with its key)`;
}

/** When what is waiting gets paid out, for the status line: by itself at the node's minimum, or at the next round once
 * it is there, or, for a node never paid out on chain, at the next round whatever the minimum (its first payout goes
 * out at once). Empty when nothing waits. */
export function payoutHint(waiting: string, minUnits: number, everySecs: number, configPath: string, firstPayout = false): string {
  const units = Math.round(Number(waiting) * 1e6);
  if (!(units > 0)) return '';
  const every = everySecs < 60 ? `${everySecs} s` : `${Math.round(everySecs / 60)} min`;
  if (firstPayout) return `  (your first payout: pays out at the next round, every ${every})`;
  if (units >= minUnits) return `  (pays out at the next round, every ${every})`;
  const min = (minUnits / 1e6).toFixed(6).replace(/0+$/, '').replace(/\.$/, '').replace(/^(\d+\.\d)$/, '$10');
  return `  (pays out by itself at $${min}; orrery provider redeem --config ${configPath} does it now)`;
}

/** The same hint from the running node's own count, which judges each channel on its own as the payout round does: two
 * channels of $0.03 are not $0.06 due, and a channel its router is closing goes out whatever it holds. */
export function nextPayoutHint(n: NextPayout, configPath: string): string {
  if (n.due === '0' && n.below === '0') return '';
  const every = n.everySecs < 60 ? `${n.everySecs} s` : `${Math.round(n.everySecs / 60)} min`;
  const min = (Number(n.floor) / 1e6).toFixed(6).replace(/0+$/, '').replace(/\.$/, '').replace(/^(\d+\.\d)$/, '$10');
  if (n.below === '0') return n.first ? `  (your first payout: pays out at the next round, every ${every})` : `  (pays out at the next round, every ${every})`;
  const week = n.maxWaitDays ? ` or after ${n.maxWaitDays === 1 ? 'a day' : `${n.maxWaitDays} days`}` : '';
  if (n.due === '0') return `  (${n.belowChannels === 1 ? '' : 'each channel '}pays out by itself at $${min}${week}; orrery provider redeem --config ${configPath} does it now)`;
  return `  ($${(Number(n.due) / 1e6).toFixed(6)} at the next round, every ${every}; $${(Number(n.below) / 1e6).toFixed(6)} waits for $${min} a channel${week})`;
}

export type OwnStatus = { provider: string; name: string; answers: number; begins?: Begins[]; noTools?: string[]; turnsAway?: TurnsAway[]; nextHash?: string; slept?: Slept | null; firstAnswer?: FirstAnswer | null; unpaid?: boolean; claim?: ClaimState | null; heldKey?: string; sealedPath?: SealedPath | null; keyRest?: KeyRest | null; enclaveReads?: ReachNow; sealedOnly?: { sealed: number; plain: number; wire: number }; paymentInsideOnly?: { inside: number; headers: number }; enclaveKeyMisses?: { count: number; last: string | null }; enclaveAnswers?: { enclave: number; wire: number; plain: number }; privateByModel?: { model: string; answers: number }[]; privateFiles?: string[]; forHolders?: { tiers: { share: number; off: number }[]; slots?: number | null; holderSlots?: number | null; models?: string[]; firstUntil?: string | null; hours?: { from: string; to: string } | null; room?: { model: string; upTo: number; others: number }[]; longer?: { model: string; upTo: number; others: number }[]; perMinute?: { holders: number; others: number } } | null; holdersOnly?: { model: string; answered: number; refused: number }[]; holdersFirst?: { until: string; answered: number; refused: number } | null; holderHours?: { from: string; to: string; answered: number; refused: number } | null; knows?: { count: number; file: string | null } | null; through?: ThroughState | null; carry?: CarryState | null; weights?: { stated: number; none: number; line: string } | null; lan?: { to: string; url: string; sent: number; at: number | null } | null; version?: string | null; payoutFailed?: { at: number; said: string } | null; signed: string; redeemed: string; waiting: string; channels: { unsigned: number }[]; recent?: { at: number }[]; refused?: Partial<Record<string, number>>; payouts?: PayoutSummary | null; manifestHash?: string; reach?: ReachNow; nextPayout?: NextPayout; wallet?: Held | null; notify?: { host: string; last: NoticeSent | null } | null; slots?: SlotState | null; walletCap?: WalletCapState | null };

/** The running node's own status, read on this computer with its key; null when no node answers on that port. Stays on
 * loopback, so it never goes through a proxy. */
/** What this node gives $OREY holders, from its own settings: its holder prices by share of the supply, that holders go
 * first when every slot is busy, the slots it keeps for them, the longer answers it gives them and the models it keeps
 * for them alone. Empty for a node
 * with no holder prices. `provider status` and the node console both say it. Self-contained: the page inlines it. */
export function nodeOffersSentence(h: { tiers: { share: number; off: number }[]; slots?: number | null; holderSlots?: number | null; models?: string[]; firstUntil?: string | null; hours?: { from: string; to: string } | null; room?: { model: string; upTo: number; others: number }[]; longer?: { model: string; upTo: number; others: number }[]; perMinute?: { holders: number; others: number } } | null | undefined): string {
  if (!h || !h.tiers || !h.tiers.length) return '';
  const parts = [h.tiers.map((t, i) => '\u2212' + t.off / 100 + '% with ' + t.share / 100 + '%' + (i === 0 ? ' of $OREY\u2019s supply' : '')).join(', ')];
  // While the node opens to holders first (holdersFirstUntil), every model it serves is theirs alone until then.
  if (h.firstUntil) {
    const d = new Date(h.firstUntil);
    const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()];
    parts.push('every model for them alone until ' + d.getUTCDate() + ' ' + month + ' ' + String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') + ' UTC');
  }
  if (h.hours) parts.push('every model for them alone from ' + h.hours.from + ' to ' + h.hours.to + ' UTC every day');
  if (h.slots) parts.push('first in line when every slot is busy' + (h.holderSlots ? ', with ' + h.holderSlots + ' of ' + h.slots + ' slots kept for them' : ''));
  if (h.room && h.room.length) parts.push(h.room.map((r) => 'prompts of up to ' + r.upTo.toLocaleString('en-US') + ' tokens in on ' + r.model + ' (' + r.others.toLocaleString('en-US') + ' for others)').join(', '));
  if (h.longer && h.longer.length) parts.push(h.longer.map((l) => 'up to ' + l.upTo.toLocaleString('en-US') + ' tokens out on ' + l.model + ' (' + l.others.toLocaleString('en-US') + ' for others)').join(', '));
  if (h.perMinute) parts.push('up to ' + h.perMinute.holders.toLocaleString('en-US') + ' requests a minute from one wallet (' + h.perMinute.others.toLocaleString('en-US') + ' for others)');
  if (h.models && h.models.length) parts.push(h.models.join(', ') + ' for them alone');
  return parts.join('; ');
}

/** The node console's sentence on the models this node keeps for $OREY holders: what each answered for holders and
 * turned away without the holder price since the node started, or nothing. Self-contained: the page inlines it. */
export function holderFirstSentence(rows: { model: string; answered: number; refused: number }[] | undefined): string {
  if (!rows || !rows.length) return '';
  return 'Kept for $OREY holders: ' + rows.map((r) => r.model + ' answered ' + r.answered + ' for holders and turned away ' + r.refused + ' without the holder price').join('; ') + ', since the node started.';
}

/** What this node's holders-first window has done since the node started: until when it is open to $OREY holders
 * first, and the requests it answered for holders and turned away without the holder price; after the window, that it
 * is open to every wallet with the same counts, or nothing when it counted none. Self-contained: the page inlines it. */
export function holdersFirstWindowSentence(w: { until: string; answered: number; refused: number } | null | undefined, now: number): string {
  if (!w || !Number.isFinite(Date.parse(w.until))) return '';
  const d = new Date(w.until);
  const when = d.getUTCDate() + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()] + ' ' + String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') + ' UTC';
  const did = 'answered ' + w.answered + ' for holders and turned away ' + w.refused + ' without the holder price';
  if (d.getTime() > now) return 'Open to $OREY holders first until ' + when + ': ' + did + ', since the node started.';
  if (!w.answered && !w.refused) return '';
  return 'Open to every wallet since ' + when + '; while $OREY holders came first it ' + did + '.';
}

/** What this node's holder hours have done since the node started: the hours of every day (UTC) it keeps every model
 * for $OREY holders, and the requests it answered for holders and turned away without the holder price in them;
 * nothing before it counted any. Self-contained: the page inlines it. */
export function holderHoursCountSentence(h: { from: string; to: string; answered: number; refused: number } | null | undefined): string {
  if (!h || typeof h.from !== 'string' || typeof h.to !== 'string' || !(h.answered > 0 || h.refused > 0)) return '';
  return 'Kept for $OREY holders from ' + h.from + ' to ' + h.to + ' UTC every day: answered ' + h.answered + ' for holders and turned away ' + h.refused + ' without the holder price in those hours, since the node started.';
}

/** Under the node console's day of earnings: the answers at its holder price, and how many came from models it keeps for
 * $OREY holders; empty when neither. Self-contained: the page inlines it. */
/** The note on an answer in the node console's list when the node let it in ahead of requests without a holder price,
 * or nothing. Self-contained: the page inlines it. */
export function nodeAheadCap(r: { ahead?: number }): string {
  return r.ahead ? ' <span class=go>ahead of ' + r.ahead + ' in line</span>' : '';
}

/** The notes on an answer in the node console's list on how its request came: sealed to the node's own key rather than
 * to its enclave key (which the list already marks sealed), and paid inside the seal, the channel and the voucher in
 * the sealed body where nothing in front of the node reads them. Nothing for what does not hold. Self-contained: the
 * page inlines it. */
export function nodeSealCap(r: { sealed?: boolean; wire?: boolean; inside?: boolean }): string {
  return (r.wire && !r.sealed ? '<span class=go>sealed to your node key</span> ' : '') + (r.inside ? '<span class=go>paid inside the seal</span> ' : '');
}

/** The note on an answer in the node console's list when the node gave it to a $OREY holder from a slot it keeps for
 * holders while every other slot was answering, or nothing. Self-contained: the page inlines it. */
export function nodeKeptSlotCap(r: { keptSlot?: boolean }): string {
  return r.keptSlot ? ' <span class=go>kept slot, the rest full</span>' : '';
}

/** The note on an answer in the node console's list when a $OREY holder went straight back into the place this node
 * kept for them since their last step, or nothing. Self-contained: the page inlines it. */
export function nodePlaceCap(r: { placeResumed?: boolean }): string {
  return r.placeResumed ? ' <span class=go>back in its kept place</span>' : '';
}

/** The note on an answer in the node console's list when a router asked this node first because it tied at the top of
 * the route and its operator holds $OREY, or nothing. Self-contained: the page inlines it. */
export function nodeTiebreakCap(r: { tiebreak?: boolean }): string {
  return r.tiebreak ? ' <span class=go>won a tie on your $OREY</span>' : '';
}

/** The note on an answer in the node console's list when the node let a $OREY holder run it past the tokens out it
 * gives everyone else on that model (holderMaxOutput), or nothing. Self-contained: the page inlines it. */
export function nodeLongerCap(r: { outputTokens: number; longerThan?: number }): string {
  return r.longerThan && r.outputTokens > r.longerThan ? ' <span class=go>' + r.outputTokens.toLocaleString('en-US') + ' tokens out for a holder, ' + r.longerThan.toLocaleString('en-US') + ' for others</span>' : '';
}

/** The note on an answer in the node console's list when the node took a $OREY holder's prompt past the context it
 * gives everyone else on that model (holderContext), or nothing. Self-contained: the page inlines it. */
export function nodeRoomierCap(r: { inputTokens: number; roomierThan?: number }): string {
  return r.roomierThan && r.inputTokens > r.roomierThan ? ' <span class=go>' + r.inputTokens.toLocaleString('en-US') + ' tokens in for a holder, ' + r.roomierThan.toLocaleString('en-US') + ' for others</span>' : '';
}

export function nodeHeldNote(e: { holders?: { answers: number; line: string }; holdersOnly?: { answers: number; line: string }; firstWindow?: { answers: number; line: string }; keptSlot?: { answers: number; line: string }; placeResumed?: { answers: number; line: string }; holderAsked?: { answers: number; line: string }; tiebreak?: { answers: number; line: string }; roomier?: { answers: number; line: string }; longer?: { answers: number; line: string } }): string {
  const given = e.holders && e.holders.answers ? e.holders.line : '';
  const first = given ? given.charAt(0).toUpperCase() + given.slice(1) + '.' : '';
  const slot = e.keptSlot && e.keptSlot.answers ? e.keptSlot.line : '';
  const back = e.placeResumed && e.placeResumed.answers ? e.placeResumed.line : '';
  const kept = e.holdersOnly && e.holdersOnly.answers ? e.holdersOnly.line : '';
  const early = e.firstWindow && e.firstWindow.answers ? e.firstWindow.line : '';
  const won = e.holderAsked && e.holderAsked.answers ? e.holderAsked.line : '';
  const tie = e.tiebreak && e.tiebreak.answers ? e.tiebreak.line : '';
  const roomier = e.roomier && e.roomier.answers ? e.roomier.line : '';
  const longer = e.longer && e.longer.answers ? e.longer.line : '';
  return [first, won, slot, back, kept, early, tie, roomier, longer].filter((x) => x).join(' ');
}

export async function readOwnStatus(port: number, key: string): Promise<OwnStatus | null> {
  const r = await fetch(`http://127.0.0.1:${port}/orrery/status`, { headers: { 'x-orrery-console-key': key } }).catch(() => null);
  return r?.ok ? ((await r.json()) as OwnStatus) : null;
}

/** The node's own count of the last 24 hours, from /orrery/earnings (its log of answers), with the key; null when no
 * node answers. A restart does not reset it, as it does `answers since start`. */
export async function readOwnDay(port: number, key: string): Promise<{ answers: number; usd: string; paced?: number; kinds?: { key: string; answers: number; usd: string }[] } | null> {
  const r = await fetch(`http://127.0.0.1:${port}/orrery/earnings?since=24h`, { headers: { 'x-orrery-console-key': key } }).catch(() => null);
  const j = r?.ok ? ((await r.json().catch(() => null)) as { total?: { answers?: number; usd?: string }; paced?: number; kinds?: { key: string; answers: number; usd: string }[] } | null) : null;
  return typeof j?.total?.answers === 'number' && typeof j.total.usd === 'string' ? { answers: j.total.answers, usd: j.total.usd, ...(typeof j.paced === 'number' ? { paced: j.paced } : {}), ...(j.kinds ? { kinds: j.kinds } : {}) } : null;
}

/** "  last 24 h             1,312 answers, $0.038912 billed, 1,040 sent paced", or "no answers". The paced count is
 * the answers routers asked to have on the hidden beat (pace.ts); it is left out while there are none. */
/** Of the answers in the window, how many routers paid inside the seal: "12 of 12 answers", or "9 of 12 answers; the rest
 * named their channel in headers your host can read (routers before 0.1.16)". The words after "paid inside the seal: " in
 * provider earnings and in the node console; empty with no answers. */
export function paidInsideLine(p: { answers: number; inside: number } | null | undefined): string {
  if (!p || !p.answers) return '';
  return p.inside + ' of ' + p.answers + ' answer' + (p.answers === 1 ? '' : 's') + (p.inside < p.answers ? '; the rest named their channel in headers your host can read (routers before 0.1.16)' : '');
}

/** The console's sentence under the day's earnings: how many of the answers went out paced (pace.ts). */
export function pacedSentence(paced: number, answers: number): string {
  return `${paced.toLocaleString('en-US')} of the ${answers.toLocaleString('en-US')} answer${answers === 1 ? '' : 's'} went out on the hidden beat, one 4 KiB frame a beat, as the routers that sent them asked.`;
}

export function dayLine(t: { answers: number; usd: string; paced?: number }): string {
  return `  last 24 h             ${t.answers ? `${t.answers.toLocaleString('en-US')} answer${t.answers === 1 ? '' : 's'}, $${t.usd} billed${t.paced ? `, ${t.paced.toLocaleString('en-US')} sent paced` : ''}` : 'no answers'}`;
}

/** "  by kind (24 h)        chat 22, $0.000418 · embeddings 6, $0.000006 · rerank 4, $0.000004"; null when the node
 * did only one kind of work in the day. */
export function kindsLine(kinds: { key: string; answers: number; usd: string }[] | undefined): string | null {
  if (!kinds || kinds.length < 2) return null;
  return `  by kind (24 h)        ${kinds.map((k) => `${k.key} ${k.answers.toLocaleString('en-US')}, $${k.usd}`).join(' · ')}`;
}

export type OwnMonth = { day: string; answers: number; billed: string; payouts: number; paid: string };

/** This UTC month so far from the node's own books (/orrery/books, kept days included), with the key; null when no
 * node answers. */
export async function readOwnMonth(port: number, key: string): Promise<OwnMonth | null> {
  const r = await fetch(`http://127.0.0.1:${port}/orrery/books?since=1d`, { headers: { 'x-orrery-console-key': key } }).catch(() => null);
  const j = r?.ok ? ((await r.json().catch(() => null)) as { month?: OwnMonth } | null) : null;
  return j?.month && typeof j.month.answers === 'number' ? { day: j.month.day, answers: j.month.answers, billed: j.month.billed, payouts: j.month.payouts, paid: j.month.paid } : null;
}

/** "  this month (UTC)      1,312 answers, $0.038912 billed; 3 payouts, $0.120000 to your wallet", or "nothing yet". */
export function monthLine(m: OwnMonth): string {
  return `  this month (UTC)      ${m.answers || m.payouts ? `${m.answers.toLocaleString('en-US')} answer${m.answers === 1 ? '' : 's'}, $${m.billed} billed; ${m.payouts} payout${m.payouts === 1 ? '' : 's'}, $${m.paid} to your wallet` : 'nothing yet'}`;
}

/** The page that asks for the key: a local visit to the console without it. Says where the address is, not the key. */
export function consoleKeyPage(): string {
  return `${consoleHead(`${NAME} provider`, 'Provider console')}
<main><div><h1><span>Your node.</span> This page needs its key.</h1><p class="lede">Open the address the node printed when it started, or run <code>orrery provider console --config provider.json</code> to print it again; it ends in ?key=. The key is in console.key in the node’s folder, so only someone who can read that folder can read this page.</p></div></main></body></html>`;
}

export function providerConsolePage(): string {
  return `${consoleHead(`${NAME} provider`, 'Provider console')}
<main>
<div><h1><span>Your node.</span> Every answer, paid by the router that asked.</h1><p class="lede">Each answer comes back with a running total the router signed. Redeem pays the latest total on chain straight to your wallet, with nothing taken out. This page answers only on this computer.</p><p class="lede" id="reach" hidden></p><p class="lede" id="lan" hidden></p><p class="lede" id="knows" hidden></p><p class="lede" id="weights" hidden></p><p class="lede" id="sealedonly" hidden></p><p class="lede" id="private" hidden></p><p class="lede" id="claim" hidden></p><p class="lede" id="heldkey" hidden></p><p class="lede" id="sealedpath" hidden></p><p class="lede" id="enclavereads" hidden></p><p class="lede" id="keymiss" hidden></p><p class="lede" id="payinonly" hidden></p><p class="lede" id="offers" hidden></p><p class="lede" id="holderfirst" hidden></p><p class="lede" id="firstwindow" hidden></p><p class="lede" id="hourcount" hidden></p></div>
<div class="stats" id="sum"></div>
<p class="lede" id="fees" hidden></p>
<section><h2>Recent answers, latest 12</h2><div class="wrap"><table><thead><tr><th>time</th><th>model</th><th>channel</th><th>tokens</th><th>earned</th><th>note</th></tr></thead><tbody id="recent"></tbody></table></div><p class="lede" id="begins" hidden></p><p class="lede" id="slots" hidden></p><p class="lede" id="walletcap" hidden></p></section>
<section><div class="pay"><h2>Payouts to your wallet, latest 12</h2><button class="check" id="check" type="button" hidden>Check against the chain</button></div><div class="wrap"><table><thead><tr><th>time</th><th>paid out</th><th>channels</th><th>transaction</th><th>on chain</th></tr></thead><tbody id="payouts"></tbody></table></div><p class="lede" id="turnsaway" hidden></p><p class="lede" id="failed" hidden></p><p class="lede" id="first" hidden></p><p class="lede" id="next" hidden></p><p class="lede" id="notice" hidden></p><p class="lede" id="checked" hidden></p><p class="lede" id="copied" hidden></p></section>
<section><h2>Last 24 hours, by model (billed)</h2><div class="wrap"><table><thead><tr><th>model</th><th>answers</th><th>tokens in</th><th>tokens out</th><th>billed</th></tr></thead><tbody id="earn"></tbody></table></div><p class="lede" id="sealedearn" hidden></p><p class="lede" id="paidinside" hidden></p><p class="lede" id="kinds" hidden></p><p class="lede" id="paced" hidden></p><p class="lede" id="lanearn" hidden></p><p class="lede" id="holders" hidden></p></section>
<section><div class="pay"><h2>Your books by day (UTC), last 7 days</h2><a class="check" id="csv" href="#" download="orrery-books.csv">Download 90 days as CSV</a></div><div class="wrap"><table><thead><tr><th>day</th><th>answers</th><th>billed</th><th>payouts</th><th>paid out</th></tr></thead><tbody id="days"></tbody></table></div><p class="lede" id="month" hidden></p></section>
<section id="cardsec" hidden><div class="pay"><h2>This month, as a card</h2><button class="check" id="cardsave" type="button">Download PNG</button></div><canvas id="card" width="2400" height="1260" style="display:block;width:100%;height:auto;border:1px solid var(--line);border-radius:14px"></canvas></section>
<section><h2>Channels</h2><div class="wrap"><table><thead><tr><th>channel</th><th>deposit</th><th>signed to you</th><th>redeemed</th><th>waiting</th><th>unsigned answers</th></tr></thead><tbody id="ch"></tbody></table></div></section>
</main><script>
const K={headers:{'x-orrery-console-key':new URLSearchParams(location.search).get('key')||''}};
document.getElementById('csv').href='/orrery/books?since=90d&format=csv&key='+encodeURIComponent(K.headers['x-orrery-console-key']);
const reachSentence=${reachSentence.toString()};
const payoutRows=${payoutRows.toString()};
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const nextPayoutSentence=${nextPayoutSentence.toString()};
const payoutFailedSentence=${payoutFailedSentence.toString()};
const pacedSentence=${pacedSentence.toString()};
const paidInsideLine=${paidInsideLine.toString()};
const lanEarnedSentence=${lanEarnedSentence.toString()};
const noticeSentence=${noticeSentence.toString()};
const firstAnswerConsole=${firstAnswerConsole.toString()};
const turnsAwaySentence=${turnsAwaySentence.toString()};
const unpaidConsole=${unpaidConsole.toString()};
const lanSentence=${lanSentence.toString()};
const lanAnsweredSentence=${lanAnsweredSentence.toString()};
const lanLeaningSentence=${lanLeaningSentence.toString()};
const lanLastAskedSentence=${lanLastAskedSentence.toString()};
const listensOnlySentence=${listensOnlySentence.toString()};
const knowsSentence=${knowsSentence.toString()};
const sealedOnlyStatusSentence=${sealedOnlyStatusSentence.toString()};
const paymentInsideOnlyStatusSentence=${paymentInsideOnlyStatusSentence.toString()};
const enclaveAnswersSentence=${enclaveAnswersSentence.toString()};
const claimStateSentence=${claimStateSentence.toString()};
const heldKeySentence=${heldKeySentence.toString()};
const staleClaimCause=${staleClaimCause.toString()};
const enclaveKeySentence=${enclaveKeySentence.toString()};
const sealedPathStatusSentence=${sealedPathStatusSentence.toString()};
const enclaveReadSentence=${enclaveReadSentence.toString()};
const nodeOffersSentence=${nodeOffersSentence.toString()};
const holderFirstSentence=${holderFirstSentence.toString()};
const holdersFirstWindowSentence=${holdersFirstWindowSentence.toString()};
const holderHoursCountSentence=${holderHoursCountSentence.toString()};
const nodeHeldNote=${nodeHeldNote.toString()};
const nodeAheadCap=${nodeAheadCap.toString()};
const nodeSealCap=${nodeSealCap.toString()};
const nodeKeptSlotCap=${nodeKeptSlotCap.toString()};
const nodePlaceCap=${nodePlaceCap.toString()};
const nodeTiebreakCap=${nodeTiebreakCap.toString()};
const nodeLongerCap=${nodeLongerCap.toString()};
const nodeRoomierCap=${nodeRoomierCap.toString()};
const walletCapSentence=${walletCapSentence.toString()};
const LONG_MS=${LONG_MS};const secs=${secs.toString()};const beginsSentence=${beginsSentence.toString()};
const slotsSentence=${slotsSentence.toString()};
const checked={};
let cardMonth='';
function drawCard(m,node){const c=document.getElementById('card'),x=c.getContext('2d'),v=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim(),W=1200,H=630,P=64;x.setTransform(c.width/W,0,0,c.height/H,0,0);
cardMonth=m.day;const name=new Date(m.day+'-01T00:00:00Z').toLocaleString('en-US',{month:'long',year:'numeric',timeZone:'UTC'}),paid=Number(m.payouts)>0;
x.fillStyle=v('--bg')||'#000';x.fillRect(0,0,W,H);x.textBaseline='alphabetic';
x.font="500 26px 'Geist Mono',monospace";x.fillStyle=v('--fg2');x.textAlign='left';const right=name+' so far (UTC)',room=W-2*P-(x.measureText(right).width||0)-40;let left='orrery node'+(node?' · '+node:'');while(left.length>14&&(x.measureText(left).width||0)>room)left=left.slice(0,-2)+'…';x.fillText(left,P,P+22);x.textAlign='right';x.fillStyle=v('--fg3');x.fillText(right,W-P,P+22);x.textAlign='left';
x.font="500 132px 'Instrument Sans',sans-serif";x.fillStyle=v('--fg');x.fillText('$'+(paid?m.paid:m.billed),P-6,P+250);
x.font="400 34px 'Instrument Sans',sans-serif";x.fillStyle=v('--fg2');x.fillText(paid?'paid out to my wallet in '+m.payouts+' payout'+(m.payouts===1?'':'s')+', for '+Number(m.answers).toLocaleString('en-US')+' answer'+(m.answers===1?'':'s'):'billed for '+Number(m.answers).toLocaleString('en-US')+' answer'+(m.answers===1?'':'s')+'; the first payout goes out once it adds up',P,P+318);
if(paid){x.font="500 44px 'Instrument Sans',sans-serif";x.fillStyle=v('--green');x.fillText('each answer paid on its own, $'+m.billed+' billed',P,P+400);}
x.font="400 22px 'Geist Mono',monospace";x.fillStyle=v('--fg3');x.fillText("from my node's own books, on my machine",P,H-P);x.textAlign='right';x.fillText('0% taken in between',W-P,H-P);x.textAlign='left';}
document.getElementById('cardsave').onclick=()=>document.getElementById('card').toBlob(b=>{if(!b)return;const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='orrery-node-'+(cardMonth||'month')+'.png';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);});
document.getElementById('check').onclick=async()=>{const b=document.getElementById('check'),l=document.getElementById('checked');b.disabled=true;b.textContent='Reading the chain…';
try{const c=await (await fetch('/orrery/payouts/check',K)).json();for(const r of c.rows)if(r.state!=='unchecked')checked[r.tx]={state:r.state,units:r.units};l.textContent=c.line?c.line+' (checked '+new Date().toISOString().slice(11,19)+' UTC)':'';l.hidden=!c.line;tick();}
catch(e){l.textContent='The RPC did not answer. Try again in a moment.';l.hidden=false;}b.disabled=false;b.textContent='Check against the chain';};
document.getElementById('payouts').onclick=async(ev)=>{const b=ev.target.closest&&ev.target.closest('button.tx');if(!b)return;const tx=b.dataset.tx,c=document.getElementById('copied');
try{await navigator.clipboard.writeText(tx);c.textContent='Copied the whole transaction ('+tx.slice(0,12)+'…). Paste it into any Solana explorer to see the payout there.';}
catch(e){c.textContent='The whole transaction, to look up on any Solana explorer: '+tx;}c.hidden=false;};
async function tick(){try{const s=await (await fetch('/orrery/status',K)).json();
const hv=document.querySelector('.here');if(hv&&s.version)hv.textContent='Provider console · orrery-node '+s.version;document.getElementById('sum').innerHTML='<div><b>'+s.answers+'</b><span class=cap>answers since start</span></div><div><b class=go>$'+esc(s.signed)+'</b><span class=cap>signed to you</span></div><div><b>$'+esc(s.redeemed)+'</b><span class=cap>redeemed on chain</span></div><div><b class=sig>$'+esc(s.waiting)+'</b><span class=cap>waiting to redeem</span></div>'
+(s.wallet?'<div title="after the last payout, read from the chain’s record of tx '+esc(s.wallet.tx)+'"><b class=go>$'+(Number(s.wallet.units)/1e6).toFixed(6)+'</b><span class=cap>in your wallet, per the chain</span></div>':'');
document.getElementById('sum').className=s.wallet?'stats five':'stats';
document.getElementById('recent').innerHTML=s.recent.slice(0,12).map(r=>'<tr><td>'+new Date(r.at).toLocaleTimeString()+'</td><td>'+esc(r.model)+'</td><td>'+esc(r.channel.slice(0,8))+'</td><td>'+r.inputTokens+'+'+r.outputTokens+'</td><td class=go>$'+esc(r.cost)+'</td><td>'+(r.sealed?'<span class=go>sealed</span> ':'')+nodeSealCap(r)+(r.off?'<span class=go>holder −'+(r.off/100)+'%</span>':'')+nodeRoomierCap(r)+nodeLongerCap(r)+nodePlaceCap(r)+nodeTiebreakCap(r)+nodeKeptSlotCap(r)+nodeAheadCap(r)+'</td></tr>').join('')||'<tr class=empty><td colspan=6>No answers yet. Routers find you through your listing on chain.</td></tr>';
if(s.payouts)s.payouts.checked=Object.assign({},s.payouts.checked,checked);document.getElementById('payouts').innerHTML=payoutRows(s.payouts);document.getElementById('check').hidden=!(s.payouts&&s.payouts.recent.length);
const fa=s.firstAnswer,fi=document.getElementById('first');fi.textContent=s.unpaid?unpaidConsole(s.provider):firstAnswerConsole(fa,Date.now());fi.hidden=!fi.textContent;const ta=turnsAwaySentence(s.turnsAway)||'',te=document.getElementById('turnsaway');te.textContent=ta;te.hidden=!ta;const pf=payoutFailedSentence(s.payoutFailed),pe=document.getElementById('failed');pe.textContent=pf;pe.hidden=!pf;const nx=nextPayoutSentence(s.nextPayout),ne=document.getElementById('next');ne.textContent=nx;ne.hidden=!nx;const no=document.getElementById('notice');no.textContent=s.notify?'Payout notices go '+noticeSentence(s.notify.host,s.notify.last,Date.now())+'.':'';no.hidden=!s.notify;
const rs=reachSentence(s.reach,Date.now()),re=document.getElementById('reach');re.textContent=rs;re.hidden=!rs;const ls=[lanSentence(s.lan,Date.now()),lanAnsweredSentence(s.lan),lanLeaningSentence(s.lan),lanLastAskedSentence(s.lan,Date.now()),listensOnlySentence(s.lan)].filter(Boolean).join(' '),le=document.getElementById('lan');le.textContent=ls;le.hidden=!ls;const ks=knowsSentence(s.knows),ke=document.getElementById('knows');ke.textContent=ks;ke.hidden=!ks;const wl=s.weights&&s.weights.line?'Weights: '+s.weights.line+'.':'',we=document.getElementById('weights');we.textContent=wl;we.hidden=!wl;const so=sealedOnlyStatusSentence(s.sealedOnly),soe=document.getElementById('sealedonly');soe.textContent=so?'Sealed only: '+so+'.':'';soe.hidden=!so;const pio=paymentInsideOnlyStatusSentence(s.paymentInsideOnly),pioe=document.getElementById('payinonly');pioe.textContent=pio?'Payment inside only: '+pio+'.':'';pioe.hidden=!pio;const pa=enclaveAnswersSentence(s.enclaveAnswers),pae=document.getElementById('private');pae.textContent=pa?'Private inference: '+pa+'.':'';pae.hidden=!pa;const cs=claimStateSentence(s.claim,Date.now()),cse=document.getElementById('claim');cse.textContent=cs?'Enclave claim on chain: '+cs+'.':'';cse.hidden=!cs;const hk=heldKeySentence(s.heldKey,s.claim),hke=document.getElementById('heldkey');hke.textContent=hk?'Holds key: '+hk+'.':'';hke.hidden=!hk;const km=enclaveKeySentence(s.enclaveKeyMisses,Date.now(),s.claim),kme=document.getElementById('keymiss');kme.textContent=km?'Enclave key: '+km+'.':'';kme.hidden=!km;const sp=sealedPathStatusSentence(s.sealedPath),spe=document.getElementById('sealedpath');spe.textContent=sp?'Sealed prompts '+sp+'.':'';spe.hidden=!sp;const er=enclaveReadSentence(s.enclaveReads,Date.now()),ere=document.getElementById('enclavereads');ere.textContent=er;ere.hidden=!er;const os=nodeOffersSentence(s.forHolders),oe=document.getElementById('offers');oe.textContent=os?'What this node gives $OREY holders: '+os+'.':'';oe.hidden=!os;const hf=holderFirstSentence(s.holdersOnly),he=document.getElementById('holderfirst');he.textContent=hf;he.hidden=!hf;const fw=holdersFirstWindowSentence(s.holdersFirst,Date.now()),fe=document.getElementById('firstwindow');fe.textContent=fw;fe.hidden=!fw;const hc=holderHoursCountSentence(s.holderHours),hce=document.getElementById('hourcount');hce.textContent=hc;hce.hidden=!hc;
const bg=document.getElementById('begins'),begins=beginsSentence(s.begins);bg.textContent=begins?'Begins in '+begins+'.':'';bg.hidden=!begins;const sl=document.getElementById('slots');sl.textContent=s.slots?'Slots: '+slotsSentence(s.slots)+'. When every slot is answering, the next free one goes to the largest holder discount.':'';sl.hidden=!s.slots;const wc=document.getElementById('walletcap');wc.textContent=s.walletCap?'Requests per wallet: '+walletCapSentence(s.walletCap)+'.':'';wc.hidden=!s.walletCap;
try{const e=await (await fetch('/orrery/earnings?since=24h',K)).json();const fe=document.getElementById('fees');fe.textContent=e.fees?'Fee money for payouts: '+e.fees.line+'.':'';fe.className=e.fees&&e.fees.low?'lede stop':'lede';fe.hidden=!e.fees;document.getElementById('earn').innerHTML=e.total.answers?[...e.rows,{...e.total,key:'total'}].map(r=>'<tr><td>'+esc(r.key)+'</td><td>'+r.answers+'</td><td>'+Number(r.inputTokens).toLocaleString('en-US')+'</td><td>'+Number(r.outputTokens).toLocaleString('en-US')+'</td><td class=go>$'+esc(r.usd)+'</td></tr>').join(''):'<tr class=empty><td colspan=5>Nothing served in the last 24 hours.</td></tr>';const sb=e.sealed&&e.sealed.line,sbe=document.getElementById('sealedearn');sbe.textContent=sb?'Private inference billed: '+sb+'.':'';sbe.hidden=!sb;const pi=paidInsideLine(e.paidInside),pie=document.getElementById('paidinside');pie.textContent=pi?'Paid inside the seal: '+pi+'.':'';pie.hidden=!pi;const ho=document.getElementById('holders'),hl=nodeHeldNote(e);ho.textContent=hl;ho.hidden=!hl;const kd=document.getElementById('kinds'),ks=(e.kinds||[]);kd.textContent=ks.length>1?'By kind of work: '+ks.map(k=>k.key+' '+k.answers+' answer'+(k.answers===1?'':'s')+', $'+k.usd).join(' · ')+'.':'';kd.hidden=!(ks.length>1);const pc=document.getElementById('paced');pc.textContent=e.paced?pacedSentence(e.paced,e.total.answers):'';pc.hidden=!e.paced;const la=document.getElementById('lanearn');la.textContent=e.network?lanEarnedSentence(e.network.answers,e.network.usd,e.total.answers,e.network.held,e.network.saved):'';la.hidden=!la.textContent;}catch(err){}
try{const b=await (await fetch('/orrery/books?since=7d',K)).json();const mo=document.getElementById('month');mo.textContent=b.month&&b.month.line?b.month.line+'.':'';mo.hidden=!(b.month&&b.month.line);document.getElementById('days').innerHTML=b.rows.length?[...b.rows,b.total].map(r=>'<tr><td>'+esc(r.day)+'</td><td>'+Number(r.answers).toLocaleString('en-US')+'</td><td>$'+esc(r.billed)+'</td><td>'+Number(r.payouts)+'</td><td class=go>$'+esc(r.paid)+'</td></tr>').join(''):'<tr class=empty><td colspan=5>Nothing served or paid out in the last 7 days.</td></tr>';const cs=document.getElementById('cardsec');if(b.month&&b.month.answers){drawCard(b.month,s.name);cs.hidden=false;}else cs.hidden=true;}catch(err){}
document.getElementById('ch').innerHTML=s.channels.map(c=>'<tr><td>'+esc(c.channel.slice(0,8))+'</td><td>$'+esc(c.deposit)+'</td><td class=go>$'+esc(c.signed)+'</td><td>$'+esc(c.redeemed)+'</td><td class=sig>$'+esc(c.waiting)+'</td><td>'+c.unsigned+'</td></tr>').join('')||'<tr class=empty><td colspan=6>None yet. A router opens one with its first request.</td></tr>';
}catch(e){}}tick();setInterval(tick,2000);
</script></body></html>`;
}
