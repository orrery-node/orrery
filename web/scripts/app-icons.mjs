// The icons a phone puts on a home screen, drawn from the site's own icon: node scripts/app-icons.mjs <playwright's index.mjs>
// The maskable one fills its square and keeps the mark inside the middle four fifths, because each phone cuts its own shape.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { chromium } = await import(pathToFileURL(process.argv[2]).href);
const web = join(dirname(fileURLToPath(import.meta.url)), '..'), icon = readFileSync(join(web, 'src/app/icon.svg'), 'utf8');
const full = icon.replace(/<rect [^>]*\/>/, '').replace('viewBox="0 0 24 24"', 'viewBox="-4.2 -4.2 32.4 32.4"');
const browser = await chromium.launch();
for (const [name, size, svg, ground] of [['app-192', 192, icon, null], ['app-512', 512, icon, null], ['app-maskable-512', 512, full, '#0a0a0c']]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>*{margin:0}body{background:${ground ?? 'transparent'}}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  await page.screenshot({ path: join(web, 'public', `${name}.png`), omitBackground: !ground });
}
await browser.close();
