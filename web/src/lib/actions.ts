// Server only. 'Ask from any post' as a Solana Action: the rules a blink client reads at /actions.json, and the card it
// unfurls from GET /api/actions/ask, where a visitor picks a model and types a question. The card is built from the
// node list the site already keeps; nothing here reads the chain.

export const ACTION_VERSION = '2.4';
/** Solana mainnet as a CAIP-2 chain id: the first 32 characters of its genesis hash. */
export const SOLANA_MAINNET = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';

/** The headers every Actions response carries, so a blink client on any site can read it. */
export const ACTION_HEADERS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PUT,OPTIONS',
  'access-control-allow-headers': 'Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids',
  'access-control-expose-headers': 'X-Action-Version, X-Blockchain-Ids',
  'x-action-version': ACTION_VERSION,
  'x-blockchain-ids': SOLANA_MAINNET,
};

/** A link to the try page unfurls as the ask card; the try page itself stays what a browser opens. */
export const ACTIONS_RULES = { rules: [{ pathPattern: '/try', apiPath: '/api/actions/ask' }, { pathPattern: '/api/actions/**', apiPath: '/api/actions/**' }] };

export const QUESTION_MAX = 2_000;
export const MODEL_OPTIONS_MAX = 8;

export type AskModel = { id: string; nodes: number };
/** What the card needs of a node from the site's node list (a RelayEntry has it). */
export type ActionEntry = { address: string; manifest: { models: { id: string; kind?: string; holdersOnly?: true; holdersFirstUntil?: string }[] } | null };

/** The chat models a blink can ask: each with how many nodes serve it, most served first, then by name. A model a node
 * keeps for $OREY holders (for good, or for now) counts only at the nodes that do not, since a blink asks as any wallet. */
export function askModels(entries: ActionEntry[], now = Date.now(), max = MODEL_OPTIONS_MAX): AskModel[] {
  const nodes = new Map<string, Set<string>>();
  for (const e of entries) for (const m of e.manifest?.models ?? []) {
    if (m.kind !== undefined && m.kind !== 'chat') continue;
    if (m.holdersOnly) continue;
    if (m.holdersFirstUntil && Date.parse(m.holdersFirstUntil) > now) continue;
    const at = nodes.get(m.id) ?? new Set<string>();
    at.add(e.address);
    nodes.set(m.id, at);
  }
  return [...nodes].map(([id, at]) => ({ id, nodes: at.size })).sort((a, b) => b.nodes - a.nodes || a.id.localeCompare(b.id)).slice(0, max);
}

/** How long until the rest of a deposit is back, in words, from the program's close grace. */
export function graceWords(secs: number): string {
  if (secs === 3_600) return 'about an hour';
  if (secs < 5_400) return `about ${Math.max(1, Math.round(secs / 60))} minutes`;
  return `about ${Math.round(secs / 3_600)} hours`;
}

type Parameter = { type: 'select' | 'textarea'; name: string; label: string; required: true; options?: { label: string; value: string; selected?: true }[]; pattern?: string; patternDescription?: string };
export type ActionCard = {
  type: 'action';
  icon: string;
  title: string;
  description: string;
  label: string;
  disabled?: true;
  error?: { message: string };
  links?: { actions: { type: 'transaction'; label: string; href: string; parameters: Parameter[] }[] };
};

/** The card a blink unfurls: one model picker, one question, one button. With no model to ask, the card says so and
 * its button is off. */
export function askCard(o: { site: string; models: AskModel[]; graceSecs: number | null }): ActionCard {
  const icon = new URL('/og.jpg', o.site).toString();
  const title = 'Ask an open model, paid per answer';
  const rest = o.graceSecs && o.graceSecs > 0 ? `the rest goes back to your wallet on its own ${graceWords(o.graceSecs)} later` : 'the rest goes back to your wallet on its own after the channel closes';
  const description = `Pick a model and ask. One signature opens a payment channel to a node that serves it, with a small deposit. The node is paid only what it bills, and ${rest}.`;
  if (!o.models.length) return { type: 'action', icon, title, description, label: 'Ask', disabled: true, error: { message: 'No node serves a chat model right now.' } };
  return {
    type: 'action',
    icon,
    title,
    description,
    label: 'Ask',
    links: {
      actions: [{
        type: 'transaction',
        label: 'Ask',
        href: '/api/actions/ask?model={model}&question={question}',
        parameters: [
          { type: 'select', name: 'model', label: 'Model', required: true, options: o.models.map((m, i) => ({ label: `${m.id} (${m.nodes} node${m.nodes === 1 ? '' : 's'})`, value: m.id, ...(i === 0 ? { selected: true as const } : {}) })) },
          { type: 'textarea', name: 'question', label: 'Your question', required: true, pattern: `^[\\s\\S]{1,${QUESTION_MAX}}$`, patternDescription: `Up to ${QUESTION_MAX.toLocaleString('en-US')} characters` },
        ],
      }],
    },
  };
}
