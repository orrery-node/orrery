// orrery router --keep none: what a router leaves on this computer's disk about the requests it carries. By default
// it keeps a log of the answers it paid for (model, node, token counts, price; never a prompt or an answer), the
// requests no node answered, its task budgets and a count of what each node was sent. With --keep none it writes none
// of that and counts in memory instead, until it stops. Its channels are kept either way: they hold the money.

/** Whether --keep asks for nothing to be kept. It takes only `none`; left out, the router keeps its records. */
export function keepNoneFrom(v: string | undefined): boolean {
  if (v === undefined || v === '') return false;
  if (v === 'none') return true;
  throw new Error(`--keep takes none: the router then writes no record of requests to disk (got ${v})`);
}

/** Said when a router that keeps nothing starts. */
export const KEEP_NONE_LINE = 'keeping nothing about requests: no answer, price, task or count of what each node was sent is written to disk; spend, task budgets and agent caps count in memory until the router stops, and its channels are still kept, since they hold your money';

/** How many answers, and how many unanswered requests, a router that keeps nothing holds in memory for its spend. */
export const KEPT_IN_MEMORY = 10_000;
