// A computer at home draws with ComfyUI or Stable Diffusion WebUI. What is checked here: that each is asked in its own
// words, that nothing of a request stays behind in it, and that nobody draws for strangers without a model that reads first.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';
import { addPictures, fillWorkflow, findPictureApp, NotDrawn, onlyWords, Painter, painterOffers, picturesProblem, plainPng, readerAmong, sizeFor, workflowProblem, type PictureOffer } from '../src/provider/pictures.ts';
import { picturesTest } from '../src/provider/check.ts';

const closing: (() => void)[] = [];
after(() => closing.forEach((c) => c()));
const chunk = (name: string, data: Buffer) => { const body = Buffer.concat([Buffer.from(name, 'latin1'), data]), b = Buffer.alloc(8 + body.length); b.writeUInt32BE(data.length, 0); body.copy(b, 4); b.writeUInt32BE(crc32(body), 4 + body.length); return b; };
const SIGN = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), HEAD = chunk('IHDR', Buffer.alloc(13, 1)), DATA = chunk('IDAT', Buffer.from('pixels')), END = chunk('IEND', Buffer.alloc(0));
const PNG = Buffer.concat([SIGN, HEAD, chunk('tEXt', Buffer.from('parameters\0a red bicycle in the snow')), chunk('iTXt', Buffer.from('workflow a red bicycle')), DATA, END]), PLAIN = Buffer.concat([SIGN, HEAD, DATA, END]), JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

type Seen = { at: string; body: Record<string, unknown> }[];
type Answer = (req: IncomingMessage, body: Record<string, unknown>) => [number, unknown] | Buffer | undefined;
async function serve(answer: Answer) {
  const seen: Seen = [], server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c)).on('end', () => {
      const body = raw ? JSON.parse(raw) as Record<string, unknown> : {};
      seen.push({ at: `${req.method} ${req.url}`, body });
      const a = answer(req, body);
      if (Buffer.isBuffer(a)) return void res.writeHead(200).end(a);
      res.writeHead(a?.[0] ?? 404, { 'content-type': 'application/json' }).end(JSON.stringify(a?.[1] ?? { error: 'Not Found' }));
    });
  });
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  closing.push(() => { server.closeAllConnections(); server.close(); });
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen };
}
const FILES = ['flux1-schnell-fp8.safetensors', 'sd_xl_base_1.0.safetensors', 'somebodys-mix_v8.safetensors'];
/** ComfyUI, which says a picture is done the second time it is asked. */
const comfy = (o: { files?: string[]; names?: 'old' | 'new'; prompt?: () => [number, unknown]; history?: (n: number) => unknown } = {}) => {
  let looks = 0;
  return serve((req, body) => {
    const u = new URL(req.url!, 'http://x'), files = o.files ?? FILES;
    if (u.pathname === '/object_info/CheckpointLoaderSimple') return [200, { CheckpointLoaderSimple: { input: { required: { ckpt_name: o.names === 'new' ? ['COMBO', { options: files }] : [files, { tooltip: 'x' }] } } } }];
    if (u.pathname === '/prompt') return o.prompt?.() ?? [200, { prompt_id: 'job 1', number: 3, node_errors: {} }];
    if (u.pathname === '/history/job%201') { looks += 1; return [200, o.history ? o.history(looks) : looks < 2 ? {} : { 'job 1': { status: { status_str: 'success', completed: true }, outputs: { 7: { images: [{ filename: 'ComfyUI_temp_abc_00001_.png', subfolder: '', type: 'temp' }] } } } }]; }
    if (u.pathname === '/view') return u.searchParams.get('preview') ? JPEG : PNG;
    if (u.pathname === '/queue' || u.pathname === '/history') return [200, body];
    return undefined;
  });
};
const webui = (o: { api?: false; draws?: () => [number, unknown] } = {}) => serve((req) => {
  if (o.api === false) return undefined;
  if (req.url === '/sdapi/v1/sd-models') return [200, [{ title: 'sd_xl_base_1.0.safetensors [31e35c80fc]', model_name: 'sd_xl_base_1.0', filename: '/models/sd_xl_base_1.0.safetensors' }, { title: 'mix.safetensors', model_name: 'mix' }]];
  if (req.url === '/sdapi/v1/txt2img') return o.draws?.() ?? [200, { images: [PNG.toString('base64')], info: '{"index_of_first_image":0}' }];
  return undefined;
});
const FLUX: PictureOffer = { id: 'flux.1-schnell', kind: 'image', upstreamModel: FILES[0], readFirstBy: 'reader' }, XL: PictureOffer = { id: 'sdxl-1.0', kind: 'image', upstreamModel: FILES[1], readFirstBy: 'reader' };
const soon = () => AbortSignal.timeout(5_000), painter = (app: 'comfyui' | 'webui', url: string, offers: PictureOffer[] = []) => new Painter({ app, url }, offers, undefined, undefined, 5);
const pick = (seen: Seen, at: string) => seen.find((s) => s.at === at)?.body as Record<string, any> | undefined;

