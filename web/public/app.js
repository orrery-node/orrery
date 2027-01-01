// Private AI in your web app, paid for by whoever uses it.
//
//   import { connect } from 'https://orrerynode.com/app.js';
//
//   button.onclick = async () => {
//     const ai = await connect({ answers: 20 });
//     const { answer } = await ai.ask('What does this clause mean?', { on: (e) => e.t === 'text' && show(e.d) });
//   };
//
// An app that has the OpenAI library in the browser gives it the same thing, and the rest of the app stays as it is:
//
//   const client = new OpenAI({ ...ai, dangerouslyAllowBrowser: true });
//
// connect() opens a window of orrerynode.com, where the person says how many answers this app may use. The answers come
// from a key they paid for (orrerynode.com/key), and the key stays there. What this app is handed is so many signed numbers,
// each good for one answer. None of them says whose it is, and with none left the app has to ask again.
//
// A question is sealed on this page, to the key of the computer that will answer it (ask.js, beside this file). What
// carries it gets a box it cannot open. This file is served as it was written, so anybody can read what it does.
import { ask as askThere } from './ask.js';

const SITE = new URL('.', import.meta.url).href, ORIGIN = new URL(SITE).origin, KEPT = 'orrery.answers/1';

/** What went wrong, with a `code` for the app to go by: blocked, closed, refused, empty when no answers are left, and no_answer
 * when nobody gave one. */
const problem = (code, message) => Object.assign(new Error(message), { code });

// The answers this app was given, kept in its own storage. In a browser that keeps nothing they last as long as the page.
let here = [], stuck = false;
const whole = (p) => typeof p?.i === 'string' && p.i.length === 44 && typeof p.o === 'string' && p.o.length === 88;
const held = () => {
  if (stuck) return here;
  let kept;
  try { kept = localStorage.getItem(KEPT); } catch { return here; }
  try { return JSON.parse(kept ?? '[]').filter(whole); } catch { return []; }
};
const keep = (all) => {
  here = [...new Map(all.map((p) => [p.i, p])).values()];
  try { localStorage.setItem(KEPT, JSON.stringify(here)); stuck = false; } catch { stuck = true; }
};

/** How many answers this app has left in this browser. */
export const left = () => held().length;
/** Puts away what is left of them, for a person who signs out. They are not given back. */
export const forget = () => { here = []; stuck = false; try { localStorage.removeItem(KEPT); } catch { /* nothing was kept */ } };

const out = new Set();
/** One answer for one question. It is used once the model has answered, and stays with the app when nobody did. */
function oneAnswer() {
  const busy = [];
  let mine = null;
  return {
    next() {
      if (mine) return mine;
      const free = held().filter((p) => !out.has(p.i)), p = free[Math.floor(Math.random() * free.length)];
      if (!p) throw problem('empty', 'This app has none of your answers left. Give it some more to go on.');
      out.add(p.i);
      return (mine = { i: p.i, o: p.o, paid: true });
    },
    spent(p) {
      keep(held().filter((x) => x.i !== p.i));
      out.delete(p.i);
      mine = null;
    },
    /** Another window is asking with this one. It stays with the app, and this question takes another. */
    busy(p) { busy.push(p.i); mine = null; },
    done() { for (const i of mine ? [...busy, mine.i] : busy) out.delete(i); },
  };
}

/** Asks one question. Takes what `ask` of ask.js takes: `model`, `instructions`, `conversation`, `turns`, `on`, `signal`. */
export async function ask(question, o = {}) {
  const pass = oneAnswer();
  try {
    return await askThere(question, { ...o, desk: SITE, pass });
  } catch (e) {
    if (e?.name === 'AbortError' || e?.code === 'empty') throw e;
    throw Object.assign(new Error(e?.message ?? 'No answer came.', { cause: e }), { code: 'no_answer', ...(e?.status ? { status: e.status } : {}) });
  } finally {
    pass.done();
  }
}

/** What an OpenAI request says, as `ask` takes it, or null when it holds more than text. */
function saidIn(messages) {
  const words = (c) => (typeof c === 'string' ? c : Array.isArray(c) && c.every((x) => x?.type === 'text' && typeof x.text === 'string') ? c.map((x) => x.text).join('\n') : null);
  const all = Array.isArray(messages) ? messages.map((m) => ({ role: m?.role === 'developer' ? 'system' : m?.role, text: words(m?.content) })) : [];
  if (!all.length || all.at(-1).role !== 'user' || all.some((m) => m.text === null || !['system', 'user', 'assistant'].includes(m.role))) return null;
  const turns = [], talk = all.filter((m) => m.role !== 'system');
  let q = [];
  for (const m of talk) {
    if (m.role === 'user') q.push(m.text);
    else { turns.push({ q: q.join('\n\n'), a: m.text }); q = []; }
  }
  return { question: q.join('\n\n'), turns, instructions: all.filter((m) => m.role === 'system').map((m) => m.text).join('\n\n') };
}

/** The library would ask again by itself, and each time could use up an answer. That is the app's to decide. */
const refusal = (status, code, message) => Response.json({ error: { message, type: 'orrery', code } }, { status, headers: { 'x-should-retry': 'false' } });

