// A stand-in for vLLM/Ollama: an OpenAI-compatible server that streams a deterministic reply with real usage
// numbers, after a configurable delay. Used by the local end-to-end run so the network can be exercised without GPUs.
import { createServer } from 'node:http';
import { deflateSync } from 'node:zlib';

const port = Number(process.argv[2] ?? 9000);
const delayMs = Number(process.argv[3] ?? 50);
const label = process.argv[4] ?? 'mock';

const words = 'Requests travel from your computer to a provider and back; the router signs a running total and the provider redeems it on Solana.'.split(' ');
// Asked to plan a job (the system prompt of `orrery agent` asks for one line per step), the answer is a plan of three.
const planWords = '1. [small] List what the job needs.\n2. [big] Do the work.\n3. [small] Check it and sum it up.'.split(' ');

// Like a model server with prefix caching: a request whose first message this server has seen before reports those
// tokens as cached (usage.prompt_tokens_details.cached_tokens), the way vLLM and hosted APIs do.
// A request with vLLM's cache_salt shares cached prefixes only with requests carrying the same salt; /cache-log keeps
// what each chat request carried and how much of it was cached, for the rehearsal to read.
const seenPrefixes = new Set<string>();
const cacheLog: { salt: string | null; first: string; cached: number }[] = [];
// Which fields that identify an end user this server was ever sent (the rehearsal expects none).
const seenIdentity = new Set<string>();
/** MOCK_SEES=1: a model that reads pictures. It counts one as 1,500 tokens, and /pictures lists the ones it was handed. */
const pictures: { model: string; url: string; said: string; words: number }[] = [];
/** And one that listens: a WAV counts as ten tokens a second, and /recordings lists what came. */
const recordings: { model: string; bytes: number; rate: number; format: string; said: string }[] = [];
const noteIdentity = (body: Record<string, unknown>) => { for (const k of ['user', 'metadata', 'safety_identifier', 'prompt_cache_key']) if (body[k] !== undefined) seenIdentity.add(k); };

