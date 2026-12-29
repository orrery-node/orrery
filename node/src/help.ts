// `orrery join --help` says what join does. The whole help is a page for every command there is, and someone who asks
// about one of them had to find it in there.

/** Folds text to the width of the terminal, with every line after the first a little further in. */
function fold(text: string, width: number, first: number, rest = first): string[] {
  const out: string[] = [];
  let line = ' '.repeat(first);
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const empty = !line.trim();
    if (!empty && line.length + 1 + word.length > width) {
      out.push(line);
      line = ' '.repeat(rest) + word;
    } else line += empty ? word : ` ${word}`;
  }
  return line.trim() ? [...out, line] : out;
}

/** The words of a command before what a person fills in: "provider start", "close". */
const named = (usage: string): string[] => {
  const words = usage.split(/\s+/), end = words.findIndex((w) => !/^[a-z][a-z-]*$/.test(w));
  return end < 0 ? words : words.slice(0, end);
};

/** The commands the help has, each with what it does and its options, folded lines put together again. */
export function helpBlocks(help: string, cli: string): { is: string[]; usage: string; text: string; options: string[] }[] {
  const blocks: ReturnType<typeof helpBlocks> = [];
  let open = false;
  for (const line of help.split('\n')) {
    if (line.startsWith(`  ${cli} `)) {
      const [first, ...text] = line.trim().slice(cli.length + 1).split(/ {2,}/);
      const usage = text[0]?.startsWith('--config provider.json') ? `${first} ${text.shift()}` : first;
      blocks.push({ is: named(usage), usage, text: text.join(' '), options: [] });
      open = true;
    } else if (open && /^ {8}/.test(line) && blocks.at(-1)!.options.length) blocks.at(-1)!.options.push(`${blocks.at(-1)!.options.pop()!} ${line.trim()}`);
    else if (open && /^ {6}/.test(line)) blocks.at(-1)!.options.push(line.trim());
    else open = false;
  }
  return blocks;
}

/** What the help says about the command in `asked` ("join", "provider start"), folded to `width`. Words that are no part
 * of a command are passed over; null when none is one, and the whole help answers that. */
export function helpFor(help: string, cli: string, asked: string[], width = 100): string | null {
  const blocks = helpBlocks(help, cli);
  for (let n = asked.length; n > 0; n--) {
    const about = blocks.filter((b) => asked.slice(0, n).every((w, i) => b.is[i] === w));
    if (!about.length) continue;
    return [
      ...about.flatMap((b) => [...fold(`${cli} ${b.usage}`, width, 0, 4), ...fold(b.text, width, 2), ...b.options.flatMap((o) => fold(o, width, 4, 8)), '']),
      ...fold(`Every command, and what works with all of them: ${cli} --help`, width, 0),
    ].join('\n');
  }
  return null;
}