describe('the shape and the words of a picture', () => {
  it('has the pixels the model draws best, in the shape that was asked for', () => {
    assert.deepEqual(sizeFor({}), { width: 1_024, height: 1_024 });
    assert.deepEqual(sizeFor({ aspect_ratio: '16:9' }), { width: 1_344, height: 768 });
    assert.deepEqual(sizeFor({ aspect_ratio: '9:16' }), { width: 768, height: 1_344 });
    assert.deepEqual(sizeFor({ size: '4096x2048' }, 512), { width: 704, height: 384 });
    for (const odd of ['0:1', '1:0', 'auto', '', null, 7, '1000:1']) { const s = sizeFor({ aspect_ratio: odd }); assert.ok(s.width >= 576 && s.width <= 1_792 && s.width % 64 === 0 && s.height % 64 === 0, String(odd)); }
  });

  it('calls up no file of the computer that draws', () => {
    assert.equal(onlyWords('a fox <lora:private-person:1.2> in the rain < hypernet : x >'), 'a fox   in the rain');
    assert.equal(onlyWords('embedding:secret-style a (fox:1.2)'), 'embedding secret-style a (fox:1.2)');
    assert.equal(onlyWords('if a < b and c > d'), 'if a < b and c > d');
  });

  it('leaves the file it comes in without the request that was written beside it', () => {
    assert.deepEqual(plainPng(PNG), PLAIN);
    assert.deepEqual(plainPng(JPEG), JPEG);
    assert.deepEqual(plainPng(PNG.subarray(0, 60)), PNG.subarray(0, 60));
  });
});