/** A `fetch` for the OpenAI library. The address the library calls is not called: only the messages of its request are read,
 * and whether it wants the answer as it is written. The model is the one connect() was given. */
function fetchOf(model) {
  return async (input, init) => {
    const r = new Request(input, init), { signal } = r;
    if (r.method !== 'POST' || !/\/chat\/completions\/?$/.test(new URL(r.url).pathname)) return refusal(404, 'not_here', 'Only chat completions are answered here.');
    const b = await r.json().catch(() => null), said = saidIn(b?.messages);
    signal.throwIfAborted();
    if (!said) return refusal(400, 'text_only', 'This takes text messages, the last one from the user.');
    if (b.tools?.length || b.functions?.length || (b.n ?? 1) !== 1 || (b.response_format && b.response_format.type !== 'text')) return refusal(400, 'text_only', 'Tools, several choices and set formats are not carried here. orrery router on your own computer does all of them.');
    const id = `chatcmpl-${crypto.randomUUID()}`, created = Math.floor(Date.now() / 1000), utf8 = new TextEncoder();
    let by = model ?? 'auto';
    const chunk = (delta, finish_reason = null) => utf8.encode(`data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created, model: by, choices: [{ index: 0, delta, finish_reason }] })}\n\n`);
    const wrong = (e) => { if (e?.name === 'AbortError') throw e; return e?.code === 'empty' ? refusal(402, 'empty', e.message) : refusal(e?.status >= 400 ? e.status : 503, 'no_answer', e.message); };
    if (!b.stream) {
      try {
        const a = await ask(said.question, { ...said, model, signal });
        return Response.json({ id, object: 'chat.completion', created, model: a.model, choices: [{ index: 0, message: { role: 'assistant', content: a.answer, refusal: null }, finish_reason: a.cut ? 'length' : 'stop', logprobs: null }] });
      } catch (e) { return wrong(e); }
    }
    // The library is told how it went by the status, so nothing is said before the first word is there.
    return new Promise((done, fail) => {
      let pen = null;
      const begin = () => done(new Response(new ReadableStream({ start: (c) => { pen = c; c.enqueue(chunk({ role: 'assistant', content: '' })); } }), { headers: { 'content-type': 'text/event-stream' } }));
      const on = (e) => {
        if (e.t === 'asking') by = e.model;
        else if (e.t === 'text') { if (!pen) begin(); try { pen.enqueue(chunk({ content: e.d })); } catch { /* nobody reads any more */ } }
      };
      ask(said.question, { ...said, model, signal, on }).then((a) => {
        if (!pen) begin();
        try { pen.enqueue(chunk({}, a.cut ? 'length' : 'stop')); pen.enqueue(utf8.encode('data: [DONE]\n\n')); pen.close(); } catch { /* nobody reads any more */ }
      }, (e) => {
        if (pen) { try { pen.error(e); } catch { /* it is closed */ } return; }
        try { done(wrong(e)); } catch (stopped) { fail(stopped); }
      });
    });
  };
}

/** What an app goes on with: `ask`, `left`, and for the OpenAI library what it is made with. */
const aiOf = (model) => ({ ask: (question, o) => ask(question, { ...(model ? { model } : {}), ...o }), left, apiKey: 'none', fetch: fetchOf(model) });

/** The window that is open, and what comes of it: a second call waits for the first. */
let asking = null;

/**
 * Asks the person for so many answers, in a window of orrerynode.com. Call it in a click, or the browser blocks the window.
 * When this app still has some, there is no window; `again` asks for more all the same. `model` is the one to ask, and
 * without it the site picks one that is up.
 */
export function connect({ answers = 20, model = null, again = false } = {}) {
  if (asking) { asking.w.focus(); return asking.given.then(() => aiOf(model)); }
  if (!again && left() > 0) return Promise.resolve(aiOf(model));
  const w = window.open(`${SITE}allow`, 'orrery-allow', 'popup,width=460,height=700');
  if (!w) return Promise.reject(problem('blocked', 'The browser blocked the window. Call connect() in a click.'));
  const given = new Promise((done, no) => {
    const end = () => { removeEventListener('message', hear); clearInterval(watch); asking = null; };
    const hear = (e) => {
      if (e.source !== w || e.origin !== ORIGIN) return;
      if (e.data?.allow === 'ready') w.postMessage({ answers }, ORIGIN);
      // The window asks this before it takes anything off the key.
      else if (e.data?.allow === 'there?') w.postMessage({ here: true }, ORIGIN);
      else if (e.data?.allow === 'no') { end(); no(problem('refused', 'The answer was no.')); }
      else if (e.data?.allow === 'given') {
        const all = (Array.isArray(e.data.passes) ? e.data.passes : []).filter(whole).map(({ i, o }) => ({ i, o }));
        keep([...held(), ...all]);
        w.postMessage({ got: all.length }, ORIGIN);
        end();
        done();
      }
    };
    const watch = setInterval(() => { if (w.closed) { end(); no(problem('closed', 'The window was closed.')); } }, 500);
    addEventListener('message', hear);
  });
  asking = { w, given };
  return given.then(() => aiOf(model));
}
