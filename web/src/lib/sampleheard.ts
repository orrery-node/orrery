// A recording of an assistant that doesn't exist, for somebody who would like to see a bad one before making their own. It is
// put together here, in the browser, around whatever sentence it is asked to hold. No company in it is a real one.
export const SAMPLE_HEARD = 'made-up assistant.har';
export function sampleHeard(said: string): string {
  const zero = Date.parse('2027-01-02T10:00:00.000Z'), entries: object[] = [], b64 = (o: object) => btoa(JSON.stringify(o));
  const call = (at: number, url: string, body?: object | string) => { const text = typeof body === 'string' ? body : body && JSON.stringify(body); entries.push({ startedDateTime: new Date(zero + at).toISOString(), request: { url, method: text ? 'POST' : 'GET', headers: [], bodySize: text?.length ?? 0, ...(text ? { postData: { mimeType: 'application/json', text } } : {}) } }); };
  const chat = 'https://chat.parley.example', typed = (k: number) => said.slice(0, Math.round(said.length * k));
  call(0, `${chat}/`); for (let i = 0; i < 22; i++) call(140 + i * 37, `https://cdn.parley.example/app/${i}.js`);
  call(900, 'https://events.tallyhouse.example/v1/batch', { batch: [{ event: 'page', url: `${chat}/` }] }); call(1200, 'https://replay.glasscase.example/rec', { seq: 0 }); call(1500, 'https://fonts.inkwell.example/serif.woff2');
  [0.36, 0.55, 0.78, 0.96].forEach((k, i) => { call(5200 + i * 1500, `${chat}/api/draft`, { draft: typed(k) }); call(5300 + i * 1500, 'https://replay.glasscase.example/rec', { seq: i + 1, input: typed(k) }); });
  call(11_900, `${chat}/api/conversation`, { messages: [{ role: 'user', content: said }], model: 'parley-large' });
  call(12_050, 'https://events.tallyhouse.example/v1/batch', { data: b64({ event: 'message_sent', user: 'rosalind.fenn@nightjar.example', properties: { text: said, length: said.length } }) });
  call(12_300, 'https://replay.glasscase.example/rec', { seq: 5, input: said }); call(14_800, `https://px.brightpost.example/c?u=${encodeURIComponent(`${chat}/c/81`)}&dt=${encodeURIComponent(`${typed(0.74)}\u2026 | Parley`)}`);
  call(15_100, 'https://errors.lanternwatch.example/envelope', { level: 'info', message: 'render 412 ms' });
  return JSON.stringify({ log: { version: '1.2', pages: [{ title: `${chat}/` }], entries } });
}
