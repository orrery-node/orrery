// Ways a web page can hand your words to another company, each tried for real (/leak). A browser that refuses says so with an
// event that names the rule; only that counts as refused. The address is one nobody can own (RFC 2606), unless a reader
// gives one of their own to watch.
export const NOWHERE = 'tracker.example';
export const SAMPLE = 'Is it normal to cry before work every day?';

export type Way = { id: string; name: string; is: string; go: (at: string, words: string) => void };
const q = (words: string) => encodeURIComponent(words);
const gone = (e: HTMLElement) => { document.body.append(e); setTimeout(() => e.remove(), 4_000); };

export const WAYS: Way[] = [
  { id: 'call', name: 'A call in the background', is: 'How most analytics send', go: (at, w) => void fetch(`https://${at}/call`, { method: 'POST', mode: 'no-cors', body: w }).catch(() => undefined) },
  { id: 'beacon', name: 'A beacon', is: 'Goes out as you close the page', go: (at, w) => void navigator.sendBeacon(`https://${at}/beacon`, w) },
  { id: 'pixel', name: 'A tracking pixel', is: 'Your words are in its address', go: (at, w) => { new Image().src = `https://${at}/pixel.gif?w=${q(w)}`; } },
  { id: 'script', name: 'Their script', is: 'One line, and it reads the whole page', go: (at, w) => { const s = document.createElement('script'); s.src = `https://${at}/tag.js?w=${q(w)}`; gone(s); } },
  { id: 'style', name: 'A stylesheet or a font', is: 'Looks like decoration', go: (at, w) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = `https://${at}/font.css?w=${q(w)}`; gone(l); } },
  { id: 'line', name: 'A line that stays open', is: 'Sends while you type', go: (at, w) => { const s = new WebSocket(`wss://${at}/line?w=${q(w)}`); s.onopen = () => s.close(); } },
  { id: 'frame', name: 'A hidden page inside the page', is: 'How ad networks compare notes', go: (at, w) => { const f = document.createElement('iframe'); f.hidden = true; f.src = `https://${at}/frame?w=${q(w)}`; gone(f); } },
  { id: 'form', name: 'A form that sends itself', is: 'No button, nobody pressed it', go: (at, w) => {
    const into = document.createElement('iframe'), f = document.createElement('form'), i = document.createElement('input');
    into.name = 'leak-form'; into.hidden = true; f.method = 'POST'; f.action = `https://${at}/form`; f.target = into.name; f.hidden = true; i.name = 'w'; i.value = w; f.append(i); gone(into); gone(f); f.submit();
  } },
];

/** What came of one way: refused, with the rule the browser named, or no word from the browser within the time it was given. */
export type Tried = { refused: string } | { refused: null };

/** Tries one way and waits for what the browser says about it. */
export function tryOne(way: Way, at: string, words: string, wait = 2_000): Promise<Tried> {
  return new Promise((done) => {
    const end = (t: Tried) => { clearTimeout(late); document.removeEventListener('securitypolicyviolation', said); done(t); };
    const said = (e: SecurityPolicyViolationEvent) => { if (e.disposition === 'enforce' && e.blockedURI.includes(at)) end({ refused: e.effectiveDirective }); };
    const late = setTimeout(() => end({ refused: null }), wait);
    document.addEventListener('securitypolicyviolation', said);
    try { way.go(at, words); } catch { /* A browser may also throw when it refuses. The event says which it was. */ }
  });
}

/** An address as somebody types it, down to its name: no scheme, no path. Nothing when it isn't one, or when it is this site. */
export function hostOf(typed: string, here: string): string | null {
  const t = typed.trim().toLowerCase().replace(/^[a-z]+:\/\//, '').split(/[/?#]/)[0];
  return /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(t) && t !== here ? t : null;
}

export const told = (t: Record<string, Tried>): { refused: number; quiet: number } => {
  const all = Object.values(t);
  return { refused: all.filter((x) => x.refused).length, quiet: all.filter((x) => !x.refused).length };
};

/** The day the lists of other pages were read, signed out, from what each page sends a browser. */
export const READ = '2 January 2027';
export type Page = { who: string; to: string; names?: string[]; pictures: string; ours?: true };
/** To whom each page lets a browser send, by its `connect-src`, and from where pictures may come, by its `img-src`. */
export const PAGES: Page[] = [
  { who: 'Grok', to: '16 other companies', names: ['TikTok', 'Meta', 'Snapchat', 'Reddit', 'Google', 'Microsoft', 'Amazon', 'Mixpanel', 'Hightouch', 'OneTrust', 'Box', 'hCaptcha', 'Mapbox', 'PayPal', 'Plaid', 'Stripe'], pictures: 'Any address' },
  { who: 'ChatGPT', to: '14 other companies', names: ['TikTok', 'Meta', 'Snapchat', 'Reddit', 'Google', 'Microsoft', 'Datadog', 'Sentry', 'Atlassian', 'Mapbox', 'Plaid', 'Spotify', 'Stripe', 'Very Good Security'], pictures: 'Any address' },
  { who: 'Venice', to: 'No limit set', pictures: 'No limit set' },
  { who: 'Perplexity', to: 'No limit set', pictures: 'No limit set' },
  { who: 'Copilot', to: 'Microsoft only', pictures: 'Any address' },
  { who: 'Gemini', to: 'Google only, its ad network included', pictures: 'Google only' },
  { who: 'Chutes chat', to: 'Chutes only, its file store at Google included', pictures: 'Itself' },
  { who: 'Duck.ai', to: 'DuckDuckGo only', pictures: 'DuckDuckGo only' },
  { who: 'orrerynode.com', to: 'Itself', pictures: 'Itself', ours: true },
];
