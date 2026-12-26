import type { MetadataRoute } from 'next';
import { sitemapRows } from '@/lib/indexnow';

export default function sitemap(): MetadataRoute.Sitemap {
  return sitemapRows();
}
