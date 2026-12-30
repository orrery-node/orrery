import type { Show } from '@/lib/openfile';

/** The sheet a photo is shown on is loaded with the first photo. */
export const showPhoto: Show = async (f, at, of) => (await import('./PhotoSheet').catch(() => { throw new Error('Your browser could not load the part that opens photos. Reload the page and add it again.'); })).showPhoto(f, at, of);
