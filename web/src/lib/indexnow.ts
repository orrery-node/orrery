// Tells search engines which of our pages a deploy changed, the moment it is live: IndexNow, where one word to one of them
// reaches Bing, Naver, Yandex, Seznam, Yep and Amazon (indexnow.org). Without it a small site waits weeks to be read again.
// What changed is what the sitemap says it is: the one still being served when this server starts, against its own. The same
// version started again finds no difference and says nothing.
import { SITE_URL } from '../brand.ts';
import { CHANGED } from '../data/changed.ts';
import { KEPT, modelPath } from './models.ts';
import { PAGES } from './pages.ts';

/** Shows that whoever tells them runs the site: the file /<key>.txt holds the same. Not a secret, it is read by anybody. */
export const INDEX_KEY = '4baac9638b94a76df3ede048fd1a9fbd';
export const INDEX_NOW = 'https://api.indexnow.org/indexnow';

type Get = (url: string, init?: RequestInit) => Promise<Response>;
const urlOf = (path: string) => new URL(path, SITE_URL).toString();
export const sitemapRows = () => [
  ...PAGES.map((p) => ({ url: urlOf(p.path), lastModified: CHANGED[p.path] })),
  ...KEPT.map((id) => ({ url: urlOf(modelPath(id)), lastModified: CHANGED['/models'] })),
];

/** The pages of `rows` that a sitemap does not have, or has with another time. */
export function changedSince(xml: string, rows: { url: string; lastModified: string }[]): string[] {
  const was = new Map([...xml.matchAll(/<url>\s*<loc>([^<]+)<\/loc>(?:\s*<lastmod>([^<]+)<\/lastmod>)?/g)].map((m) => [m[1], m[2] ? Date.parse(m[2]) : 0]));
  return rows.filter((r) => was.get(r.url) !== Date.parse(r.lastModified)).map((r) => r.url);
}

const wait = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms).unref?.(); });

/** Runs once when a server of the real site starts. Never throws: a search engine that is away is no reason to be. */
export async function tellSearch(get: Get, o: { log(line: string): void; pause?: (ms: number) => Promise<void> }): Promise<string> {
  const pause = o.pause ?? wait, read = async (url: string) => { const r = await get(url, { signal: AbortSignal.timeout(10_000), cache: 'no-store' }); return r.ok ? r.text() : null; };
  const said = await (async () => {
    // First, while the version before this one still answers there.
    const before = await read(urlOf('/sitemap.xml'));
    if (!before?.includes('<urlset')) return 'the sitemap in use could not be read, so nothing was told';
    const urls = changedSince(before, sitemapRows());
    if (!urls.length) return 'no page changed';
    // Then once this one does, since they come for the key and the pages right away.
    for (let i = 0; ; i++) {
      await pause(60_000);
      const now = await read(urlOf('/sitemap.xml')).catch(() => null);
      if (now && !changedSince(now, sitemapRows()).length && (await read(urlOf(`/${INDEX_KEY}.txt`)).catch(() => null))?.trim() === INDEX_KEY) break;
      if (i === 14) return `${urls.length} pages changed, but this version was not live after 15 minutes`;
    }
    const r = await get(INDEX_NOW, { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, signal: AbortSignal.timeout(20_000), body: JSON.stringify({ host: new URL(SITE_URL).host, key: INDEX_KEY, keyLocation: urlOf(`/${INDEX_KEY}.txt`), urlList: urls }) });
    void r.body?.cancel().catch(() => undefined);
    return `told of ${urls.length} changed page${urls.length === 1 ? '' : 's'}: ${r.status}`;
  })().catch((e: Error) => `not told: ${e.message}`);
  o.log(`[search] ${said}`);
  return said;
}
