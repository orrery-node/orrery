// `orrery join`: a computer with a model server on it becomes a node, in one command. What it says on the way, and what
// it decides; the steps themselves are the ones `wallet new`, `provider init`, `register` and `start` take (cli.ts).
import { privateAddress } from '../address.ts';
import { CARRY_GB_PER_DAY, CARRY_NODES } from './carry.ts';
import type { ListingState } from './check.ts';
import { FIRST_MODELS, NoUpstream, type Found } from './init.ts';
import { nodePage } from './firstanswer.ts';
import { modelThatFits, noRoom } from './pull.ts';

/** Where routers will find this node, when the operator said: the address it has, or the node it is reached through.
 * Nothing said, and the node looks for one that carries others itself (pickCarrier). */
export function joinWay(o: { publicUrl?: string; through?: string }): { publicUrl?: string; through?: string } {
  if (o.publicUrl && o.through) throw new Error('--public-url is the address of a computer others can reach, --through is for one they cannot: give one of the two');
  return o.publicUrl ? { publicUrl: o.publicUrl } : o.through ? { through: o.through } : {};
}

/** What a first model is chosen by: this computer's memory, and the free space on its disk when that could be read.
 * `pulls`: `orrery join` can have Ollama download it itself. `start`: what starts the Ollama that is installed here. */
export type Room = { memoryBytes: number; freeBytes?: number | null; pulls?: boolean; start?: string | null };

/** Said when there is no model to serve yet: what to do on this computer, by its memory. `server` is one that answers and
 * has no model in it. */
export function modelAsk(server: string | null, o: Room): string {
  const fits = modelThatFits(o.memoryBytes, o.freeBytes ?? null), [model, gb] = fits ?? FIRST_MODELS[FIRST_MODELS.length - 1], pull = `ollama pull ${model}`;
  const wait = 'Leave this open: it goes on by itself once the model is there';
  const full = fits ? '' : `${noRoom(o.freeBytes!)}\n`;
  if (server) return `${server === 'Ollama' ? full : ''}\n${server} is running and has no model in it yet. ${server === 'Ollama' ? `In another window:\n\n  ${pull}     about ${gb} GB\n` : 'Load one in it.\n'}\n${wait}`;
  const others = 'vLLM, llama.cpp, LM Studio and SGLang do as well, each on its usual port, and --upstream <url> takes a server anywhere';
  const nothing = `A node serves a model, and nothing on this computer does yet.${o.start ? ' Ollama is installed here and does not run.' : ''}`;
  if (o.pulls && fits) return [
    `\n${nothing} One thing to do:\n`,
    `  ${o.start ?? 'install Ollama (ollama.com) and open it'}\n`,
    `Leave this open. Once Ollama runs, this has it download ${model}, about ${gb} GB, which leaves at least half of your ${Math.round(o.memoryBytes / 2 ** 30)} GB of memory free, and goes on by itself. ${others}`,
  ].join('\n');
  return [
    `${full}\n${nothing} With its ${Math.round(o.memoryBytes / 2 ** 30)} GB of memory:\n`,
    `  1. ${o.start ?? 'install Ollama (ollama.com) and open it'}`,
    `  2. in another window: ${pull}     about ${gb} GB\n`,
    `${wait}. ${others}`,
  ].join('\n');
}

/** Waits until this computer serves a model, and says once what is missing: first a server, then a model in it. `pull` is
 * asked once when that server is an Ollama without one, and tells whether a model was downloaded. */
export async function modelServer(find: () => Promise<Found>, o: Room & { say: (line: string) => void; everyMs?: number; brief?: boolean; pull?: (baseUrl: string) => Promise<boolean> }): Promise<Found> {
  let asked: string | null | undefined, pulled = false;
  for (;;) {
    try {
      const found = await find();
      if (asked !== undefined && !(o.brief && pulled)) o.say(`${found.name} serves ${found.models[0]} now. Going on`);
      return found;
    } catch (e) {
      if (!(e instanceof NoUpstream)) throw e;
      const again = e.server === asked;
      asked = e.server;
      if (!again && e.server === 'Ollama' && o.pull && (pulled = await o.pull(e.baseUrl!))) continue;
      if (!again) o.say(modelAsk(e.server, { ...o, pulls: !!o.pull }));
    }
    await new Promise((r) => setTimeout(r, o.everyMs ?? 3_000));
  }
}

/** A listed node asked whether it carries others: how many more it takes, and how long its answer took from here. */
export type CarrierSeen = { name: string; url: string; ms: number; room: number };

/** The nodes on Solana that have an address of their own to lend: one that is reached through another has none. */
export const mayCarry = (endpoint: string): boolean => !/\/n\/[^/]+\/?$/.test(endpoint);

/** The node this one will be reached through: of those with room, the one that answered fastest from this computer. */
export function pickCarrier(seen: (CarrierSeen | null)[]): CarrierSeen | null {
  return seen.filter((c): c is CarrierSeen => !!c && c.room > 0).sort((a, b) => a.ms - b.ms)[0] ?? null;
}

/** Said when a carrier was found, or when no listed node takes another. */
export const carrierLine = (c: CarrierSeen, asked: number): string => `asked ${asked} node${asked === 1 ? '' : 's'} on Solana for a way in: ${c.name} is ${c.ms} ms away and carries ${c.room} more, so this one is reached through it. It passes on sealed bytes and reads none of them`;
export const NO_CARRIER = 'no node on Solana carries another right now. If this computer can be reached from outside, give its address with --public-url https://\u2026; if you know a node that carries others, name it with --through https://\u2026';

/** The name a node is listed under when nobody chose one: the start of its wallet's address, so two are told apart. */
export const joinName = (typed: string | undefined, wallet: string): string => typed?.trim() || `Node ${wallet.slice(0, 4)}`;

