import type { MetadataRoute } from 'next';
import { APP_MANIFEST } from '@/lib/appmanifest';

const manifest = (): MetadataRoute.Manifest => APP_MANIFEST;
export default manifest;
