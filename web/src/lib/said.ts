// Models write **bold**, *leaning* and `code` with marks around the words. This reads those marks, so an answer is
// shown the way it was meant. Only text comes out of here: nothing in an answer can become a link or a tag.
export type Said = { text: string; as?: 'b' | 'em' | 'code' };

const gap = (c: string | undefined) => c === undefined || /\s/.test(c);
const word = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}_*]/u.test(c);

function line(s: string, open: boolean): Said[] {
  const out: Said[] = [];
  const never = new Set<string>();
  let plain = '';
  const push = (text: string, as: Said['as']) => {
    if (plain) out.push({ text: plain });
    plain = '';
    if (text) out.push({ text, as });
  };
  for (let i = 0; i < s.length; ) {
    const mark = s.startsWith('**', i) ? '**' : s[i] === '*' || s[i] === '`' ? s[i] : '';
    const from = i + mark.length;
    if (!mark || (mark !== '`' && gap(s[from])) || (mark === '*' && word(s[i - 1]))) {
      const n = Math.max(1, mark.length);
      plain += s.slice(i, i + n);
      i += n;
      continue;
    }
    let end = never.has(mark) ? -1 : s.indexOf(mark, from);
    while (mark === '*' && end > 0 && (s[end + 1] === '*' || gap(s[end - 1]) || word(s[end + 1]))) end = s.indexOf(mark, s[end + 1] === '*' ? end + 2 : end + 1);
    if (end < 0) never.add(mark);
    if (end > from && !(mark === '**' && gap(s[end - 1]))) {
      push(s.slice(from, end), mark === '**' ? 'b' : mark === '*' ? 'em' : 'code');
      i = end + mark.length;
    } else if (open && end < 0) {
      push(s.slice(from), mark === '**' ? 'b' : mark === '*' ? 'em' : 'code');
      i = s.length;
    } else {
      plain += mark;
      i = from;
    }
  }
  if (plain) out.push({ text: plain });
  return out;
}

/** An answer as runs of text. While it is still coming (`live`), a mark that has not closed yet already counts, so
 * the marks never flash by. */
export function said(text: string, live = false): Said[] {
  const lines = text.split('\n'), out: Said[] = [];
  lines.forEach((l, n) => {
    const last = n === lines.length - 1, head = /^\s{0,3}#{1,6}\s+(.*?)\s*#*$/.exec(l);
    if (head) out.push({ text: head[1]!.replaceAll('**', ''), as: 'b' });
    // A line of nothing but stars or dashes is a rule between two parts, and > opens a quote: the space around them does.
    else if (lines.length === 1 || !/^\s*([*_-])(\s*\1){2,}\s*$/.test(l)) out.push(...line(l.replace(/^\s*>\s?/, '').replace(/^(\s*)[*-]\s+(?=\S)/, '$1\u2022 '), live && last));
    if (!last) out.push({ text: '\n' });
  });
  return out.reduce<Said[]>((all, r) => {
    const p = all.at(-1);
    if (p && !p.as && !r.as) p.text += r.text;
    else if (r.text) all.push({ ...r });
    return all;
  }, []);
}
