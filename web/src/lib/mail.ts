// An email somebody saved out of their mail app, read in their own browser. What goes on to a question is what they saw:
// who it is from, the subject, the words. The rest of the file, the way it travelled and the marks senders track people
// by, stays here. What can only be told by looking at real addresses is looked at here, and goes along as a finding.
import { forFirm } from './chat.ts';

export type Mail = { text: string; /** What was found out here, a line each. */ found: string[] };
/** What stands between the head of an email, with its findings, and its words. */
export const WORDS = '\n\nWhat it says:\n';

type Head = [name: string, value: string][];
type Part = { head: Head; body: string };
type Link = { to: string; /** The address its words show, when they are one. */ says?: string; /** The address it starts with, when that belongs to somebody else. */ front?: string };

const MOST = 1_000_000, STEP = 0x2000;
const chars = (b: Uint8Array): string => {
  const out: string[] = [];
  for (let i = 0; i < b.length; i += STEP) out.push(String.fromCharCode(...b.subarray(i, i + STEP)));
  return out.join('');
};
const bytesOf = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);
function said(b: Uint8Array, charset = 'utf-8'): string {
  for (const [name, fatal] of [[charset, true], ['utf-8', true], ['windows-1252', false]] as const) {
    try { return new TextDecoder(name, { fatal }).decode(b); } catch { /* the next one */ }
  }
  return '';
}
const quoted = (s: string): Uint8Array => bytesOf(s.replace(/[ \t]*=\r?\n/g, '').replace(/=([0-9a-f]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16))));
function base64(s: string): Uint8Array {
  const clean = s.replace(/[^A-Za-z0-9+/]/g, '');
  return bytesOf(atob(clean.slice(0, clean.length - (clean.length % 4 === 1 ? 1 : 0))));
}

/** A heading as people read it: "=?utf-8?q?Zo=C3=AB?=" is Zo\u00eb. */
const plainly = (v: string): string => said(bytesOf(v))
  .replace(/(\?=)\s+(?==\?)/g, '$1')
  .replace(/=\?([\w-]{1,40})(?:\*[\w-]*)?\?([bq])\?([^?\s]*)\?=/gi, (_, set: string, how: string, s: string) => said(how.toLowerCase() === 'b' ? base64(s) : quoted(s.replace(/_/g, ' ')), set))
  .replace(/\s+/g, ' ').trim();

function split(s: string): Part {
  const end = /\r?\n[ \t]*\r?\n/.exec(s), top = end ? s.slice(0, end.index) : s, head: Head = [];
  for (const line of top.split(/\r?\n/)) {
    const m = /^([!-9;-~]{1,76}):(.*)$/.exec(line), last = head.at(-1);
    if (m) head.push([m[1].toLowerCase(), m[2].trim()]);
    else if (last && /^[ \t]/.test(line)) last[1] += ` ${line.trim()}`;
  }
  return { head, body: end ? s.slice(end.index + end[0].length) : '' };
}
const all = (head: Head, name: string): string[] => head.filter(([n]) => n === name).map(([, v]) => v);
const one = (head: Head, name: string): string => all(head, name)[0] ?? '';
const given = (value: string, name: string): string => new RegExp(`;\\s*${name}\\s*=\\s*(?:"([^"]*)"|([^\\s;]+))`, 'i').exec(value)?.slice(1).find(Boolean) ?? '';

const LETTERS: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ', copy: '\u00a9', reg: '\u00ae', trade: '\u2122', hellip: '\u2026', mdash: '\u2014', ndash: '\u2013', lsquo: '\u2018', rsquo: '\u2019', ldquo: '\u201c', rdquo: '\u201d', bull: '\u2022', middot: '\u00b7', euro: '\u20ac', pound: '\u00a3', yen: '\u00a5', cent: '\u00a2', deg: '\u00b0', times: '\u00d7', laquo: '\u00ab', raquo: '\u00bb', szlig: '\u00df', aelig: '\u00e6', oslash: '\u00f8', zwnj: '\u200c', zwj: '\u200d', shy: '\u00ad' };
const MARKS: Record<string, string> = { acute: '\u0301', grave: '\u0300', circ: '\u0302', uml: '\u0308', tilde: '\u0303', cedil: '\u0327', ring: '\u030a', caron: '\u030c' };
export const letters = (s: string): string => s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,8}));?/gi, (whole, d?: string, h?: string, n?: string) => {
  if (!n) return String.fromCodePoint(Math.min(d ? Number(d) : parseInt(h!, 16), 0x10ffff));
  const mark = MARKS[n.slice(1)];
  return LETTERS[n] ?? (mark ? (n[0] + mark).normalize('NFC') : whole);
});