const sol = (lamports: number) => (Math.ceil(lamports / 100_000) / 10_000).toFixed(4);

/** What the wallet needs before the node can be listed, in lamports: the listing's rent, the transaction's fee, the fee
 * money the same transaction sends to the node's key, and the least Solana lets an account hold: a transaction that
 * would leave less than that in the wallet is refused. */
export const joinNeed = (o: { rent: number; fund: number; keep: number }): number => o.rent + 10_000 + o.fund + o.keep;

/** The address as a phone wallet reads it from a QR code, with the amount already filled in (Solana Pay). */
export const payAddress = (wallet: string, lamports: number): string => `solana:${wallet}?amount=${sol(lamports)}`;

/** The one thing that is asked of the operator: some SOL, once, and what each part of it is for. */
export function joinAsk(o: { wallet: string; need: number; have: number; fund: number; keep: number; qr?: string }): string {
  const left = Math.max(0, o.need - o.have);
  return [
    '',
    `Send ${sol(left)} SOL to this node\u2019s wallet and it goes live by itself:`,
    '',
    `  ${o.wallet}`,
    ...(o.qr ? ['', ...o.qr.split('\n').map((l) => `  ${l}`), ''] : ['']),
    `${o.have > 0 ? `It has ${sol(o.have)} SOL already. ` : ''}${sol(o.need - o.fund - o.keep)} SOL is the rent of its listing on Solana, paid once; ${sol(o.fund)} SOL goes to the node\u2019s key for the fees of its payouts; ${sol(o.keep)} SOL stays in the wallet, the least Solana lets one hold. No USDC, nothing to stake.`,
    'Waiting for it. You can stop this and run it again: it goes on from here.',
  ].join('\n');
}

/** Said as SOL arrives. */
export const joinShort = (have: number, need: number): string => (have >= need ? `${sol(have)} SOL is there. Listing the node` : `${sol(have)} SOL is there; ${sol(need - have)} SOL more and it goes live`);

/** What to do about the listing of this wallet: list it, bring it up to date, or leave it. A wallet lists one node, so
 * one that already lists another node's key is not touched. */
export function joinListing(on: { nodeKey: string } | null, state: ListingState, me: { nodeKey: string; wallet: string }): { act: 'list' | 'update' | 'none' } | { problem: string } {
  if (!on) return { act: 'list' };
  if (on.nodeKey !== me.nodeKey) return { problem: `the wallet ${me.wallet} already lists another node, and a wallet lists one. Start that one with orrery provider start --config <its provider.json>, or give this computer a wallet of its own: orrery join --wallet <file> --config <another provider.json>` };
  return { act: state === 'listed' ? 'none' : 'update' };
}

/** Said where nothing on the computer can be handed the node (`--always-on` is for a Mac and Linux). */
export const STAY_OPEN = 'closing this window stops it, and so does this computer going to sleep: leave the window open, and turn sleep off in the power settings';

/** Said once the node is on Solana. `typed` is the command as this person types it; `stay` offers to keep it on, and
 * `open` is for a computer that cannot be asked to; `ask` is how a node just listed gets its first question;
 * `wallet` is the file of the wallet it is paid to; `page` is for a node on the network everyone sees. */
export function joinedLines(o: { listing: string; page?: boolean; tx?: string; config: string; wallet?: string; typed?: string; stay?: boolean; open?: boolean; lend?: boolean; ask?: string }): string[] {
  const typed = o.typed ?? 'orrery';
  return [
    ...(o.tx ? [`listed on Solana: ${o.listing}  tx ${o.tx}`] : []),
    ...(o.ask ? [o.ask] : []),
    ...(o.page ? [`whether the network reaches it, from your phone too: ${nodePage(o.listing)}`] : []),
    `its settings and prices are in ${o.config}. To start it again: ${typed} join`,
    ...(o.wallet ? [`what it earns is paid in USDC to ${o.wallet}. To send it on to a wallet of yours: ${typed} withdraw --to <its Solana address>`] : []),
    ...(o.stay ? [`closing this window stops it. To keep it on, after a restart too: Ctrl-C, then ${typed} join --always-on`] : []),
    ...(o.open ? [STAY_OPEN] : []),
    ...(o.lend ? [lendLine(typed)] : []),
  ];
}

/** The part of a node's settings that decides whether its address can be lent to nodes that have none. */
export type Lending = { publicUrl?: string; through?: string; carry?: unknown };

/** Whether this node has an address it could lend and does not lend yet: one of its own, that routers reach over HTTPS.
 * `local` is a network on this computer, where every address is a plain one. */
export const couldLend = (c: Lending, local = false): boolean => !!c.publicUrl && !c.through && !c.carry && (local || (c.publicUrl.startsWith('https://') && !privateAddress(c.publicUrl)));

/** Said to an operator whose node has an address, once it is up. */
export const lendLine = (typed: string): string =>
  `most computers at home have no address, and this node has one. ${typed} join --carry lends it to up to ${CARRY_NODES} of them, ${CARRY_GB_PER_DAY} GB a day at most. What passes is sealed to the node it is for, and it pays you nothing: it is how the next node gets in`;

/** Why `--carry` cannot be turned on with these settings, or null. */
export const lendProblem = (c: Lending): string | null =>
  c.through ? `--carry lends a node\u2019s address, and this one has none: it is reached through ${new URL(c.through).host}`
    : !c.publicUrl ? '--carry lends a node\u2019s address: give this one\u2019s with --public-url'
    : null;

/** The settings with lending on or off. Limits that are there already stay. */
export function lendSettings<T extends Lending>(c: T, on: boolean): T {
  if (on) return { ...c, carry: c.carry || true };
  const { carry: _, ...rest } = c;
  return rest as T;
}