createServer(async (req, res) => {
  // MOCK_OLLAMA_PS (a JSON list) makes it answer Ollama's /api/ps, the models loaded right now with the context each
  // reads and how much of each sits in GPU memory; MOCK_OLLAMA_SHOW (model -> parameters text) answers /api/show the
  // way Ollama shows a Modelfile; MOCK_PROPS_NCTX answers llama.cpp's /props with that n_ctx.
  if (req.method === 'GET' && req.url === '/api/ps' && process.env.MOCK_OLLAMA_PS) {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ models: JSON.parse(process.env.MOCK_OLLAMA_PS) }));
    return;
  }
  if (req.method === 'POST' && req.url === '/api/show' && process.env.MOCK_OLLAMA_SHOW) {
    const parts: Buffer[] = [];
    for await (const c of req) parts.push(c as Buffer);
    const asked = String(JSON.parse(Buffer.concat(parts).toString('utf8') || '{}').model ?? '');
    const shown = (JSON.parse(process.env.MOCK_OLLAMA_SHOW) as Record<string, string>)[asked];
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ parameters: shown ?? 'temperature 0.8', details: { format: 'gguf' } }));
    return;
  }
  if (req.method === 'GET' && req.url === '/props' && process.env.MOCK_PROPS_NCTX) {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ default_generation_settings: { n_ctx: Number(process.env.MOCK_PROPS_NCTX) }, total_slots: 1 }));
    return;
  }
  if (req.method === 'GET' && req.url?.endsWith('/models')) {
    const ids = (process.env.MOCK_MODELS ?? 'llama3.1:8b,qwen2.5:7b').split(',');
    // MOCK_MAX_MODEL_LEN makes it say, as vLLM and SGLang do, how many tokens of context each model is served with.
    const served = Number(process.env.MOCK_MAX_MODEL_LEN ?? 0);
    // MOCK_OWNED_BY says who owns each model, as Ollama does with the model's namespace ("library").
    const owner = process.env.MOCK_OWNED_BY;
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ object: 'list', data: ids.map((id) => ({ id, ...(owner ? { object: 'model', owned_by: owner } : {}), ...(served > 0 ? { max_model_len: served } : {}) })) }));
    return;
  }
  if (req.method === 'GET' && req.url?.endsWith('/cache-log')) {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ label, requests: cacheLog }));
    return;
  }
  if (req.method === 'GET' && req.url?.endsWith('/recordings')) {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(recordings));
    return;
  }
  if (req.method === 'GET' && req.url?.endsWith('/pictures')) {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(pictures));
    return;
  }
  if (req.method === 'GET' && req.url?.endsWith('/seen-identity')) {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ label, fields: [...seenIdentity] }));
    return;
  }
  if (req.method === 'POST' && req.url?.endsWith('/embeddings')) {
    const parts: Buffer[] = [];
    for await (const c of req) parts.push(c as Buffer);
    const body = JSON.parse(Buffer.concat(parts).toString('utf8'));
    noteIdentity(body);
    // A reranker scores pairs and a speech model speaks; neither embeds, and a real model server says so.
    if (/rerank|kokoro|tts|flux|sdxl|stable-diffusion/i.test(String(body.model ?? ''))) {
      res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { message: `The model ${body.model} does not support Embeddings API` } }));
      return;
    }
    const inputs: string[] = Array.isArray(body.input) ? body.input.map(String) : [String(body.input ?? '')];
    const vec = (text: string) => Array.from({ length: 8 }, (_, i) => Number((Math.sin(text.length * (i + 1)) / 2).toFixed(6)));
    const tokens = inputs.reduce((a, t) => a + Math.max(1, Math.ceil(t.length / 4)), 0);
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ object: 'list', model: body.model, data: inputs.map((t, index) => ({ object: 'embedding', index, embedding: vec(t) })), usage: { prompt_tokens: tokens, total_tokens: tokens } }));
    return;
  }
  if (req.method === 'POST' && req.url?.endsWith('/rerank')) {
    // A reranker in the query-and-documents shape: each document scored by the words it shares with the query.
    const parts: Buffer[] = [];
    for await (const c of req) parts.push(c as Buffer);
    const body = JSON.parse(Buffer.concat(parts).toString('utf8'));
    noteIdentity(body);
    const words = (t: string) => new Set(t.toLowerCase().match(/[a-z0-9]+/g) ?? []);
    const q = words(String(body.query ?? ''));
    const docs: string[] = (Array.isArray(body.documents) ? body.documents : []).map((d: unknown) => (typeof d === 'string' ? d : String((d as { text?: string })?.text ?? '')));
    const scored = docs.map((d, index) => ({ index, relevance_score: Number(([...words(d)].filter((w) => q.has(w)).length / Math.max(1, q.size)).toFixed(6)), ...(body.return_documents ? { document: { text: d } } : {}) })).sort((a, b) => b.relevance_score - a.relevance_score || a.index - b.index);
    const tokens = [String(body.query ?? ''), ...docs].reduce((a, t) => a + Math.max(1, Math.ceil(t.length / 4)), 0);
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ id: `rerank-${Date.now()}`, model: body.model, results: typeof body.top_n === 'number' ? scored.slice(0, body.top_n) : scored, usage: { total_tokens: tokens } }));
    return;
  }
  if (req.method === 'POST' && req.url?.endsWith('/audio/speech')) {
    // Text to speech in the OpenAI shape, as Kokoro-FastAPI serves it: the audio itself, no token count. Here a WAV of a
    // quiet tone as long as the text would take to say, so the bytes are real audio a player opens.
    const parts: Buffer[] = [];
    for await (const c of req) parts.push(c as Buffer);
    const body = JSON.parse(Buffer.concat(parts).toString('utf8'));
    noteIdentity(body);
    if (!/kokoro|tts/i.test(String(body.model ?? ''))) {
      res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { message: `The model ${body.model} does not support Speech API` } }));
      return;
    }
    const rate = 16_000, samples = Math.round(rate * Math.min(3, 0.06 * String(body.input ?? '').length));
    const wav = Buffer.alloc(44 + samples * 2);
    wav.write('RIFF', 0); wav.writeUInt32LE(36 + samples * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(samples * 2, 40);
    for (let i = 0; i < samples; i++) wav.writeInt16LE(Math.round(1_200 * Math.sin((2 * Math.PI * 220 * i) / rate)), 44 + i * 2);
    res.writeHead(200, { 'content-type': 'audio/wav', 'content-length': String(wav.length) }).end(wav);
    return;
  }
  if (req.method === 'POST' && req.url?.endsWith('/images/generations')) {
    // Image generation in the OpenAI shape: n images as base64 PNGs. Here each is a small gradient whose colours come from
    // the prompt, so the bytes are a real PNG an image viewer opens, and no usage is reported, as local image servers do.
    const parts: Buffer[] = [];
    for await (const c of req) parts.push(c as Buffer);
    const body = JSON.parse(Buffer.concat(parts).toString('utf8'));
    noteIdentity(body);
    if (!/flux|sdxl|stable-diffusion/i.test(String(body.model ?? ''))) {
      res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { message: `The model ${body.model} does not support Images API` } }));
      return;
    }
    const n = Math.max(1, Math.min(10, Number(body.n ?? 1)));
    const side = Math.max(16, Math.min(256, Number(String(body.size ?? '256x256').split('x')[0]) || 256));
    const seed = [...String(body.prompt ?? '')].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
    const pngs = Array.from({ length: n }, (_, k) => png(side, (seed + k * 97) >>> 0).toString('base64'));
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ created: Math.floor(Date.now() / 1000), data: pngs.map((b64_json) => ({ b64_json })) }));
    return;
  }
  if (req.method !== 'POST' || !req.url?.endsWith('/chat/completions')) {
    res.writeHead(404).end();
    return;
  }
  const parts: Buffer[] = [];
  for await (const c of req) parts.push(c as Buffer);
  const body = JSON.parse(Buffer.concat(parts).toString('utf8'));
  noteIdentity(body);
  // A reranker or a speech model is not a chat model: like a real model server, this one refuses to chat with it.
  if (/rerank|kokoro|tts|flux|sdxl|stable-diffusion/i.test(String(body.model ?? ''))) {
    res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { message: `The model ${body.model} does not support Chat Completions API` } }));
    return;
  }
  // MOCK_NO_THINKING: a model that cannot think, on a server that turns a request away for saying how long it should.
  if (process.env.MOCK_NO_THINKING && body.reasoning_effort !== undefined) {
    res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { message: `"${body.model}" does not support thinking` } }));
    return;
  }
  const prompt = JSON.stringify(body.messages ?? ''), drawn = process.env.MOCK_SEES === '1' ? prompt.match(/data:image\/[^"]+/g) ?? [] : [];
  for (const url of drawn) pictures.push({ model: body.model, url, said: String((body.messages as { content: { text?: string }[] }[])[0]?.content[0]?.text ?? ''), words: Number(body.max_tokens ?? 0) });
  type Part = { type?: string; text?: string; input_audio?: { data?: string; format?: string } };
  const pieces = process.env.MOCK_SEES === '1' ? ((body.messages ?? []) as { content?: Part[] }[]).flatMap((m) => (Array.isArray(m.content) ? m.content : [])) : [], spoken = pieces.flatMap((p) => (p.type === 'input_audio' && p.input_audio?.data ? [{ ...p.input_audio, data: p.input_audio.data }] : []));
  const sounds = spoken.map((s) => { const b = Buffer.from(s.data, 'base64'), rate = b.toString('latin1', 0, 4) === 'RIFF' ? b.readUInt32LE(24) : 0; recordings.push({ model: body.model, bytes: b.length, rate, format: String(s.format), said: String(pieces.find((p) => p.type === 'text')?.text ?? '') }); return { chars: s.data.length, tokens: Math.ceil((b.length / Math.max(rate, 8_000)) * 10) }; });
  const promptTokens = Math.max(1, Math.ceil((prompt.length - drawn.join('').length - sounds.reduce((n, s) => n + s.chars, 0)) / 4) + 1_500 * drawn.length + sounds.reduce((n, s) => n + s.tokens, 0));
  // With MOCK_MAX_MODEL_LEN a prompt and its max_tokens beyond that are refused the way vLLM refuses them.
  const limit = Number(process.env.MOCK_MAX_MODEL_LEN ?? 0), asked = Number(body.max_tokens ?? 64);
  if (limit > 0 && promptTokens + asked > limit) {
    res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ object: 'error', message: `This model's maximum context length is ${limit} tokens. However, you requested ${promptTokens + asked} tokens (${promptTokens} in the messages, ${asked} in the completion). Please reduce the length of the messages or completion.`, type: 'BadRequestError', param: null, code: 400 }));
    return;
  }
  // MOCK_LONG=1: as many tokens as max_tokens asks for, the words over again, like a model that writes to the cap.
  const long = process.env.MOCK_LONG === '1';
  // An earlier answer that starts with "[say]" is what it says this time, word for word.
  const script = ((body.messages ?? []) as { role?: string; content?: unknown }[]).slice(0, -1).find((m) => m?.role === 'assistant' && String(m.content).startsWith('[say] '));
  // A paper that says so is written down paragraph by paragraph under its numbers, in capitals: a translation, as far as a page can tell.
  const handed = String(((body.messages ?? []) as { content?: unknown }[]).at(-1)?.content ?? ''), paper = handed.includes('[in capitals]') ? [...handed.matchAll(/^=== (\d+) ===\n([\s\S]*?)(?=\n\n=== |$(?![\s\S]))/gm)].map(([, n, t]) => `=== ${n} ===\n${t!.toUpperCase()}`).join('\n\n') : '';
  const said = paper ? paper.split(' ') : script ? String(script.content).slice(6).split(' ') : JSON.stringify((body.messages ?? [])[0] ?? '').includes('one line per step') ? planWords : words;
  const max = long || paper ? Math.max(1, Number(body.max_tokens ?? 64)) : Math.min(Number(body.max_tokens ?? 64), 64);
  const n = long ? max : Math.min(said.length, script || paper ? max : Math.max(4, Math.min(max, 24)));
  const msgs = (body.messages ?? []) as { role: string; content: unknown }[];
  const last = msgs[msgs.length - 1];
  const first = JSON.stringify(msgs[0] ?? '');
  const salt = typeof body.cache_salt === 'string' ? body.cache_salt : null;
  const prefixKey = `${salt ?? ''}\u0000${first}`;
  const cachedTokens = seenPrefixes.has(prefixKey) ? Math.min(promptTokens, Math.floor(first.length / 4)) : 0;
  seenPrefixes.add(prefixKey);
  cacheLog.push({ salt, first: first.slice(0, 120), cached: cachedTokens });
  if (cacheLog.length > 2_000) cacheLog.shift();
  // A final assistant message is a partial answer to continue (assistant prefill): pick up after the words it holds.
  const from = last?.role === 'assistant' ? String(last.content).split(' ').filter(Boolean).length : 0;
  // "[die-mid]" in the prompt makes a fresh request drop its connection five words in, like a provider that died.
  const dies = from === 0 && JSON.stringify(msgs).includes('[die-mid]');
  // "[slow]" in the prompt makes the answer take 31.5 s after its first frame, longer than a node lets anyone wait for a
  // slot; "[slow:4000]" that many milliseconds.
  const slowAsked = /\[slow(?::(\d{1,6}))?\]/.exec(JSON.stringify(msgs));
  const slowMs = slowAsked ? Number(slowAsked[1] ?? 31_500) : 0;
  // "[reads:32000]" makes it read the prompt for that many milliseconds before anything at all comes back, headers
  // included, as a model server does.
  const readsMs = Number(/\[reads:(\d{1,6})\]/.exec(JSON.stringify(last?.content ?? ''))?.[1] ?? 0);
  // "[each:1]" in the first message makes every token it had not read before take that many milliseconds, as reading does.
  const eachMs = Number(/\[each:(\d{1,3})\]/.exec(first)?.[1] ?? 0);
  await new Promise((r) => setTimeout(r, delayMs + readsMs + eachMs * (promptTokens - cachedTokens)));
  // MOCK_JSON_UNSTREAMED: a request without stream: true gets one JSON chat.completion, the way a model server answers
  // a client that did not ask to stream (nodes always ask it to stream).
  if (process.env.MOCK_JSON_UNSTREAMED && body.stream !== true) {
    const text = Array.from({ length: n - from }, (_, k) => said[(from + k) % said.length]).join(' ');
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ id: `chatcmpl-${label}-${Date.now()}`, object: 'chat.completion', created: Math.floor(Date.now() / 1000), model: body.model, choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: long || n < said.length ? 'length' : 'stop' }], usage: { prompt_tokens: promptTokens, completion_tokens: n - from, total_tokens: promptTokens + n - from } }));
    return;
  }
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  const id = `chatcmpl-${label}-${Date.now()}`;
  const frame = (o: unknown) => res.write(`data: ${JSON.stringify(o)}\n\n`);
  frame({ id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: body.model, choices: [{ index: 0, delta: { role: 'assistant', content: '' }, finish_reason: null }] });
  if (slowMs) await new Promise((r) => setTimeout(r, slowMs));
  // "[run] bash {"command":"ls"}" at the start of the newest message, with tools beside it, has that tool run, in two pieces.
  const run = Array.isArray(body.tools) && /^\[run\] (\S+) (\{.*\})/.exec(String(last?.content ?? ''));
  if (run) {
    const call = (c: unknown) => frame({ id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: body.model, choices: [{ index: 0, delta: { tool_calls: [c] }, finish_reason: null }] });
    call({ index: 0, id: 'call_1', type: 'function', function: { name: run[1], arguments: run[2].slice(0, 9) } });
    call({ index: 0, function: { arguments: run[2].slice(9) } });
    frame({ id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: body.model, choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] });
    frame({ id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: body.model, choices: [], usage: { prompt_tokens: promptTokens, completion_tokens: 12, total_tokens: promptTokens + 12 } });
    return void res.end('data: [DONE]\n\n');
  }
  for (let i = from; i < n; i++) {
    if (dies && i === 5) {
      await new Promise((r) => setTimeout(r, 150));
      res.socket?.destroy();
      return;
    }
    frame({ id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: body.model, choices: [{ index: 0, delta: { content: (i ? ' ' : '') + said[i % said.length] }, finish_reason: null }] });
  }
  // Like a real model server: a reply the cap cut short ends with finish_reason length.
  frame({ id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: body.model, choices: [{ index: 0, delta: {}, finish_reason: long || n < said.length ? 'length' : 'stop' }] });
  frame({ id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: body.model, choices: [], usage: { prompt_tokens: promptTokens, completion_tokens: n - from, total_tokens: promptTokens + n - from, prompt_tokens_details: { cached_tokens: cachedTokens } } });
  res.write('data: [DONE]\n\n');
  res.end();
}).listen(port, '127.0.0.1', () => console.log(`mock upstream ${label} on :${port} (delay ${delayMs}ms)`));

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type: string, data: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); };
/** A side × side RGB PNG: a diagonal gradient between two colours taken from the seed. */
function png(side: number, seed: number): Buffer {
  const a = [seed & 0xff, (seed >>> 8) & 0xff, (seed >>> 16) & 0xff], b = [255 - a[2], 255 - a[0], 255 - a[1]];
  const raw = Buffer.alloc(side * (side * 3 + 1));
  for (let y = 0; y < side; y++) {
    raw[y * (side * 3 + 1)] = 0;
    for (let x = 0; x < side; x++) {
      const t = (x + y) / (2 * (side - 1));
      for (let c = 0; c < 3; c++) raw[y * (side * 3 + 1) + 1 + x * 3 + c] = Math.round(a[c] * (1 - t) + b[c] * t);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(side, 0); ihdr.writeUInt32BE(side, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
