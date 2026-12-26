// The page somebody is reading, handed to this one. A bookmark on their own bar runs on that page when they click it: it
// opens /try in a new tab and gives that tab the words, the ones picked out or all of them. They go from one tab to the
// other inside the browser, so this site is never sent them. They wait beside the question field, as a file does, and
// nothing is asked until somebody asks it.

export const PAGE_MARK = '#page';
/** What the words go by when their page has no name. */
export const NO_NAME = 'That page';
const LONGEST_NAME = 80;

/** What the bookmark runs, as the person who keeps it can read it. */
export const bookmark = (site: string): string => `(() => {
  const words = String(getSelection()).trim() || document.body.innerText;
  const tab = open('${site}/try${PAGE_MARK}');
  addEventListener('message', function once(e) {
    if (e.source !== tab || e.origin !== '${site}') return;
    removeEventListener('message', once);
    tab.postMessage({ page: document.title, words }, '${site}');
  });
})()`;
/** The same as an address, which is what a bookmark holds. */
export const bookmarkAddress = (site: string): string => `javascript:${encodeURIComponent(bookmark(site).replace(/\n\s*/g, ' '))}`;

const nameOf = (title: unknown): string => (typeof title === 'string' ? title.replace(/[\s\p{Cc}]+/gu, ' ').trim().slice(0, LONGEST_NAME).trim() : '') || NO_NAME;

type Tab = { postMessage(message: unknown, origin: string): void };
type Said = { source: unknown; data: unknown };
type Page = {
  location: Pick<Location, 'hash' | 'pathname' | 'search'>;
  history: Pick<History, 'state' | 'replaceState'>;
  opener: Tab | null;
  addEventListener(t: 'message', f: (e: Said) => void): void;
  removeEventListener(t: 'message', f: (e: Said) => void): void;
};

/** Takes the words of the page that opened this one with the bookmark, once, and lets go of that page. `words` is null when
 * the two tabs cannot speak, which is what some sites ask of a browser. Returns what stops it. */
export function fromPage(on: (name: string, words: string | null) => void, page: Page = window as unknown as Page): () => void {
  const { location: at, opener: from } = page;
  if (at.hash !== PAGE_MARK) return () => undefined;
  page.history.replaceState(page.history.state, '', at.pathname + at.search);
  if (!from) {
    on(NO_NAME, null);
    return () => undefined;
  }
  const take = (e: Said) => {
    const said = e.data as { page?: unknown; words?: unknown } | null;
    if (e.source !== from || typeof said?.words !== 'string') return;
    stop();
    page.opener = null;
    on(nameOf(said.page), said.words);
  };
  const stop = () => page.removeEventListener('message', take);
  page.addEventListener('message', take);
  from.postMessage('ready', '*');
  return stop;
}
