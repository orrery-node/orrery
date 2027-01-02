// What a phone runs when somebody shares something to Orrery from another app. It is in charge of one address, /app/take, and
// of no page of this site. The phone hands it the words or the files, it keeps them in memory until the question box has
// asked for them, and lets go of them after a minute if none does. Nothing is written down here and nothing is sent.
let held = null, done = null;

const letGo = () => { held = null; if (done) done(); done = null; };

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'POST' || new URL(request.url).pathname !== '/app/take') return;
  letGo();
  event.respondWith((async () => {
    try {
      const form = await request.formData(), word = (k) => (typeof form.get(k) === 'string' ? form.get(k) : '');
      held = { title: word('title'), text: word('text'), url: word('url'), files: form.getAll('files').filter((f) => typeof f !== 'string' && f.size) };
      return Response.redirect('/app#shared', 303);
    } catch {
      return Response.redirect('/app#not-shared', 303);
    }
  })());
  event.waitUntil(new Promise((stop) => { done = stop; setTimeout(letGo, 60_000); }));
});

self.addEventListener('message', (event) => {
  if (event.data !== 'what was shared' || !event.ports[0]) return;
  event.ports[0].postMessage(held);
  letGo();
});
