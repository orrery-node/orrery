// Task budgets: an agent names a task and gives it a dollar budget once; every request under that name draws from
// it, and the router refuses the next request when the budget is spent. With a path the book is kept on disk, so a
// restarted router still knows what each job has spent; tasks untouched for a week are dropped.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
export type Task = { budget: bigint; spent: bigint; answers: number; /** Answers sent sealed to an enclave this router verified. */ sealed: number; firstAt: number; lastAt: number;
  /** Every answer of the job goes sealed to an enclave this router verified, or is refused. Set once; nothing takes it off. */ private?: boolean;
  /** When the job was made private (ms); missing in a book written before the router kept it. */ privateAt?: number;
  /** The enclave images the job's answers may come from (lowercase hex, a measurement or its first 32 characters). Set once; nothing changes it. */ images?: string[] };

const NAME = /^[A-Za-z0-9._:\-]{1,64}$/;

/** A job named in the API key field, for tools that take a key but cannot add headers (most of them):
 * `orrery/<task>` or `orrery/<task>/<budget in dollars>`, and either one ending `/private` to make the job private.
 * Any other key means nothing to the router, as before. */
export function taskFromKey(key: string | null | undefined): { name: string; budget: string | null; private?: true } | null {
  const m = /^orrery\/([A-Za-z0-9._:\-]{1,64})(?:\/(\d+(?:\.\d+)?))?(\/private)?$/.exec((key ?? '').trim());
  return m ? { name: m[1], budget: m[2] ?? null, ...(m[3] ? { private: true as const } : {}) } : null;
}
/** The key a client sent, wherever its API puts it: `Authorization: Bearer …` (OpenAI) or `x-api-key` (Anthropic). */
export function apiKeyOf(headers: Record<string, string | string[] | undefined>): string | null {
  const a = String(headers.authorization ?? '');
  if (/^bearer /i.test(a)) return a.slice(7).trim();
  return headers['x-api-key'] ? String(headers['x-api-key']) : null;
}
/** The key that names a job: what `orrery run` hands a tool, ending /private for a job kept private. */
export const taskKey = (name: string, budget?: string | null, priv = false) => `orrery/${name}${budget ? `/${budget}` : ''}${priv ? '/private' : ''}`;
const IDLE_MS = 7 * 86_400_000;

/** When each job kept private in a router's book on disk was made private, for the jobs whose book says. */
export function privateTaskSince(path: string): Map<string, number> {
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8')) as Record<string, { private?: boolean; privateAt?: number } | null>;
    return new Map(Object.entries(raw).filter(([, t]) => t?.private === true && Number.isFinite(t.privateAt)).map(([n, t]) => [n, Number(t!.privateAt)]));
  } catch {
    return new Map();
  }
}

/** The jobs kept private in a router's book on disk, for a command that reads the book without asking the router. */
export function privateTaskNames(path: string): Set<string> {
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8')) as Record<string, { private?: boolean } | null>;
    return new Set(Object.entries(raw).filter(([, t]) => t?.private === true).map(([n]) => n));
  } catch {
    return new Set();
  }
}

export type BookJob = { name: string; budget: bigint; spent: bigint; answers: number; sealed: number; private: boolean; firstAt?: number;
  /** When the job was made private (ms), when the book says. */ privateAt?: number;
  /** The enclave images a private job is pinned to, as the router keeps them. */ images?: string[] };

/** The router's book of jobs as it is on disk, in the order the router lists it (the newest job first), for a command
 * that reads the book without asking the router. Jobs untouched for a week are left out, as the router drops them. */
export function readTaskBook(path: string, now = Date.now()): BookJob[] {
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8')) as Record<string, { budget: string; spent: string; answers: number; sealed?: number; firstAt?: number; lastAt: number; private?: boolean; privateAt?: number; images?: unknown } | null>;
    return Object.entries(raw)
      .filter(([name, t]) => NAME.test(name) && !!t && now - Number(t.lastAt) < IDLE_MS)
      .map(([name, t]) => ({ name, budget: BigInt(t!.budget), spent: BigInt(t!.spent), answers: Number(t!.answers) || 0, sealed: Number(t!.sealed ?? 0) || 0, private: t!.private === true,
        ...(t!.private === true && Number.isFinite(t!.privateAt) ? { privateAt: Number(t!.privateAt), ...(Number.isFinite(t!.firstAt) ? { firstAt: Number(t!.firstAt) } : {}) } : {}),
        ...(t!.private === true && Array.isArray(t!.images) && t!.images.length && t!.images.every((h) => typeof h === 'string' && /^[0-9a-f]{32,96}$/.test(h)) ? { images: t!.images as string[] } : {}) }))
      .reverse();
  } catch {
    return [];
  }
}

export class TaskBook {
  private tasks = new Map<string, Task>();

