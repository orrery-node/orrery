// Where locked talks are kept in this browser, and what stands on the outside of them (lib/locked has the lock itself).

export type Bytes = Uint8Array<ArrayBuffer>;
/** Which passkey opens the talks, what it is called among somebody's passkeys, and the open half of the key they are locked with.
 * None of it is a secret. */
export type Lock = { cred: Bytes; pub: Bytes; name: string };
/** One talk as it is kept: a line that says which it is and the words, each in a box of its own. */
export type Box = { id: string; head: Bytes; body: Bytes };

/** The lock stands beside the notes, so a page knows at once whether talks are kept here. */
export const LOCK = 'orrery-talks';
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)), unb64 = (s: string): Bytes => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function lockHere(store: Store | null): Lock | null {
  try {
    const { cred, pub, name } = JSON.parse(store?.getItem(LOCK) ?? 'null') as Record<string, string>, l = { cred: unb64(cred!), pub: unb64(pub!), name: name! };
    return l.cred.length && l.pub.length === 32 && typeof l.name === 'string' ? l : null;
  } catch { return null; }
}
/** False in a browser that keeps nothing. */
export function setLock(store: Store | null, l: Lock | null): boolean {
  try {
    if (!store) return false;
    if (l) store.setItem(LOCK, JSON.stringify({ cred: b64(l.cred), pub: b64(l.pub), name: l.name })); else store.removeItem(LOCK);
    return true;
  } catch { return false; }
}

/** Whether a browser keeps anything for this site: asked before a passkey is made for it. */
export function keeps(store: Store | null): boolean {
  try {
    store!.setItem(`${LOCK}/try`, '1');
    store!.removeItem(`${LOCK}/try`);
    return true;
  } catch { return false; }
}
export const same = (a: Uint8Array | null | undefined, b: Uint8Array | null | undefined): boolean => !!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]);

/** A name for a talk that says nothing: not when it was, and not which came first. */
export const newId = (): string => [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, '0')).join('');

/** What became of a box: it was put away, the talk was removed in another tab, another tab went on with the same talk, or it is
 * not to be kept any more. */
export type Did = 'put' | 'gone' | 'other' | 'no';
export type Place = { all(): Promise<Box[]>; /** `seen` is the line this tab last put or read under that name, and null for a talk that is new. */ put(b: Box, seen: Bytes | null, may: () => boolean): Promise<Did>; drop(id: string): Promise<void>; clear(): Promise<void> };

/** This browser's own store for the site. Everything it does throws where a browser keeps nothing, as some do in a private window. */
export function placeIn(idb: () => IDBFactory): Place {
  let there: Promise<IDBDatabase> | null = null;
  const open = () => (there ??= new Promise<IDBDatabase>((ok, no) => {
    const ask = idb().open(LOCK, 1);
    ask.onupgradeneeded = () => void ask.result.createObjectStore('talks', { keyPath: 'id' });
    ask.onerror = () => no(ask.error);
    ask.onsuccess = () => {
      const db = ask.result;
      // Another tab that wants to clear it isn't kept waiting, and a phone shuts it for a page in the background.
      db.onversionchange = () => { db.close(); there = null; };
      db.onclose = () => { there = null; };
      ok(db);
    };
  }));
  const once = async <T,>(mode: IDBTransactionMode, use: (s: IDBObjectStore, say: (x: T) => void) => void): Promise<T> => {
    const mine = open();
    try {
      const db = await mine;
      return await new Promise<T>((ok, no) => {
        let said: T;
        const t = db.transaction('talks', mode);
        t.oncomplete = () => ok(said);
        t.onabort = t.onerror = () => no(t.error);
        use(t.objectStore('talks'), (x) => { said = x; });
      });
    } catch (e) {
      if (there === mine) there = null;
      void mine.then((db) => db.close(), () => undefined);
      throw e;
    }
  };
  /** Once more when it fails: what was opened an hour ago may be shut by now. */
  const within = <T,>(mode: IDBTransactionMode, use: (s: IDBObjectStore, say: (x: T) => void) => void): Promise<T> => once(mode, use).catch(() => once(mode, use));
  return {
    all: () => within<Box[]>('readonly', (s, say) => { const r = s.getAll(); r.onsuccess = () => say(r.result as Box[]); }),
    // What is there is read in the same transaction, so nothing another tab did in between is written over.
    put: (b, seen, may) => within<Did>('readwrite', (s, say) => {
      const r = s.get(b.id);
      r.onsuccess = () => {
        const was = (r.result as Box | undefined)?.head, did = !may() ? 'no' : was ? (same(was, seen) || same(was, b.head) ? 'put' : 'other') : seen ? 'gone' : 'put';
        if (did === 'put') s.put(b);
        say(did);
      };
    }),
    drop: (id) => within<void>('readwrite', (s) => void s.delete(id)),
    clear: () => within<void>('readwrite', (s) => void s.clear()),
  };
}

/** Whether a press on the button has a chance. A browser that doesn't know is asked by the press itself. */
export async function mayLock(w: { PublicKeyCredential?: unknown } = globalThis): Promise<boolean> {
  const p = w.PublicKeyCredential as { getClientCapabilities?: () => Promise<Record<string, boolean>>; isUserVerifyingPlatformAuthenticatorAvailable?: () => Promise<boolean> } | undefined;
  if (!p) return false;
  const can = await p.getClientCapabilities?.().catch(() => null);
  return can?.['extension:prf'] !== false && (await p.isUserVerifyingPlatformAuthenticatorAvailable?.().catch(() => false)) === true;
}
