// A question put to the docs. The page has all of its own text, so the parts of it closest to the question are picked right
// there, by the words they share (BM25), and go along inside the seal: neither the site nor anybody on the way learns what
// somebody running a node is stuck on.
import type { Block } from './docsfor.ts';
export { docsFor, PART, partsOf, SHORT, type Block } from './docsfor.ts';

/** What goes around the parts: the reader is on the page already, and most often wants the line to type. */
export const AROUND = {
  head: 'What the docs of Orrery, the page I am on, say:',
  run: 'What orrerynode.com says about running a node of my own, on the page I am on:',
  tail: 'Answer my question from that alone, briefly and in plain words, with the exact command or setting when there is one. If it is not in there, say so in one sentence and guess nothing.',
};

const even = (text: string) => text.replace(/[\u2010-\u2015\u2212]/g, '-');
/** What an answer tells somebody to type: options, orrery's own commands, settings in capitals, and an address given to a tool. */
const typed = (text: string): string[] => {
  const out = new Set<string>();
  for (const m of even(text).matchAll(/(?<![\w-])--[a-z][a-z0-9-]*[a-z0-9]|\borrery(?:-node(?:@[\w.]+)?)?[ \t]+[a-z][a-zA-Z-]*[a-zA-Z](?:[ \t]+[a-z]+(?=[ \t]*(?:$|[`"'<&|#\\-])))?|\bORRERY_[A-Z_]+[A-Z]|\b[A-Z][A-Z0-9_]+=https?:\/\/[^\s`"'),;]*[\w/]/gm)) out.add(m[0].replace(/^orrery(?:-node(?:@[\w.]+)?)?[ \t]+/, 'orrery ').replace(/[ \t]+/g, ' '));
  return [...out];
};
/** What the answer says to type and the docs have nowhere. A model that was not handed the right part makes one up that
 * reads exactly like a real one, and this is the one thing about its answer that can be looked up here. In a sentence
 * "orrery takes no fee" is no command, so only what stands in code is held against them. */
export function notInDocs(answer: string, docs: string): string[] {
  const code = [...even(answer).matchAll(/```[^\n]*\n([^]*?)(?:```|$)|`([^`\n]+)`/g)].map((m) => m[1] ?? m[2]!).join('\n'), known = even(docs);
  const has = (t: string) => new RegExp(`(?<![\\w-])${t.replace(/^orrery /, '\u0000').replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('\u0000', 'orrery(?:-node)?[ \\t]+')}(?![\\w${t.includes('=') ? '/' : ''}-])`).test(known);
  const loose = typed(answer).filter((t) => !t.startsWith('orrery ')), inCode = typed(code);
  return [...new Set([...inCode, ...loose])].filter((t) => !has(t));
}

/** What the page has, read off it: headings, paragraphs, lists, tables row by row, and commands. */
export function blocksOf(body: Element, SHORT = 260, PART = 760): Block[] {
  const out: Block[] = [];
  let h2 = '', h3 = '', go = '/docs';
  const say = (text: string | null | undefined, goesOn = 0) => { const t = (text ?? '').replace(/[ \t\u00a0]+/g, ' ').trim(); if (h2 && t) out.push({ under: h3 ? `${h2}: ${h3}` : h2, go, text: t, ...(goesOn ? { goesOn } : {}) }); };
  for (const e of Array.from(body.children)) {
    const is = e.tagName;
    if (is === 'H2' || is === 'H3') {
      const title = Array.from(e.childNodes).filter((n) => !(n as Element).classList?.contains('d-n')).map((n) => n.textContent).join('').trim();
      if (is === 'H2') { h2 = title; h3 = ''; } else h3 = title;
      if (e.id) go = `/docs#${e.id}`;
    } else if (is === 'P') say(e.textContent);
    else if (is === 'UL' || is === 'OL') for (const li of Array.from(e.children)) say(li.textContent, SHORT);
    else if (is === 'TABLE') for (const tr of Array.from(e.querySelectorAll('tr'))) say(Array.from(tr.children).map((c) => c.textContent?.trim()).join(' | '), SHORT);
    else if (e.classList.contains('d-code')) say(e.querySelector('pre')?.textContent, PART);
  }
  return out;
}

/** The same for a page made of sections, such as /run: a line of a list is its head and what stands below it, and each part
 * belongs to the last heading before it. Its own question field, and what was answered there, is no part of the page. */
export function blocksWithin(root: Element, page: string): Block[] {
  const out: Block[] = [], flat = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim();
  let under = '', go = page;
  for (const e of Array.from(root.querySelectorAll('h2, h3, p, li'))) {
    if (e.closest('.d-ask') || e.parentElement?.closest('li')) continue;
    if (/^H/.test(e.tagName)) { under = flat(e); go = e.id ? `${page}#${e.id}` : go; continue; }
    const head = e.tagName === 'LI' ? e.querySelector('b') : null;
    const text = head?.closest('p') || !head ? flat(e) : [`${flat(head)}.`, ...Array.from(e.querySelectorAll('p, code')).filter((x) => !x.parentElement?.closest('p, code')).map(flat)].join(' ');
    if (under && text) out.push({ under, go, text });
  }
  return out;
}