const EMPTY = new Set(['br', 'img', 'hr', 'input', 'meta', 'link', 'area', 'base', 'col', 'embed', 'source', 'track', 'wbr']);
const UNSEEN = new Set(['style', 'script', 'head', 'title', 'svg', 'template', 'noscript', 'object']);
const BLOCK = new Set(['p', 'div', 'tr', 'table', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'section', 'article', 'header', 'footer', 'hr', 'pre', 'address', 'center', 'br']);
const APART = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'table', 'pre']);
const GONE = /display\s*:\s*none|visibility\s*:\s*hidden|(?:max-height|opacity)\s*:\s*0(?!\.?\d*[1-9])/i, SIZE = /(?:^|;)\s*font(?:-size)?\s*:[^;]*?(\d*\.?\d+)(?:px|pt|em|rem|%|(?=\s*(?:!|;|$)))/i;

/** Where a tag ends. A "<" that starts none is a letter like any other. */
function tagEnd(s: string, from: number): number {
  let q = '';
  for (let i = from + 1; i < Math.min(s.length, from + 8_192); i++) {
    const c = s[i];
    if (q) { if (c === q) q = ''; } else if (c === '>') return i;
    else if (c === '<') return -1;
    else if (c === '"' || c === '\'') q = c;
  }
  return -1;
}
const attr = (tag: string, name: string): string | null => {
  const m = new RegExp(`[\\s"']${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return m ? letters(m[1] ?? m[2] ?? m[3]) : null;
};

/** What a page of HTML shows. What it hides is left out: an email can hold words nobody who opened it ever saw. */
function shown(html: string, links: Link[]): string {
  const out: string[] = [], open: { tag: string; unseen: boolean; tiny: boolean }[] = [];
  let link: { href: string; at: number } | null = null, at = 0;
  const now = () => open.at(-1) ?? { tag: '', unseen: false, tiny: false };
  const put = (s: string) => { if (s && !now().unseen && !now().tiny) out.push(letters(s.replace(/[ \t\r\n\f]+/g, ' '))); };
  const closed = () => {
    if (!link) return;
    const goes = leads(link.href), to = goes?.to, said_ = out.slice(link.at).join(''), words = said_.trim(), whole = ADDRESS.exec(words), in_ = whole ? null : /\bhttps?:\/\/[^\s<>"')\]]+/i.exec(words), says = whole ? (whole[1] ? words : `https://${words}`) : in_?.[0].replace(/[.,;:!?]+$/, '');
    if (to && (words || !now().unseen)) {
      const l: Link = { ...goes, ...(says ? { says: hostOf(says) ?? undefined } : {}) };
      links.push(l);
      if (l.says && whole) out.splice(link.at, out.length, l.says === to ? to : `${l.says} (leads to ${to})`);
      else if (l.says) out.splice(link.at, out.length, `${cut(said_, [])} (leads to ${to})`);
      else if (words) out.push(` (${to})`);
    }
    link = null;
  };
  while (at < html.length) {
    const lt = html.indexOf('<', at);
    if (lt < 0) { put(html.slice(at)); break; }
    put(html.slice(at, lt));
    if (html.startsWith('<!--', lt)) { const end = html.indexOf('-->', lt + 4); if (end < 0) break; at = end + 3; continue; }
    const m = /^<(\/?)([a-z][\w:-]*|!|\?)/i.exec(html.slice(lt, lt + 40)), end = m ? tagEnd(html, lt) : -1;
    if (!m || end < 0) { put('<'); at = lt + 1; continue; }
    const tag = m[2].toLowerCase(), whole = html.slice(lt, end + 1);
    at = end + 1;
    if (m[1]) {
      if (tag === 'a') closed();
      const i = open.findLastIndex((o) => o.tag === tag);
      if (i >= 0) open.length = i;
    } else if (UNSEEN.has(tag) && !whole.endsWith('/>')) {
      const stop = html.slice(at).search(new RegExp(`</${tag}\\b`, 'i'));
      // A head nobody closed ends where the body starts.
      if (stop >= 0) at += stop; else if (tag !== 'head') break;
      continue;
    } else if (!EMPTY.has(tag) && tag !== '!' && tag !== '?') {
      const style = attr(whole, 'style') ?? '', size = SIZE.exec(style), was = now();
      open.push({ tag, unseen: was.unseen || GONE.test(style) || /\shidden(?=[\s=/>])/i.test(whole), tiny: size ? Number(size[1]) === 0 : was.tiny });
      if (tag === 'a') { closed(); link = { href: attr(whole, 'href') ?? '', at: out.length }; }
    }
    if (now().unseen) continue;
    if (tag === 'li' && !m[1]) out.push('\n- ');
    else if (APART.has(tag)) out.push('\n\n');
    else if (BLOCK.has(tag)) out.push('\n');
    else if (tag === 'td' || tag === 'th') out.push(' ');
  }
  closed();
  return out.join('');
}

