// The one step between an Ollama that was just installed and a node: a model to serve. `orrery join` asks once and has
// Ollama download one that fits this computer, over the same local API the `ollama` command uses.
import { existsSync } from 'node:fs';
import { posix, win32 } from 'node:path';
import { FIRST_MODELS } from './init.ts';

const GB = 1e9;

/** The largest first model that leaves half of this computer's memory free and fits on its disk with a tenth to spare;
 * null when the disk has room for none. A free space nobody could read is no limit. */
export function modelThatFits(memoryBytes: number, freeBytes: number | null): [string, number] | null {
  const room = FIRST_MODELS.filter(([, gb]) => freeBytes === null || gb * 1.1 * GB <= freeBytes);
  return room.find(([, gb]) => gb * 2 * GB <= memoryBytes) ?? room[room.length - 1] ?? null;
}

const size = (gb: number) => `${gb} GB`;

/** Whether a model server's address is this computer. */
export const ownComputer = (url: string): boolean => /^(localhost|127(\.\d+){3}|\[::1\])$/.test(new URL(url).hostname);

/** What starts the Ollama that is installed on this computer, for when it does not answer; null when there is none. Its
 * installers leave it running, so this is one that was quit, or a Linux where the service was never turned on. */
export function ollamaStart(o: { os: string; env: NodeJS.ProcessEnv; has?: (path: string) => boolean }): string | null {
  const has = o.has ?? existsSync, win = o.os === 'win32', { join, delimiter } = win ? win32 : posix;
  if (win && o.env.LOCALAPPDATA && has(join(o.env.LOCALAPPDATA, 'Programs', 'Ollama', 'ollama app.exe'))) return 'open Ollama from the Start menu';
  if (o.os === 'darwin' && has('/Applications/Ollama.app')) return 'open -a Ollama';
  if (o.os === 'darwin' && ['/opt/homebrew/opt/ollama', '/usr/local/opt/ollama'].some(has)) return 'brew services start ollama';
  if (o.os === 'linux' && ['/etc/systemd/system/ollama.service', '/usr/lib/systemd/system/ollama.service'].some(has)) return 'sudo systemctl enable --now ollama';
  const paths = (o.env.PATH ?? o.env.Path ?? '').split(delimiter).filter(Boolean);
  return paths.some((dir) => has(join(dir, win ? 'ollama.exe' : 'ollama'))) ? 'ollama serve     in another window' : null;
}

/** Said before the question: what is here, and which model this computer would get. */
export const pullOffer = (o: { memoryBytes: number; model: string; gb: number }): string =>
  `\nOllama is running and has no model in it yet. With its ${Math.round(o.memoryBytes / 2 ** 30)} GB of memory this computer can serve ${o.model}, about ${size(o.gb)} to download.`;
export const PULL_QUESTION = 'Enter downloads it now. Or type another Ollama model, or n to do it yourself: ';

/** Said when the disk has no room for the smallest first model. */
export const noRoom = (freeBytes: number): string => {
  const [model, gb] = FIRST_MODELS[FIRST_MODELS.length - 1];
  return `\nThis disk has ${(freeBytes / GB).toFixed(1)} GB free, and the smallest model to start with, ${model}, needs about ${size(gb)}. Free some space first`;
};

/** What was typed at the question: the offered model, another one, or none. */
export function pullAnswer(typed: string, offered: string): string | null {
  const t = typed.trim().replace(/^ollama\s+(pull|run)\s+/i, '');
  if (!t || /^y(es)?$/i.test(t)) return offered;
  if (/^no?$/i.test(t)) return null;
  if (!/^\w[\w.-]*(?:[/:]\w[\w.-]*)*$/.test(t)) throw new Error(`${JSON.stringify(t.slice(0, 60))} is not a model\u2019s name. Ollama\u2019s look like ${offered}`);
  return t;
}

export type Progress = { done: number; total: number };

/** 1.9 of 4.9 GB, 39%, 24 MB/s, 2 min left. The speed is over the last stretch, and is left out until there is one. */
export function progressLine(model: string, p: Progress, bytesPerSec: number | null): string {
  const left = bytesPerSec && p.done < p.total ? (p.total - p.done) / bytesPerSec : null;
  const time = left === null ? '' : left >= 90 ? `, ${Math.round(left / 60)} min left` : `, ${Math.max(1, Math.round(left))} s left`;
  return `${model}: ${(p.done / GB).toFixed(1)} of ${(p.total / GB).toFixed(1)} GB, ${Math.floor((p.done / p.total) * 100)}%${bytesPerSec ? `, ${bytesPerSec >= 1e6 ? `${Math.round(bytesPerSec / 1e6)} MB/s` : `${Math.max(1, Math.round(bytesPerSec / 1e3))} kB/s`}` : ''}${time}`;
}