  constructor(private max = 1_000, private path: string | null = null, now = Date.now()) {
    if (!path || !existsSync(path)) return;
    try {
      const raw = JSON.parse(readFileSync(path, 'utf8')) as Record<string, { budget: string; spent: string; answers: number; sealed?: number; firstAt: number; lastAt: number; private?: boolean; privateAt?: number; images?: unknown }>;
      for (const [name, t] of Object.entries(raw)) if (now - t.lastAt < IDLE_MS) this.tasks.set(name, { budget: BigInt(t.budget), spent: BigInt(t.spent), answers: t.answers, sealed: Number(t.sealed ?? 0) || 0, firstAt: t.firstAt, lastAt: t.lastAt, ...(t.private === true ? { private: true, ...(Number.isFinite(t.privateAt) ? { privateAt: Number(t.privateAt) } : {}) } : {}), ...(t.private === true && Array.isArray(t.images) && t.images.length && t.images.every((h) => typeof h === 'string' && /^[0-9a-f]{32,96}$/.test(h)) ? { images: t.images as string[] } : {}) });
    } catch {
      // An unreadable book starts empty; a budget is then set again by the next request that names one.
    }
  }

  private save() {
    if (!this.path) return;
    try {
      mkdirSync(dirname(this.path), { recursive: true });
      writeFileSync(this.path, JSON.stringify(Object.fromEntries([...this.tasks.entries()].map(([n, t]) => [n, { budget: t.budget.toString(), spent: t.spent.toString(), answers: t.answers, sealed: t.sealed, firstAt: t.firstAt, lastAt: t.lastAt, ...(t.private ? { private: true, ...(t.privateAt !== undefined ? { privateAt: t.privateAt } : {}) } : {}), ...(t.images?.length ? { images: t.images } : {}) }])), null, 1));
    } catch {
      // Keeping the book on disk is a convenience; a request is never held back because it could not be written.
    }
  }

  /** Opens the task or picks it up, and returns what is left. A budget sent later can lower the first one, never raise it;
   * `priv` makes the job private, and a job once private stays so whatever later requests send. */
  open(name: string, budget: bigint | null, now = Date.now(), priv = false): { left: bigint; task: Task } {
    if (!NAME.test(name)) throw new Error('a task name is 1 to 64 letters, digits, dots, dashes, colons or underscores');
    let t = this.tasks.get(name);
    if (!t) {
      if (budget === null) throw new Error(`task ${name} has no budget yet; send x-orrery-task-budget with its first request, or write it into the API key as orrery/${name}/<dollars>`);
      if (this.tasks.size >= this.max) this.tasks.delete(this.tasks.keys().next().value as string);
      t = { budget, spent: 0n, answers: 0, sealed: 0, firstAt: now, lastAt: now, ...(priv ? { private: true, privateAt: now } : {}) };
      this.tasks.set(name, t);
      this.save();
    } else {
      const lower = budget !== null && budget < t.budget, mark = priv && !t.private;
      if (lower) t.budget = budget!;
      if (mark) {
        t.private = true;
        t.privateAt = now;
      }
      if (lower || mark) this.save();
    }
    return { left: t.budget > t.spent ? t.budget - t.spent : 0n, task: t };
  }

  /** Charges one answer to the task; `sealed` when it went sealed to an enclave this router verified. */
  spend(name: string, units: bigint, now = Date.now(), sealed = false): Task | null {
    const t = this.tasks.get(name);
    if (!t) return null;
    t.spent += units;
    t.answers += 1;
    if (sealed) t.sealed += 1;
    t.lastAt = now;
    this.save();
    return t;
  }

  /** Whether the job was made private: every answer of it sealed to an enclave this router verified, or refused. */
  isPrivate(name: string): boolean {
    return this.tasks.get(name)?.private === true;
  }

  /** Pins a job to enclave images: from now on its answers go only to enclaves that booted one of them. The first list
   * holds; the same list again changes nothing, and another one is refused. */
  pinImages(name: string, images: string[], now = Date.now()): Task {
    const t = this.tasks.get(name);
    if (!t) throw new Error(`no task ${name}`);
    const asked = [...new Set(images.map((h) => h.toLowerCase()))].sort();
    if (t.images) {
      if (t.images.length === asked.length && t.images.every((h, i) => h === asked[i])) return t;
      throw new Error(`task ${name} only goes to enclaves that booted ${t.images.join(', ')}; it cannot be pinned to other images, and nothing was sent`);
    }
    t.images = asked;
    if (!t.private) {
      t.private = true;
      t.privateAt = now;
    }
    this.save();
    return t;
  }

  /** The enclave images a job is pinned to, if it is. */
  imagesOf(name: string): string[] | undefined {
    return this.tasks.get(name)?.images;
  }

  /** When the job was made private, when the book knows. */
  privateSince(name: string): number | undefined {
    const t = this.tasks.get(name);
    return t?.private === true ? t.privateAt : undefined;
  }

  list(): (Task & { name: string })[] {
    return [...this.tasks.entries()].map(([name, t]) => ({ name, ...t })).reverse();
  }
}
