// How long a model thinks before it answers is for whoever asks and pays to say. Apps say it with `reasoning_effort`, a
// field of OpenAI's chat API, and most model servers read it. Some turn the whole request away over it: Ollama for a model
// that cannot think, others for a word they do not know. Then the node asks once more without it, and leaves it out from
// there on, so a request that says how long to think is answered wherever one that does not would be.

export const EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
export type Effort = (typeof EFFORTS)[number];

/** The word itself, or null for anything else: a node hands its model server words it knows and nothing besides. */
export const effortOf = (v: unknown): Effort | null => EFFORTS.find((e) => e === v) ?? null;

/** The same from a command line, where anything else is a slip worth a word. */
export function effortIn(typed: string | undefined): Effort {
  const e = effortOf(typed?.trim().toLowerCase());
  if (!e) throw new Error(`--effort says how long the model thinks before it answers: low, medium or high`);
  return e;
}

/** What a server says when that word is the reason it refused. */
const OVER_IT = /reasoning|\bthink(ing)?\b/i;
export const refusesEffort = (status: number, text: string): boolean => (status === 400 || status === 422) && OVER_IT.test(text);

/** How long a refusal is believed: the owner may put another model under the same name. */
export const EFFORT_FORGET_MS = 6 * 3_600_000;

/** Which words the model server behind a node does not take, for which of its models. */
export class NoEffort {
  private readonly since = new Map<string, number>();

  constructor(private readonly now: () => number = Date.now) {}

  mark(model: string, effort: Effort): void {
    this.since.set(`${effort} ${model}`, this.now());
  }

  has(model: string, effort: Effort): boolean {
    const at = this.since.get(`${effort} ${model}`);
    return at !== undefined && this.now() - at <= EFFORT_FORGET_MS;
  }

  /** Its model server went away, and may come back started another way. */
  forget(): void {
    this.since.clear();
  }
}