/** No word from Ollama for this long means the download is stuck: it says something every second while one goes on. */
export const PULL_SILENCE_MS = 180_000;

/** Has the Ollama at `baseUrl` (its OpenAI address, ending in /v1) download a model, and returns once it is there. The
 * parts of a model are downloaded side by side, so the progress is their sum. */
export async function pullModel(baseUrl: string, model: string, o: { onProgress?: (p: Progress) => void; fetchFn?: typeof fetch; silenceMs?: number } = {}): Promise<void> {
  const stop = new AbortController(), silence = o.silenceMs ?? PULL_SILENCE_MS;
  const quiet = () => stop.abort(new Error(`Ollama said nothing for ${Math.round(silence / 1000)} seconds`));
  let timer = setTimeout(quiet, silence);
  try {
    const r = await (o.fetchFn ?? fetch)(`${baseUrl.replace(/\/v1\/?$/, '')}/api/pull`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, stream: true }), signal: stop.signal });
    if (!r.ok || !r.body) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? `Ollama answered ${r.status}`);
    const parts = new Map<string, Progress>(), text = new TextDecoder();
    let rest = '', done = false;
    const line = (l: string) => {
      if (!l.trim()) return;
      const j = JSON.parse(l) as { status?: string; error?: string; digest?: string; total?: number; completed?: number };
      if (j.error) throw new Error(j.error);
      if (j.status === 'success') done = true;
      if (j.digest && Number.isFinite(j.total) && j.total! > 0) {
        parts.set(j.digest, { done: Math.min(j.completed ?? 0, j.total!), total: j.total! });
        o.onProgress?.([...parts.values()].reduce((a, p) => ({ done: a.done + p.done, total: a.total + p.total }), { done: 0, total: 0 }));
      }
    };
    for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
      clearTimeout(timer);
      timer = setTimeout(quiet, silence);
      const lines = (rest + text.decode(chunk, { stream: true })).split('\n');
      rest = lines.pop()!;
      lines.forEach(line);
    }
    line(rest);
    if (!done) throw new Error('Ollama ended the download before it was complete');
  } catch (e) {
    throw stop.signal.aborted ? (stop.signal.reason as Error) : e;
  } finally {
    clearTimeout(timer);
  }
}

const took = (secs: number) => (secs >= 90 ? `${Math.round(secs / 60)} min` : `${Math.max(1, Math.round(secs))} s`);

/** Shows a download as it goes: one line that is written over on a terminal, and a line for every quarter in a log. */
export function pullShown(model: string, o: { tty: boolean; write: (s: string) => void; now?: () => number }): { on: (p: Progress) => void; end: (whole?: boolean) => void } {
  const now = o.now ?? Date.now, seen: { at: number; done: number }[] = [];
  let last = -Infinity, wide = 0, quarter = 0, began: number | null = null, most = 0;
  return {
    on(p) {
      const at = now();
      began ??= at;
      most = Math.max(most, p.total);
      seen.push({ at, done: p.done });
      while (seen.length > 2 && at - seen[0].at > 10_000) seen.shift();
      const secs = (at - seen[0].at) / 1000, speed = secs >= 2 && p.done > seen[0].done ? (p.done - seen[0].done) / secs : null;
      const text = progressLine(model, p, speed);
      if (!o.tty) {
        // A model's small parts can come first: they are not a quarter of it.
        const q = p.total > 0.1 * GB ? Math.floor((p.done / p.total) * 4) : 0;
        if (q > quarter) o.write(`${text}\n`);
        quarter = Math.max(quarter, q);
        return;
      }
      if (at - last < 250 && p.done < p.total) return;
      last = at;
      o.write(`\r${text.padEnd(wide)}`);
      wide = text.length;
    },
    // `whole`: the model is here, so the line that counted says what came and how long it took.
    end(whole = false) {
      if (whole && o.tty && wide) o.write(`\r${`${model}: ${(most / GB).toFixed(1)} GB downloaded in ${took((now() - began!) / 1000)}`.padEnd(wide)}`);
      if (o.tty && wide) o.write('\n');
    },
  };
}
