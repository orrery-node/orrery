// Private AI about the page it stands on, in one line:
//
//   <script async src="https://orrerynode.com/private.js"></script>
//
// It puts a question box where that line is. The box is a frame of orrerynode.com, and a browser keeps a frame of one site
// apart from the page of another: this page can't read what somebody asks in it, nor the answer. What the box gets from the
// page is all below: its title, the words on it that anybody sees, the questions its owner offers, and whether it is dark.
// They go from the page to the frame inside the browser. Nothing leaves the computer until somebody asks.
//
//   data-about="#product"                   the part of the page to ask about. Otherwise main, or article, or all of it
//   data-ask="Is it waterproof?|Can I return it?"   up to three questions to offer
//   data-in="#help"                         where the box goes, when that is somewhere else
//   data-tone="light"                       or dark. Otherwise the box goes by the page
//
// Point data-about at words that anyone may read. On a page about one customer, they would go to the computer that answers.
(() => {
  const me = document.currentScript ?? [...document.scripts].find((s) => /\/private\.js([?#]|$)/.test(s.src));
  if (!me || me.dataset.there) return;
  me.dataset.there = 'yes';
  const home = new URL(me.src).origin, { about, ask, in: where, tone } = me.dataset, box = document.createElement('iframe');
  box.src = `${home}/embed/box`;
  box.title = 'Ask private AI about this page';
  box.loading = 'lazy';
  // orrerynode.com isn't told which page the box is on.
  box.referrerPolicy = 'no-referrer';
  box.style.cssText = 'display:block;width:100%;max-width:680px;height:168px;border:0;border-radius:16px;color-scheme:normal';

  const words = () => String(((about && document.querySelector(about)) || document.querySelector('main') || document.querySelector('article') || document.body).innerText).slice(0, 900_000);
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
    return false;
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
    // It is one height until somebody asks and another one after that, so not even the length of an answer is told.
    if (Number.isFinite(e.data?.tall)) box.style.height = `${Math.min(640, Math.max(96, e.data.tall))}px`;
  });
  // The page can have changed by the time somebody goes to the box.
  addEventListener('blur', () => { if (document.activeElement === box) tell(); });

  const place = () => {
    const there = where && document.querySelector(where);
    if (there) there.append(box);
    else if (me.parentElement && me.parentElement !== document.head) me.after(box);
    else document.body.append(box);
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', place, { once: true });
  else place();
})();
