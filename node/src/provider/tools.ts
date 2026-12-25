// Some models cannot call a tool where they are served: Ollama has no way to hand tools to a model whose template names
// none, vLLM wants to be started with a parser for them, llama.cpp with --jinja. Each of them turns such a request away
// whole. An agent sends its tools with every step, so a node like that would fail an agent every time, and look broken to
// routers whose plain questions it answers well. So the node says which of its models it is, on /health, and requests with
// tools go to nodes that can use them.

/** What the servers say when tools are the reason. */
const SAYS_NO_TOOLS = /does not support tools|enable-auto-tool-choice|tool-call-parser|tools? param requires|requires? --jinja|tool(s| use| calling| calls)? (is|are) not supported|does not support (function|tool) call/i;
/** How long that is believed: its owner may start the server another way, or put another model under the same name. */
export const TOOLS_FORGET_MS = 6 * 3_600_000;

/** Whether a request hands the model tools. */
export const handsTools = (body: { tools?: unknown }): boolean => Array.isArray(body.tools) && body.tools.length > 0;
export const saysNoTools = (text: string): boolean => SAYS_NO_TOOLS.test(text);

/** The models of this node that cannot use tools, as its model server said. */
export class NoTools {
  private readonly since = new Map<string, number>();

  constructor(private readonly now: () => number = Date.now) {}

  mark(model: string): void {
    this.since.set(model, this.now());
  }

  /** It answered a request with tools after all. */
  clear(model: string): void {
    this.since.delete(model);
  }

  /** Its model server went away: it may come back started another way. */
  forget(): void {
    this.since.clear();
  }

  list(): string[] {
    for (const [model, at] of this.since) if (this.now() - at > TOOLS_FORGET_MS) this.since.delete(model);
    return [...this.since.keys()].sort();
  }
}

/** What Ollama says a model can do, from /api/show: true or false, or null when it does not say. */
export function usesTools(show: unknown): boolean | null {
  const can = (show as { capabilities?: unknown } | null)?.capabilities;
  return Array.isArray(can) && can.length ? can.includes('tools') : null;
}

export const TOOLS_HELP = 'In Ollama it takes a model with the "tools" tag, in vLLM --enable-auto-tool-choice and a --tool-call-parser, in llama.cpp --jinja';

/** In words, for the node's owner: null when every model can, or nothing said otherwise. */
export function noToolsSentence(models: readonly string[] | undefined): string | null {
  if (!models?.length) return null;
  const some = models.slice(0, 4).join(', ') + (models.length > 4 ? ` and ${models.length - 4} more` : '');
  return `${some} cannot use tools in your model server, so requests that bring some, as every step of an agent does, go to other nodes. ${TOOLS_HELP}`;
}

/** `orrery provider status`. */
export function noToolsLine(models: readonly string[] | undefined): string | null {
  const said = noToolsSentence(models);
  return said && `  tools                 ${said}`;
}

/** The list as a node's /health gives it, or undefined for anything else. */
export function readNoTools(v: unknown): string[] | undefined {
  const models = Array.isArray(v) ? v.filter((m): m is string => typeof m === 'string' && m.length > 0 && m.length <= 200).slice(0, 200) : [];
  return models.length ? models : undefined;
}
