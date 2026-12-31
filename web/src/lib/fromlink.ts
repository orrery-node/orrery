// The page a link with a talk opens (lib/moved).
import { GO, secretIn } from './moved.ts';

type Page = {
  location: Pick<Location, 'hash' | 'pathname' | 'search'>;
  history: Pick<History, 'state' | 'replaceState'>;
  document: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;
  addEventListener(t: 'hashchange', f: () => void): void;
  removeEventListener(t: 'hashchange', f: () => void): void;
};
/** The secret in a link of this site that somebody pastes, and nothing in anything else. */
export function linkIn(pasted: string, host: string): string | null {
  const link = /^https?:\/\/([^\s/?#]+)\/[a-z]*(#go=[A-Za-z0-9_-]{22})$/.exec(pasted.trim());
  return link && link[1] === host ? secretIn(link[2]!) : null;
}

/** Hands on the secret in the address, once, when somebody is looking: a browser that gets the page ready behind another one
 * would use the link up. The address loses it first. Null for a link that was cut short. Returns what stops it. */
export function fromLink(on: (secret: string | null) => void, page: Page = window as unknown as Page): () => void {
  const { location: here, document: doc } = page;
  let waits: { secret: string | null } | null = null;
  const give = () => { if (waits && doc.visibilityState === 'visible') { const { secret } = waits; waits = null; on(secret); } };
  const look = () => {
    if (!here.hash.startsWith(GO)) return;
    waits = { secret: secretIn(here.hash) };
    page.history.replaceState(page.history.state, '', here.pathname + here.search);
    give();
  };
  look();
  page.addEventListener('hashchange', look);
  doc.addEventListener('visibilitychange', give);
  return () => { page.removeEventListener('hashchange', look); doc.removeEventListener('visibilitychange', give); };
}
