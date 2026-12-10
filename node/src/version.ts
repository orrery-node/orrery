import { readFileSync } from 'node:fs';

/** The orrery-node release this code is, from its own package.json (the same path from src/ and from dist/). */
export const PACKAGE_VERSION: string | null = (() => {
  try {
    return (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version?: string }).version ?? null;
  } catch {
    return null;
  }
})();

/** The project's website, from the package's own package.json (its homepage): used only as the address an answer card
 * opens at, written into a line of text. Nothing in this package fetches it. */
export const PACKAGE_HOMEPAGE: string | null = (() => {
  try {
    const h = (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { homepage?: string }).homepage;
    return typeof h === 'string' && /^https:\/\/[^/\s]+$/.test(h) ? h : null;
  } catch {
    return null;
  }
})();