const ADDRESS = /^(https?:\/\/)?(?:[\p{L}\p{N}-]{1,63}\.){1,8}\p{L}{2,24}(?::\d+)?(?:[/?#]\S*)?$/iu;
/** Mail services put a gate of their own before every link in a letter. The address behind it is written in the link. */
function behind(u: URL): string | null {
  if (/(?:^|\.)safelinks\.protection\.outlook\.com$/.test(u.hostname)) return u.searchParams.get('url');
  if (/^(?:www\.)?google\.[a-z.]{2,6}$/.test(u.hostname) && u.pathname === '/url') return u.searchParams.get('q') ?? u.searchParams.get('url');
  // Proofpoint's older gate writes % as - and / as _.
  if (u.hostname === 'urldefense.proofpoint.com' && u.pathname === '/v2/url') {
    try { return decodeURIComponent((u.searchParams.get('u') ?? '').replace(/-/g, '%').replace(/_/g, '/')); } catch { return null; }
  }
  return /^urldefense\.(?:com|us)$/.test(u.hostname) ? /^\/v3\/__(https?:\/\/?.+?)__;/.exec(u.pathname + u.search)?.[1].replace(/^(https?:\/)(?!\/)/, '$1/') ?? null : null;
}
/** What an address is dressed up as: "bank.com.pay.top" and "bank.com-pay.top" belong to whoever has pay.top and com-pay.top,
 * and what stands before an @ is only a name to log in with. */
function dressed(u: URL): string | null {
  const name = /^(?:[\p{L}\p{N}-]+\.)+\p{L}{2,24}$/iu.exec(u.username)?.[0];
  if (name) return name.replace(/^www\./, '');
  const host = u.hostname.replace(/^www\./, ''), own = site(host), before = host === own ? [] : host.slice(0, -own.length - 1).split('.');
  const at = before.findIndex((l, i) => i > 0 && (KNOWN.test(l) || (l === 'co' && /^[a-z]{2}$/.test(before[i + 1] ?? '')))), glued = /^(com|net|org|gov|example)-/.exec(own)?.[1];
  if (at > 0) return before.slice(0, at + (/^[a-z]{2}$/.test(before[at + 1] ?? '') ? 2 : 1)).join('.');
  return glued && before.length ? `${before.join('.')}.${glued}` : null;
}
const KNOWN = /^(?:com|net|org|gov|edu|example)$/;
function leads(url: string, deep = 0): { to: string; front?: string } | null {
  try {
    const u = new URL(url.trim()), inner = deep < 3 ? behind(u) : null, there = inner ? leads(inner, deep + 1) : null;
    if (there || !/^https?:$/.test(u.protocol)) return there;
    const front = dressed(u);
    return { to: u.hostname.replace(/^www\./, ''), ...(front ? { front } : {}) };
  } catch {
    return null;
  }
}
const hostOf = (url: string): string | null => leads(url)?.to ?? null;
const NUMBER = /^(?:\d{1,3}(?:\.\d{1,3}){3}|\[[0-9a-f:.]+\])$/i;
/** The part of a host that somebody registered: "mail.kestrel.co.uk" is kestrel.co.uk's. */
export function site(host: string): string {
  if (NUMBER.test(host)) return host;
  const p = host.toLowerCase().split('.'), two = p.length > 2 && p.at(-1)!.length === 2 && /^(?:com?|net|org|gov|ac|edu|ne|or|go|gob|nom)$/.test(p.at(-2)!);
  return p.slice(two ? -3 : -2).join('.');
}
const FREE = new Set('gmail.com googlemail.com outlook.com hotmail.com live.com msn.com yahoo.com ymail.com icloud.com me.com mac.com aol.com proton.me protonmail.com gmx.com gmx.de gmx.net web.de mail.com mail.ru yandex.ru yandex.com qq.com 163.com 126.com naver.com daum.net hanmail.net zoho.com tutanota.com'.split(' '));

/** Links in plain words, cut to where they lead: what follows is often a key to somebody's account. */
const cut = (text: string, links: Link[]): string => text.replace(/\bhttps?:\/\/[^\s<>"')\]]+/gi, (url) => {
  const goes = leads(url.replace(/[.,;:!?]+$/, ''));
  if (!goes) return url;
  links.push(goes);
  return `${goes.to}${/[.,;:!?]+$/.exec(url)?.[0] ?? ''}`;
});
const flowed = (text: string): string => text.replace(/(?<!^-- ) \r?\n(?=[^>\r\n])/gm, ' ');

type Read = { words: string[]; links: Link[]; files: number };
function readPart(p: Part, to: Read, deep = 0): void {
  const type = one(p.head, 'content-type') || 'text/plain', kind = /^[\w.+-]+\/[\w.+-]+/.exec(type)?.[0].toLowerCase() ?? 'text/plain', bound = given(type, 'boundary');
  if (deep > 8 || /^\s*attachment/i.test(one(p.head, 'content-disposition'))) { to.files++; return; }
  if (kind.startsWith('multipart/') && bound) {
    const parts = `\n${p.body}`.split(new RegExp(`\\r?\\n--${bound.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:--)?[ \\t]*(?=\\r?\\n|$)`)).slice(1).map((s) => split(s.replace(/^\r?\n/, ''))).filter((x) => x.body.trim());
    // The same letter written two ways: the one mail apps show is the last.
    if (kind === 'multipart/alternative') { const best = parts.findLast((x) => /^(?:text\/html|multipart\/)/i.test(one(x.head, 'content-type'))) ?? parts.at(-1); if (best) readPart(best, to, deep + 1); return; }
    for (const x of parts) readPart(x, to, deep + 1);
    return;
  }
  if (kind === 'message/rfc822') { const m = split(p.body.replace(/^\s+/, '')); to.words.push(`Forwarded with it:\n${headOf(m.head).join('\n')}`); readPart({ ...m }, to, deep + 1); return; }
  if (!/^text\/(?:plain|html)$/.test(kind)) { if (!/^image\//.test(kind) || !one(p.head, 'content-id')) to.files++; return; }
  const how = one(p.head, 'content-transfer-encoding').toLowerCase(), text = said(how.includes('base64') ? base64(p.body) : how.includes('quoted') ? quoted(p.body) : bytesOf(p.body), given(type, 'charset') || undefined).slice(0, 4 * MOST);
  to.words.push(kind === 'text/html' ? cut(shown(text, to.links), to.links) : cut(/^flowed$/i.test(given(type, 'format')) ? flowed(text) : text, to.links));
}

/** "Adeyemi, Zuzka", as an office's address book writes her. */
const turned = (name: string): string => (forFirm(name, '') ? name : name.replace(/^([^,]+), ([^,]+)$/, '$2 $1'));
type Address = { name: string; at: string; domain: string };
function addresses(v: string): Address[] {
  return [...plainly(v).matchAll(/(?:"((?:[^"\\]|\\.)*)"|([^"<>,;]*?))\s*<([^<>\s]+@([^<>\s@]+))>|([^\s<>,;"]+@([^\s<>,;"@]+))/g)].map((m) => ({ name: turned((m[1]?.replace(/\\(.)/g, '$1') ?? m[2] ?? '').replace(/^[\s'"]+|[\s'"]+$/g, '')), at: m[3] ?? m[5], domain: (m[4] ?? m[6]).toLowerCase() }));
}
const written = (a: Address): string => (a.name && a.name !== a.at ? `${a.name} <${a.at}>` : a.at);
function headOf(head: Head): string[] {
  const from = addresses(one(head, 'from'))[0], line = (name: string, who: Address[]) => (who.length ? [`${name}: ${who.slice(0, 8).map(written).join(', ')}${who.length > 8 ? ` and ${who.length - 8} more` : ''}`] : []);
  return [
    // A firm says who it is and where it writes from, which leads to nobody. A person is a person.
    ...(from ? [forFirm(from.name, from.at) ? `From: ${from.name && !from.name.includes('@') ? `a sender that calls itself \u201c${from.name}\u201d,` : 'a sender with no name,'} at ${from.domain}` : `From: ${written(from)}`] : []),
    ...line('To', addresses(all(head, 'to').join(', '))),
    ...line('Cc', addresses(all(head, 'cc').join(', '))),
    ...['date', 'subject'].flatMap((n) => { const v = plainly(one(head, n)); return v ? [`${n[0].toUpperCase()}${n.slice(1)}: ${v}`] : []; }),
  ];
}

/** What the mail server that took the letter in wrote down about its sender. Anybody can write such a line into a letter,
 * so it counts only in the name of the server that received this one. */
function checks(head: Head): string | null {
  const by = all(head, 'received').map((r) => /\bby ([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})\b/i.exec(r)?.[1]).find(Boolean), got = new Map<string, string>();
  if (!by) return null;
  for (const v of all(head, 'authentication-results')) {
    const id = /^\s*([a-z0-9-]+(?:\.[a-z0-9-]+)+)\s*(?:\d\s*)?;/i.exec(v)?.[1];
    if (id ? site(id) !== site(by) : !/(?:^|\.)outlook\.com$/i.test(by)) continue;
    for (const m of v.matchAll(/(?:^|[;\s])(spf|dkim|dmarc)\s*=\s*([a-z]+)/gi)) if (!got.has(m[1].toLowerCase())) got.set(m[1].toLowerCase(), m[2].toLowerCase());
  }
  if (!got.size) return null;
  const list = [...got].map(([k, v]) => `${k.toUpperCase()} ${v}`).join(', '), dmarc = got.get('dmarc');
  return `The mail server that took it in checked the sender\u2019s address: ${list}.${dmarc === 'pass' ? ' So the address was not faked, which says nothing about who owns it.' : dmarc === 'fail' ? ' So the address may be faked.' : ''}`;
}

const and = (list: string[]): string => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
/** Services that make a long address short: what comes after is a word of theirs. */
const SHORT = new Set('bit.ly tinyurl.com t.co is.gd v.gd goo.gl ow.ly buff.ly rebrand.ly cutt.ly shorturl.at rb.gy t.ly s.id tiny.cc bl.ink lnkd.in qrco.de'.split(' '));
/** What a person would have to look at real addresses to know. */
function found(head: Head, { links, files }: Read): string[] {
  const from = addresses(one(head, 'from'))[0], reply = addresses(one(head, 'reply-to'))[0], out: string[] = [], own = from ? site(from.domain) : '', firm = !!from && forFirm(from.name, from.at);
  if (!from) { /* copied off the screen, and nobody's address with it */ } else if (FREE.has(own) && firm) out.push(`It came from a free mailbox (${own}), which anybody can open.`);
  else if (firm) {
    const flat = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, ''), words = from.name.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3 && !forFirm(w, '') && !/^(?:from|your|with|online)$/i.test(w));
    if (words.length && !words.some((w) => flat(from.domain).includes(flat(w)))) out.push(`The name it goes by is not in the address it came from (${from.domain}).`);
  }
  const in_ = from && addresses(from.name)[0];
  if (in_ && site(in_.domain) !== own) out.push('Its name is written as an address, and it came from another one.');
  if (from && reply && site(reply.domain) !== own) out.push(`An answer would go to another domain than the one it came from${FREE.has(site(reply.domain)) ? `, a free mailbox (${site(reply.domain)})` : ''}.`);
  const false_ = links.filter((l) => l.says && site(l.says) !== site(l.to));
  for (const l of new Map(false_.map((x) => [`${x.says} ${x.to}`, x])).values()) out.push(`A link that reads ${l.says} leads to ${l.to}.`);
  for (const [front, to] of new Map(links.flatMap((l) => (l.front && site(l.front) !== site(l.to) ? [[l.front, site(l.to)]] : [])))) out.push(`A link starts with ${front} and leads to ${to}.`);
  const away = [...new Set(links.filter((l) => site(l.to) !== own).map((l) => l.to))], home = links.length - links.filter((l) => site(l.to) !== own).length;
  const places = `${and(away.slice(0, 6))}${away.length > 6 ? ` and ${away.length - 6} more` : ''}`;
  if (links.length) out.push(!from ? `${links.length === 1 ? 'Its one link leads' : `Its ${links.length} links lead`} to ${places}.` : !away.length ? `${links.length === 1 ? 'Its one link leads' : `All ${links.length} of its links lead`} to the domain it came from.` : `${home ? `${home} of its ${links.length} links ${home === 1 ? 'leads' : 'lead'} to the domain it came from, and the ${links.length - home === 1 ? 'other' : 'others'}` : links.length === 1 ? 'Its one link does not lead to the domain it came from, but' : 'None of its links leads to the domain it came from. They lead'} to ${places}.`);
  for (const to of new Set(links.map((l) => l.to))) {
    if (NUMBER.test(to)) out.push(`A link leads to a number instead of a name: ${to}.`);
    else if (SHORT.has(to)) out.push(`Where ${to} leads in the end is not written in the link.`);
  }
  if (links.some((l) => /(?:^|\.)xn--/.test(l.to))) out.push('A link is written in letters that can pass for others (xn--).');
  const was = checks(head);
  if (was) out.push(was);
  if (files) out.push(files === 1 ? 'One file came with it, and is not in here.' : `${files} files came with it, and are not in here.`);
  return out;
}

/** The email in a file, or null when it holds none. */
export function mailIn(bytes: Uint8Array): Mail | null {
  const s = chars(bytes).replace(/^\u00ef\u00bb\u00bf/, '').replace(/^\s+/, '').replace(/^>?From [^\n]*\n/, ''), whole = split(s), has = (n: string) => whole.head.some(([k]) => k === n);
  if (!has('from') || !(has('message-id') || has('mime-version') || has('received'))) return null;
  const read: Read = { words: [], links: [], files: 0 };
  readPart(whole, read);
  const body = tidy(read.words.join('\n\n'));
  if (!body) throw new Error('has no words in it, only pictures or files');
  return letter(whole.head, read, body);
}

/** An address in a message without its https://, as phones make a link of it. */
const LOOSE = /(?<![\p{L}\p{N}_@./:-])((?:[\p{L}\p{N}-]{1,63}\.){1,6}(\p{L}{2,24}))(\/[^\s<>"')\]]*)?(?![\p{L}\p{N}_@-])/giu;
const loose = (text: string): string => text.replace(LOOSE, (all: string, host: string, end: string, path?: string) => (/^(?:com|net|org|info|top|xyz|co|io|app|online|site|shop|store|club|live|vip|icu|click|link|me|example)$/i.test(end) || (path && /\p{L}[\p{L}\p{N}-]*\.\p{L}+$/iu.test(host) && !/^(?:js|ts|css|txt|pdf|docx?|html?|php|json|csv|png|jpe?g)$/i.test(end)) ? `https://${all}` : all));

/** An email or a message copied off the screen. Its links come along where the app it was copied in lets them, and who sent
 * it where that was part of what was picked. */
export function pastedMail(html: string, text: string): Mail {
  const read: Read = { words: [], links: [], files: 0 }, seen = /<a\s/i.test(html) ? shown(html.slice(0, 4 * MOST), read.links) : '';
  const body = tidy(seen.trim() ? cut(seen, read.links) : cut(loose(text), read.links)), from = SENDER.exec(body.slice(0, 500));
  return letter(from ? [['from', `"${from[1].replace(/["\\]/g, '').trim()}" <${from[2]}>`]] : [], read, body, read.links.length ? [] : ['No link came along with what was copied. If there was one, where it leads is not known here.']);
}
/** Who it is from, as mail apps write it over a letter. Whoever it went to has a heading of another name, and somebody quoted has "wrote:" after. */
const SENDER = /(?:^|\n) ?(?:(?:from|von|de|da|van|fra|fr\u00e5n|od|\u043e\u0442|\u5dee\u51fa\u4eba|\u53d1\u4ef6\u4eba|\u5bc4\u4ef6\u8005|\ubcf4\ub0b8 ?\uc0ac\ub78c) ?[:\uff1a] ?)?([^\n<>:\uff1a]{0,80}?) ?<([^\s<>@]{1,64}@[^\s<>@]{3,253})>(?![^\n]*[:\uff1a])/i;

const tidy = (s: string): string => s.replace(/[\u200b-\u200d\ufeff\u034f\u00ad\u2007\u00a0 \t]{4,}/g, ' ').replace(/[\u200b\ufeff\u034f\u00ad]/g, '').replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\r?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
function letter(head: Head, read: Read, body: string, more: string[] = []): Mail {
  const lines = [...found(head, read), ...more], top = headOf(head);
  return { text: `${top.length ? top.join('\n') : 'Copied off a screen. The address it was sent from is not part of it.'}${lines.length ? `\n\nFound out on the reader\u2019s own computer, from the addresses in it:\n${lines.map((l) => `- ${l}`).join('\n')}` : ''}${WORDS}${body}`, found: lines };
}
