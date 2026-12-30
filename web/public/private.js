// Private AI about the page it stands on, in one line:
//
//   <script async src="https://orrerynode.com/private.js"></script>
//
// It puts a question box where that line is. The box is a frame of orrerynode.com, and a browser keeps a frame of one site
// apart from the page of another: this page can't read what somebody asks in it, nor the answer. What the box gets from the
// page is all below: its title, the words on it that anybody sees, the questions its owner offers, and whether it is dark.
// They go from the page to the frame inside the browser, and stay there until somebody asks.
//
//   data-about="#product"                   the part of the page to ask about, and nothing else. Without it: main, article or all
//   data-ask="Is it waterproof?|Can I return it?"   up to three questions to offer
//   data-in="#help"                         where the box goes, when that is somewhere else
//   data-tone="light"                       or dark. Otherwise the box goes by the page
//
// Point data-about at words that anyone may read. On a page about one customer, they would go to the computer that answers.
(() => {
  const me = document.currentScript ?? [...document.scripts].find((s) => /\/private\.js([?#]|$)/.test(s.src));
  const here = (window[Symbol.for('orrerynode.com/private.js')] ??= { lines: new WeakSet(), boxes: new WeakSet() });
  if (!me || here.lines.has(me)) return;
  here.lines.add(me);
  // A browser seals nothing in a page that came over plain http, nor in any frame on it.
  if (!window.isSecureContext) return console.warn('orrerynode.com/private.js: the question box needs a page that comes over https.');
  const home = new URL(me.src).origin, { about, ask, in: where, tone } = me.dataset, box = document.createElement('iframe');
  box.src = `${home}/embed/box`;
  box.title = 'Ask private AI about this page';
  box.loading = 'lazy';
  // The frame isn't told which page it is on.
  box.referrerPolicy = 'no-referrer';
  box.style.cssText = 'display:block;width:100%;max-width:680px;height:168px;border:0;border-radius:16px;color-scheme:light';
  here.boxes.add(box);

  const find = (what) => { try { return document.querySelector(what); } catch { return null; } };
  // With data-about it is that part or nothing: a page without it may be one its owner never meant.
  const words = () => String((about !== undefined ? find(about) : find('main') ?? find('article') ?? document.body)?.innerText ?? '').slice(0, 900_000);
  /** Whether what is behind the box is dark, as it is painted, whichever way its colour is written. */
  const dark = () => {
    const c = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
    for (let e = box.parentElement; c && e; e = e.parentElement) {
      c.clearRect(0, 0, 1, 1);
      c.fillStyle = getComputedStyle(e).backgroundColor;
      c.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = c.getImageData(0, 0, 1, 1).data;
      if (a > 127) return r * 0.3 + g * 0.59 + b * 0.11 < 128;
    }
    // Nothing is painted, so the page has the browser's own white, or its black when it says it can be dark.
    const css = getComputedStyle(document.documentElement).colorScheme, can = (css && css !== 'normal' ? css : find('meta[name="color-scheme"]')?.content) ?? '';
    return can.includes('dark') && (!can.includes('light') || matchMedia('(prefers-color-scheme: dark)').matches);
  };
  let told = '';
  const tell = () => {
    const now = { page: document.title, words: words(), asks: (ask ?? '').split('|'), tone: tone ?? (dark() ? 'dark' : 'light') }, as = JSON.stringify(now);
    if (as === told) return;
    told = as;
    box.contentWindow?.postMessage(now, home);
  };
  addEventListener('message', (e) => {
    if (e.source !== box.contentWindow || e.origin !== home) return;
    if (e.data?.box === 'ready') { told = ''; tell(); }
    // It is one height until somebody asks and another one from then on, so not even the length of an answer is told.
    if (Number.isFinite(e.data?.tall)) box.style.height = `${Math.min(640, Math.max(96, e.data.tall))}px`;
  });
  // The page can have changed by the time somebody goes to the box. Some browsers say where they went a moment after.
  addEventListener('blur', () => setTimeout(() => { if (document.activeElement === box) tell(); }));

  const place = () => {
    // A page put back from a copy of itself has the copy's box on it, which nobody listens to.
    for (const old of document.querySelectorAll(`iframe[src="${box.src}"]`)) if (!here.boxes.has(old)) old.remove();
    const there = where && find(where);
    if (there) there.append(box);
    else if (me.parentElement && me.parentElement !== document.head) me.after(box);
    else document.body.append(box);
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', place, { once: true });
  else place();
})();
