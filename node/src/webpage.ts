// A question about a page on the web: this computer opens the page, as a browser would, and reads the words in it. The
// model gets the words with the question and never the address, which can have a name or a password in it. The site that has
// the page sees a visit, and nothing of a question.
import { privateAddress } from './address.ts';
import { letters } from './mail.ts';
import { fetchPeer } from './proxy.ts';
import { NotRead, wordsIn } from './shelf.ts';

/** An address that stands on its own, and not in a sentence. */
export const isAddress = (a: string): boolean => /^https?:\/\/[^\s/]+\S*$/i.test(a) && URL.canParse(a);

const MOST = 8_000_000, HOPS = 5, WAIT_MS = 20_000, FEW = 200;
export interface Webpage { /** Whose page it is, as its address says. */ host: string; title: string; text: string }

/** A page's words for a question: its title goes first when they do not begin with it. */
export const wordsOf = (p: Webpage): string => (p.title && !p.text.slice(0, 400).includes(p.title) ? `${p.title}\n\n${p.text}` : p.text);

/** The words of one page, or an error with a whole sentence of what to do instead: `instead` when it cannot be read, `part`
 * when it is too long. */
export async function pageAt(address: string, { get = fetchPeer, instead: how = 'Open it in your browser, copy its words and pipe them in instead', part = 'Save the part you mean as text and pipe it in' }: { get?: typeof fetchPeer; instead?: string; part?: string } = {}): Promise<Webpage> {
  let at = new URL(address), r: Response;
  const cookies = new Map<string, string>(), signal = AbortSignal.timeout(WAIT_MS);
  for (let hop = 0; ; hop++) {
    const host = at.host;
    try {
      r = await get(at.href, { redirect: 'manual', signal, timeoutMs: WAIT_MS, headers: { accept: 'text/html,application/xhtml+xml,application/pdf,text/plain;q=0.9,*/*;q=0.5', 'accept-language': 'en,*;q=0.5', 'user-agent': 'Mozilla/5.0 (compatible; orrery-node; one page, for the person who asked)', ...(cookies.size ? { cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; ') } : {}) } });
    } catch (e) {
      if (e instanceof NotRead) throw e;
      const why = signal.aborted ? `did not answer within ${WAIT_MS / 1_000} seconds` : `could not be reached (${((e as Error).cause as Error | undefined)?.message ?? (e as Error).message})`;
      throw new Error(`${host} ${why}`);
    }
    const to = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null;
    if (!to) break;
    await r.body?.cancel().catch(() => {});
    if (hop === HOPS || !URL.canParse(to, at)) throw new Error(`${host} sends on from one address to the next and never shows the page. ${how}`);
    const next = new URL(to, at);
    if (!/^https?:$/.test(next.protocol)) throw new Error(`${host} sends on to ${next.protocol}, which is no page`);
    // Whoever brings a `get` of its own says there which addresses it goes to.
    if (get === fetchPeer && privateAddress(next.href) && !privateAddress(at.href)) throw new Error(`${host} sends on to ${next.host}, which is on this computer or in its own network. If that is the page you mean, give its address`);
    if (next.host !== at.host) cookies.clear();
    // Some sites ask for their own cookie back before they show a page. It is kept for this one visit.
    else for (const c of r.headers.getSetCookie()) { const m = /^([^=;\s]+)=([^;]*)/.exec(c); if (m) cookies.set(m[1]!, m[2]!); }
    at = next;
  }
  const host = at.host.replace(/^www\./, '');
  if (r.status !== 200) throw new Error(`${host} answered ${r.status}${r.status === 401 || r.status === 403 ? ', as it does to somebody who is not signed in or to a program' : r.status === 404 ? ': there is no such page' : ''}. ${r.status === 404 ? 'Check the address' : how}`);
  const bytes = await upTo(r, MOST).catch((e: Error) => { throw new Error(signal.aborted ? `${host} did not send all of the page within ${WAIT_MS / 1_000} seconds` : `${host}: ${e.message}`); });
  if (!bytes) throw new Error(`the page at ${host} is longer than ${MOST / 1_000_000} MB. ${part}`);
  const type = r.headers.get('content-type') ?? '';
  if (/^(?:image|audio|video|font)\//i.test(type)) throw new Error(`${host} has ${type.startsWith('image') ? 'a picture' : `a file of the kind ${type.split(';')[0]}`} there, with no words to read`);
  const head = bytes.subarray(0, 2_048).toString('latin1'), html = /html/i.test(type) || (!/^(?:application\/pdf|text\/(?:plain|markdown|csv))/i.test(type) && /^<(?:!doctype html|html|head|title|meta|body|main|div|h1|p)\b/i.test(pastRemarks(head)));
  if (!html) {
    const text = (await wordsIn(bytes).catch((e: Error) => { throw new Error(`what ${host} has there ${e.message}. ${how}`); })).trim();
    if (!text) throw new Error(`what ${host} has there has no words in it to read`);
    // What a file is called is a piece of its address, so it gets no title.
    return { host, title: '', text };
  }
  const charset = /charset\s*=\s*["']?([\w-]+)/i.exec(type)?.[1] ?? /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(head)?.[1] ?? 'utf-8';
  let words: TextDecoder;
  try { words = new TextDecoder(charset); } catch { words = new TextDecoder(); }
  const said = pageWords(words.decode(bytes));
  if (said.text.length < FEW) throw new Error(`the page at ${host} has ${said.text ? 'hardly any' : 'no'} words in it before a browser runs it. ${how}`);
  return { host, ...said };
}

/** The beginning of a file without the space and the comments that stand in front. */
function pastRemarks(s: string): string {
  for (;;) {
    s = s.trimStart();
    const end = s.startsWith('<!--') ? s.indexOf('-->', 4) : -1;
    if (end < 0) return s;
    s = s.slice(end + 3);
  }
}

async function upTo(r: Response, most: number): Promise<Buffer | null> {
  const parts: Uint8Array[] = [];
  let n = 0;
  if (r.body) for await (const p of r.body as unknown as AsyncIterable<Uint8Array>) {
    if ((n += p.length) > most) return null;
    parts.push(p);
  }
  return Buffer.concat(parts);
}

const EMPTY = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
/** Read past to their end, whatever stands in them. */
const RAW = new Set(['script', 'style', 'svg', 'template', 'noscript', 'object', 'iframe', 'canvas', 'math', 'textarea', 'select']);
/** What stands around a page and is the same on every other one of the site. */
const AROUND = new Set(['nav', 'footer', 'aside', 'button', 'dialog', 'menu']);
const APART = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'table', 'pre', 'section', 'article', 'figure', 'dl']);
const LINE = new Set(['br', 'div', 'tr', 'ul', 'ol', 'dt', 'dd', 'hr', 'header', 'address', 'main', 'form', 'figcaption', 'details', 'summary', 'fieldset', 'label', 'option']);
const HIDDEN = /display\s*:\s*none|visibility\s*:\s*hidden|(?:^|[;\s])opacity\s*:\s*0(?!\.?\d*[1-9])|font-size\s*:\s*0(?![.\d]*[1-9])/i;
const BANNER = /\b(?:cookie|consent|gdpr|onetrust|didomi|newsletter-popup)/i;

/** Where a tag ends: not at a ">" inside its quotes. */
function tagEnd(s: string, from: number): number {
  let q = '';
  for (let i = from + 1; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === q) q = ''; } else if (c === '>') return i;
    else if (c === '"' || c === '\'') q = s[i - 1] === '=' || /\s/.test(s[i - 1]!) ? c : '';
  }
  return -1;
}
const attr = (tag: string, name: string): string => { const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag); return m ? m[1] ?? m[2] ?? m[3] ?? '' : ''; };

/** As deep as a browser nests tags. */
const DEEP = 512;

/** What a page of HTML says to whoever reads it: its own words, without the menus around them, and without what it hides.
 * Every letter is gone over a set number of times, whatever the page is made of: nothing else runs here meanwhile. */
export function pageWords(html: string): { title: string; text: string } {
  const low = html.toLowerCase(), all: string[] = [], own: string[] = [], open: { tag: string; unseen: boolean; main: boolean; pre: boolean }[] = [];
  const last = html.lastIndexOf('>'), depth = new Map<string, number>();
  let at = 0, title = '', untitled = false, stray = 0;
  const shut = (to: number): void => { while (open.length > to) { const { tag } = open.pop()!; depth.set(tag, depth.get(tag)! - 1); } };
  const now = () => open.at(-1) ?? { tag: '', unseen: false, main: false, pre: false };
  const put = (s: string): void => { all.push(s); if (now().main) own.push(s); };
  const say = (s: string): void => { if (s && !now().unseen) put(letters(now().pre ? s : s.replace(/\s+/g, ' '))); };
  while (at < html.length) {
    const lt = html.indexOf('<', at);
    if (lt < 0) { say(html.slice(at)); break; }
    say(html.slice(at, lt));
    if (html.startsWith('<!--', lt)) { const end = html.indexOf('-->', lt + 4); if (end < 0) break; at = end + 3; continue; }
    if (lt > last) { say(html.slice(lt)); break; }
    const m = /^<(\/?)([a-z][\w:-]*|!|\?)/i.exec(html.slice(lt, lt + 64));
    if (!m) { say('<'); at = lt + 1; continue; }
    // A quote that nobody closed would hide the rest of the page, so such a tag ends at the next ">".
    let end = stray < 8 ? tagEnd(html, lt) : -1;
    if (end < 0) { stray++; end = html.indexOf('>', lt); }
    const tag = m[2]!.toLowerCase(), whole = html.slice(lt, Math.min(end + 1, lt + 4_000));
    at = end + 1;
    if (m[1]) {
      if (depth.get(tag)) { if ((APART.has(tag) || LINE.has(tag)) && !now().unseen) put('\n'); shut(open.findLastIndex((o) => o.tag === tag)); }
      continue;
    }
    if (tag === 'title' && !title && !untitled && !now().unseen) { const stop = low.indexOf('</title', at); untitled = stop < 0; title = letters(html.slice(at, stop < 0 ? at : stop)).replace(/\s+/g, ' ').trim().slice(0, 300); at = stop < 0 ? at : stop; continue; }
    if (RAW.has(tag) && html[end - 1] !== '/') { const stop = low.indexOf(`</${tag}`, at); if (stop < 0) break; at = stop; continue; }
    if (!EMPTY.has(tag) && tag !== '!' && tag !== '?') {
      const was = now(), role = attr(whole, 'role');
      // A list item and a paragraph end where the next one begins.
      if ((tag === 'li' || tag === 'p' || tag === 'td' || tag === 'th' || tag === 'tr' || tag === 'dt' || tag === 'dd' || tag === 'option') && was.tag === tag) shut(open.length - 1);
      const up = now();
      if (open.length === DEEP) shut(DEEP - 1);
      depth.set(tag, (depth.get(tag) ?? 0) + 1);
      open.push({
        tag, pre: up.pre || tag === 'pre', main: up.main || tag === 'main' || tag === 'article' || role === 'main',
        unseen: up.unseen || AROUND.has(tag) || (tag === 'header' && !up.main) || /^(?:navigation|banner|contentinfo|dialog|alertdialog|search|menu)$/.test(role) || /\shidden(?=[\s=/>])/i.test(whole) || attr(whole, 'aria-hidden') === 'true' || HIDDEN.test(attr(whole, 'style')) || (/^(?:div|section|form)$/.test(tag) && BANNER.test(`${attr(whole, 'id')} ${attr(whole, 'class')}`)),
      });
    }
    if (now().unseen) continue;
    if (tag === 'li') put('\n- ');
    else if (APART.has(tag)) put('\n\n');
    else if (LINE.has(tag)) put('\n');
    else if (tag === 'td' || tag === 'th') put(' | ');
  }
  // A page that says which part of it is the page is taken at its word, unless there is next to nothing in that part.
  const whole = tidy(all), part = tidy(own), text = part.length >= FEW && part.length >= whole.length / 4 ? part : whole;
  return { title, text };
}
const tidy = (parts: string[]): string => parts.join('').replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/^ ?\| /gm, '').replace(/^-\s*\n+(?=- |$)/gm, '').replace(/^-\s*\n+(?=\S)/gm, '- ').replace(/\n{3,}/g, '\n\n').trim();
