// The site as an app on a phone: what somebody has to press to keep it on their home screen, by the phone they hold.
// Nothing here is sent anywhere; it only chooses which steps to show.

/** Where the app opens, and the page that says how to keep it. */
export const APP_PATH = '/app';
export const APP_URL = `https://orrerynode.com${APP_PATH}`;

export type Phone = 'iphone' | 'android';

/** The phone or tablet a page is open on, or null on a computer. An iPad calls itself a Macintosh, and has fingers. */
export function phoneOf(ua: string, touches = 0): Phone | null {
  if (/Android/i.test(ua)) return 'android';
  return /iPhone|iPod|iPad/.test(ua) || (/Macintosh/.test(ua) && touches > 1) ? 'iphone' : null;
}

/** The page is open inside another app, the way X opens a link. Such a window cannot keep a site: a browser has to. */
export function insideAnApp(ua: string, touches = 0): boolean {
  const phone = phoneOf(ua, touches);
  return phone === 'android' ? /; wv\)/.test(ua) : phone === 'iphone' && !/Safari\//.test(ua);
}

/** What to press. The names are the ones on the buttons: Apple's iPhone guide and Chrome's help, read 27 December 2026. */
export const KEEP: Record<Phone, { name: string; browser: string; steps: string[] }> = {
  iphone: { name: 'iPhone', browser: 'Safari', steps: ['In Safari, tap Share. On a newer iPhone it is under the button beside the address.', 'Scroll down and tap Add to Home Screen.', 'Leave Open as Web App on, and tap Add.'] },
  android: { name: 'Android', browser: 'Chrome', steps: ['In Chrome, tap the three dots beside the address.', 'Tap Install and create shortcut, then Install.', 'Say yes, and it is with your other apps.'] },
};

/** APP_URL as a QR code, for the phone of somebody at a computer: the dark squares of each row, from the first column.
 * node/test/homescreen.test.ts makes it again with the encoder the package has. */
export const APP_QR = [
  '#######  #      # #######',
  '#     # ## ## ##  #     #',
  '# ### #  ###  ### # ### #',
  '# ### # ## # # #  # ### #',
  '# ### #   # ##  # # ### #',
  '#     # # #  #### #     #',
  '####### # # # # # #######',
  '            #   #',
  '##### ##### ###  # # # #',
  '  #  # # #      ## #   #',
  '#   ### ## ### #  #### ##',
  '   #     ###  # #  ##   #',
  ' ###  ## # ####  ## # ###',
  '#  ###  ### ##  ## # # #',
  '#  ## #  ## ##### #### ##',
  '# #  #  # # # ##   ##   #',
  '#  ## ####   ## ##### #',
  '        #  # #  #   ##',
  '####### # # # # # # # ###',
  '#     #     # # #   ##',
  '# ### # ###  # ###### #',
  '# ### # ## # # #### #####',
  '# ### # ###  ###     ## #',
  '#     # ##  # # ######  #',
  '####### ##  ###  ########',
];
/** The code as one path, a unit to a square. */
export const qrPath = (rows: string[]): string => rows.map((r, y) => [...r.matchAll(/#+/g)].map((m) => `M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`).join('')).join('');
