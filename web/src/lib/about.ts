// What a search engine is told this site is, in the words of schema.org: "orrery" is also a model of the planets, and this
// says which one it has found. Facts that stand elsewhere on the site, and no ratings.
import { NAME, NPM_PACKAGE, NPM_URL, REPO_URL, SITE_URL, X_URL } from '../brand.ts';
import { RELEASES } from '../data/changelog.ts';

const at = (path: string) => new URL(path, SITE_URL).toString();

export const ABOUT_SITE = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'Organization', '@id': at('/#org'), name: NAME, url: at('/'), logo: at('/apple-icon.png'), sameAs: [X_URL, REPO_URL, NPM_URL].filter(Boolean) },
    { '@type': 'WebSite', '@id': at('/#site'), name: NAME, alternateName: [NPM_PACKAGE, new URL(SITE_URL).host], url: at('/'), publisher: { '@id': at('/#org') }, inLanguage: 'en' },
    {
      '@type': 'SoftwareApplication', '@id': at('/#app'), name: NPM_PACKAGE, applicationCategory: 'DeveloperApplication', operatingSystem: 'macOS, Linux, Windows',
      description: `Private AI inference, peer to peer. A router on your computer seals each request to the node that answers and pays that node on Solana, and the same package turns a computer into a node.`,
      url: at('/'), downloadUrl: NPM_URL, softwareVersion: RELEASES[0].version, dateModified: RELEASES[0].at, license: 'https://opensource.org/license/mit', offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, author: { '@id': at('/#org') },
    },
  ],
};

/** As it stands in the page: a "<" in it could end the element it is in. */
export const aboutJson = (): string => JSON.stringify(ABOUT_SITE).replace(/</g, '\\u003c');
