// A question that comes in the page's own address, after #q=. A browser does not send what follows the # to the site, so
// the site is not handed the words: the page finds them, takes them out of the address and seals them like any other.
// It is how somebody asks from the address bar, and how a question is sent to a friend as a link.

export const MARK = '#q=';
/** What goes into a browser's own search shortcuts: it puts what was typed where the %s is. */
export const SHORTCUT = `https://orrerynode.com/try${MARK}%s`;
export const SHORTCUT_FOUR = `https://orrerynode.com/models${MARK}%s`;
/** As long as the question field takes. */
export const LONGEST = 400;

/** The question an address holds, or null. Everything after the mark is the question: browsers leave & and + as they are
 * there. In a link somebody wrote by hand a + between two words stands for a space. */
export function questionIn(hash: string): string | null {
  if (!hash.startsWith(MARK)) return null;
  const raw = hash.slice(MARK.length);
  try {
    return decodeURIComponent(raw.includes('%20') ? raw : raw.replace(/(?<=[^+])\+(?=[^+])/g, ' ')).replace(/\s+/g, ' ').trim() || null;
  } catch {
    return null;
  }
}

type Page = {
  location: Pick<Location, 'hash' | 'pathname' | 'search' | 'reload'>;
  history: Pick<History, 'state' | 'replaceState'>;
  document: Pick<Document, 'referrer' | 'visibilityState' | 'addEventListener' | 'removeEventListener'>;
  performance: { getEntriesByType(t: 'navigation'): { type?: string }[] };
  top: unknown;
  self: unknown;
  addEventListener(t: 'hashchange', f: () => void): void;
  removeEventListener(t: 'hashchange', f: () => void): void;
};

/** Hands on the question in the address, once, when somebody is looking at the page. `typed` is true when they came from
 * the address bar: that question is asked at once. One that came with a link waits for them to press. Returns what stops it. */
export function fromAddress(on: (question: string, typed: boolean) => void, page: Page = window as unknown as Page): () => void {
  const { location: at, document: doc } = page, q = questionIn(at.hash);
  let look: (() => void) | null = null;
  if (at.hash.startsWith(MARK)) page.history.replaceState(page.history.state, '', at.pathname + at.search);
  if (q) {
    // A question is only ever there after a reload when this page did that itself, for the next one typed.
    const again = page.performance.getEntriesByType('navigation')[0]?.type === 'reload';
    const typed = (again || !doc.referrer) && page.top === page.self && q.length <= LONGEST, give = () => on(q.slice(0, LONGEST), typed);
    // A browser may get a page ready before its address was entered, or open it behind another one.
    if (doc.visibilityState === 'visible') give();
    else {
      look = () => {
        if (doc.visibilityState !== 'visible') return;
        doc.removeEventListener('visibilitychange', look!);
        give();
      };
      doc.addEventListener('visibilitychange', look);
    }
  }
  // The next one typed while this page is open changes the address and loads nothing.
  const next = () => { if (at.hash.startsWith(MARK)) at.reload(); };
  page.addEventListener('hashchange', next);
  return () => {
    page.removeEventListener('hashchange', next);
    if (look) doc.removeEventListener('visibilitychange', look);
  };
}
