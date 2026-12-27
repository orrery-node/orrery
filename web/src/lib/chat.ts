// A chat that somebody saved or copied out of a messenger. Each one writes who is speaking in a place of its own, and what
// stands there is a name, in whatever letters and whether or not anybody has heard of it.
const DAY = '\\d{1,4}[./-]\\d{1,2}[./-]\\d{1,4}', TIME = '\\d{1,2}[:.]\\d{2}(?:[:.]\\d{2})?(?:[ \\u00a0\\u202f]?[ap]\\.?m\\.?)?', WHO = '([^\\n:\\[\\]\\t]{1,40}?)', MARK = '[\\u200e\\u200f]?';
const line = (s: string) => new RegExp(`^${s}`, 'gim');
const LINES: { re: RegExp; /** Other things are written this way too, so somebody has to speak twice. */ twice?: true }[] = [
  // WhatsApp on an iPhone, then on Android: "[21/12/2026, 22:14:03] Nina: ..." and "12/21/26, 10:14 PM - Nina: ..."
  { re: line(`${MARK}\\[${DAY}, ${TIME}\\] ${MARK}(?:~[ \\u00a0\\u202f]?)?${WHO}:(?=\\s|$)`) },
  { re: line(`${MARK}${DAY},? ${TIME} [-\\u2013] (?:~[ \\u00a0\\u202f]?)?${WHO}:(?=\\s|$)`) },
  // Telegram: "Nina, [21/12/2026 22:14]" over what she wrote.
  { re: line(`${WHO}, \\[(?:${DAY}|\\d{1,2} [a-z]{3} \\d{4} at),? ${TIME}\\]:?[ \\t]*$`) },
  // KakaoTalk on a computer, then on a phone: "[Nina] [10:14 PM] ..." and "Dec 21, 2026 at 10:14 PM, Nina : ..."
  { re: line(`\\[([^\\[\\]\\n]{1,40})\\] \\[[^\\[\\]\\d\\n]{0,6}${TIME}\\] `) },
  { re: line(`(?:\\d{4}[^\\n,:]{4,16}|[a-z]{3,9}\\.? \\d{1,2}, \\d{4}(?: at|,)) ${TIME}, ${WHO} : `) },
  // LINE, with tabs. Then Discord and Slack, as they are copied off the screen.
  { re: line(`${TIME}\\t${WHO}\\t`), twice: true },
  { re: line(`${WHO}(?: \\u2014 |  )(?:(?:today|yesterday) at |${DAY},? )?${TIME}[ \\t]*$`), twice: true },
];
/** A program's log is written the same way, with a level or a part of the program where the name would be. */
const LEVEL = /^(?:\S+\.)?(?:error|warn(?:ing)?|info|debug|trace|fatal|notice|critical|alert)$/i, PROGRAM = /^[a-z][\w./-]*$/;

/** Who speaks in a chat, each time they do, and where their name stands. Nothing when the text is not a chat. */
export function sendersIn(text: string): { who: string; at: number }[] {
  for (const { re, twice } of LINES) {
    const all = [...text.matchAll(re)].flatMap((m) => {
      const from = m[0].lastIndexOf(m[1]), who = m[1].replace(/^[^\p{L}\p{N}+]+|[^\p{L}\p{N}]+$/gu, '');
      return who ? [{ who, at: m.index + from + m[1].indexOf(who) }] : [];
    });
    if (all.length < 2 || all.some((s) => LEVEL.test(s.who)) || all.every((s) => PROGRAM.test(s.who))) continue;
    if (!twice || new Set(all.map((s) => s.who)).size < all.length) return all;
  }
  return [];
}

/** What people save somebody as when it is not their name. It leads to nobody, and it is what a quarrel is about. */
export const KIN = new Set('mum mom mama mommy mummy mam ma dad daddy papa pa pop grandma grandpa granny nan nana grandad aunt auntie uncle sis sister bro brother son daughter wife hubby husband boyfriend girlfriend bf gf babe baby honey love boss manager landlord work office family home admin everyone chat group team club class school'.split(' '));
