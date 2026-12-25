// A node whose model server is a gateway passes the question it opened on to a server the gateway picks. OpenRouter can
// be told to pick only among servers that store neither the prompt nor the answer (its "zero data retention"
// endpoints), one request at a time. init writes that for a gateway, and provider check says when it is missing.
import type { CheckLine } from './check.ts';

type Cfg = { upstream: { baseUrl: string; body?: Record<string, unknown> } };

/** The fields that make the gateway ask only servers that keep nothing. */
export const KEEPS_NOTHING = { zdr: true, data_collection: 'deny' } as const;

export function isGateway(baseUrl: string): boolean {
  try {
    return /(^|\.)openrouter\.ai$/i.test(new URL(baseUrl).hostname);
  } catch {
    return false;
  }
}

/** The line provider check shows for a node behind a gateway; null for one that asks its own model server. */
export function keepsNothingLine(cfg: Cfg): CheckLine | null {
  if (!isGateway(cfg.upstream.baseUrl)) return null;
  const p = cfg.upstream.body?.provider as { zdr?: unknown } | undefined;
  if (p?.zdr === true) return { ok: true, what: 'who keeps a copy', detail: 'OpenRouter passes each question only to servers it lists as storing neither the question nor the answer' };
  return { ok: null, what: 'who keeps a copy', detail: 'OpenRouter may pass a question to a server that stores it. To ask only servers that store neither the question nor the answer, put "body": { "provider": { "zdr": true } } under upstream in provider.json and start the node again' };
}