describe('ComfyUI', () => {
  it('draws with the steps the model wants, and keeps neither the words nor the picture among its own', async () => {
    const c = await comfy(), got = await painter('comfyui', c.url).draw(FLUX, { prompt: 'a red bicycle <lora:x:1>', aspect_ratio: '16:9', output_format: 'jpeg' }, soon());
    assert.deepEqual(got.data, [{ b64_json: JPEG.toString('base64') }]);
    const sent = pick(c.seen, 'POST /prompt')!.prompt, by = Object.fromEntries(Object.values(sent as Record<string, { class_type: string; inputs: Record<string, unknown> }>).map((p) => [p.class_type, p.inputs]));
    assert.equal(by.CheckpointLoaderSimple!.ckpt_name, FILES[0]);
    assert.equal(sent[2].inputs.text, 'a red bicycle');
    assert.deepEqual([by.EmptyLatentImage!.width, by.EmptyLatentImage!.height, by.EmptyLatentImage!.batch_size], [1_344, 768, 1]);
    assert.deepEqual([by.KSampler!.steps, by.KSampler!.cfg, by.KSampler!.sampler_name, by.KSampler!.scheduler], [4, 1, 'euler', 'simple']);
    assert.ok(by.PreviewImage && !by.SaveImage && Number.isSafeInteger(by.KSampler!.seed));
    assert.ok(c.seen.some((s) => s.at.startsWith('GET /view?filename=ComfyUI_temp_abc_00001_.png&subfolder=&type=temp&preview=jpeg%3B92')));
    assert.deepEqual(pick(c.seen, 'POST /history'), { delete: ['job 1'] });
    // As a PNG it comes without what was written in it.
    assert.deepEqual((await painter('comfyui', (await comfy()).url).draw(XL, { prompt: 'x', output_format: 'png' }, soon())).data, [{ b64_json: PLAIN.toString('base64') }]);
  });

  it('draws with a workflow of its owner, whatever is in it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'orrery-flow-')), path = join(dir, 'mine.json'), flow = { 1: { class_type: 'UNETLoader', inputs: { unet_name: 'new.safetensors' } }, 4: { class_type: 'SomeText', inputs: { text: 'film still, %prompt%, %seed% ', size: '%width%', tall: '%height%', clip: ['1', 0] } }, 9: { class_type: 'SaveImage', inputs: { images: ['4', 0], filename_prefix: 'mine' } } };
    writeFileSync(path, JSON.stringify(flow));
    const c = await comfy(), offer: PictureOffer = { ...FLUX, id: 'my-model', workflow: path };
    await painter('comfyui', c.url, [offer]).draw(offer, { prompt: 'a fox of %width% and $& "quotes"' }, soon());
    const sent = pick(c.seen, 'POST /prompt')!.prompt;
    assert.match(sent[4].inputs.text, /^film still, a fox of %width% and \$& "quotes", \d+ $/);
    assert.deepEqual([sent[4].inputs.size, sent[4].inputs.tall, sent[4].inputs.clip], [1_024, 1_024, ['1', 0]]);
    assert.deepEqual(sent[9], { class_type: 'PreviewImage', inputs: { images: ['4', 0] } });
    assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), JSON.parse(JSON.stringify(flow)));
  });

  it('says what is wrong with a workflow before anything is listed', () => {
    const ok = { 1: { class_type: 'X', inputs: { t: '%prompt%' } }, 2: { class_type: 'SaveImage', inputs: { images: ['1', 0] } } };
    assert.equal(workflowProblem(ok), null);
    assert.match(workflowProblem({ nodes: [], links: [] })!, /Export \(API\)/);
    assert.match(workflowProblem({ ...ok, 1: { class_type: 'X', inputs: {} } })!, /write %prompt% in it where the words go/);
    assert.match(workflowProblem({ 1: ok[1] })!, /nothing in it saves a picture/);
    for (const no of [null, [], 'x', {}, { 1: 3 }]) assert.ok(workflowProblem(no));
    assert.throws(() => painter('comfyui', 'http://127.0.0.1:1', [{ ...FLUX, workflow: '/nowhere/flow.json' }]), /"workflow" for flux\.1-schnell: there is no \/nowhere\/flow\.json/);
    assert.equal((fillWorkflow(ok, { prompt: 'a', width: 1, height: 2, seed: 3, count: 4 }) as typeof ok)[1].inputs.t, 'a');
  });

  it('tells its owner what went wrong, and never what was asked for', async () => {
    const said = (c: { url: string }, offer = FLUX) => painter('comfyui', c.url).draw(offer, { prompt: 'a secret garden' }, soon()).then(() => assert.fail('drawn'), (e: NotDrawn) => { assert.ok(e instanceof NotDrawn && !/secret|garden/.test(e.message), String(e)); return [e.kind, e.message]; });
    assert.deepEqual(await said(await comfy({ prompt: () => [400, { error: { message: 'a secret garden' }, node_errors: { 1: { class_type: 'CheckpointLoaderSimple' } } }] })), ['unknown_model', `ComfyUI has no ${FILES[0]}: check "upstreamModel" for flux.1-schnell in provider.json`]);
    assert.match((await said(await comfy({ prompt: () => [400, { node_errors: { 5: { class_type: 'KSampler' } } }] })))[1]!, /took no flux\.1-schnell request \(400\): it stopped at KSampler$/);
    assert.match((await said(await comfy({ history: () => ({ 'job 1': { status: { status_str: 'error', messages: ['a secret garden'] }, outputs: {} } }) })))[1]!, /stopped before a flux\.1-schnell picture was done/);
    assert.match((await said(await comfy({ history: () => ({ 'job 1': { status: { status_str: 'success' }, outputs: {} } }) })))[1]!, /handed over no picture/);
    assert.deepEqual((await said({ url: 'http://127.0.0.1:1' }))[0], 'busy');
  });

  it('takes a request out of its queue when nobody waits for it any more', async () => {
    const c = await comfy({ history: () => ({}) }), left = new AbortController(), went = painter('comfyui', c.url).draw(FLUX, { prompt: 'x' }, left.signal).catch((e: Error) => e.message);
    while (!pick(c.seen, 'POST /prompt')) await new Promise((go) => setTimeout(go, 5));
    left.abort(new Error('they left'));
    assert.equal(await went, 'they left');
    assert.deepEqual([pick(c.seen, 'POST /queue'), pick(c.seen, 'POST /history')], [{ delete: ['job 1'] }, { delete: ['job 1'] }]);
  });
});

