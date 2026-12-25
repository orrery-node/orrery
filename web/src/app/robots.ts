import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/brand';
import { NOT_CRAWLED, PREVIEWS } from '@/lib/pages';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: NOT_CRAWLED }, { userAgent: PREVIEWS, allow: '/' }],
    sitemap: new URL('/sitemap.xml', SITE_URL).toString(),
  };
}
