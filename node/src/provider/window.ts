// What a node says in the window it was started in with `orrery join`: one short row for each thing this computer now has,
// and one for each thing that happens. A log keeps the whole sentences, and so does --verbose.
import { homedir } from 'node:os';
import { nodePage } from './firstanswer.ts';

/** A row's name and its text, for what a node writes to its log as a sentence. Null: nothing in the window. */
export type Short = readonly [label: string, text: string] | null;

const LABEL = 10, INDENT = LABEL + 2;

/** Grey for a row's name, green for what matters most: that the node is ready, and money that arrived. */
export type Ink = { grey(s: string): string; green(s: string): string };
export const PLAIN: Ink = { grey: (s) => s, green: (s) => s };
/** The colours of the terminal itself, so they fit a light one and a dark one. None where NO_COLOR is set. */
export const inkOf = (env: NodeJS.ProcessEnv): Ink => (env.NO_COLOR || env.TERM === 'dumb' ? PLAIN : { grey: (s) => `\x1b[90m${s}\x1b[39m`, green: (s) => `\x1b[32m${s}\x1b[39m` });

/** `text` in lines no wider than `wide`, broken between words. A word longer than that keeps its line. */
export function wrap(text: string, wide: number): string[] {
  const lines = [''];
  for (const word of text.split(' ')) {
    const last = lines[lines.length - 1];
    if (last && last.length + 1 + word.length > wide) lines.push(word);
    else lines[lines.length - 1] = last ? `${last} ${word}` : word;
  }
  return lines;
}

/** A path as it is typed: a file under this person's home folder starts with ~. */
export const tilde = (path: string, home = homedir()): string => (home && path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path);

/** One row, `columns` wide at most: broken between words, and never inside an address or a link. */
export function row(label: string, text: string, columns = 80, ink = PLAIN): string {
  const good = label === 'paid';
  return wrap(text, Math.max(30, Math.min(columns, 100) - INDENT - 1))
    .map((l, i) => `  ${i ? ' '.repeat(LABEL) : (good ? ink.green : ink.grey)(label.padEnd(LABEL))}${good ? ink.green(l) : l}`).join('\n');
}

type Served = { id: string; price: { input: number; output: number } };
const money = (units: number) => `$${(units / 1e6).toFixed(2)}`;

/** What is served and at what price: the first model by name, and how many more there are. */
export function servedText(models: Served[]): string {
  const [m] = models, more = models.length - 1;
  return `${m.id}, ${money(m.price.input)} in and ${money(m.price.output)} out per million tokens${more > 0 ? `, and ${more} more model${more === 1 ? '' : 's'}` : ''}`;
}

export type Joined = {
  models: Served[];
  listing: string;
  /** The site that paid for the listing, and how many more it pays for. */
  paidBy?: { site: string; left: number };
  tx?: string;
  /** Whether this is the network everyone sees, where the listing has a page. */
  page?: boolean;
  console: string;
  settings: string;
  wallet?: string;
  /** Whether this process keeps its Mac from going to sleep. */
  awake?: boolean;
  /** The command as this person types it. */
  typed: string;
  stay?: boolean;
  /** Whether nothing on this computer can be handed the node. */
  open?: boolean;
  lend?: boolean;
};

/** The rows of a node that is on Solana: what it serves, where it is found, and what its operator can do next. */
export function joinedRows(o: Joined, columns = 80, ink = PLAIN): string {
  const typed = tilde(o.typed);
  const listed = o.paidBy
    ? `on Solana. ${o.paidBy.site} paid${o.paidBy.left > 0 ? `, as it does for the next ${o.paidBy.left === 1 ? 'node' : `${o.paidBy.left} nodes`}` : ''}`
    : `on Solana${o.tx ? `, tx ${o.tx.slice(0, 12)}\u2026` : ''}`;
  const rows: (Short | false | undefined | '')[] = [
    ['serves', servedText(o.models)],
    ['listed', listed],
    ['page', o.page ? nodePage(o.listing) : o.listing],
    ['console', o.console],
    ['settings', tilde(o.settings)],
    o.wallet && ['cash out', `${typed} withdraw --to <your Solana address>`],
    o.stay && ['stay on', `Ctrl-C, then ${typed} join --always-on`],
    ['window', o.awake ? 'closing it or the lid stops the node. Until then this Mac stays on' : o.open ? 'closing it stops the node, and so does this computer going to sleep' : 'closing it stops the node'],
    o.lend && ['lend', `${typed} join --carry lets others in through your address`],
  ];
  return rows.filter((r): r is NonNullable<Short> => !!r).map(([l, t]) => row(l, t, columns, ink)).join('\n');
}

/** Said when routers can find the node, reach it and pay it. `ask`: how it gets its first question. */
export const readyText = (name: string, ask?: string, ink = PLAIN): string => `\n${ink.green(`${name} is ready to earn`)}\n${ask ?? 'Its first payout goes to your wallet seconds after its first paid answer'}\n`;