describe('Stable Diffusion WebUI', () => {
  it('is asked in its own names, saves nothing, and its pictures come without the request in them', async () => {
    const w = await webui(), got = await painter('webui', w.url).draw({ ...XL, drawnWith: { steps: 12, avoid: 'text' } }, { prompt: 'a red bicycle <lora:x:1>', size: '1024x1024' }, soon());
    assert.deepEqual(got.data, [{ b64_json: PLAIN.toString('base64') }]);
    const b = pick(w.seen, 'POST /sdapi/v1/txt2img')!;
    assert.deepEqual([b.prompt, b.negative_prompt, b.width, b.height, b.steps, b.cfg_scale, b.sampler_name, b.scheduler], ['a red bicycle', 'text', 1_024, 1_024, 12, 6.5, 'DPM++ 2M', 'Karras']);
    assert.deepEqual([b.save_images, b.do_not_save_samples, b.override_settings], [false, true, { sd_model_checkpoint: FILES[1] }]);
  });

  it('leaves out the sheet that goes before several, and says when its API is off', async () => {
    const two = await webui({ draws: () => [200, { images: [JPEG, PNG, PNG].map((x) => x.toString('base64')), info: '{"index_of_first_image":1}' }] });
    assert.equal((await painter('webui', two.url).draw(XL, { prompt: 'x', n: 2 }, soon())).data.every((d) => d.b64_json === PLAIN.toString('base64')), true);
    await assert.rejects(painter('webui', (await webui({ api: false })).url).draw(XL, { prompt: 'x' }, soon()), (e: NotDrawn) => e.kind === 'busy' && /start it with --api/.test(e.message));
  });
});

