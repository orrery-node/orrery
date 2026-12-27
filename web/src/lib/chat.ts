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

const ROLE = new Set('noreply reply donotreply support info service services billing team hello news newsletter notification notifications notify alert alerts account accounts security admin contact help helpdesk sales marketing mailer postmaster bounce update updates order orders invoice invoices payment payments customer customers care verify verification confirm confirmation office hr jobs careers recruiting store shop webmaster system delivery shipping member members membership'.split(' '));
const TRADE = /(?:^|[^\p{L}])(?:support|team|bank|services?|customer|billing|notifications?|alerts?|security|newsletter|help ?desk|inc|llc|ltd|gmbh|corp|store|shop|insurance|university|airlines?|delivery|no-?reply)(?!\p{L})|\.(?:com|net|org|io|co|app)\b/iu;
/** Whether an email is written in the name of a firm: "PayPal Support", or anything at "no-reply@". */
export const forFirm = (name: string, address: string): boolean => TRADE.test(name) || address.split('@')[0].toLowerCase().split(/[._+-]/).some((w) => ROLE.has(w));

/** Whoever an address is written after: "Zuzka <zuzka@...>", at the top of an email or where an answer quotes one, in
 * whatever letters. */
export function addressed(text: string): { who: string; at: number }[] {
  return [...text.matchAll(/<(?:mailto:)?([^\s<>@]{1,64}@[^\s<>@]{3,253})>/g)].flatMap((m) => {
    const from = text.lastIndexOf('\n', m.index - 1) + 1, before = text.slice(Math.max(from, m.index - 90), m.index).replace(/[\s("'*\[]+$/, ''), quoted = /"\s*$/.test(text.slice(from, m.index));
    const who = (quoted ? before.slice(before.lastIndexOf('"') + 1) : before.slice(Math.max(...[...',;:<>"'].map((c) => before.lastIndexOf(c))) + 1).replace(/^\d{2}(?=\D)/, '')).replace(/^[^\p{L}]*(?:[ap]\.?m\.?\s)?[^\p{L}]*/iu, '');
    const top = /^(?:from|to|cc|reply-to):/i.test(text.slice(from, from + 9)), words = who.split(/\s+/);
    if (!who || who.length > 50 || words.length > 5 || forFirm(who, m[1]) || (!top && words.some((w) => /^\p{Ll}{4,}/u.test(w)))) return [];
    return [{ who, at: text.lastIndexOf(who, m.index) }];
  });
}

/** What people save somebody as when it is not their name. It leads to nobody, and it is what a quarrel is about. */
export const KIN = new Set('mum mom mama mommy mummy mam ma dad daddy papa pa pop grandma grandpa granny nan nana grandad aunt auntie uncle sis sister bro brother son daughter wife hubby husband boyfriend girlfriend bf gf babe baby honey love boss manager landlord work office family home admin everyone chat group team club class school'.split(' '));
