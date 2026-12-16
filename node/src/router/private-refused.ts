/** Requests that had to go sealed to an enclave this router verified, and found none serving their model, so nothing
 * was sent: a :private model name, a private job or agent, --private-only, or a request --seal-secrets or --seal-words
 * sealed. Counted by model since the router started, in memory only; a job pinned to enclave images that no verified
 * enclave booted is its own refusal and is not counted here. */
export type RefusedRow = {
  model: string;
  refused: number;
  /** When the last one was refused. */
  lastAt: string;
  /** What the router answered the last one with. */
  last: string;
  /** The nodes in an enclave this router verified that serve the model now: where the same request would go today. */
  servedNow: string[];
};

const KEEP = 50;

/** What a request refused for want of a verified enclave can reach instead: the models a :private prompt reaches now on
 * the enclaves that passed this router's check, sorted, the first eight named in the line and all of them in models. */
export function privateReach(models: Iterable<string>): { models: string[]; line: string } {
  const all = [...new Set(models)].filter(Boolean).sort();
  if (!all.length) return { models: all, line: "no enclave on this router's map has passed its check, so a :private prompt can reach no model yet" };
  const shown = all.slice(0, 8);
  return { models: all, line: `models a :private prompt can reach now: ${shown.join(', ')}${all.length > shown.length ? ` and ${all.length - shown.length} more` : ''}` };
}

export class PrivateRefusals {
  private by = new Map<string, { refused: number; lastAt: number; last: string }>();

  note(model: string, said: string, at = Date.now()) {
    const was = this.by.get(model);
    this.by.delete(model);
    this.by.set(model, { refused: (was?.refused ?? 0) + 1, lastAt: at, last: said.slice(0, 1000) });
    if (this.by.size > KEEP) this.by.delete(this.by.keys().next().value!);
  }

  get total() {
    let n = 0;
    for (const r of this.by.values()) n += r.refused;
    return n;
  }

  rows(servedNow: (model: string) => string[]): RefusedRow[] {
    return [...this.by.entries()]
      .map(([model, r]) => ({ model, refused: r.refused, lastAt: new Date(r.lastAt).toISOString(), last: r.last, servedNow: servedNow(model) }))
      .sort((a, b) => b.refused - a.refused || b.lastAt.localeCompare(a.lastAt) || a.model.localeCompare(b.model));
  }
}

const list = (names: string[]) => (names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
const nodes = (names: string[]) => (names.length <= 2 ? list(names) : `${names[0]} and ${names.length - 1} more`);

/** The line under the Enclaves panel and at the end of `orrery enclaves`: how many requests that had to go sealed found
 * no verified enclave for their model since the router started, by model, and which of those models one serves now.
 * Empty when there were none. */
export function privateRefusedLine(rows: Pick<RefusedRow, 'model' | 'refused' | 'servedNow'>[]): string {
  if (!rows.length) return '';
  const total = rows.reduce((n, r) => n + r.refused, 0);
  const shown = rows.slice(0, 5).map((r) => `${r.model} (${r.refused})`);
  const more = rows.length > 5 ? `, and ${rows.length - 5} more model${rows.length - 5 === 1 ? '' : 's'}` : '';
  const head = `Since this router started, ${total.toLocaleString('en-US')} request${total === 1 ? '' : 's'} that had to go sealed found no verified enclave serving ${total === 1 ? 'its' : 'their'} model, so nothing was sent: ${shown.join(', ')}${more}.`;
  const now = rows.filter((r) => r.servedNow.length);
  const still = rows.filter((r) => !r.servedNow.length);
  const one = rows.length === 1;
  if (!now.length) return `${head} ${one ? 'No verified enclave serves it yet.' : 'None of them has a verified enclave yet.'}`;
  const where = now.slice(0, 5).map((r) => `${r.model} at ${nodes(r.servedNow)}`);
  if (!still.length) return `${head} A verified enclave serves ${one ? 'it' : 'each of them'} now (${where.join(', ')}), so the same request would be sealed today.`;
  return `${head} A verified enclave serves ${list(where)} now; ${list(still.slice(0, 5).map((r) => r.model))} still ${still.length === 1 ? 'has' : 'have'} none.`;
}