describe('a computer that draws for strangers', () => {
  it('is found by itself, with the models whose license lets it sell what they draw', async () => {
    for (const names of ['old', 'new'] as const) {
      const c = await findPictureApp((await comfy({ names })).url);
      assert.deepEqual([c?.app, c?.files], ['comfyui', FILES]);
      assert.deepEqual(painterOffers(c!, 'reader').map((m) => [m.id, m.upstreamModel, m.kind, m.readFirstBy]), [['flux.1-schnell', FILES[0], 'image', 'reader'], ['sdxl-1.0', FILES[1], 'image', 'reader']]);
    }
    const w = await findPictureApp(`${(await webui()).url}/`);
    assert.deepEqual([w?.app, painterOffers(w!, 'r').map((m) => m.id)], ['webui', ['sdxl-1.0']]);
    assert.equal(await findPictureApp('http://127.0.0.1:1'), null);
  });

  it('has the largest chat model it runs read each request, and draws for nobody without one', async () => {
    assert.equal(readerAmong(['llama3.1:8b', 'gpt-oss:20b', 'qwen3:32b']), 'gpt-oss:20b');
    assert.equal(readerAmong(['llama3.2:3b', 'nomic-embed-text', 'qwen3:14b', 'qwen2.5-coder:32b']), 'qwen3:14b');
    assert.equal(readerAmong(['qwen2.5:0.5b', 'bge-reranker-8b', 'mystery']), null);
    const c = await comfy(), cfg = { models: [{ id: 'llama-3.1-8b' }] as PictureOffer[] };
    await assert.rejects(addPictures(cfg, { name: 'Ollama', models: ['qwen2.5:0.5b'] }, { at: c.url, pull: true }), /nobody to read what it is asked for.*ollama pull llama3\.1:8b/);
    assert.deepEqual(cfg, { models: [{ id: 'llama-3.1-8b' }] });
    await addPictures(cfg, { name: 'Ollama', models: ['llama3.1:8b'] }, { at: c.url });
    await addPictures(cfg, { name: 'Ollama', models: ['llama3.1:8b'] }, { at: c.url });
    assert.deepEqual([cfg.models.map((m) => m.id), (cfg as { pictures?: unknown }).pictures, picturesProblem(cfg)], [['llama-3.1-8b', 'flux.1-schnell', 'sdxl-1.0'], { app: 'comfyui', url: c.url }, null]);
    await assert.rejects(addPictures({ models: [] }, { name: 'Ollama', models: ['llama3.1:8b'] }, { at: (await comfy({ files: ['mix.safetensors'] })).url }), /ComfyUI has mix\.safetensors, which is not listed by itself\. flux\.1-schnell and sdxl-1\.0 are,/);
    await assert.rejects(addPictures({ models: [] }, { name: 'Ollama', models: ['llama3.1:8b'] }, { at: 'http://127.0.0.1:1' }), /neither ComfyUI nor Stable Diffusion WebUI answers at http:\/\/127\.0\.0\.1:1/);
  });

  it('does not start with settings that would draw anything for anybody', () => {
    const at = { app: 'comfyui', url: 'http://127.0.0.1:8188' }, why = (pictures: unknown, ...models: PictureOffer[]) => picturesProblem({ pictures, models });
    assert.equal(why(undefined, { id: 'krea', kind: 'image' }), null);
    assert.match(why(at, { ...FLUX, readFirstBy: undefined })!, /would draw whatever a stranger writes\. Name a chat model/);
    assert.match(why({ app: 'paint', url: 'x' }, FLUX)!, /"pictures" names the program/);
    assert.match(why(undefined, { ...FLUX, workflow: 'x.json' })!, /"workflow" for flux\.1-schnell needs "pictures"/);
    assert.match(why({ ...at, app: 'webui' }, { ...FLUX, workflow: 'x.json' })!, /exported from ComfyUI/);
    assert.match(why(at, { id: 'llama', drawnWith: {} })!, /is for a model with "kind": "image"/);
    for (const drawnWith of [{ steps: 0 }, { steps: 1.5 }, { cfg: 'x' }, { side: 9_999 }, { sampler: 3 }, null]) assert.match(why(at, { ...FLUX, drawnWith } as PictureOffer)!, /"drawnWith" for flux/);
  });

  it('is checked by drawing one', async () => {
    const c = await comfy(), ok = await picturesTest(painter('comfyui', c.url), [FLUX]);
    assert.ok(ok.ok && /^ComfyUI drew one with flux\.1-schnell in /.test(ok.detail));
    assert.match((await picturesTest(painter('comfyui', c.url), [{ ...FLUX, upstreamModel: 'gone.safetensors' }])).detail, /^ComfyUI answers and has no gone\.safetensors\. It has flux1-schnell-fp8/);
    assert.match((await picturesTest(painter('webui', 'http://127.0.0.1:1'), [XL])).detail, /does not answer at http:\/\/127\.0\.0\.1:1\. Start it with --api/);
  });

  it('is set up in one line', async () => {
    const c = await comfy(), chat = await serve((req) => (req.url === '/v1/models' ? [200, { object: 'list', data: [{ id: 'llama3.1:8b' }] }] : undefined)), dir = mkdtempSync(join(tmpdir(), 'orrery-init-')), out = join(dir, 'provider.json');
    const run = (...args: string[]) => new Promise<{ code: number | null; text: string }>((done) => {
      const p = spawn(process.execPath, ['--import', 'tsx', new URL('../src/cli.ts', import.meta.url).pathname, 'provider', 'init', '--offline', '--upstream', chat.url, '--out', out, ...args], { env: { ...process.env, HOME: dir }, cwd: new URL('..', import.meta.url).pathname });
      let text = '';
      p.stdout.on('data', (d) => (text += d)); p.stderr.on('data', (d) => (text += d)); p.on('close', (code) => done({ code, text }));
    });
    const r = await run('--pictures', c.url), cfg = JSON.parse(readFileSync(out, 'utf8')) as { pictures: unknown; models: { id: string; readFirstBy?: string }[] };
    assert.equal(r.code, 0, r.text);
    assert.match(r.text, /ComfyUI at http:\/\/127\.0\.0\.1:\d+ draws for the network with flux\.1-schnell and sdxl-1\.0, at \$0\.003 a picture to start\. llama3\.1:8b reads each request first/);
    assert.deepEqual([cfg.pictures, cfg.models.map((m) => [m.id, m.readFirstBy])], [{ app: 'comfyui', url: c.url }, [['llama3.1-8b', undefined], ['flux.1-schnell', 'llama3.1:8b'], ['sdxl-1.0', 'llama3.1:8b']]]);
    const no = await run('--force', '--pictures', 'http://127.0.0.1:1');
    assert.ok(no.code === 1 && /neither ComfyUI nor Stable Diffusion WebUI answers/.test(no.text), no.text);
  });
});
