// One talk somebody had with another AI, as it goes along with a question here. It is small on purpose: what reads years of them
// out of an export (lib/history) is loaded when somebody adds one.
export type Line = { mine: boolean; at: number; text: string };
export type Past = { title: string; from: 'ChatGPT' | 'Claude'; at: number; lines: Line[] };

/** How far the clock on the wall is from UTC. */
export const offHere = (at: number): number => -new Date(at).getTimezoneOffset() * 60_000;

/** How a talk begins that was had with another AI. It is known by this. */
export const TALKED = 'A talk I had with ', I = 'I asked:', IT = 'It said:';
export const isPast = (file: { text: string } | null | undefined): boolean => !!file && /^A talk I had with (?:ChatGPT|Claude)(?: on [^\n]{4,40})?\.\n\nI(?:t said| asked):\n/.test(file.text);
const ON = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const sayOn = (at: number, off: (at: number) => number = offHere): string => ON.format(at + off(at));
/** The talk as words. Of one that is longer than what is looked through here (lib/attach) its end. */
export function pastText(t: Past, off: (at: number) => number = offHere): string {
  const said: string[] = [];
  for (let i = t.lines.length - 1, size = 0; i >= 0; i--) {
    const l = t.lines[i], text = `${l.mine ? I : IT}\n${l.text}`;
    if (said.length && (size += text.length) > 900_000) break;
    said.unshift(text.slice(-900_000));
  }
  return `${TALKED}${t.from}${t.at ? ` on ${sayOn(t.at, off)}` : ''}.\n\n${said.join('\n\n')}`;
}

/** The end of such a talk that fits, from where somebody starts to say something. */
export function endOf(text: string, bytes: number): string {
  const size = (t: string) => new TextEncoder().encode(JSON.stringify(t)).length;
  if (size(text) <= bytes) return text;
  const parts = text.split(new RegExp(`\\n\\n(?=(?:${I}|${IT})\\n)`)); let from = parts.length, used = 2;
  while (from > 1 && used + size(parts[from - 1]) + 4 <= bytes) used += size(parts[--from]) + 4;
  // The last thing said is longer than all of the room there is.
  return from < parts.length ? parts.slice(from).join('\n\n') : text.slice(-Math.floor(bytes / 2));
}
