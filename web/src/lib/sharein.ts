// Something shared to Orrery from another app on the phone: words somebody marked, a photo, a PDF. Android hands it to the
// site the person keeps on their phone by posting it to an address of that site. A worker on the phone (public/app-take.js)
// is in charge of that one address, so the post never leaves the phone: the worker holds on to it, opens the question box,
// and the box asks for it here. What it asks the computers of the network is sealed as always.

/** The address the phone posts to, and all the worker is in charge of. */
export const TAKE = '/app/take';
export const WORKER = '/app-take.js';
/** How the question box is opened when something came, and when it did not. */
export const SHARED = '#shared';
export const NOT_SHARED = '#not-shared';

/** What the phone is told it may hand over (see appmanifest.ts). */
export const SHARE_TARGET = {
  action: TAKE,
  method: 'POST' as const,
  enctype: 'multipart/form-data' as const,
  params: {
    title: 'title',
    text: 'text',
    url: 'url',
    files: [{ name: 'files', accept: ['image/*', 'application/pdf', 'text/plain', 'text/csv', 'text/markdown', 'message/rfc822', 'application/json', 'application/zip', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.txt', '.csv', '.md', '.eml', '.json', '.har', '.zip', '.docx'] }],
  },
};

/** As it came from the phone. */
export type Came = { title?: unknown; text?: unknown; url?: unknown; files?: unknown };
/** What it is to the question box: files, a message somebody got, the words of a page, or only a link. */
export type Shared = { files: File[] } | { message: string } | { words: string; name: string } | { link: string };

/** Up to here words are taken for a message somebody got, and the first thing to ask is who it is from. */
export const MESSAGE = 1_500;
export const NAME = 'What you shared';
const LINK = /^https?:\/\/\S+$/i;
const said = (x: unknown): string => (typeof x === 'string' ? x.trim() : '');

/** Sorts what came. Android puts a link into the words and leaves its own field for it empty. */
export function sorted(came: Came | null): Shared | null {
  const files = Array.isArray(came?.files) ? came.files.filter((f): f is File => f instanceof File && f.size > 0) : [];
  if (files.length) return { files };
  const title = said(came?.title), text = said(came?.text), url = said(came?.url);
  const words = [text, url && !text.includes(url) ? url : ''].filter(Boolean).join('\n');
  // A browser shares a page as its title and its address, in any of the three.
  const links = words.split(/\s+/).filter((x) => LINK.test(x)), rest = words.split(/\s+/).filter((x) => !LINK.test(x)).join(' ');
  if (links.length === 1 && (!rest || rest === title)) return { link: links[0]! };
  if (!words) return title ? (LINK.test(title) ? { link: title } : { message: title }) : null;
  return words.length <= MESSAGE ? { message: words } : { words, name: title.replace(/\s+/g, ' ').slice(0, 80).trim() || NAME };
}

export const ONLY_A_LINK = 'Only the link came, and this site opens no pages. Mark the words you mean on that page, then share those.';
export const DID_NOT_COME = 'That didn\u2019t arrive. Your phone no longer had the part of Orrery that takes it in, so it came to our server, which threw it away unread. That part is back now: share it once more and it stays on your phone.';
export const GONE = 'What you shared is gone again. A phone holds it for a minute at most. Share it once more.';

type Port = { onmessage: ((e: { data: unknown }) => void) | null };
type Worker = { postMessage(said: string, ports: unknown[]): void };
type Registration = { active: Worker | null };
type Workers = { register(at: string, o: { scope: string }): Promise<unknown>; getRegistration(at: string): Promise<Registration | undefined> };
type Page = { location: Pick<Location, 'hash' | 'pathname' | 'search'>; history: Pick<History, 'state' | 'replaceState'> };
type With = { workers?: Workers; channel?: () => { port1: Port; port2: unknown }; page?: Page; wait?: number };

const workersHere = (): Workers | undefined => (typeof navigator === 'undefined' ? undefined : (navigator.serviceWorker as unknown as Workers | undefined));

/** Puts the worker on this phone, for its one address. Where a browser has none, or won\u2019t, nothing else is any different. */
export async function ready(workers = workersHere()): Promise<boolean> {
  try {
    if (!workers) return false;
    await workers.register(WORKER, { scope: TAKE });
    return true;
  } catch {
    return false;
  }
}

/** What was shared, once, when this page was opened with it. The address loses the mark. `null` when there is nothing to hand
 * on, and a line that says why when something should have been there. */
export async function shared({ workers = workersHere(), channel = () => new MessageChannel() as unknown as { port1: Port; port2: unknown }, page = window, wait = 4_000 }: With = {}): Promise<{ it: Shared } | { says: string } | null> {
  const { hash, pathname, search } = page.location;
  if (hash !== SHARED && hash !== NOT_SHARED) return null;
  page.history.replaceState(page.history.state, '', pathname + search);
  if (hash === NOT_SHARED) return { says: DID_NOT_COME };
  const worker = (await workers?.getRegistration(TAKE).catch(() => undefined))?.active;
  if (!worker) return { says: GONE };
  const came = await new Promise<Came | null>((done) => {
    const { port1, port2 } = channel(), late = setTimeout(() => done(null), wait);
    port1.onmessage = (e) => { clearTimeout(late); done(e.data as Came | null); };
    worker.postMessage('what was shared', [port2]);
  });
  const it = sorted(came);
  return it ? { it } : { says: GONE };
}
