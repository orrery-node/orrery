// A model can be listed and not run: it was removed from the model server, it no longer fits in memory, or the key to an
// API ran out. The node goes on answering for its other models, routers take this one's questions elsewhere, and nothing
// looks wrong to its owner. So after a few refusals in a row, with no answer between them, the node says it once: in the
// log, in the window of `orrery join`, to the webhook, on its page and in `provider status`. The first answer after that
// is said too.
import type { Refused, RefusalKind } from './refusal.ts';

/** This many refusals of one model in a row are no accident. */
export const IN_A_ROW = 3;

/** A model whose last questions were all turned away: how many, since when, and what kind of refusal the last one was. */
export type TurnsAway = { model: string; times: number; since: number; kind: RefusalKind };

/** A question that was too long, brought tools or came at a busy moment says nothing about the model itself. */
const SAYS_NOTHING: ReadonlySet<RefusalKind> = new Set(['too_long', 'tools', 'busy']);

export class ModelsTurnedAway {
  private readonly rows = new Map<string, TurnsAway>();

  /** Gives the row once, with the refusal that makes it worth saying. */
  refused(model: string, kind: RefusalKind, now = Date.now()): TurnsAway | null {
    if (SAYS_NOTHING.has(kind)) return null;
    const row = this.rows.get(model) ?? { model, times: 0, since: now, kind };
    this.rows.set(model, { ...row, times: row.times + 1, kind });
    return row.times + 1 === IN_A_ROW ? this.rows.get(model)! : null;
  }

  /** Whether it had been said that this model answers nobody, now that it answered. */
  answered(model: string): boolean {
    const said = (this.rows.get(model)?.times ?? 0) >= IN_A_ROW;
    this.rows.delete(model);
    return said;
  }

  list(): TurnsAway[] {
    return [...this.rows.values()].filter((r) => r.times >= IN_A_ROW).sort((a, b) => a.since - b.since);
  }
}

/** The models of a node with the ones refused in the last day first: `orrery provider check` asks a few of them. */
export function refusedFirst<M extends { id: string }>(models: readonly M[], refused: readonly Refused[], now = Date.now()): M[] {
  const lately = new Set(refused.filter((r) => now - r.at < 86_400_000 && !SAYS_NOTHING.has(r.kind)).map((r) => r.model));
  return [...models].sort((a, b) => Number(lately.has(b.id)) - Number(lately.has(a.id)));
}

/** In words, for the node's owner, null when every model answers. It is also run by the node's page, so it uses nothing
 * from outside itself. */
export function turnsAwaySentence(rows: TurnsAway[] | undefined): string | null {
  if (!rows || !rows.length) return null;
  const said = rows.slice(0, 3).map((r) => {
    const why = r.kind === 'unknown_model' ? ' It says it does not know that model.' : r.kind === 'key' ? ' It says the key is not good.' : '';
    return 'Your model server turned away the last ' + r.times + ' questions for ' + r.model + ', the first at ' + new Date(r.since).toISOString().slice(11, 16) + ' UTC.' + why;
  });
  const more = rows.length > 3 ? ' ' + (rows.length - 3) + ' more model' + (rows.length === 4 ? ' does' : 's do') + ' the same.' : '';
  return said.join(' ') + more + ' Routers ask other nodes meanwhile. orrery provider check asks your models and shows what they say.';
}

/** `orrery provider status`. */
export function turnsAwayLine(rows: TurnsAway[] | undefined): string | null {
  const said = turnsAwaySentence(rows);
  return said && `  answers nobody        ${said}`;
}

export const answersAgain = (model: string): string => `${model} answers again`;

/** The same for the notify webhook, with what changed as data. */
export function turnsAwayNotice(node: string, sentence: string, model: string, answers: boolean): { text: string; content: string; model: { node: string; model: string; answers: boolean } } {
  const line = `${node}: ${sentence}`;
  return { text: line, content: line, model: { node, model, answers } };
}
