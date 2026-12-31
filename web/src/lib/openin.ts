// A phone's browser has no wallet in it: the wallet is an app with a browser of its own. Each of these three documents one
// address that opens a page there once it is tapped. Read on 31 December 2026:
//   docs.phantom.com/phantom-deeplinks/other-methods/browse
//   docs.solflare.com/solflare/technical/deeplinks/other-methods/browse
//   docs.backpack.app/deeplinks/other-methods/browse
// It names the page to open and the site that asks, and nothing else goes along.
export const WALLET_APPS = [
  { name: 'Phantom', at: 'https://phantom.com/ul/browse/' },
  { name: 'Solflare', at: 'https://solflare.com/ul/v1/browse/' },
  { name: 'Backpack', at: 'https://backpack.app/ul/v1/browse/' },
] as const;

/** The address that opens a page of this site in a wallet's own browser. What a page's address says after ? or # stays here:
 * it can be a question or the key to a locked box, and the wallet's company would be told. */
export function openIn(app: (typeof WALLET_APPS)[number], path: string, origin: string): string {
  const page = new URL(path, origin);
  return `${app.at}${encodeURIComponent(page.origin + page.pathname)}?ref=${encodeURIComponent(page.origin)}`;
}
