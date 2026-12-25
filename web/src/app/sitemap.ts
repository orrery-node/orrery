import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/brand';
import { PAGES } from '@/lib/pages';

export default function sitemap(): MetadataRoute.Sitemap {
  return PAGES.map((p) => ({ url: new URL(p.path, SITE_URL).toString() }));
}
