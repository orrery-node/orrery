// What a phone is told when somebody keeps the site on it. It opens at the question box, and every page of the site stays
// inside it. It also stands in the list a phone shows when somebody shares something. The site gives this out at /manifest.webmanifest (app/manifest.ts).
import { NAME } from '../brand.ts';
import { APP_PATH } from './homescreen.ts';
import { SHARE_TARGET } from './sharein.ts';

export const APP_MANIFEST = {
  id: APP_PATH,
  name: NAME,
  short_name: NAME,
  description: 'Ask a private AI. No account, no wallet: your phone seals each question to the computer that answers it.',
  lang: 'en',
  start_url: APP_PATH,
  scope: '/',
  display: 'standalone' as const,
  background_color: '#000000',
  theme_color: '#000000',
  categories: ['productivity', 'utilities'],
  icons: [
    { src: '/app-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' as const },
    { src: '/app-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' as const },
    { src: '/app-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' as const },
  ],
  shortcuts: [
    { name: 'Ask four models at once', short_name: 'Ask four', url: '/models' },
    { name: 'See the nodes', short_name: 'Nodes', url: '/run' },
  ],
  share_target: SHARE_TARGET,
};
