// What a browser may do with a page of ours: load from this site and send to this site, and to no other address. The browser
// keeps to it by itself, so a tracker put in a page by mistake, by us or by a package we use, gets nowhere (/leak tries it).
const RULES: [string, string][] = [
  ['default-src', "'self'"],
  // The page's own start-up lines stand in the page itself, so those are let in; a file of anybody else's is not.
  ['script-src', "'self' 'unsafe-inline'"],
  ['style-src', "'self' 'unsafe-inline'"],
  // data: and blob: are things already in the browser, a picture somebody picked for one. They lead to no address.
  ['img-src', "'self' data: blob:"],
  ['media-src', "'self' data: blob:"],
  ['font-src', "'self' data:"],
  ['connect-src', "'self'"],
  ['worker-src', "'self'"],
  ['frame-src', "'self'"],
  ['object-src', "'none'"],
  ['base-uri', "'self'"],
  ['form-action', "'self'"],
];

/** The line this site sends with a page. `framed` is the question box that stands on other people's pages. */
export function onlyHere({ framed = false, dev = false } = {}): string {
  const rules = RULES.map(([k, v]) => `${k} ${k === 'script-src' && dev ? `${v} 'unsafe-eval'` : v}`);
  return [...rules, ...(framed ? [] : ["frame-ancestors 'self'"])].join('; ');
}

/** The rule of ours that stands for what a browser names: it says `script-src-elem` where we wrote `script-src`. */
export const ruleFor = (named: string): string => (RULES.find(([r]) => r === named || named.startsWith(`${r}-`)) ?? RULES[0])[0];
