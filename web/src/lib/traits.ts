// Reads what every page may read, without a permission and without a question: this is all of what the print is drawn from.
import type { Trait } from './print.ts';

const FONTS = ['Arial', 'Arial Black', 'Avenir', 'Baskerville', 'Bahnschrift', 'Calibri', 'Cambria', 'Candara', 'Cantarell', 'Comic Sans MS', 'Consolas', 'Constantia', 'DejaVu Sans', 'Didot', 'Franklin Gothic Medium', 'Futura', 'Gabriola', 'Garamond', 'Geneva', 'Georgia', 'Gill Sans', 'Helvetica Neue', 'Hoefler Text', 'Impact', 'Ink Free', 'Liberation Sans', 'Lucida Grande', 'Menlo', 'Monaco', 'Noto Sans', 'Optima', 'Palatino', 'Papyrus', 'Roboto', 'Segoe UI', 'SF Pro', 'Skia', 'Sitka', 'Tahoma', 'Trebuchet MS', 'Ubuntu', 'Verdana', 'Zapfino'];
const short = (n: number) => n.toString(16).padStart(8, '0').slice(0, 6);
const sum = (a: ArrayLike<number>) => { let h = 2166136261; for (let i = 0; i < a.length; i++) { h ^= Math.round(a[i]) & 255; h = Math.imul(h, 16777619) >>> 0; } return h; };

/** A few words and a curve, drawn and read back. Chip, driver and fonts each round the edges in their own way. */
function drawn(): string {
  const c = document.createElement('canvas'); c.width = 260; c.height = 60; const x = c.getContext('2d', { willReadFrequently: true }); if (!x) return 'not allowed';
  x.textBaseline = 'top'; x.font = '18px Arial, sans-serif'; x.fillStyle = '#f60'; x.fillRect(120, 4, 60, 24); x.fillStyle = '#069'; x.fillText('Who is asking? \u03a9 \u2603', 4, 12); x.fillStyle = 'rgba(40,160,90,.7)'; x.fillText('Who is asking? \u03a9 \u2603', 6, 15); x.beginPath(); x.arc(210, 30, 21.3, 0, 5.1); x.strokeStyle = '#a06'; x.lineWidth = 2.3; x.stroke();
  const a = x.getImageData(0, 0, 260, 60).data, b = x.getImageData(0, 0, 260, 60).data, one = sum(a); return one === sum(b) ? short(one) : 'different every time';
}
/** A short tone, worked out and never played. */
async function heard(): Promise<string> {
  const A = (window as unknown as { OfflineAudioContext?: typeof OfflineAudioContext }).OfflineAudioContext; if (!A) return 'not allowed';
  const c = new A(1, 4_500, 44_100), o = c.createOscillator(), k = c.createDynamicsCompressor(); o.type = 'triangle'; o.frequency.value = 9_870; k.threshold.value = -48; k.ratio.value = 11; o.connect(k); k.connect(c.destination); o.start(0);
  const d = (await c.startRendering()).getChannelData(0); let s = 0; for (let i = 3_000; i < 4_500; i++) s += Math.abs(d[i]); return s.toFixed(6);
}
function chip(): string {
  const gl = document.createElement('canvas').getContext('webgl'); if (!gl) return 'not allowed';
  const e = gl.getExtension('WEBGL_debug_renderer_info'), n = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); gl.getExtension('WEBGL_lose_context')?.loseContext();
  return n.replace(/^ANGLE \((.*)\)$/, '$1').replace(/, Unspecified Version$/, '').slice(0, 90);
}
function fonts(): string[] {
  const x = document.createElement('canvas').getContext('2d'); if (!x) return []; const wide = (f: string) => { x.font = `40px ${f}`; return x.measureText('mmmiiiWWQQ&10').width; };
  const plain = ['monospace', 'serif'].map((b) => [b, wide(b)] as const); return FONTS.filter((f) => plain.some(([b, w]) => wide(`"${f}", ${b}`) !== w));
}
const first = async (read: () => string | Promise<string>): Promise<string> => { try { return (await read()) || 'not told'; } catch { return 'not allowed'; } };

export async function traits(): Promise<Trait[]> {
  const n = navigator as Navigator & { deviceMemory?: number }, s = screen, has = (q: string) => matchMedia(q).matches;
  const rows: [string, string, () => string | Promise<string>, string][] = [
    ['ua', 'Browser and system', () => n.userAgent, 'Your browser sends this along with every page it opens.'],
    ['gpu', 'Graphics chip', chip, 'Any page that may draw in 3D can ask. It gives the whole print its shape here.'],
    ['draw', 'How it draws', drawn, 'The page drew a few words where you can\u2019t see them and read the picture back. Chip, system and fonts each round the edges their own way.'],
    ['tone', 'How it hums', heard, 'The page worked out a short tone and never played it. The last digits differ from one kind of machine to another.'],
    ['fonts', 'Fonts installed', () => { const f = fonts(); return `${f.length} of ${FONTS.length} tried: ${f.join(', ')}`; }, 'A page can\u2019t ask for the list, so it writes a word in each and measures how wide it gets.'],
    ['screen', 'Screen', () => `${s.width} \u00d7 ${s.height}, ${window.devicePixelRatio}\u00d7`, 'Its size, and how many dots stand for one.'],
    ['room', 'Screen left to use', () => `${s.availWidth} \u00d7 ${s.availHeight}`, 'The screen without your dock, taskbar or menu bar.'],
    ['colour', 'Colours', () => `${s.colorDepth} bit${has('(color-gamut: p3)') ? ', wide' : ''}${has('(dynamic-range: high)') ? ', bright' : ''}`, 'How many shades your screen shows, and whether it can do vivid ones.'],
    ['cores', 'Processor cores', () => String(n.hardwareConcurrency ?? 'not told'), 'How many things your computer can work on at once.'],
    ['memory', 'Memory', () => (n.deviceMemory ? `${n.deviceMemory} GB or more` : 'not told'), 'Chrome and Edge tell, rounded. Safari and Firefox don\u2019t.'],
    ['touch', 'Touch points', () => String(n.maxTouchPoints), 'How many fingers your screen feels at once.'],
    ['zone', 'Time zone', () => Intl.DateTimeFormat().resolvedOptions().timeZone, 'A VPN doesn\u2019t change this one.'],
    ['lang', 'Languages', () => n.languages.join(', '), 'In the order you like them best.'],
    ['form', 'Numbers and dates', () => `${(1234.5).toLocaleString()} \u00b7 ${new Date(2027, 0, 31).toLocaleDateString()}`, 'How your system writes them.'],
    ['taste', 'Light or dark', () => [has('(prefers-color-scheme: dark)') ? 'dark' : 'light', has('(prefers-reduced-motion: reduce)') ? 'less motion' : '', has('(prefers-contrast: more)') ? 'more contrast' : ''].filter(Boolean).join(', '), 'And whether you asked for less motion or more contrast.'],
    ['quiet', 'Do not track', () => ((n as { globalPrivacyControl?: boolean }).globalPrivacyControl ? 'yes' : n.doNotTrack === '1' ? 'yes, the old way' : 'no'), 'A wish not to be followed. Few people set it, so setting it is one more thing to know you by.'],
  ];
  return Promise.all(rows.map(async ([id, name, read, means]) => ({ id, name, value: (await first(read)).slice(0, 400), means })));
}
