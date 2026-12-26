// Work that is not what the visitor came for waits: until the page has been painted and the browser is idle, or until the place it
// belongs to is about to be seen. Each returns a function that calls it off.
type Off = () => void;

export function afterPaint(fn: () => void, longest = 1500): Off {
  let idle = 0, timer: ReturnType<typeof setTimeout> | undefined, off = false;
  // The first frame is the one being painted; the second begins after it.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (off) return;
    if ('requestIdleCallback' in window) idle = window.requestIdleCallback(() => fn(), { timeout: longest });
    else timer = setTimeout(fn, 200);
  }));
  return () => {
    off = true;
    if (idle) window.cancelIdleCallback(idle);
    clearTimeout(timer);
  };
}

export function whenNear(el: Element, fn: () => Off | void, margin = '100%'): Off {
  let off: Off | void;
  const io = new IntersectionObserver((seen) => {
    if (!seen.some((e) => e.isIntersecting)) return;
    io.disconnect();
    off = fn();
  }, { rootMargin: `${margin} 0px` });
  io.observe(el);
  return () => {
    io.disconnect();
    off?.();
  };
}
