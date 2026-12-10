// End to end on a local validator: the real program, four provider nodes in front of mock models, the router, a
// dozen requests on every route, holder pricing for a wallet that holds the network token, a provider going dark
// mid-run, on-chain redemption, a provider releasing its channel, and a final check that every unit of USDC is where
// it should be.
//   cd node && npx tsx devtools/e2e.ts     (needs program/target/deploy/orrery.so: anchor build --arch v2)
import { readPayouts } from '../src/provider/payouts.ts';
import { spawn, type ChildProcess } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer as createHttpServer, request as httpRequest } from 'node:http';
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from '@solana/web3.js';
import { rpcConnection } from '../src/chain/connect.ts';
import { sendOne } from '../src/chain/send.ts';
import { nodeProxy as nodeProxyNow, parseProxy, setNodeProxy } from '../src/proxy.ts';
import { connect as netConnect } from 'node:net';
import { createMint, getOrCreateAssociatedTokenAccount, mintTo, getAccount, createTransferInstruction } from '@solana/spl-token';

const ROOT = new URL('../../', import.meta.url).pathname;
const WORK = join(ROOT, '.local/e2e');
rmSync(WORK, { recursive: true, force: true });
mkdirSync(WORK, { recursive: true });
process.env.ORRERY_HOME = join(WORK, 'home');

const { PROGRAM_ID } = await import('../src/brand.ts');
const { ACCOUNT, decodeChannel, decodeConfig, decodeProvider, ins, pda } = await import('../src/chain/program.ts');
const { splBurner } = await import('../src/burn.ts');
const { loadOrCreateKeypair } = await import('../src/keys.ts');
const { ProviderNode } = await import('../src/provider/node.ts');
const { Channels } = await import('../src/router/channels.ts');
const { Registry } = await import('../src/router/registry.ts');
const { Router } = await import('../src/router/server.ts');
const { parseAliases } = await import('../src/router/policy.ts');
const { costOf, usd } = await import('../src/pricing.ts');
const { discounted, HolderBook, sharePct } = await import('../src/holder.ts');

const RPC_PORT = 18899;
const RPC = `http://127.0.0.1:${RPC_PORT}`;
const ROUTER = 'http://127.0.0.1:17171';
const USD = 1_000_000n;
const so = join(ROOT, 'program/target/deploy/orrery.so');
if (!existsSync(so)) throw new Error('build the program first: cd program && anchor build --arch v2');

const procs: ChildProcess[] = [];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const checks: { name: string; ok: boolean; detail: string }[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  checks.push({ name, ok, detail });
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${detail ? `  (${detail})` : ''}`);
};

// The router console's own note under the 7-day spend, run on what /orrery/spend gives it: the page inlines heldNote, so
// the check slices it out of the served page and calls it the way the page does.
async function consoleHeldNote(spendUrl: string): Promise<string> {
  const html = await (await fetch(spendUrl.replace(/\/orrery\/spend.*$/, '/'))).text();
  const at = html.indexOf('const heldNote=');
  if (at < 0) return '';
  const src = html.slice(at + 'const heldNote='.length, html.indexOf(';\nconst ', at + 1));
  const sd = await (await fetch(spendUrl)).json();
  const { runInNewContext } = await import('node:vm');
  return String(runInNewContext(`(${src})(sd)`, { sd }));
}

const admin = loadOrCreateKeypair(join(ROOT, '.local/keys/local-wallet.json'));
const validator = spawn('solana-test-validator', ['--reset', '--quiet', '--ledger', join(WORK, 'ledger'), '--rpc-port', String(RPC_PORT), '--faucet-port', '19961', '--gossip-port', '18690', '--dynamic-port-range', '18700-18790', '--upgradeable-program', PROGRAM_ID, so, admin.publicKey.toBase58()], { stdio: 'ignore' });
procs.push(validator);
const conn = new Connection(RPC, 'confirmed');
for (let i = 0; ; i++) {
  try {
    await conn.getLatestBlockhash();
    break;
  } catch {
    if (i > 60) throw new Error('validator did not start');
    await sleep(500);
  }
}
console.log('validator up');

const fund = async (k: PublicKey, sol = 5) => {
  const sig = await conn.requestAirdrop(k, sol * LAMPORTS_PER_SOL);
  await conn.confirmTransaction(sig, 'confirmed');
};
await fund(admin.publicKey, 50);
const usdc = await createMint(conn, admin, admin.publicKey, null, 6);
await sendAndConfirmTransaction(conn, new Transaction().add(ins.initialize(admin.publicKey, usdc, { closeGraceSecs: 600n, unbondSecs: 3_600n, minDeposit: USD / 10n })), [admin]);
console.log(`program initialized, settlement mint ${usdc.toBase58()}`);
const TOKEN = 1_000_000n;
const orey = await createMint(conn, admin, admin.publicKey, null, 6);
await sendAndConfirmTransaction(conn, new Transaction().add(ins.setBondMint(admin.publicKey, orey)), [admin]);
const adminOrey = await getOrCreateAssociatedTokenAccount(conn, admin, orey, admin.publicKey);
await mintTo(conn, admin, orey, adminOrey.address, admin, 980_000_000n * TOKEN);
console.log(`network token ${orey.toBase58()} set as the bond mint`);
const HOLDER_TIERS = [{ share: 10, off: 2_000 }, { share: 100, off: 3_500 }];

const upstreams: [number, number, string][] = [[19101, 220, 'kestrel'], [19102, 40, 'ironbridge'], [19103, 90, 'vault-nine'], [19104, 70, 'halo']];
const mockOf: Record<string, ChildProcess> = {};
for (const [port, delay, label] of upstreams) {
  // Ironbridge's model server serves 131,072 tokens of context, what its listings say, and refuses past it as vLLM does.
  const m = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/devtools/mock-upstream.ts'), String(port), String(delay), label], { stdio: 'ignore', env: label === 'ironbridge' ? { ...process.env, MOCK_MAX_MODEL_LEN: '131072' } : process.env });
  mockOf[label] = m;
  procs.push(m);
}
await sleep(1_500);

// A chat webhook for one node's payout notices: Kestrel posts each payout's arrival here, as an operator's Slack would get it.
const hooked: { path: string; body: { text?: string; content?: string; payout?: Record<string, string | null> | null } }[] = [];
const hookServer = createHttpServer((req, res) => {
  let b = '';
  req.on('data', (c) => (b += c));
  req.on('end', () => {
    try {
      hooked.push({ path: req.url ?? '', body: JSON.parse(b) });
    } catch {
      hooked.push({ path: req.url ?? '', body: {} });
    }
    res.writeHead(200, { 'content-type': 'text/plain' }).end('ok');
  });
});
await new Promise<void>((r) => hookServer.listen(0, '127.0.0.1', () => r()));
hookServer.unref();
const HOOK = `http://127.0.0.1:${(hookServer.address() as { port: number }).port}/hooks/kestrel`;

const providerSpecs = [
  { name: 'Kestrel GPU Co-op', region: 'eu-north', port: 17281, up: 19101, tee: false, models: [['llama-3.3-70b', 120_000, 300_000], ['qwen3-32b', 80_000, 200_000]] },
  { name: 'Ironbridge Compute', region: 'us-east', port: 17282, up: 19102, tee: false, resume: true, burn: 2_500, models: [['llama-3.3-70b', 200_000, 450_000], ['deepseek-v3', 270_000, 1_100_000], ['gpt-oss-120b', 37_500, 140_000, 9_375], ['bge-m3', 20_000, 0], ['bge-reranker-v2-m3', 20_000, 0], ['kokoro-82m', 1_000_000, 0], ['flux-schnell', 100_000, 3_000_000]] },
  { name: 'Vault Nine', region: 'eu-west', port: 17286, up: 19103, tee: true, resume: true, models: [['llama-3.3-70b', 250_000, 600_000], ['qwen3-32b', 150_000, 300_000], ['gpt-oss-120b', 35_000, 140_000]] },
  { name: 'Halo Compute', region: 'ap-northeast', port: 17284, up: 19104, tee: false, holder: true, inside: true, models: [['gemma-3-27b', 200_000, 800_000]] },
] as const;

const nodes: InstanceType<typeof ProviderNode>[] = [];
const wallets: Keypair[] = [];
const nodeSaid: string[][] = [];
for (const s of providerSpecs) {
  const wallet = Keypair.generate();
  wallets.push(wallet);
  const dir = join(WORK, 'providers', s.name.split(' ')[0].toLowerCase());
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'wallet.json'), JSON.stringify(Array.from(wallet.secretKey)));
  const node = new ProviderNode({
    name: s.name, region: s.region, listen: s.port, host: '127.0.0.1', publicUrl: `http://127.0.0.1:${s.port}`, rpcUrl: RPC, settleMint: usdc.toBase58(),
    wallet: join(dir, 'wallet.json'), dataDir: dir, upstream: { baseUrl: `http://127.0.0.1:${s.up}/v1` },
    models: s.models.map((m) => { const [id, input, output, cachedInput] = m as readonly [string, number, number, number?]; return { id, context: s.name.startsWith('Kestrel') && id === 'qwen3-32b' ? 8_192 : 131_072, maxOutput: 4_096, price: { input, output, ...(cachedInput ? { cachedInput } : {}) }, ...(id === 'bge-reranker-v2-m3' ? { kind: 'rerank' as const } : id === 'kokoro-82m' ? { kind: 'speech' as const } : id === 'flux-schnell' ? { kind: 'image' as const } : {}) }; }),
    tee: s.tee ? { mode: 'dev', kind: 3 } : undefined, redeem: { everySecs: 3_600, minUnits: 1 }, resume: 'resume' in s ? s.resume : undefined,
    holder: 'holder' in s ? { tiers: HOLDER_TIERS } : undefined,
    burn: 'burn' in s ? { share: s.burn as number, minUnits: 1 } : undefined,
    paymentInside: 'inside' in s ? (s.inside as boolean) : undefined,
    notify: s.name.startsWith('Kestrel') ? { url: HOOK } : undefined,
  });
  const said: string[] = [];
  nodeSaid.push(said);
  node.log = (l) => {
    said.push(l);
    console.log(`    [${s.name.split(' ')[0]}] ${l}`);
  };
  await fund(wallet.publicKey);
  await fund(node.node.publicKey);
  await sendAndConfirmTransaction(conn, new Transaction().add(node.registerInstruction(wallet.publicKey)), [wallet]);
  if (s.tee) await sendAndConfirmTransaction(conn, new Transaction().add(node.attestInstruction()), [node.node]);
  await node.listen();
  nodes.push(node);
}
console.log(`${providerSpecs.length} providers listed, one with holder prices`);

const user = Keypair.generate();
await fund(user.publicKey);
const userTokens = await getOrCreateAssociatedTokenAccount(conn, admin, usdc, user.publicKey);
await mintTo(conn, admin, usdc, userTokens.address, admin, 100n * USD);
const userOrey = await getOrCreateAssociatedTokenAccount(conn, admin, orey, user.publicKey);
await mintTo(conn, admin, orey, userOrey.address, admin, 20_000_000n * TOKEN);
const session = loadOrCreateKeypair(join(WORK, 'home/router/session.json'));
const WATCHED = join(WORK, 'home/router/watched.json');
const registry = new (Registry as unknown as new (...a: unknown[]) => InstanceType<typeof Registry>)(conn, { allowDev: true, measurements: [] }, undefined, WATCHED);
const channels = new Channels(conn, user, session, usdc, join(WORK, 'home/router/channels.json'), { deposit: USD, topUpBelow: USD / 5n, dailyCap: 5n * USD });
const OBSERVED = join(WORK, 'home/router/observed.json');
const router = new Router({ port: 17171, route: 'auto', minReputation: 0, registry, channels, conn, refreshSecs: 3_600, observedPath: OBSERVED, log: (l) => console.log(`    [router] ${l}`), holders: new HolderBook(conn, 60_000, undefined, { serveStale: true }), aliases: parseAliases('claude-*=llama-3.3-70b'), agentCaps: new Map([['researcher', 20n]]), agentModels: new Map([['researcher', new Set(['llama-3.3-70b'])]]) });
await router.start();
console.log(`router up with ${registry.usable().length} providers`);

const ask = async (model: string, opts: { stream?: boolean; header?: Record<string, string> } = {}) => {
  const r = await fetch(`${ROUTER}/v1/chat/completions`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...(opts.header ?? {}) },
    body: JSON.stringify({ model, stream: !!opts.stream, max_tokens: 64, messages: [{ role: 'user', content: 'In one sentence: how does a payment channel settle?' }] }),
  });
  if (opts.stream) {
    const text = await r.text();
    const content = text.split('\n').filter((l) => l.startsWith('data: {')).map((l) => JSON.parse(l.slice(6)).choices?.[0]?.delta?.content ?? '').join('');
    return { status: r.status, provider: r.headers.get('x-orrery-provider'), content, raw: text };
  }
  const j = await r.json();
  return { status: r.status, provider: r.headers.get('x-orrery-provider'), content: j.choices?.[0]?.message?.content ?? '', cost: r.headers.get('x-orrery-cost'), body: j, headers: r.headers };
};
const nameOf = (addr: string | null) => registry.get(addr ?? '')?.manifest?.name ?? addr;

console.log('\nrequests');
const models = await (await fetch(`${ROUTER}/v1/models`)).json();
check('/v1/models lists the network catalog, with a cached-input price where one is listed', models.data.length === 9 && models.data.find((m: { id: string }) => m.id === 'gpt-oss-120b')?.pricing?.cached_prompt_per_million === 0.009375, models.data.map((m: { id: string; providers: number }) => `${m.id}×${m.providers}`).join(' '));

// Kestrel lists qwen3-32b at 8,192 tokens of context and Vault Nine at 131,072. Kestrel is the cheaper, so a short
// prompt goes there; one clearly longer than 8,192 tokens goes to Vault Nine, and Kestrel is not counted against.
{
  const kestrel = nodes[0].pda.toBase58();
  const failsBefore = router.stats.get(kestrel)?.fail ?? 0;
  const short = await ask('qwen3-32b:cheap');
  const prompt = `${'The router signs a running total and the node redeems it on Solana. '.repeat(700)}In one sentence, what happens?`;
  const longR = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'qwen3-32b:cheap', max_tokens: 64, messages: [{ role: 'user', content: prompt }] }) });
  await longR.text();
  const failsAfter = router.stats.get(kestrel)?.fail ?? 0;
  check('a prompt longer than the context a node lists goes to a node that lists enough, and the node passed over is not counted against', nameOf(short.provider) === 'Kestrel GPU Co-op' && longR.status === 200 && nameOf(longR.headers.get('x-orrery-provider')) === 'Vault Nine' && !longR.headers.get('x-orrery-skipped') && failsAfter === failsBefore,
    `short prompt: ${nameOf(short.provider)} · ${prompt.length.toLocaleString('en-US')}-character prompt: ${nameOf(longR.headers.get('x-orrery-provider'))} (${longR.status}${longR.headers.get('x-orrery-skipped') ? `, skipped ${longR.headers.get('x-orrery-skipped')}` : ''}) · Kestrel failures ${failsBefore} → ${failsAfter}`);
}
// The same long prompt, sent where only Kestrel may answer: longer than any context on offer. The router says so in the
// error OpenAI and Anthropic clients already act on (an agent shortens its conversation), and asks no node.
{
  const kestrel = nodes[0].pda.toBase58();
  const failsBefore = router.stats.get(kestrel)?.fail ?? 0;
  const prompt = `${'The router signs a running total and the node redeems it on Solana. '.repeat(700)}In one sentence, what happens?`;
  const pinned = { 'content-type': 'application/json', 'x-orrery-provider': kestrel };
  const oa = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: pinned, body: JSON.stringify({ model: 'qwen3-32b', max_tokens: 64, messages: [{ role: 'user', content: prompt }] }) });
  const oaj = await oa.json().catch(() => ({}));
  const an = await fetch(`${ROUTER}/v1/messages`, { method: 'POST', headers: pinned, body: JSON.stringify({ model: 'qwen3-32b', max_tokens: 64, messages: [{ role: 'user', content: prompt }] }) });
  const anj = await an.json().catch(() => ({}));
  const failsAfter = router.stats.get(kestrel)?.fail ?? 0;
  check('a prompt longer than every context on offer gets the error OpenAI and Anthropic clients act on, and no node is asked', oa.status === 400 && oaj.error?.code === 'context_length_exceeded' && /maximum context length is 8192 tokens/.test(oaj.error?.message ?? '') && an.status === 400 && anj.type === 'error' && /^prompt is too long: \d+ tokens > 8192 maximum$/.test(anj.error?.message ?? '') && failsAfter === failsBefore,
    `chat/completions ${oa.status} ${oaj.error?.code ?? '-'} · messages ${an.status} "${(anj.error?.message ?? '').slice(0, 50)}" · Kestrel failures ${failsBefore} → ${failsAfter}`);
}
let r = await ask('llama-3.3-70b:cheap');
check('price route picks the cheapest llama', nameOf(r.provider) === 'Kestrel GPU Co-op' && r.content.length > 20, `${nameOf(r.provider)}, $${r.cost}`);
r = await ask('deepseek-v3', { stream: true });
check('streaming works and only Ironbridge has deepseek', nameOf(r.provider) === 'Ironbridge Compute' && r.content.includes('Solana'), `${r.content.slice(0, 40)}…`);
const usageNone = ((r as { raw?: string }).raw ?? '').split('\n').filter((l) => l.startsWith('data: {')).map((l) => JSON.parse(l.slice(6)));
const su = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'deepseek-v3', stream: true, stream_options: { include_usage: true }, max_tokens: 64, messages: [{ role: 'user', content: 'Say hello.' }] }) });
const suFrames = (await su.text()).split('\n').filter((l) => l.startsWith('data: {')).map((l) => JSON.parse(l.slice(6)));
const suLast = suFrames[suFrames.length - 1];
const suTrip = router.trips[router.trips.length - 1];
const nsj = await ask('deepseek-v3');
check('a stream ends with the billed usage and its cost only when the client asks (stream_options.include_usage)',
  !usageNone.some((f) => f.usage !== undefined || !f.choices?.length) && suFrames.filter((f) => f.usage).length === 1 && suLast.choices?.length === 0 && suLast.usage.prompt_tokens === suTrip.inputTokens && suLast.usage.completion_tokens === suTrip.outputTokens && suLast.usage.cost === Number(suTrip.cost) && (nsj as { body?: { usage?: { cost?: number } } }).body?.usage?.cost === Number((nsj as { cost?: string }).cost),
  `${suLast.usage?.prompt_tokens}+${suLast.usage?.completion_tokens} tok, cost ${suLast.usage?.cost} = signed $${suTrip.cost}; without the option, no usage chunk`);
r = await ask('qwen3-32b:private');
check('privacy route seals the request to the only enclave', nameOf(r.provider) === 'Vault Nine' && r.content.length > 20);
const sealedLogged = readFileSync(join(process.env.ORRERY_HOME!, 'router', 'trips.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { sealed?: boolean; enclave?: { kind: string; verdict: string } }).filter((t) => t.sealed).pop();
check('a sealed answer names the enclave the router verified before it encrypted the prompt, in its headers and in the router’s log on disk', sealedLogged?.enclave?.kind === 'Intel TDX + NVIDIA CC' && /dev report accepted/.test(sealedLogged.enclave.verdict) && r.headers?.get('x-orrery-sealed') === '1' && r.headers.get('x-orrery-enclave') === 'Intel TDX + NVIDIA CC' && /^[0-9a-f]{32}$/.test(r.headers.get('x-orrery-enclave-image') ?? '') && /dev report accepted/.test(r.headers.get('x-orrery-enclave-verdict') ?? ''), `x-orrery-enclave: ${r.headers?.get('x-orrery-enclave')} · image ${r.headers?.get('x-orrery-enclave-image')} · ${r.headers?.get('x-orrery-enclave-verdict')}`);
r = await ask('llama-3.3-70b', { header: { 'x-orrery-route': 'privacy' } });
check('route header works too', nameOf(r.provider) === 'Vault Nine');
for (let i = 0; i < 3; i++) await ask('llama-3.3-70b:fast');
r = await ask('llama-3.3-70b:fast');
check('speed route settles on the provider with the fastest first token', nameOf(r.provider) === 'Ironbridge Compute', nameOf(r.provider) ?? '');
for (let i = 0; i < 4; i++) await ask(i % 2 ? 'qwen3-32b' : 'llama-3.3-70b', { stream: i % 2 === 0 });

const standing = await router.standing(true);
r = await ask('gemma-3-27b');
const haloTrip = router.trips[router.trips.length - 1];
const haloPrice = { input: 200_000, output: 800_000 };
const listCost = costOf(haloPrice, haloTrip.inputTokens, haloTrip.outputTokens);
const holderCost = costOf(discounted(haloPrice, 3_500), haloTrip.inputTokens, haloTrip.outputTokens);
check('a wallet holding 2% of the network token pays the 1% tier price', nameOf(r.provider) === 'Halo Compute' && haloTrip.off === 3_500 && r.cost === usd(holderCost) && holderCost < listCost,
  `$${r.cost} instead of $${usd(listCost)} · holds ${standing ? sharePct(standing) : '?'} of supply`);
// Where that wallet stands, as the router says it in /orrery/status and its console: the share, the price and where,
// and (holding past the top tier) that there is no step left.
{
  const said = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { holder?: { line?: string | null } | null }).holder?.line ?? null;
  const page = await (await fetch(`${ROUTER}/`)).text();
  const want = standing ? `You hold ${sharePct(standing)} of $OREY's supply: 35% off at Halo Compute. That is the top holder price at every node that lists one.` : '';
  check('the router says where its wallet stands on holder prices: its share, the price it gets and where, and the next step up',
    !!standing && said === want && page.includes('id="standing"'), said ?? 'no standing line in /orrery/status');
  // And the same sentence through the status tool of orrery mcp, so an agent knows what its wallet's $OREY gets it.
  const { handle: standingMcp } = await import('../src/mcp.ts');
  const standingTool = await (standingMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'status', arguments: {} } }, ROUTER, fetch, 'rehearsal').then((x) => x?.result?.content?.[0]?.text ?? '').catch((e) => String(e));
  const standingToolLine = standingTool.split('\n').find((l) => l.startsWith('holder price: ')) ?? '';
  check('the status tool of orrery mcp tells an agent where its wallet stands on holder prices, in the router\u2019s words',
    !!standing && standingToolLine === `holder price: ${want}`, standingToolLine || 'no holder price line in the MCP status tool');
  // A job sent to the model this wallet gets its holder price on: the bill orrery run prints for it says what holding
  // $OREY took off it, from the router's log of that job's answers alone.
  const heldJob = await ask('gemma-3-27b', { header: { 'x-orrery-task': 'rehearsal-held-job', 'x-orrery-task-budget': '0.05' } });
  const heldJobTrip = router.trips[router.trips.length - 1] as { task?: string; off?: number; saved?: string };
  const { readBill: heldBillOf, renderBill: heldBillText } = await import('../src/run.ts');
  const heldBill = heldBillText(await heldBillOf(ROUTER, 'rehearsal-held-job'), 'rehearsal-held-job');
  const heldBillLine = heldBill.split('\n').find((l) => l.startsWith('  Holding $OREY took ')) ?? '';
  check('the bill for a job says what holding $OREY took off it: the sum the holder price saved on that job’s answers, and at what discount',
    nameOf(heldJob.provider) === 'Halo Compute' && heldJobTrip.off === 3_500 && !!heldJobTrip.saved && heldBillLine === `  Holding $OREY took $${heldJobTrip.saved} off one of these answers: the node that served it charges holders 35% less.`,
    heldBillLine.trim() || heldBill.replace(/\n/g, ' / ').slice(0, 200));
  const { handle: jobMcp } = await import('../src/mcp.ts');
  const jobSpend = await (jobMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'spend', arguments: { task: 'rehearsal-held-job' } } }, ROUTER, fetch, 'rehearsal').then((x) => x?.result?.content?.[0]?.text ?? '').catch((e) => String(e));
  check('the spend tool of orrery mcp reads one job alone: what it cost and what holding $OREY took off it, as the job’s bill says',
    jobSpend.split('\n')[0] === 'rehearsal-held-job, last 24h' && /^total {2}\u00b7 {2}1 answer {2}\u00b7 {2}\$[0-9.]+$/.test(jobSpend.split('\n')[1] ?? '') && !!heldBillLine && jobSpend.split('\n').includes(heldBillLine.trim()),
    jobSpend.replace(/\n/g, ' / ').slice(0, 220));
  const jobCli = (args: string[]) => new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'spend', ...args], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('close', () => done(out.trim())); });
  const jobCliBill = await jobCli(['--task', 'rehearsal-held-job']);
  const jobCliHeld = await jobCli(['--task', 'rehearsal-held-job', '--holder']);
  const { handle: jobHolderMcp } = await import('../src/mcp.ts');
  const jobToolHeld = await (jobHolderMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'spend', arguments: { task: 'rehearsal-held-job', holder: true } } }, ROUTER, fetch, 'rehearsal').then((x) => x?.result?.content?.[0]?.text ?? '').catch((e) => String(e));
  check('orrery spend --task reads one job alone in a terminal, and with --holder what holding $OREY did for that job, as the job\u2019s bill and the spend tool say',
    jobCliBill.split('\n')[0] === 'rehearsal-held-job, last 24h, by model' && / 1 answer {2}/.test(jobCliBill.split('\n').find((l) => l.startsWith('total')) ?? '') && !!heldBillLine && jobCliBill.split('\n').includes(heldBillLine.trim())
      && jobCliHeld === `What holding $OREY did for job rehearsal-held-job in the last 7d, across its 1 answer:\n${heldBillLine.trim()}` && jobToolHeld === jobCliHeld,
    `${jobCliBill.split('\n')[0]} · ${jobCliHeld.replace(/\n/g, ' / ').slice(0, 240)}${jobToolHeld === jobCliHeld ? ' · spend tool: the same' : ` · spend tool: ${jobToolHeld.slice(0, 120)}`}`);
  // orrery quote with the router running: the router answers it, so no chain is read (the RPC given here answers nothing),
  // and the wallet's holder price comes beside the list price.
  const cliQuote = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'quote', 'gemma-3-27b', '--router', ROUTER, '--rpc', 'http://127.0.0.1:9'], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  const cliQuoteHeld = cliQuote.split('\n').find((l) => l.startsWith('at your $OREY holder price: ')) ?? '';
  check('orrery quote asks the router running on this computer: nothing is read from the chain, and the wallet\u2019s $OREY holder price comes beside the list price',
    /^at your \$OREY holder price: Halo Compute \u221235%, \$[0-9.]+ instead of \$[0-9.]+$/.test(cliQuoteHeld) && cliQuote.endsWith(`asked the router running at ${ROUTER}: its price lists, with nothing read from the chain (--chain reads them instead)`),
    `${cliQuoteHeld || 'no holder price line'} \u00b7 ${cliQuote.split('\n').pop()?.slice(0, 80) ?? ''}`);
  // orrery models the same way: the router's list, the wallet's holder price marked, no chain read.
  const cliModels = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'models', '--router', ROUTER, '--rpc', 'http://127.0.0.1:9'], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  const cliGemma = cliModels.split('\n').find((l) => l.startsWith('gemma-3-27b ')) ?? '';
  const routerIds = ((await (await fetch(`${ROUTER}/v1/models?holder_only=0`)).json()) as { data: { id: string }[] }).data.map((m) => m.id).filter((id) => !/:(lan|holder)$/.test(id));
  check('orrery models asks the router running on this computer: nothing is read from the chain, and each model where the wallet gets its $OREY holder price says so',
    cliGemma.endsWith('  \u00b7 your $OREY holder price at 1 node, \u221235%') && routerIds.every((id) => cliModels.split('\n').some((l) => l.startsWith(`${id} `)))
      && cliModels.endsWith(`asked the router running at ${ROUTER}: its price lists, with nothing read from the chain (--chain reads them instead)`),
    `${cliGemma.replace(/\s+/g, ' ').slice(0, 140) || 'no gemma-3-27b row'} \u00b7 ${routerIds.filter((id) => cliModels.split('\n').some((l) => l.startsWith(`${id} `))).length} of ${routerIds.length} models`);
  const cliProviders = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'providers', '--router', ROUTER, '--rpc', 'http://127.0.0.1:9'], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  const routerNodes = (((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers?: { address: string; name: string | null }[] }).providers ?? []);
  const cliHalo = cliProviders.split('\n').find((l) => / Halo Compute +open/.test(l)) ?? '';
  check('orrery providers asks the running router: every node it knows, with nothing read from the chain and no node asked, and the node that gives this wallet its holder price marked',
    routerNodes.length > 0 && routerNodes.every((n) => cliProviders.split('\n').some((l) => l.startsWith(`${n.address}  `))) && cliHalo.includes('your $OREY holder price here: \u221235%  ')
      && cliProviders.endsWith(`asked the router running at ${ROUTER}: its record of every node, with nothing read from the chain and no node asked (--chain reads the chain and asks each node instead)`),
    `${cliHalo.replace(/\s+/g, ' ').slice(0, 160) || 'no Halo Compute line'} \u00b7 ${routerNodes.filter((n) => cliProviders.split('\n').some((l) => l.startsWith(`${n.address}  `))).length} of ${routerNodes.length} nodes`);
  writeFileSync(join(WORK, 'cli-holder.json'), JSON.stringify({ at: new Date().toISOString(), router: ROUTER, holds: standing ? sharePct(standing) : null, quote: cliQuote, models: cliModels }, null, 2));
}

const kestrelSignedBefore = channels.get(nodes[0].pda.toBase58())?.cumulative ?? 0n;
await nodes[0].close();
r = await ask('llama-3.3-70b:cheap');
check('when the cheapest provider goes dark the request falls through', r.status === 200 && nameOf(r.provider) !== 'Kestrel GPU Co-op', `${nameOf(r.provider)} answered`);
// The answer says a node failed first, and the node that failed was signed nothing for it.
const kestrelSignedAfter = channels.get(nodes[0].pda.toBase58())?.cumulative ?? 0n;
check('an answer that came after a node failed says so, and the node that failed is signed nothing for it', r.headers?.get('x-orrery-skipped') === '1' && kestrelSignedAfter === kestrelSignedBefore && Number(r.cost) > 0, `x-orrery-skipped: ${r.headers?.get('x-orrery-skipped') ?? 'not said'} · signed to Kestrel before and after: $${usd(kestrelSignedBefore)} → $${usd(kestrelSignedAfter)} · ${nameOf(r.provider)} was paid $${r.cost}`);
const trips = router.trips;
const am = await fetch(`${ROUTER}/v1/messages`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': 'any' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 64, system: 'Be brief.', messages: [{ role: 'user', content: 'Say hello.' }] }) });
const amj = (await am.json()) as { type?: string; content?: { type: string; text?: string }[]; stop_reason?: string; usage?: { input_tokens: number; output_tokens: number } };
check('/v1/messages answers in the Anthropic shape', am.status === 200 && amj.type === 'message' && amj.content?.[0]?.type === 'text' && (amj.content[0].text ?? '').length > 5 && (amj.usage?.output_tokens ?? 0) > 0, `${amj.stop_reason} · ${amj.usage?.input_tokens}+${amj.usage?.output_tokens} tok`);
const as = await fetch(`${ROUTER}/v1/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'deepseek-v3', max_tokens: 64, stream: true, messages: [{ role: 'user', content: [{ type: 'text', text: 'Say hello.' }] }] }) });
const raw = await as.text();
const evs = [...raw.matchAll(/^event: (\S+)/gm)].map((m) => m[1]);
const streamed = raw.split('\n').filter((l) => l.startsWith('data: ')).map((l) => JSON.parse(l.slice(6))).filter((d) => d.delta?.type === 'text_delta').map((d) => d.delta.text).join('');
check('/v1/messages streams message_start … message_stop', as.status === 200 && evs[0] === 'message_start' && evs.at(-1) === 'message_stop' && evs.includes('content_block_delta') && streamed.length > 5, `${evs.length} events, ${streamed.length} chars`);
const al = await fetch(`${ROUTER}/v1/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'claude-sonnet-4-5', max_tokens: 64, messages: [{ role: 'user', content: 'Say hello.' }] }) });
const alj = (await al.json()) as { model?: string; content?: { text?: string }[] };
check('an alias answers an Anthropic model name with a network model', al.status === 200 && alj.model === 'llama-3.3-70b' && (alj.content?.[0]?.text ?? '').length > 5, `claude-sonnet-4-5 → ${alj.model}`);
const rs = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'llama-3.3-70b', stream: true, max_tokens: 64, messages: [{ role: 'user', content: '[die-mid] Say hello.' }] }) });
const rsText = (await rs.text()).split('\n').filter((l) => l.startsWith('data: ') && l !== 'data: [DONE]').map((l) => { try { return JSON.parse(l.slice(6)); } catch { return null; } }).filter(Boolean).flatMap((d) => d.choices ?? []).map((c: { delta?: { content?: string } }) => c.delta?.content ?? '').join('');
const rsTrip = router.trips[router.trips.length - 1];
check('a stream dropped mid-answer is resumed by the next provider', rsText === 'Requests travel from your computer to a provider and back; the router signs a running total and the provider redeems it on Solana.' && rsTrip?.resumed === true, `${rsText.length} chars, finished by ${rsTrip?.providerName}`);
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
const ra = await fetch(`${ROUTER}/v1/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 64, stream: true, messages: [{ role: 'user', content: '[die-mid] Say hello.' }] }) });
const raRaw = await ra.text();
const raEvents = [...raRaw.matchAll(/^event: (\S+)/gm)].map((m) => m[1]);
const raText = raRaw.split('\n').filter((l) => l.startsWith('data: ')).map((l) => JSON.parse(l.slice(6))).filter((d) => d.delta?.type === 'text_delta').map((d) => d.delta.text).join('');
check('an Anthropic stream resumes inside the same message', raText === 'Requests travel from your computer to a provider and back; the router signs a running total and the provider redeems it on Solana.' && raEvents.filter((e) => e === 'message_start').length === 1 && raEvents.at(-1) === 'message_stop', `${raEvents.length} events, one message`);
const mcp = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'mcp', '--router', ROUTER], { stdio: ['pipe', 'pipe', 'ignore'] });
procs.push(mcp);
const mcpOut: Record<number, { result?: { content?: { text?: string }[]; isError?: boolean; tools?: { name: string }[] } }> = {};
let mcpBuf = '';
mcp.stdout!.on('data', (d) => { mcpBuf += d.toString(); let i; while ((i = mcpBuf.indexOf('\n')) >= 0) { const line = mcpBuf.slice(0, i); mcpBuf = mcpBuf.slice(i + 1); try { const m = JSON.parse(line); if (m.id !== undefined) mcpOut[m.id] = m; } catch { } } });
const mcpSend = (o: unknown) => mcp.stdin!.write(`${JSON.stringify(o)}\n`);
mcpSend({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'rehearsal', version: '0' } } });
mcpSend({ jsonrpc: '2.0', method: 'notifications/initialized' });
mcpSend({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
mcpSend({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'ask', arguments: { model: 'llama-3.3-70b', prompt: 'Say hello.', max_tokens: 64 } } });
mcpSend({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'models', arguments: {} } });
mcpSend({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'ask', arguments: { model: 'deepseek-v3', prompt: 'Say hello.', max_tokens: 32, max_price: '0.20/1.00' } } });
for (let i = 0; i < 100 && !(mcpOut[3] && mcpOut[4] && mcpOut[5]); i++) await sleep(200);
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
mcpSend({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'status', arguments: {} } });
mcpSend({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'embed', arguments: { model: 'bge-m3', input: ['hello', 'world'] } } });
mcpSend({ jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'quote', arguments: { model: 'llama-3.3-70b', input_tokens: 2000, output_tokens: 400 } } });
mcpSend({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'ask', arguments: { model: 'llama-3.3-70b', prompt: 'Say hello.', max_tokens: 16, task: 'rehearsal-mcp', task_budget: 0.001 } } });
for (let i = 0; i < 50 && !(mcpOut[6] && mcpOut[7] && mcpOut[8] && mcpOut[9]); i++) await sleep(200);
mcpSend({ jsonrpc: '2.0', id: 10, method: 'tools/call', params: { name: 'status', arguments: {} } });
for (let i = 0; i < 50 && !mcpOut[10]; i++) await sleep(200);
// Embeddings under a task and from one node, named: the same as an ask, through the real router and the real server.
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
mcpSend({ jsonrpc: '2.0', id: 11, method: 'tools/call', params: { name: 'embed', arguments: { model: 'bge-m3', input: 'hello', task: 'rehearsal-embed', task_budget: 0.001, node: 'Ironbridge Compute' } } });
for (let i = 0; i < 50 && !mcpOut[11]; i++) await sleep(200);
mcpSend({ jsonrpc: '2.0', id: 12, method: 'tools/call', params: { name: 'status', arguments: {} } });
for (let i = 0; i < 50 && !mcpOut[12]; i++) await sleep(200);
mcpSend({ jsonrpc: '2.0', id: 13, method: 'tools/call', params: { name: 'quote', arguments: { model: 'kokoro-82m', text: 'Every answer is paid on Solana, one voucher at a time.' } } });
for (let i = 0; i < 50 && !mcpOut[13]; i++) await sleep(200);
const mcpEmbedTask = mcpOut[11]?.result?.content?.[0]?.text ?? '';
const mcpEmbedTrailer = mcpEmbedTask.slice(mcpEmbedTask.lastIndexOf('\n\n') + 2);
check('an agent embeds under a task and from one node through orrery mcp, and is told which node answered and what the task has left', /^— 1 vector of 8 dimensions, \d+ input tokens, paid \$0\.0000\d\d, answered by Ironbridge Compute \([^)]+\)\n— task rehearsal-embed: \$0\.0000\d\d spent, \$0\.000\d{3} left$/.test(mcpEmbedTrailer) && /rehearsal-embed: \$0\.0000\d\d of \$0\.001000 spent, \$0\.000\d{3} left, 1 answer/.test(mcpOut[12]?.result?.content?.[0]?.text ?? ''),
  mcpEmbedTrailer.replace(/\([^)]+\)/, '(…)').replace(/\n/g, ' ').slice(0, 170) || 'no answer');
const mcpTask = mcpOut[9]?.result?.content?.[0]?.text ?? '';
// That ask was capped at 16 tokens and the model server cut its reply there: the agent is told, not left guessing.
check('an agent is told through orrery mcp when an answer was cut off at its max_tokens', /\n— stopped at max_tokens 16, so the answer is cut off: ask with a larger max_tokens for all of it/.test(mcpTask), (mcpTask.split('\n').find((l) => /max_tokens/.test(l)) ?? 'the tool says nothing about it').slice(0, 120));
const mcpTasks = mcpOut[10]?.result?.content?.[0]?.text ?? '';
check('an agent working under a task through orrery mcp is told what the task has spent and has left, after each answer and in status', /— task rehearsal-mcp: \$0\.0000\d\d spent, \$0\.000\d{3} left$/.test(mcpTask) && /\ntasks:\n[\s\S]*rehearsal-mcp: \$0\.0000\d\d of \$0\.001000 spent, \$0\.000\d{3} left, 1 answer/.test(mcpTasks), `${mcpTask.split('\n').pop()} · ${mcpTasks.split('\n').find((l) => l.startsWith('rehearsal-mcp')) ?? 'no tasks in status'}`);
const mcpAnswer = mcpOut[3]?.result?.content?.[0]?.text ?? '';
check('an agent is told through orrery mcp how what it paid compares with the prices the node listed on chain', /paid \$\d\.\d{6} for this answer(, what its listed prices come to|, under its listed \$\d\.\d{6}| \(it asked)/.test(mcpAnswer), (mcpAnswer.split('\n').find((l) => l.includes('paid $')) ?? 'no paid line').replace(/\(([1-9A-HJ-NP-Za-km-z]{6})…\)/, '($1…)').slice(0, 150));
check('an agent asks the network through orrery mcp and the answer is paid', (mcpOut[2]?.result?.tools ?? []).map((t) => t.name).join(',') === 'ask,embed,rerank,image,book,quote,models,status,spend,peers' && !mcpOut[3]?.result?.isError && mcpAnswer.startsWith('Requests travel') && /paid \$0\.0000\d+ for this answer/.test(mcpAnswer), mcpAnswer.split('\n').pop() ?? '');
const mcpModels = mcpOut[4]?.result?.content?.[0]?.text ?? '';
const mcpCapped = mcpOut[5]?.result?.content?.[0]?.text ?? '';
const mcpStatus = mcpOut[6]?.result?.content?.[0]?.text ?? '';
const mcpEmbed = mcpOut[7]?.result?.content?.[0]?.text ?? '';
const mcpQuote = mcpOut[8]?.result?.content?.[0]?.text ?? '';
// An agent asking what speech would cost gets it on the text, the way the node bills it, from the router and through MCP.
const speechSaid = (await (await fetch(`${ROUTER}/orrery/quote?model=kokoro-82m&text=${encodeURIComponent('Every answer is paid on Solana, one voucher at a time.')}`)).json()) as { kind?: string; chars?: number; inTokens?: number; outTokens?: number; text?: string };
const mcpSpeechQuote = mcpOut[13]?.result?.content?.[0]?.text ?? '';
const speechHead = 'kokoro-82m · speech · 54 characters of text, 14 tokens in (one per 4 characters) · listed prices on Solana, before any holder discount';
check('an agent prices speech on its text, from the router and through orrery mcp: one input token per 4 characters, nothing for output',
  speechSaid.kind === 'speech' && speechSaid.chars === 54 && speechSaid.inTokens === 14 && speechSaid.outTokens === 0 && (speechSaid.text ?? '').split('\n')[0] === speechHead
  && mcpSpeechQuote.split('\n')[0] === speechHead && /cheapest: Ironbridge Compute, \$0\.000014 a request/.test(mcpSpeechQuote),
  `router: ${(speechSaid.text ?? '').split('\n')[0] || 'no text'} · mcp: ${(mcpSpeechQuote.split('\n').find((l) => l.startsWith('cheapest')) ?? mcpSpeechQuote.split('\n')[0] ?? '').slice(0, 80)}`);
const quoteRows = mcpQuote.split('\n').filter((l) => /\$0\.\d{6}\s*/.test(l) && !l.startsWith('cheapest')).length;
// The same quote says what :private would cost: the cheapest node in an enclave the router verified, beside the cheapest.
const vaultRow = mcpQuote.split('\n').find((l) => l.startsWith('Vault Nine ·enclave')) ?? '';
const vaultCost = (vaultRow.match(/\$(0\.\d{6})\s+(?:\$0\.\d{6}|—)\s*$/) ?? [])[1];
const privateLine = mcpQuote.split('\n').find((l) => l.startsWith('with :private: ')) ?? '';
check('a quote says what the same request costs with :private, at the cheapest node in an enclave the router verified',
  !!vaultCost && privateLine.startsWith(`with :private: Vault Nine runs in an enclave this router verified, $${vaultCost} a request (`) && /\(\d+\.\d× the cheapest\)\.$/.test(privateLine),
  privateLine || `no :private line${vaultRow ? '' : ', no Vault Nine ·enclave row'}`);
check('an agent prices a job at every provider before paying, through orrery mcp', quoteRows >= 2 && /cheapest: .+, \$0\.\d{6} a request/.test(mcpQuote) && mcpQuote.includes('Nothing was sent or paid'), `${quoteRows} providers priced · ${(mcpQuote.split('\n').pop() ?? '').slice(0, 70)}`);
check('an agent gets embeddings from the network through orrery mcp, paid per call', /— 2 vectors of 8 dimensions, \d+ input tokens, paid \$0\.0000\d+/.test(mcpEmbed), mcpEmbed.split('\n').pop() ?? '');
check('an agent is told through orrery mcp how many of its answers came after a node did not answer, and that such a node is signed nothing', /\n\d+ of these answers came from the next node after another did not answer[^\n]*signed nothing\./.test(mcpStatus), mcpStatus.split('\n').find((l) => /did not answer/.test(l)) ?? 'status says nothing about them');
check('an agent reads its own last 24 hours of spend by model through orrery mcp', /last 24h by model:\n[\s\S]*answer/.test(mcpStatus), mcpStatus.split('\n').slice(-2).join(' · '));
// An agent sees which models :private can reach: the enclave count on each line, from the router's own verification.
const mcpPrivRows = mcpModels.split('\n');
const privRow = (id: string) => mcpPrivRows.find((l: string) => l.startsWith(`${id}  ·`)) ?? '';
check('an agent sees through orrery mcp which models :private can reach, on the line of each model a node serves from an enclave the router verified',
  ['llama-3.3-70b', 'qwen3-32b', 'gpt-oss-120b'].every((id) => privRow(id).includes('  ·  1 in an enclave this router verified: add :private to send only there'))
  && !privRow('deepseek-v3').includes('enclave') && !mcpModels.includes('\n:private: no node'),
  privRow('qwen3-32b').replace(/^.*context/, '… context').slice(0, 160) || 'no qwen3-32b line');
check('an agent sees on-chain prices, cached ones included, and caps what one ask may cost', /gpt-oss-120b .*cached in from \$0\.0094/.test(mcpModels) && mcpOut[5]?.result?.isError === true && mcpCapped.includes('price ceiling'), `${mcpModels.split('\n').find((l: string) => l.startsWith('gpt-oss-120b')) ?? ''} · capped ask: ${mcpCapped.slice(0, 90)}`);
mcp.kill();
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
const rr = await fetch(`${ROUTER}/v1/responses`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'llama-3.3-70b', instructions: 'Be brief.', input: 'Say hello.', max_output_tokens: 64 }) });
const rrj = (await rr.json()) as { object?: string; status?: string; output?: { content?: { text?: string }[] }[]; usage?: { output_tokens: number } };
check('/v1/responses answers as a response object', rr.status === 200 && rrj.object === 'response' && rrj.status === 'completed' && (rrj.output?.[0]?.content?.[0]?.text ?? '').length > 5, `${rrj.status} · ${rrj.usage?.output_tokens} output tokens`);
const rst = await fetch(`${ROUTER}/v1/responses`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'deepseek-v3', input: [{ role: 'user', content: [{ type: 'input_text', text: 'Say hello.' }] }], stream: true, max_output_tokens: 64 }) });
const rstRaw = await rst.text();
const rstEv = [...rstRaw.matchAll(/^event: (\S+)/gm)].map((m) => m[1]);
const rstText = rstRaw.split('\n').filter((l) => l.startsWith('data: ')).map((l) => JSON.parse(l.slice(6))).filter((d) => d.type === 'response.output_text.delta').map((d) => d.delta).join('');
check('/v1/responses streams response.created … response.completed', rst.status === 200 && rstEv[0] === 'response.created' && rstEv.at(-1) === 'response.completed' && rstText.length > 5, `${rstEv.length} events`);
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
const agentSystem = 'You are a careful coding agent working in this repository. '.repeat(64);
const cachedAsk = async () => {
  const res = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'gpt-oss-120b:cheap', messages: [{ role: 'system', content: agentSystem }, { role: 'user', content: 'Say hello.' }], max_tokens: 32 }) });
  const text = await res.text();
  return { cost: res.headers.get('x-orrery-cost') ?? '', trip: trips.at(-1)!, status: res.status, text };
};
const vaultAddr = nodes[2].pda.toBase58();
const vaultObs = router.stats.get(vaultAddr);
router.stats.all().set(vaultAddr, { ...vaultObs, cooldownUntil: Date.now() + 60_000 });
const turn1 = await cachedAsk();
router.stats.all().set(vaultAddr, { ...router.stats.get(vaultAddr), cooldownUntil: 0 });
const turn2 = await cachedAsk();
const cachedPrice = { input: 37_500, output: 140_000, cachedInput: 9_375 };
const cachedN = Math.floor(JSON.stringify({ role: 'system', content: agentSystem }).length / 4);
const full1 = costOf(cachedPrice, turn1.trip.inputTokens, turn1.trip.outputTokens);
const hit2 = costOf(cachedPrice, turn2.trip.inputTokens, turn2.trip.outputTokens, cachedN);
check('a repeated agent prompt stays with the provider holding its cache and is billed at its cached-input price', turn1.trip.providerName === 'Ironbridge Compute' && turn2.trip.providerName === 'Ironbridge Compute' && !turn1.trip.cacheKept && turn2.trip.cacheKept === true && turn1.cost === usd(full1) && turn2.cost === usd(hit2) && hit2 < full1, turn2.cost ? `$${turn1.cost} → $${turn2.cost} · ${cachedN} of ${turn2.trip.inputTokens} input tokens cached · price route, turn 2 went to ${turn2.trip.providerName} (Vault Nine lists less)` : `${turn1.status} ${turn1.text.slice(0, 200)}`);
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
const capped = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-max-price': '0.15/0.60' }, body: JSON.stringify({ model: 'gemma-3-27b', messages: [{ role: 'user', content: 'Say hello.' }], max_tokens: 32 }) });
await capped.text();
const overCap = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-max-price': '0.20/1.00' }, body: JSON.stringify({ model: 'deepseek-v3', messages: [{ role: 'user', content: 'Say hello.' }], max_tokens: 32 }) });
const overCapJ = (await overCap.json()) as { error?: { code?: string; message?: string } };
check('a price ceiling keeps the router under it, counting the holder discount, and says so when nothing fits', capped.status === 200 && nameOf(capped.headers.get('x-orrery-provider')) === 'Halo Compute' && overCap.status === 404 && overCapJ.error?.code === 'over_price_ceiling', `gemma under $0.15/$0.60 → ${nameOf(capped.headers.get('x-orrery-provider'))} (lists $0.20/$0.80, holder −35%) · deepseek under $0.20/$1.00 → ${overCap.status} ${overCapJ.error?.code}: ${overCapJ.error?.message}`);
const budgetAsk = (cost: string) => fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-max-cost': cost }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 64, messages: [{ role: 'user', content: 'Say hello.' }] }) });
const tight = await budgetAsk('0.000001');
const tightJ = (await tight.json()) as { error?: { code?: string; message?: string } };
const roomy = await budgetAsk('0.0005');
await roomy.json();
const roomyCost = Number(roomy.headers.get('x-orrery-cost'));
check('a dollar budget per request: only providers whose worst case fits are used, and a request that cannot fit is refused with the cheapest worst case', tight.status === 404 && tightJ.error?.code === 'over_budget' && /could cost up to \$0\.\d{6}/.test(tightJ.error?.message ?? '') && roomy.status === 200 && roomyCost > 0 && roomyCost <= 0.0005,
  `$0.000001 → ${tight.status} ${tightJ.error?.code} · $0.0005 → ${roomy.status}, paid $${roomy.headers.get('x-orrery-cost')} via ${nameOf(roomy.headers.get('x-orrery-provider'))}`);
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
const fb1 = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'no-such-model|llama-3.3-70b', messages: [{ role: 'user', content: 'Say hello.' }], max_tokens: 32 }) });
const fb1j = (await fb1.json()) as { model?: string };
const fb2 = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-max-price': '0.20/1.00' }, body: JSON.stringify({ models: ['deepseek-v3', 'qwen3-32b'], messages: [{ role: 'user', content: 'Say hello.' }], max_tokens: 32 }) });
const fb2j = (await fb2.json()) as { model?: string };
check('a request with fallbacks moves to the next model when the first cannot be served', fb1.status === 200 && fb1j.model === 'llama-3.3-70b' && fb2.status === 200 && fb2j.model === 'qwen3-32b', `no-such-model|llama-3.3-70b → ${fb1j.model} · [deepseek-v3, qwen3-32b] under $0.20/$1.00 → ${fb2j.model} via ${nameOf(fb2.headers.get('x-orrery-provider'))}`);
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
const { bench, renderBench } = await import('../src/bench.ts');
const benchFrom = trips.length;
const benchRows = await bench({ model: 'llama-3.3-70b', providers: registry.usable().filter((e) => e.manifest!.models.some((m) => m.id === 'llama-3.3-70b')), router: ROUTER, n: 3 });
writeFileSync(join(WORK, 'bench.txt'), renderBench('llama-3.3-70b', benchRows));
const benchSpent = benchRows.flatMap((r) => r.units).reduce((a, b) => a + b, 0n);
const benchTrips = trips.slice(benchFrom).reduce((a, t) => a + BigInt(Math.round(Number(t.cost) * 1e6)), 0n);
const byName = Object.fromEntries(benchRows.map((r) => [r.name, `${r.answered}/${r.asked}`]));
check('orrery bench asks each provider of a model through the router and adds up to what it paid', byName['Ironbridge Compute'] === '3/3' && byName['Vault Nine'] === '3/3' && byName['Kestrel GPU Co-op'] === '0/1' && benchSpent === benchTrips && benchSpent > 0n, `${Object.entries(byName).map(([k, v]) => `${k} ${v}`).join(', ')} · spent $${usd(benchSpent)}`);
const embFrom = trips.length;
const embRows = await bench({ model: 'bge-m3', providers: registry.usable().filter((e) => e.manifest!.models.some((m) => m.id === 'bge-m3')), router: ROUTER, n: 2 });
const embSpent = embRows.flatMap((r) => r.units).reduce((a, b) => a + b, 0n);
const embTrips = trips.slice(embFrom);
check('orrery bench asks an embedding model through /v1/embeddings', embRows.length === 1 && embRows[0].answered === 2 && embTrips.length === 2 && embTrips.every((t) => t.model === 'bge-m3' && t.outputTokens === 0) && embSpent === embTrips.reduce((a, t) => a + BigInt(Math.round(Number(t.cost) * 1e6)), 0n),
  `${embRows[0]?.name} ${embRows[0]?.answered}/${embRows[0]?.asked} · spent $${usd(embSpent)}`);
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
const embInput = ['Payment channels settle on Solana.', 'The router signs a running total.', 'A provider redeems whenever it likes.'];
const emb = await fetch(`${ROUTER}/v1/embeddings`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'bge-m3', input: embInput }) });
const embj = (await emb.json()) as { data?: { embedding: number[]; index: number }[]; usage?: { prompt_tokens: number }; model?: string };
const embCost = emb.headers.get('x-orrery-cost');
const embExpected = costOf({ input: 20_000, output: 0 }, embj.usage?.prompt_tokens ?? 0, 0);
check('embeddings are routed and paid like any answer, priced on input tokens', emb.status === 200 && embj.model === 'bge-m3' && embj.data?.length === 3 && embj.data.every((d) => d.embedding.length === 8) && embCost === usd(embExpected) && trips.at(-1)?.model === 'bge-m3', `${embj.data?.length} vectors · ${embj.usage?.prompt_tokens} input tokens · $${embCost} via ${nameOf(emb.headers.get('x-orrery-provider'))}`);
// Beyond chat: reranking. A query and the documents to order by it go to a node that lists a reranker, are paid on
// input tokens like embeddings, and come back ordered with a score each, the shape a RAG pipeline already reads.
{
  for (const o of router.stats.all().values()) o.cooldownUntil = 0;
  const docs = ['Bananas are rich in potassium.', 'The router signs a running total for each answer.', 'Payment channels settle on Solana, one answer at a time.', 'Owls hunt at night.'];
  const rr = await fetch(`${ROUTER}/v1/rerank`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'bge-reranker-v2-m3', query: 'how is each answer paid on solana', documents: docs, top_n: 2 }) });
  const rrj = (await rr.json()) as { results?: { index: number; relevance_score: number }[]; usage?: { total_tokens: number }; model?: string };
  const rrCost = rr.headers.get('x-orrery-cost');
  const rrExpected = costOf({ input: 20_000, output: 0 }, rrj.usage?.total_tokens ?? 0, 0);
  const rrTrip = trips.at(-1);
  writeFileSync(join(WORK, 'rerank.json'), JSON.stringify({ request: { model: 'bge-reranker-v2-m3', query: 'how is each answer paid on solana', documents: docs, top_n: 2 }, status: rr.status, headers: Object.fromEntries([...rr.headers].filter(([k]) => k.startsWith('x-orrery-'))), body: rrj }, null, 2));
  const noQuery = await fetch(`${ROUTER}/v1/rerank`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'bge-reranker-v2-m3', documents: docs }) }).then(async (r) => ({ status: r.status, code: ((await r.json()) as { error?: { code?: string } }).error?.code }));
  check('reranking is routed and paid like any answer, on input tokens: the documents come back ordered by the query, with a score each',
    rr.status === 200 && rrj.model === 'bge-reranker-v2-m3' && rrj.results?.length === 2 && rrj.results[0].index === 2 && rrj.results[1].index === 1 && rrj.results[0].relevance_score > rrj.results[1].relevance_score && (rrj.usage?.total_tokens ?? 0) > 0
    && rrCost === usd(rrExpected) && rrTrip?.model === 'bge-reranker-v2-m3' && rrTrip.outputTokens === 0 && noQuery.status === 400,
    `top ${rrj.results?.map((r) => `#${r.index} ${r.relevance_score}`).join(', ') ?? 'none'} · ${rrj.usage?.total_tokens} input tokens · $${rrCost} via ${nameOf(rr.headers.get('x-orrery-provider'))} · no query: ${noQuery.status}`);
  // And an agent can rerank through orrery mcp: the rerank tool, answered and paid the same way, under a task.
  for (const o of router.stats.all().values()) o.cooldownUntil = 0;
  const mcpR = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'mcp', '--router', ROUTER], { stdio: ['pipe', 'pipe', 'ignore'] });
  const outR: Record<number, { result?: { content?: { text?: string }[]; isError?: boolean; tools?: { name: string }[] } }> = {};
  let bufR = '';
  mcpR.stdout!.on('data', (c) => { bufR += c; let i; while ((i = bufR.indexOf('\n')) >= 0) { const line = bufR.slice(0, i); bufR = bufR.slice(i + 1); try { const m = JSON.parse(line) as { id?: number }; if (typeof m.id === 'number') outR[m.id] = m as never; } catch { /* not a message */ } } });
  for (const m of [{ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'rehearsal', version: '0' } } }, { jsonrpc: '2.0', method: 'notifications/initialized' }, { jsonrpc: '2.0', id: 2, method: 'tools/list' }, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'rerank', arguments: { model: 'bge-reranker-v2-m3', query: 'how is each answer paid on solana', documents: docs, top_n: 2, task: 'rehearsal-rerank', task_budget: 0.001 } } }, { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'models', arguments: {} } }]) mcpR.stdin!.write(`${JSON.stringify(m)}\n`);
  for (let i = 0; i < 75 && !(outR[2] && outR[3] && outR[4]); i++) await sleep(200);
  mcpR.kill();
  const mcpRank = outR[3]?.result?.content?.[0]?.text ?? '';
  const mcpTrip = trips.at(-1);
  check('an agent reranks through orrery mcp: the rerank tool lists the documents best first with their scores, says what it paid, and counts under its task',
    !!outR[2]?.result?.tools?.some((t) => t.name === 'rerank') && outR[3]?.result?.isError === undefined && mcpRank.startsWith(`1. [2] ${rrj.results?.[0]?.relevance_score.toFixed(4)}  ${docs[2]}\n2. [1] `)
    && mcpRank.includes(`— 2 of 4 documents ranked, ${rrj.usage?.total_tokens} input tokens, paid $${rrCost}, answered by Ironbridge Compute (`) && /\n— task rehearsal-rerank: \$0\.0000\d\d spent, \$0\.000\d\d\d left$/.test(mcpRank) && mcpTrip?.model === 'bge-reranker-v2-m3',
    mcpRank.split('\n').filter(Boolean).slice(0, 1).concat(mcpRank.split('\n').filter((l) => l.startsWith('—'))).join(' · ') || 'no answer');
  // The reranker's listing says what it is for ("kind": "rerank"): /v1/models shows it, and a chat or embeddings
  // request for it is refused by the router before any node is asked or paid. A listing that says nothing (bge-m3
  // here, as every listing before this) still takes what it took.
  const kindModels = (await (await fetch(`${ROUTER}/v1/models`)).json()) as { data: { id: string; kind?: string }[] };
  const tripsBeforeKind = trips.length;
  const kindReq = (path: string, body: Record<string, unknown>) => fetch(`${ROUTER}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, j: (await r.json()) as { error?: { code?: string; message?: string } } }));
  const chatToRanker = await kindReq('/v1/chat/completions', { model: 'bge-reranker-v2-m3', max_tokens: 8, messages: [{ role: 'user', content: 'hi' }] });
  const embToRanker = await kindReq('/v1/embeddings', { model: 'bge-reranker-v2-m3', input: 'hi' });
  for (const o of router.stats.all().values()) o.cooldownUntil = 0;
  const embStill = await kindReq('/v1/embeddings', { model: 'bge-m3', input: 'still answered' });
  check('a listing says what its model is for: /v1/models shows "kind", and the router refuses another kind of request for it before any node is asked',
    kindModels.data.find((m) => m.id === 'bge-reranker-v2-m3')?.kind === 'rerank' && kindModels.data.find((m) => m.id === 'llama-3.3-70b')?.kind === undefined
    && chatToRanker.status === 400 && chatToRanker.j.error?.code === 'wrong_kind' && chatToRanker.j.error.message === 'bge-reranker-v2-m3 is listed for rerank; send it to /v1/rerank'
    && embToRanker.status === 400 && embToRanker.j.error?.code === 'wrong_kind' && embStill.status === 200 && trips.length === tripsBeforeKind + 1,
    `models: bge-reranker-v2-m3 kind ${kindModels.data.find((m) => m.id === 'bge-reranker-v2-m3')?.kind ?? 'none'} · chat to it: ${chatToRanker.status} ${chatToRanker.j.error?.code ?? ''} · embeddings to it: ${embToRanker.status} · bge-m3 (no kind) embeddings: ${embStill.status}`);
  // And the tools go by it: orrery bench asks a reranker with /v1/rerank, and the MCP models tool says which tool to use.
  for (const o of router.stats.all().values()) o.cooldownUntil = 0;
  const benchBefore = trips.length;
  const rrBench = await bench({ model: 'bge-reranker-v2-m3', providers: registry.usable().filter((e) => e.manifest!.models.some((m) => m.id === 'bge-reranker-v2-m3')), router: ROUTER, n: 2 });
  const rrBenchTrips = trips.slice(benchBefore);
  const mcpModelLine = (outR[4]?.result?.content?.[0]?.text ?? '').split('\n').find((l) => l.startsWith('bge-reranker-v2-m3')) ?? '';
  const mcpVoiceLine = (outR[4]?.result?.content?.[0]?.text ?? '').split('\n').find((l) => l.startsWith('kokoro-82m')) ?? '';
  const mcpPainterLine = (outR[4]?.result?.content?.[0]?.text ?? '').split('\n').find((l) => l.startsWith('flux-schnell')) ?? '';
  check('the MCP models tool tells an agent what an image costs and to use the image tool for it',
    mcpPainterLine.endsWith('  ·  from $0.0030 an image  ·  image: use the image tool'), mcpPainterLine || 'no flux-schnell line');
  check('the MCP models tool tells an agent where a speech model is asked: at /v1/audio/speech on its router, not a tool',
    mcpVoiceLine.endsWith('  ·  speech: send it to /v1/audio/speech on your router; its answer is audio'), mcpVoiceLine || 'no kokoro-82m line');
  check('orrery bench asks a reranker the way it is listed, through /v1/rerank, and the MCP models tool tells an agent to use rerank for it',
    rrBench.length === 1 && rrBench[0].answered === 2 && !rrBench[0].error && rrBenchTrips.length === 2 && rrBenchTrips.every((t) => t.model === 'bge-reranker-v2-m3' && t.outputTokens === 0) && mcpModelLine.endsWith('  ·  rerank: use the rerank tool'),
    `bench ${rrBench[0] ? `${rrBench[0].answered}/${rrBench[0].asked} answered${rrBench[0].error ? ` (${rrBench[0].error})` : ''}` : 'no row'} · mcp: ${mcpModelLine || 'no line'}`);
  // And the router's own books by kind: what it spent on reranking and on embeddings, apart from chat. Counted here
  // from the log by model name (the reranker and the embedding model this rehearsal lists), so the kind each answer
  // was logged under is checked against what was actually asked.
  const logged = trips;
  const sumOf = (pick: (t: { model: string }) => boolean) => { const ts = logged.filter(pick); return { answers: ts.length, usd: usd(ts.reduce((a, t) => a + BigInt(Math.round(Number(t.cost) * 1e6)), 0n)) }; };
  const wantRr = sumOf((t) => t.model === 'bge-reranker-v2-m3'), wantEmb = sumOf((t) => t.model === 'bge-m3');
  const byKind = (await (await fetch(`${ROUTER}/orrery/spend?since=7d&by=kind`)).json()) as { by?: string; rows?: { key: string; answers: number; usd: string }[] };
  const kRow = (k: string) => byKind.rows?.find((r) => r.key === k);
  const kindCli = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'spend', '--by', 'kind', '--since', '7d'], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  check('orrery spend --by kind gives the router’s books by the kind of work: reranking and embeddings apart from chat',
    byKind.by === 'kind' && wantRr.answers >= 4 && kRow('rerank')?.answers === wantRr.answers && kRow('rerank')?.usd === wantRr.usd && kRow('embeddings')?.answers === wantEmb.answers && kRow('embeddings')?.usd === wantEmb.usd && !!kRow('chat')
    && kindCli.split('\n').some((l) => l.startsWith('rerank ') && l.replace(/\s+/g, ' ').includes(`${wantRr.answers} answers`)),
    (byKind.rows ?? []).map((r) => `${r.key} ${r.answers} $${r.usd}`).join(' · ') || 'no rows');
  // The router's console says the last 24 hours by kind under its table by model: its own script, run against this
  // router's /orrery/spend, must write what that endpoint says.
  {
    const { runInNewContext } = await import('node:vm');
    const page = await (await fetch(`${ROUTER}/`)).text();
    const at = page.indexOf("try{const sk=await (await fetch('/orrery/spend?since=24h&by=kind'))");
    const snippet = at < 0 ? '' : page.slice(at, page.indexOf('}catch(e){}', at) + '}catch(e){}'.length);
    const el = { textContent: '', hidden: true };
    if (snippet) await runInNewContext(`(async () => { ${snippet} })()`, { fetch: (p: string) => fetch(`${ROUTER}${p}`), document: { getElementById: () => el }, Number });
    const day = (await (await fetch(`${ROUTER}/orrery/spend?since=24h&by=kind`)).json()) as { rows: { key: string; answers: number; usd: string }[] };
    check('the router’s console says what each kind of work cost in the last 24 hours, from its own log',
      !el.hidden && el.textContent === `By kind of work: ${day.rows.map((k) => `${k.key} ${k.answers.toLocaleString('en-US')} answer${k.answers === 1 ? '' : 's'}, $${k.usd}`).join(' · ')}.` && day.rows.some((k) => k.key === 'rerank'),
      el.textContent || 'no by-kind line drawn');
  }
}
// Beyond text: speech. A node that lists a text-to-speech model ("kind": "speech") sells audio next to chat, on the same
// channel: the router hands back the audio its model server made, billed on the text, one input token per 4 characters.
{
  for (const o of router.stats.all().values()) o.cooldownUntil = 0;
  const say = 'Every answer is paid on Solana, one voucher at a time.';
  const spReq = { model: 'kokoro-82m', input: say, voice: 'af_heart', response_format: 'wav' };
  const sp = await fetch(`${ROUTER}/v1/audio/speech`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(spReq) });
  const audio = Buffer.from(await sp.arrayBuffer());
  const spTrip = trips.at(-1);
  const spTokens = Math.ceil(say.length / 4);
  const spExpected = costOf({ input: 1_000_000, output: 0 }, spTokens, 0);
  const wavOk = audio.length > 44 && audio.subarray(0, 4).toString() === 'RIFF' && audio.subarray(8, 12).toString() === 'WAVE' && audio.readUInt32LE(40) === audio.length - 44;
  const seconds = wavOk ? (audio.length - 44) / audio.readUInt32LE(28) : 0;
  writeFileSync(join(WORK, 'speech.wav'), audio);
  writeFileSync(join(WORK, 'speech.json'), JSON.stringify({ request: spReq, status: sp.status, contentType: sp.headers.get('content-type'), bytes: audio.length, seconds, headers: Object.fromEntries([...sp.headers].filter(([k]) => k.startsWith('x-orrery-'))) }, null, 2));
  const noInput = await fetch(`${ROUTER}/v1/audio/speech`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'kokoro-82m' }) }).then(async (r) => ({ status: r.status, code: ((await r.json()) as { error?: { code?: string } }).error?.code }));
  check('text to speech is routed and paid like any answer: the router hands back the audio the node’s model server made, billed on its text',
    sp.status === 200 && sp.headers.get('content-type') === 'audio/wav' && wavOk && seconds > 0 && sp.headers.get('x-orrery-cost') === usd(spExpected) && sp.headers.get('x-orrery-input-tokens') === String(spTokens)
    && spTrip?.model === 'kokoro-82m' && spTrip.kind === 'speech' && spTrip.inputTokens === spTokens && spTrip.outputTokens === 0 && nameOf(sp.headers.get('x-orrery-provider')) === 'Ironbridge Compute' && noInput.status === 400 && noInput.code === 'bad_request',
    `${audio.length.toLocaleString('en-US')} bytes of ${sp.headers.get('content-type')} (${seconds.toFixed(2)} s) · ${spTrip?.inputTokens} input tokens for ${say.length} characters · $${sp.headers.get('x-orrery-cost')} via ${nameOf(sp.headers.get('x-orrery-provider'))} · no input: ${noInput.status}`);
  for (const o of router.stats.all().values()) o.cooldownUntil = 0;
  const chatToVoice = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'kokoro-82m', max_tokens: 8, messages: [{ role: 'user', content: 'hi' }] }) }).then(async (r) => ({ status: r.status, j: (await r.json()) as { error?: { code?: string; message?: string } } }));
  const voiceListing = ((await (await fetch(`${ROUTER}/v1/models`)).json()) as { data: { id: string; kind?: string }[] }).data.find((m) => m.id === 'kokoro-82m');
  const voiceBench = await bench({ model: 'kokoro-82m', providers: registry.usable().filter((e) => e.manifest!.models.some((m) => m.id === 'kokoro-82m')), router: ROUTER, n: 2 });
  check('a speech model takes only speech: /v1/models says so, a chat request for it is refused before any node is asked, and orrery bench asks it through /v1/audio/speech',
    voiceListing?.kind === 'speech' && chatToVoice.status === 400 && chatToVoice.j.error?.code === 'wrong_kind' && chatToVoice.j.error.message === 'kokoro-82m is listed for speech; send it to /v1/audio/speech'
    && voiceBench.length === 1 && voiceBench[0].answered === 2 && !voiceBench[0].error,
    `models: kokoro-82m kind ${voiceListing?.kind ?? 'none'} · chat to it: ${chatToVoice.status} ${chatToVoice.j.error?.message ?? ''} · bench: ${voiceBench[0]?.answered ?? 0}/2 ${voiceBench[0]?.error ?? ''}`);
}
// A screenshot in a prompt is counted as at most 8,192 tokens, not as the length of its base64: an agent with a small
// budget for one request still gets its answer, and pays no more than that budget.
{
  for (const o of router.stats.all().values()) o.cooldownUntil = 0;
  const pic = `data:image/png;base64,${'A'.repeat(400_000)}`;
  const seen = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-max-cost': '0.002' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: [{ type: 'text', text: 'What is in this picture?' }, { type: 'image_url', image_url: { url: pic } }] }] }) });
  const seenJ = (await seen.json()) as { choices?: { message?: { content?: string } }[]; error?: { code?: string; message?: string } };
  const seenCost = Number(seen.headers.get('x-orrery-cost') ?? 'NaN');
  check('a prompt with a screenshot is counted as at most 8,192 tokens for the image, so a $0.002 budget still gets an answer and pays no more than that',
    seen.status === 200 && !!seenJ.choices?.[0]?.message?.content && seenCost > 0 && seenCost <= 0.002,
    seen.status === 200 ? `answered by ${nameOf(seen.headers.get('x-orrery-provider'))} · paid $${seen.headers.get('x-orrery-cost')} of a $0.002 budget, with a 400,000-character image in the prompt` : `${seen.status} ${seenJ.error?.code ?? ''}: ${(seenJ.error?.message ?? '').slice(0, 140)}`);
}
// And images: a node that lists an image model ("kind": "image") sells pictures on the same channel. Each image is billed
// as 1,000 output tokens and its prompt like speech, one input token per 4 characters; the images come back base64.
{
  for (const o of router.stats.all().values()) o.cooldownUntil = 0;
  const draw = 'a lighthouse made of glass on a night sea';
  const imgReq = { model: 'flux-schnell', prompt: draw, n: 2, size: '256x256' };
  const im = await fetch(`${ROUTER}/v1/images/generations`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(imgReq) });
  const imj = (await im.json()) as { data?: { b64_json?: string }[]; model?: string; usage?: { input_tokens: number; output_tokens: number; images: number; cost: number } };
  const imTrip = trips.at(-1);
  const pngs = (imj.data ?? []).map((d) => Buffer.from(d.b64_json ?? '', 'base64'));
  const pngOk = pngs.length === 2 && pngs.every((b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && b.readUInt32BE(16) === 256);
  const imTokens = Math.ceil(draw.length / 4);
  const imExpected = costOf({ input: 100_000, output: 3_000_000 }, imTokens, 2_000);
  if (pngs[0]) writeFileSync(join(WORK, 'image-1.png'), pngs[0]);
  writeFileSync(join(WORK, 'image.json'), JSON.stringify({ request: imgReq, status: im.status, images: pngs.length, bytes: pngs.map((b) => b.length), usage: imj.usage, headers: Object.fromEntries([...im.headers].filter(([k]) => k.startsWith('x-orrery-'))) }, null, 2));
  const badN = await fetch(`${ROUTER}/v1/images/generations`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...imgReq, n: 40 }) }).then(async (r) => ({ status: r.status, code: ((await r.json()) as { error?: { code?: string } }).error?.code }));
  check('image generation is routed and paid like any answer: the images come back as PNGs, each billed as 1,000 output tokens and the prompt on input',
    im.status === 200 && imj.model === 'flux-schnell' && pngOk && imj.usage?.images === 2 && imj.usage.output_tokens === 2_000 && imj.usage.input_tokens === imTokens && im.headers.get('x-orrery-cost') === usd(imExpected)
    && imTrip?.model === 'flux-schnell' && imTrip.kind === 'image' && imTrip.outputTokens === 2_000 && nameOf(im.headers.get('x-orrery-provider')) === 'Ironbridge Compute' && badN.status === 400,
    `${pngs.length} PNGs of ${pngs.map((b) => b.length.toLocaleString('en-US')).join(' and ')} bytes · ${imj.usage?.input_tokens} prompt tokens + ${imj.usage?.output_tokens} output tokens · $${im.headers.get('x-orrery-cost')} via ${nameOf(im.headers.get('x-orrery-provider'))} · n=40: ${badN.status}`);
  for (const o of router.stats.all().values()) o.cooldownUntil = 0;
  const chatToPainter = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'flux-schnell', max_tokens: 8, messages: [{ role: 'user', content: 'hi' }] }) }).then(async (r) => ({ status: r.status, j: (await r.json()) as { error?: { code?: string; message?: string } } }));
  const painterBench = await bench({ model: 'flux-schnell', providers: registry.usable().filter((e) => e.manifest!.models.some((m) => m.id === 'flux-schnell')), router: ROUTER, n: 2 });
  const imgQuote = (await (await fetch(`${ROUTER}/orrery/quote?model=flux-schnell&prompt=${encodeURIComponent(draw)}&images=2`)).json()) as { kind?: string; images?: number; inTokens?: number; outTokens?: number; text?: string };
  check('an image model takes only images: a chat request for it is refused before any node is asked, orrery bench asks it for an image, and a quote prices it per image',
    chatToPainter.status === 400 && chatToPainter.j.error?.code === 'wrong_kind' && chatToPainter.j.error.message === 'flux-schnell is listed for image; send it to /v1/images/generations'
    && painterBench.length === 1 && painterBench[0].answered === 2 && !painterBench[0].error
    && imgQuote.kind === 'image' && imgQuote.images === 2 && imgQuote.outTokens === 2_000 && imgQuote.inTokens === imTokens && (imgQuote.text ?? '').includes(`cheapest: Ironbridge Compute, $${usd(imExpected)} a request`)
    && (imgQuote.text ?? '').split('\n')[0] === `flux-schnell · image · 2 images (1,000 output tokens each), ${imTokens} tokens of prompt · listed prices on Solana, before any holder discount`,
    `chat to it: ${chatToPainter.status} ${chatToPainter.j.error?.message ?? ''} · bench ${painterBench[0]?.answered ?? 0}/2 ${painterBench[0]?.error ?? ''} · quote: ${(imgQuote.text ?? '').split('\n')[0]}`);
  // An agent prices pictures before it draws them: the quote tool of orrery mcp takes how many, and says what the router says.
  // The prices and the bill are compared line for line; what the router saw of each node (its health checks) is left
  // out, since a check can land between the two quotes.
  const withoutSaw = (t: string) => { const out: string[] = []; let skip = false; for (const l of t.split('\n')) { if (l === 'what your router saw of them:') { skip = true; continue; } if (skip && l.startsWith('  ')) continue; skip = false; out.push(l); } return out.join('\n'); };
  const { handle: quoteMcpHandle } = await import('../src/mcp.ts');
  const mcpImgQuote = await (quoteMcpHandle as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[]; isError?: boolean } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'quote', arguments: { model: 'flux-schnell', prompt: draw, images: 2 } } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch((e) => String(e));
  check('an agent asks orrery mcp what two images would cost before it draws them, and gets the router\'s own quote for two',
    !!imgQuote.text && withoutSaw(mcpImgQuote) === withoutSaw(imgQuote.text) && mcpImgQuote.split('\n')[0].includes('· 2 images (1,000 output tokens each)'),
    mcpImgQuote.split('\n')[0].slice(0, 160) || 'no quote');
  // The catalog says what a picture and a page of speech cost, worked out from the listing the way a node bills them.
  const priced = ((await (await fetch(`${ROUTER}/v1/models`)).json()) as { data: { id: string; pricing: { per_image?: number; per_million_characters?: number; completion_per_million: number } }[] }).data;
  const fluxP = priced.find((m) => m.id === 'flux-schnell')?.pricing, kokoroP = priced.find((m) => m.id === 'kokoro-82m')?.pricing, llamaP = priced.find((m) => m.id === 'llama-3.3-70b')?.pricing;
  check('/v1/models gives an image model its price per image and a speech model its price per million characters',
    fluxP?.per_image === 0.003 && kokoroP?.per_million_characters === 0.25 && llamaP !== undefined && llamaP.per_image === undefined && llamaP.per_million_characters === undefined,
    `flux-schnell per_image ${fluxP?.per_image} · kokoro-82m per_million_characters ${kokoroP?.per_million_characters} · llama-3.3-70b neither: ${llamaP?.per_image === undefined && llamaP?.per_million_characters === undefined}`);
  // And an agent gets images through orrery mcp: the image tool hands back the pictures themselves, with what they cost
  // and what its task has left.
  for (const o of router.stats.all().values()) o.cooldownUntil = 0;
  const mcpI = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'mcp', '--router', ROUTER], { stdio: ['pipe', 'pipe', 'ignore'] });
  const outI: Record<number, { result?: { content?: { type: string; text?: string; data?: string; mimeType?: string }[]; isError?: boolean; tools?: { name: string }[] } }> = {};
  let bufI = '';
  mcpI.stdout!.on('data', (c) => { bufI += c; let i; while ((i = bufI.indexOf('\n')) >= 0) { const line = bufI.slice(0, i); bufI = bufI.slice(i + 1); try { const m = JSON.parse(line) as { id?: number }; if (typeof m.id === 'number') outI[m.id] = m as never; } catch { /* not a message */ } } });
  for (const m of [{ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'rehearsal', version: '0' } } }, { jsonrpc: '2.0', method: 'notifications/initialized' }, { jsonrpc: '2.0', id: 2, method: 'tools/list' }, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'image', arguments: { model: 'flux-schnell', prompt: draw, n: 2, size: '256x256', task: 'rehearsal-image', task_budget: 0.05 } } }]) mcpI.stdin!.write(`${JSON.stringify(m)}\n`);
  for (let i = 0; i < 75 && !(outI[2] && outI[3]); i++) await sleep(200);
  mcpI.kill();
  const got = outI[3]?.result?.content ?? [];
  const pics = got.filter((c) => c.type === 'image');
  const picsOk = pics.length === 2 && pics.every((c) => c.mimeType === 'image/png' && Buffer.from(c.data ?? '', 'base64').subarray(1, 4).toString() === 'PNG');
  const imgSaid = got.find((c) => c.type === 'text')?.text ?? '';
  writeFileSync(join(WORK, 'mcp-image.json'), JSON.stringify({ tools: (outI[2]?.result?.tools ?? []).map((t) => t.name), call: { name: 'image', arguments: { model: 'flux-schnell', prompt: draw, n: 2, size: '256x256', task: 'rehearsal-image', task_budget: 0.05 } }, content: got.map((c) => (c.type === 'image' ? { type: 'image', mimeType: c.mimeType, bytes: Buffer.from(c.data ?? '', 'base64').length, data: c.data } : c)) }, null, 2));
  check('an agent makes images through orrery mcp: the image tool hands back the pictures themselves, says what they cost, and counts under its task',
    !!outI[2]?.result?.tools?.some((t) => t.name === 'image') && outI[3]?.result?.isError === undefined && picsOk && trips.at(-1)?.model === 'flux-schnell'
    && new RegExp(`^— 2 images, ${imTokens} prompt tokens \\+ 2,000 output tokens, paid \\$${usd(imExpected).replace('.', '\\.')}, answered by Ironbridge Compute \\(`).test(imgSaid) && /\n— task rehearsal-image: \$0\.00\d{4} spent, \$0\.0\d{5} left$/.test(imgSaid),
    `${pics.length} image contents (${pics.map((c) => c.mimeType).join(', ')}) · ${imgSaid.replace(/\n/g, ' ').slice(0, 170) || 'no text'}`);
}
const rawGet = (port: number, path: string, headers: Record<string, string>) => new Promise<number>((done) => {
  const r = httpRequest({ host: '127.0.0.1', port, path, method: 'GET', headers }, (res) => { res.resume(); done(res.statusCode ?? 0); });
  r.on('error', () => done(0));
  r.end();
});
const rebindRouter = await rawGet(17171, '/orrery/status', { host: 'attacker.example:17171' });
const rebindProvider = await rawGet(providerSpecs[1].port, '/orrery/status', { host: 'attacker.example:' + providerSpecs[1].port });
const crossSite = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'text/plain', origin: 'https://attacker.example' }, body: JSON.stringify({ model: 'llama-3.3-70b', messages: [{ role: 'user', content: 'Say hello.' }] }) });
const localOk = await rawGet(17171, '/orrery/status', { host: 'localhost:17171' });
check('a web page cannot spend through the router or read it by pointing a domain here', rebindRouter === 403 && rebindProvider === 404 && crossSite.status === 403 && localOk === 200, `rebinding: router ${rebindRouter}, provider console ${rebindProvider} · cross-site POST ${crossSite.status} · localhost ${localOk}`);
let codexTrips = 0;
if (process.env.E2E_CODEX) {
  const codexHome = join(WORK, 'codex-home');
  mkdirSync(codexHome, { recursive: true });
  writeFileSync(join(codexHome, 'config.toml'), 'approval_policy = "never"\n');
  await new Promise<void>((done) => { const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'connect', 'codex', '--write', '--model', 'llama-3.3-70b', '--router', ROUTER], { stdio: 'ignore', env: { ...process.env, CODEX_HOME: codexHome } }); pc.on('exit', () => done()); });
  for (const o of router.stats.all().values()) o.cooldownUntil = 0;
  const before = trips.length;
  const version = process.env.E2E_CODEX === '1' ? '0.167.0' : process.env.E2E_CODEX;
  const cx = await new Promise<{ code: number | null; out: string }>((done) => {
    let out = '';
    const p = spawn('npx', ['-y', `@openai/codex@${version}`, 'exec', '--profile', 'orrery', '--skip-git-repo-check', '--sandbox', 'read-only', 'Say hello in one short sentence.'], { cwd: WORK, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, CODEX_HOME: codexHome } });
    p.stdout!.on('data', (d) => (out += d));
    p.stderr!.on('data', (d) => (out += d));
    const timer = setTimeout(() => p.kill('SIGTERM'), 180_000);
    p.on('exit', (code) => { clearTimeout(timer); done({ code, out }); });
  });
  writeFileSync(join(WORK, 'codex.log'), cx.out);
  codexTrips = trips.length - before;
  const profile = readFileSync(join(codexHome, 'orrery.config.toml'), 'utf8');
  const ctxLine = profile.match(/^model_context_window = (\d+)$/m)?.[1];
  check(`orrery connect codex writes a profile and Codex CLI ${version} runs through the router`, cx.code === 0 && cx.out.includes('Requests travel') && codexTrips >= 1 && Number(ctxLine) > 0, `exit ${cx.code} · ${codexTrips} paid request(s) · context window ${ctxLine ?? 'missing'}${cx.out.includes('metadata') ? ' · codex warns: no built-in metadata' : ''}`);
}
let claudeTrips = 0;
if (process.env.E2E_CLAUDE) {
  const cfgDir = join(WORK, 'claude-home');
  mkdirSync(cfgDir, { recursive: true });
  for (const o of router.stats.all().values()) o.cooldownUntil = 0;
  const before = trips.length;
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('CLAUDE') && !k.startsWith('ANTHROPIC')));
  const cc = await new Promise<{ code: number | null; out: string }>((done) => {
    let out = '';
    const p = spawn(process.env.E2E_CLAUDE === '1' ? 'claude' : process.env.E2E_CLAUDE!, ['-p', 'Say hello in one short sentence.', '--model', 'claude-sonnet-4-5'], { cwd: WORK, stdio: ['ignore', 'pipe', 'pipe'], env: { ...env, CLAUDE_CONFIG_DIR: cfgDir, ANTHROPIC_BASE_URL: ROUTER, ANTHROPIC_API_KEY: 'orrery', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' } });
    p.stdout!.on('data', (d) => (out += d));
    p.stderr!.on('data', (d) => (out += d));
    const timer = setTimeout(() => p.kill('SIGTERM'), 180_000);
    p.on('exit', (code) => { clearTimeout(timer); done({ code, out }); });
  });
  writeFileSync(join(WORK, 'claude.log'), cc.out);
  claudeTrips = trips.length - before;
  check('Claude Code runs through the router on the Anthropic API, claude-* answered by a network model', cc.code === 0 && cc.out.includes('Requests travel') && claudeTrips >= 1, `exit ${cc.code} · ${claudeTrips} paid request(s)`);
}
const initOut = join(WORK, 'init-provider.json');
await new Promise<void>((done) => { const pi = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'init', '--offline', '--upstream', 'http://127.0.0.1:19102/v1', '--name', 'Rehearsal Rig', '--out', initOut], { stdio: 'ignore' }); pi.on('exit', () => done()); });
const initCfg = existsSync(initOut) ? JSON.parse(readFileSync(initOut, 'utf8')) as { name: string; upstream: { baseUrl: string }; models: { id: string; upstreamModel: string }[] } : null;
check('orrery provider init finds a model server and writes provider.json', initCfg?.name === 'Rehearsal Rig' && initCfg.upstream.baseUrl === 'http://127.0.0.1:19102/v1' && initCfg.models.map((m) => m.id).join(',') === 'llama3.1-8b,qwen2.5-7b', initCfg ? initCfg.models.map((m) => `${m.upstreamModel} → ${m.id}`).join(', ') : 'no file');
// provider init --slots --holder-slots writes slots kept for $OREY holders and says what they do; a holder count that
// leaves everyone else no slot is refused before anything is written.
{
  const slotsInitOut = join(WORK, 'init-slots.json');
  const badInitOut = join(WORK, 'init-slots-bad.json');
  const initRun = (args: string[]) => new Promise<{ code: number | null; out: string }>((done) => { let out = ''; const pi = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'init', '--offline', '--upstream', 'http://127.0.0.1:19102/v1', '--name', 'Rehearsal Rig', ...args], { stdio: ['ignore', 'pipe', 'pipe'] }); pi.stdout!.on('data', (c) => (out += c)); pi.stderr!.on('data', (c) => (out += c)); pi.on('exit', (code) => done({ code, out })); });
  const good = await initRun(['--slots', '4', '--holder-slots', '1', '--out', slotsInitOut]);
  const bad = await initRun(['--slots', '2', '--holder-slots', '2', '--out', badInitOut]);
  const slotsCfg = existsSync(slotsInitOut) ? JSON.parse(readFileSync(slotsInitOut, 'utf8')) as { slots?: number; holderSlots?: number } : null;
  check('orrery provider init --slots --holder-slots writes slots kept for $OREY holders and says so; a count that leaves no slot for everyone else is refused and nothing is written',
    slotsCfg?.slots === 4 && slotsCfg.holderSlots === 1 && good.out.includes('slots: 4 answers at once, 1 of them kept for $OREY holders, who take it when the rest are busy')
    && bad.code !== 0 && !existsSync(badInitOut) && bad.out.includes('"holderSlots" must be a whole number from 1 to 1'),
    `wrote ${slotsCfg ? `slots ${slotsCfg.slots}, holderSlots ${slotsCfg.holderSlots}` : 'nothing'} · bad: exit ${bad.code}, ${existsSync(badInitOut) ? 'file written' : 'no file'}, ${bad.out.split('\n').find((l) => l.includes('holderSlots'))?.slice(0, 90) ?? 'no reason'}`);
}
// orrery provider init --holders-first and --keep-place write a node that opens to $OREY holders first and keeps a holder's
// place between steps, and say both; --keep-place with no slots to keep is refused before anything is written.
{
  const { utcMinute } = await import('../src/manifest.ts');
  const firstInitOut = join(WORK, 'init-first.json');
  const firstBadOut = join(WORK, 'init-first-bad.json');
  const initRun = (args: string[]) => new Promise<{ code: number | null; out: string }>((done) => { let out = ''; const pi = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'init', '--offline', '--upstream', 'http://127.0.0.1:19102/v1', '--name', 'Rehearsal Rig', ...args], { stdio: ['ignore', 'pipe', 'pipe'] }); pi.stdout!.on('data', (c) => (out += c)); pi.stderr!.on('data', (c) => (out += c)); pi.on('exit', (code) => done({ code, out })); });
  const before = Date.now();
  const good = await initRun(['--slots', '4', '--holder-slots', '1', '--keep-place', '10', '--holders-first', '24', '--out', firstInitOut]);
  const bad = await initRun(['--keep-place', '10', '--out', firstBadOut]);
  const firstCfg = existsSync(firstInitOut) ? JSON.parse(readFileSync(firstInitOut, 'utf8')) as { holdersFirstUntil?: string; keepPlaceSecs?: number } : null;
  const untilMs = firstCfg?.holdersFirstUntil ? Date.parse(firstCfg.holdersFirstUntil) : Number.NaN;
  const dayAhead = untilMs >= before + 24 * 3_600_000 && untilMs <= Date.now() + 24 * 3_600_000 + 60_000;
  const firstLine = good.out.split('\n').find((l) => l.startsWith('holders first:')) ?? '';
  writeFileSync(join(WORK, 'init-first.json'), JSON.stringify({ at: new Date().toISOString(), out: good.out.replaceAll(firstInitOut, 'provider.json'), cfg: firstCfg, bad: { code: bad.code, out: bad.out } }, null, 2));
  const keepLine = good.out.split('\n').find((l) => l.startsWith('keep your place:')) ?? '';
  check('orrery provider init --holders-first --keep-place writes a node that opens to $OREY holders first for a day and keeps a holder\'s place between steps, and says both; --keep-place with no slots to keep is refused and nothing is written',
    dayAhead && firstCfg?.keepPlaceSecs === 10 && firstLine === `holders first: until ${utcMinute(firstCfg!.holdersFirstUntil!)} (24 hours from now) every model answers only wallets that get your $OREY holder price, then every wallet; register before then, or move "holdersFirstUntil" in ${firstInitOut}`
    && keepLine === 'keep your place: a $OREY holder whose request says more steps follow keeps its slot for 10 s after each answer, so the next step goes straight back in'
    && bad.code !== 0 && !existsSync(firstBadOut) && bad.out.includes('"keepPlaceSecs" keeps a holder\'s slot between the steps of a long job: set "slots" and "holder" tiers too'),
    `wrote ${firstCfg ? `holdersFirstUntil ${firstCfg.holdersFirstUntil ?? 'none'}, keepPlaceSecs ${firstCfg.keepPlaceSecs ?? 'none'}` : 'nothing'} · ${firstLine.replace(firstInitOut, 'init-first.json').slice(0, 120) || 'no holders-first line'} · ${keepLine.slice(0, 60) || 'no keep-place line'} · bad: exit ${bad.code}, ${existsSync(firstBadOut) ? 'file written' : 'no file'}`);
}
// orrery provider init --holders-only keeps the model it names for $OREY holders, named the way the model server names it,
// and says so; a model the server does not serve is refused before anything is written.
{
  const onlyOut = join(WORK, 'init-holders-only.json');
  const onlyBadOut = join(WORK, 'init-holders-only-bad.json');
  const initRun = (args: string[]) => new Promise<{ code: number | null; out: string }>((done) => { let out = ''; const pi = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'init', '--offline', '--upstream', 'http://127.0.0.1:19102/v1', '--name', 'Rehearsal Rig', ...args], { stdio: ['ignore', 'pipe', 'pipe'] }); pi.stdout!.on('data', (c) => (out += c)); pi.stderr!.on('data', (c) => (out += c)); pi.on('exit', (code) => done({ code, out })); });
  const good = await initRun(['--holders-only', 'qwen2.5:7b', '--out', onlyOut]);
  const bad = await initRun(['--holders-only', 'gemma-3-27b', '--out', onlyBadOut]);
  const onlyCfg = existsSync(onlyOut) ? JSON.parse(readFileSync(onlyOut, 'utf8')) as { models: { id: string; holdersOnly?: boolean }[]; holder?: { tiers: unknown[] } } : null;
  const onlyLine = good.out.split('\n').find((l) => l.startsWith('holders only:')) ?? '';
  const kept = onlyCfg?.models.filter((m) => m.holdersOnly === true).map((m) => m.id) ?? [];
  check('orrery provider init --holders-only keeps the model it names for $OREY holders and says so; a model the server does not serve is refused and nothing is written',
    kept.join(',') === 'qwen2.5-7b' && onlyCfg?.models.length === 2 && !!onlyCfg.holder?.tiers.length
      && onlyLine === `holders only: qwen2.5-7b answers only wallets that get your $OREY holder price; anyone else is told so before anything is owed (drop "holdersOnly" from it in ${onlyOut} to open it to every wallet)`
      && bad.code !== 0 && !existsSync(onlyBadOut) && bad.out.includes('--holders-only: gemma-3-27b is not a model'),
    `kept for holders: ${kept.join(', ') || 'none'} of ${onlyCfg?.models.length ?? 0} · ${onlyLine.replace(onlyOut, 'provider.json').slice(0, 120) || 'no holders-only line'} · bad: exit ${bad.code}, ${existsSync(onlyBadOut) ? 'file written' : 'no file'}, ${bad.out.split('\n').find((l) => l.includes('--holders-only'))?.slice(0, 110) ?? 'no reason'}`);
}
const { doctor } = await import('../src/doctor.ts');
const doc = await doctor({ rpc: RPC, mint: usdc, wallet: user.publicKey, router: ROUTER, deposit: USD });
const docBad = doc.filter((l) => l.ok === false).map((l) => l.what.trim());
// orrery doctor names the release the running router runs, from the router itself, and says when it is older than the
// one installed where doctor runs (a stand-in router that says it is 0.1.0, beside the real one).
{
  const pkgVersion = (JSON.parse(readFileSync(join(ROOT, 'node/package.json'), 'utf8')) as { version: string }).version;
  const routerDoc = doc.find((l) => l.what === 'router')?.detail ?? '';
  const oldRouter = createHttpServer((req, res) => (req.url === '/orrery/status' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ version: '0.1.0', route: 'auto', channels: [] })) : res.writeHead(404).end())).listen(0, '127.0.0.1');
  await new Promise((r) => oldRouter.once('listening', r));
  const oldDoc = await doctor({ rpc: RPC, mint: usdc, router: `http://127.0.0.1:${(oldRouter.address() as { port: number }).port}`, deposit: USD });
  oldRouter.close();
  const oldRelease = oldDoc.find((l) => l.what.trim() === 'release')?.detail ?? '';
  check('orrery doctor names the release the running router runs, and says when it is older than the one installed here',
    routerDoc.includes(`, orrery-node ${pkgVersion}, route `) && !doc.some((l) => l.what.trim() === 'release') && oldRelease === `0.1.0 is running; ${pkgVersion} is installed here: stop the router and start it again to run ${pkgVersion}`,
    `${routerDoc.replace(/http:\/\/127\.0\.0\.1:\d+/, 'http://127.0.0.1:<port>')} · a 0.1.0 router: ${oldRelease || 'no release line'}`);
}
// orrery doctor says where the router's wallet stands on holder prices, the same line as its console.
{
  const holderDoc = doc.find((l) => l.what.trim() === 'holder price');
  check('orrery doctor says where the router’s wallet stands on holder prices, as the router’s console does',
    !!holderDoc && holderDoc.detail === `You hold ${standing ? sharePct(standing) : '?'} of $OREY's supply: 35% off at Halo Compute. That is the top holder price at every node that lists one.`,
    holderDoc?.detail ?? 'no holder price line in orrery doctor');
}
const docPaid = doc.find((l) => l.what.trim() === 'paid')?.detail ?? '';
check('orrery doctor says what the running router paid in the last 24 hours, and what it did not pay for', /^\$0\.\d{6} for \d+ answers in the last 24 h · \d+ of these answers came from the next node after another did not answer/.test(docPaid) && /signed nothing\.( · \d+ requests? got no answer from [^;]+; nothing was signed or paid for (it|them)\.)?$/.test(docPaid), docPaid.slice(0, 170) || 'doctor says nothing about it');
check('orrery doctor reads the chain, every listing, the wallet and the router, and flags the provider that went dark', docBad.length === 1 && docBad[0] === nodes[0].pda.toBase58().slice(0, 8) && doc.some((l) => l.what === 'router' && l.ok) && doc.some((l) => l.what === 'wallet USDC' && l.ok), `${doc.filter((l) => l.ok).length} ok · flagged: ${docBad.join(', ') || 'none'} (Kestrel, dark: ${doc.find((l) => l.ok === false)?.detail ?? ''})`);
// How a request and its payment travel to each node: doctor says, from the node's own signed answers.
const nodeLines = doc.filter((l) => /^  \S/.test(l.what) && l.ok === true);
const sealLines = doc.filter((l) => l.what.trim() === 'sealing');
check('orrery doctor says, for each node that answers, whether the request and the payment go sealed to it', nodeLines.length >= 2 && sealLines.length >= nodeLines.length && sealLines.every((l) => l.ok === true && /payment/.test(l.detail)), `${nodeLines.length} nodes answering, ${sealLines.length} sealing line${sealLines.length === 1 ? '' : 's'}${sealLines[0] ? `: ${sealLines[0].detail}` : ''}`);
// Which nodes list payment inside in their price list on chain, and so are kept to from a router's first request.
const sealUnder = (name: string) => doc.slice(doc.findIndex((l) => l.what.trim() === name) + 1).find((l) => l.what.trim() === 'sealing');
const haloSeal = sealUnder('Halo Compute'), ironSeal = sealUnder('Ironbridge Compute');
// A node's track record, as its own listing on chain counts it: how many times it has been paid out.
const ironDocLine = doc.find((l) => l.what.trim() === 'Ironbridge Compute');
const ironPayouts = Number(decodeProvider((await conn.getAccountInfo(nodes[1].pda))!.data).redeems);
check('orrery doctor says how many times each node has been paid out on chain', new RegExp(`paid out ${ironPayouts} times? on chain`).test(ironDocLine?.detail ?? ''), `Ironbridge: ${ironDocLine?.detail ?? 'no line'} · its listing counts ${ironPayouts}`);
check('orrery doctor says which nodes list payment inside in their price list on chain', /listed in its price list on chain/.test(haloSeal?.detail ?? '') && !/listed in its price list/.test(ironSeal?.detail ?? ''), `Halo: ${haloSeal?.detail ?? 'no line'} · Ironbridge: ${ironSeal?.detail ?? 'no line'}`);
// What a node sees of the caller: the node says, and doctor prints it, so a proxy can be checked from the far side.
const seenSaid = (await fetch(`http://127.0.0.1:${providerSpecs[1].port}/v1/seen`).then((r) => r.json()).catch(() => ({}))) as { address?: string; socket?: string; forwarded?: string[] };
// And one line that adds it up: how many nodes take request and payment sealed, where :private can go, whether nodes see
// this computer, and that client IDs never leave.
const privacySaid = doc.find((l) => l.what === 'privacy');
const insideNodes = sealLines.filter((l) => l.ok === true).length, enclaveNodes = doc.filter((l) => l.what.trim() === 'enclave' && l.ok === true).length;
check('orrery doctor adds up privacy in one line: nodes sealed with the payment inside, where :private can go, the proxy, client IDs',
  !!privacySaid && privacySaid.detail.startsWith(`${insideNodes} of ${sealLines.length} nodes take the request and the payment sealed to their own key`)
  && privacySaid.detail.includes(enclaveNodes ? `${enclaveNodes} run${enclaveNodes === 1 ? 's' : ''} in an enclave this computer verified` : 'none runs in an enclave this computer verified')
  && privacySaid.detail.endsWith(' · client IDs are dropped before anything leaves'),
  privacySaid?.detail.slice(0, 200) ?? 'no privacy line');
// The router says the same sentence over the nodes it would use: in /orrery/status, on its console, and to an agent
// through the status tool of orrery mcp.
const privSt = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { privacy?: { line: string; inside: number; nodes: number; enclaves: number; proxied: boolean } | null; providers: { active: boolean; problem?: string | null; sealing: string; tee: { verified: boolean } | null; models: number }[] };
const usableSt = privSt.providers.filter((p) => p.active && !p.problem && p.models > 0);
const insideSt = usableSt.filter((p) => p.sealing === 'inside').length, enclavesSt = usableSt.filter((p) => p.tee?.verified).length;
const privPage = await (await fetch(`${ROUTER}/`)).text();
const { handle: privMcpHandle } = await import('../src/mcp.ts');
const mcpPriv = await (privMcpHandle as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'status', arguments: {} } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch((e) => String(e));
check('the router says how private its requests are in /orrery/status, on its console and through the MCP status tool, from the nodes it would use',
  !!privSt.privacy && privSt.privacy.nodes === usableSt.length && privSt.privacy.inside === insideSt && privSt.privacy.enclaves === enclavesSt
  && privSt.privacy.line.startsWith(`${insideSt} of ${usableSt.length} node${usableSt.length === 1 ? '' : 's'} take`) && privSt.privacy.line.endsWith('client IDs are dropped before anything leaves')
  && privPage.includes('id="privacy"') && privPage.includes("'Privacy: '+s.privacy.line") && mcpPriv.includes(`\nprivacy: ${privSt.privacy.line}\n`),
  privSt.privacy ? privSt.privacy.line.slice(0, 170) : 'no privacy in /orrery/status');
// :private on a model no node serves from an enclave: the refusal says why, what a request without :private gets, and how
// a node comes to offer :private.
{
  const noEnclave = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'deepseek-v3:private', max_tokens: 8, messages: [{ role: 'user', content: 'hi' }] }) }).then(async (r) => ({ status: r.status, j: (await r.json()) as { error?: { code?: string; message?: string } } }));
  check(':private on a model no node serves from an enclave is refused with why, what a request without :private still gets, and how a node offers :private',
    noEnclave.status === 503 && noEnclave.j.error?.message === `no provider with a verified enclave serves deepseek-v3: the one node serving it doesn't run in an enclave yet. Without :private, a request to it is still sealed to the node's own key, which keeps it from the node's host but not from its operator. A node offers :private by running on AMD SEV-SNP or Intel TDX ("tee" in provider.json)`,
    `${noEnclave.status} ${noEnclave.j.error?.code ?? ''}: ${(noEnclave.j.error?.message ?? '').slice(0, 200)}`);
}
const seenLine = doc.find((l) => l.what === 'seen as');
// A node behind a balancer: what the balancer wrote down, as a hosting front would write it.
const fronted = (await fetch(`http://127.0.0.1:${providerSpecs[1].port}/v1/seen`, { headers: { 'x-forwarded-for': '198.51.100.7, 203.0.113.20, 10.0.0.3' } }).then((r) => r.json())) as { address?: string; socket?: string; forwarded?: string[] };
check('a node behind a balancer tells a caller its public address and not the private addresses of its own network', fronted.address === '198.51.100.7' && fronted.socket === '' && JSON.stringify(fronted.forwarded) === JSON.stringify(['198.51.100.7', '203.0.113.20']), JSON.stringify(fronted));
check('a node says what address it sees a request from, and orrery doctor prints it, so a proxy is checked from the far side', seenSaid.address === '127.0.0.1' && seenSaid.socket === '127.0.0.1' && Array.isArray(seenSaid.forwarded) && seenSaid.forwarded.length === 0 && !!seenLine && /sees 127\.0\.0\.1/.test(seenLine.detail), seenLine?.detail ?? `no line from doctor · the node said ${JSON.stringify(seenSaid)}`);
let loadTrips = 0;
if (process.env.E2E_LOAD) {
  const n = Number(process.env.E2E_LOAD), conc = Number(process.env.E2E_LOAD_CONC ?? 1);
  for (const o of router.stats.all().values()) o.cooldownUntil = 0;
  const before = trips.length;
  const models = ['llama-3.3-70b', 'deepseek-v3', 'qwen3-32b', 'gemma-3-27b', 'gpt-oss-120b'];
  let next = 0, ok = 0;
  const errors: string[] = [];
  const t0 = Date.now();
  await Promise.all(Array.from({ length: conc }, async () => {
    while (next < n) {
      const i = next++;
      const res = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: models[i % models.length], messages: [{ role: 'user', content: `Question ${i}: say hello.` }], max_tokens: 32 }) });
      const text = await res.text();
      if (res.ok) ok++;
      else errors.push(`${res.status} ${text.slice(0, 120)}`);
    }
  }));
  const secs = (Date.now() - t0) / 1000;
  loadTrips = trips.length - before;
  const per = new Map<string, number>();
  for (const t of trips.slice(before)) per.set(t.providerName, (per.get(t.providerName) ?? 0) + 1);
  check(`${n} answers through the router, ${conc} at a time`, ok === n && errors.length === 0 && loadTrips === n, `${ok} ok · ${errors.length} failed · ${(n / secs).toFixed(1)} answers/s · ${[...per].map(([k, v]) => `${k} ${v}`).join(', ')}${errors.length ? ` · first error: ${errors[0]}` : ''}`);
}
const { readTrips, summarize } = await import('../src/spend.ts');
const logged = summarize(readTrips(join(WORK, 'home/router/trips.jsonl')), 'model', Infinity);
const signedAll = channels.list().reduce((a, c) => a + c.cumulative, 0n);
const servedUnits = providerSpecs.map((ps) => summarize(readTrips(join(WORK, 'providers', ps.name.split(' ')[0].toLowerCase(), 'served.jsonl')), 'model', Infinity).total).reduce((a, t) => ({ answers: a.answers + t.answers, units: a.units + t.units }), { answers: 0, units: 0n });
check('every provider’s own log of what it billed adds up to what the router signed', servedUnits.answers === trips.length && servedUnits.units === signedAll, `${servedUnits.answers} answers billed across 4 providers · $${usd(servedUnits.units)} billed · $${usd(signedAll)} signed`);
check('orrery spend adds up to exactly what the router signed across its channels', logged.total.answers === trips.length && logged.total.units === signedAll, `${logged.total.answers} answers · $${usd(logged.total.units)} logged · $${usd(signedAll)} signed`);
// orrery channels, run against this router's home: every channel it paid through says what is unspent, which is the
// deposit on chain less what the router signed, and the last line adds those up.
const chOut = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'channels', '--rpc', RPC, '--mint', usdc.toBase58()], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
const chLines = chOut.split('\n');
let chRight = 0, chSum = 0n;
for (const c of channels.list()) {
  const line = chLines.find((l) => l.startsWith(c.channel)) ?? '';
  const info = await conn.getAccountInfo(new PublicKey(c.channel));
  const unspent = info ? decodeChannel(info.data).deposit - c.cumulative : 0n;
  if (info && line.includes(`you signed $${usd(c.cumulative)}  unspent $${usd(unspent)}`)) chRight++;
}
for (const l of chLines) { const m = / unspent (?:up to )?\$(\d+\.\d{6})/.exec(l); if (m) chSum += BigInt(m[1].replace('.', '')); }
const chTotal = chLines.find((l) => l.startsWith('Unspent')) ?? '';
check('orrery channels says how much of each deposit is unspent, what closing it gives back, and adds it up', chRight === channels.list().filter((c) => chLines.some((l) => l.startsWith(c.channel) && !l.includes('closed'))).length && chRight > 0 && new RegExp(`^Unspent: (up to )?\\$${usd(chSum).replace('.', '\\.')} across \\d+ channels?\\.`).test(chTotal), `${chRight} channels right · ${chTotal.slice(0, 120) || chLines.slice(-1)[0]?.slice(0, 120)}`);
// What the router logged about nodes that did not answer, as orrery spend prints it: the count is the log's own.
const skippedLogged = readTrips(join(WORK, 'home/router/trips.jsonl')).filter((t) => (t.fellThrough ?? 0) > 0 && !(t as { resumed?: boolean }).resumed);
// Two streams in this run were dropped mid-answer and finished by another node: the log on disk says which.
const resumedLogged = readTrips(join(WORK, 'home/router/trips.jsonl')).filter((t) => (t as { resumed?: boolean }).resumed);
const spendOut = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'spend', '--since', '7d'], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
const spendSkipLine = spendOut.split('\n').find((l) => /did not answer/.test(l)) ?? '';
check('orrery spend says how many answers came from the next node after another did not answer, and that such a node is signed nothing', skippedLogged.length > 0 && spendSkipLine.startsWith(`${skippedLogged.length} of these answers came from the next node after another did not answer`) && /signed nothing\.$/.test(spendSkipLine), spendSkipLine || `${skippedLogged.length} such answers in the log, and spend says nothing about them`);
check('the router’s log keeps which answers another node finished after the first stopped mid-answer, and orrery spend says so apart from nodes that did not answer', resumedLogged.length >= 2 && spendSkipLine.includes(`; ${resumedLogged.length} were finished by another node after the first stopped mid-answer. A node that does not answer or does not finish is signed nothing.`), `${resumedLogged.length} in the log · ${spendSkipLine.split('; ')[1] ?? 'spend says nothing about them'}`);
// orrery spend says what part of the bill went to an enclave this router verified, from the same log, and so does the
// router's /orrery/spend for its console.
{
  const week = readTrips(join(WORK, 'home/router/trips.jsonl')).filter((t) => Date.now() - t.at <= 7 * 86_400_000);
  const sealedWeek = week.filter((t) => (t as { sealed?: boolean }).sealed);
  const sealedUsd = usd(sealedWeek.reduce((a, t) => a + BigInt(Math.round(Number(t.cost) * 1e6)), 0n));
  const privLine = spendOut.split('\n').find((l) => l.includes('went to an enclave this router verified')) ?? '';
  const sp = await fetch(`${ROUTER}/orrery/spend?since=7d`).then((r) => r.json()).catch(() => null) as { private?: { answers: number; usd: string; line: string } } | null;
  const spendPage = await (await fetch(`${ROUTER}/`)).text();
  check('the router console shows under its books what part of the bill went to an enclave, from /orrery/spend',
    spendPage.includes('<p class="lede" id="spendprivate" hidden></p>') && spendPage.includes("sp.textContent=sd.private&&sd.private.answers?sd.private.line:''") && !!sp?.private?.line && sp.private.line === privLine,
    sp?.private?.line || 'no private line in /orrery/spend');
  check('orrery spend says how many answers went to an enclave this router verified and what part of the bill they were, and /orrery/spend gives it to the console',
    sealedWeek.length > 0 && privLine === `${sealedWeek.length} of these ${week.length} answers went to an enclave this router verified, $${sealedUsd} of the total (orrery sealed lists them).`
    && sp?.private?.answers === sealedWeek.length && sp.private.usd === sealedUsd,
    privLine || `no line (${sealedWeek.length} sealed answers in the log)`);
}
// An agent reads the router's bill through orrery mcp: the spend tool, by task over the week, with the same total the
// router's /orrery/spend gives and the line about what went to an enclave.
{
  const { handle: spendMcpHandle } = await import('../src/mcp.ts');
  const mcpSpend = await (spendMcpHandle as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[]; isError?: boolean } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'spend', arguments: { since: '7d', by: 'task' } } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch((e) => String(e));
  const byTask = await fetch(`${ROUTER}/orrery/spend?since=7d&by=task`).then((r) => r.json()).catch(() => null) as { total?: { answers: number; usd: string }; rows?: { key: string }[]; private?: { line: string } } | null;
  const lines = mcpSpend.split('\n');
  check('an agent reads the router\'s bill through orrery mcp: by task over the week, with the router\'s own total and the part that went to an enclave',
    !!byTask?.total && lines[0] === 'last 7d, by task' && lines.includes(`total  ·  ${byTask.total.answers.toLocaleString('en-US')} answers  ·  $${byTask.total.usd}`)
    && (byTask.rows ?? []).every((r) => lines.some((l) => l.startsWith(`${r.key}  ·  `))) && !!byTask.private?.line && lines.includes(byTask.private.line),
    lines.find((l) => l.startsWith('total')) ?? mcpSpend.slice(0, 120));
}
// orrery --help names every argument quote and spend read, the way their own usage lines do.
{
  const help = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), '--help'], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out)); });
  const quoteHelp = help.split('\n').find((l) => l.includes(' quote <model> ')) ?? '', spendHelp = help.split('\n').find((l) => l.includes(' spend [')) ?? '';
  check('orrery --help names every argument of quote (speech text, image count) and spend (a 30-day window), and what each now adds',
    ['--in 2000', '--prompt "..."', '--text "..."', '--out 500', '--images 1', '--cached 0.8', '--json'].every((f) => quoteHelp.includes(f)) && quoteHelp.includes(':private')
    && spendHelp.includes('--since 24h|7d|30d') && spendHelp.includes('enclave'),
    `quote: ${quoteHelp.trim().slice(0, 110)}`);
}
// orrery spend --by day: the router's books, a UTC day a row; today's row is what its log of answers says it paid today.
{
  const spendCli = (args: string[]) => new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'spend', ...args], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  const dayCsv = (await spendCli(['--by', 'day', '--csv'])).split('\n'), dayText = await spendCli(['--by', 'day']);
  const todayUtc = new Date().toISOString().slice(0, 10), todayStart = Date.parse(`${todayUtc}T00:00:00Z`);
  const paidToday = readTrips(join(WORK, 'home/router/trips.jsonl')).filter((t) => t.at >= todayStart);
  const want = `${todayUtc},${paidToday.length},${paidToday.reduce((a, t) => a + t.inputTokens, 0)},${paidToday.reduce((a, t) => a + t.outputTokens, 0)},${usd(paidToday.reduce((a, t) => a + BigInt(Math.round(Number(t.cost) * 1e6)), 0n))}`;
  check('orrery spend --by day gives your books of what the router paid, a UTC day a row, and --csv the rows for an expense report',
    paidToday.length > 0 && dayCsv[0] === 'day_utc,answers,input_tokens,output_tokens,paid_usdc' && dayCsv[1] === want && dayText.startsWith('last 7d, by day') && dayText.split('\n').some((l) => l.startsWith(todayUtc)),
    dayCsv[1] ?? 'no row');
  // The router's console shows the same books, from /orrery/spend?by=day, and downloads them as CSV from the router itself.
  const sd = await fetch(`${ROUTER}/orrery/spend?since=7d&by=day`).then((r) => r.json()).catch(() => null) as { rows?: { key: string; answers: number; usd: string }[] } | null;
  const sdCsv = await fetch(`${ROUTER}/orrery/spend?by=day&since=90d&format=csv`).then(async (r) => ({ type: r.headers.get('content-type') ?? '', body: await r.text() })).catch(() => ({ type: '', body: '' }));
  const rPage = await (await fetch(`${ROUTER}/`)).text();
  const sdToday = sd?.rows?.find((r) => r.key === todayUtc);
  check('the router’s console shows what you paid by day and downloads it as CSV from the router itself',
    !!sdToday && `${todayUtc},${sdToday.answers},${want.split(',').slice(2, 4).join(',')},${sdToday.usd}` === want && sdCsv.type.startsWith('text/csv') && sdCsv.body.split('\n')[1] === want
    && rPage.includes('id="spendday"') && rPage.includes('href="/orrery/spend?by=day&amp;since=90d&amp;format=csv"'),
    sdToday ? `${sdToday.key}: ${sdToday.answers} answers, $${sdToday.usd} · csv ${sdCsv.type.split(';')[0] || 'none'}` : 'no row for today');
  // And under them, this UTC month so far: every answer in the router's log since the 1st, in the console and the CLI.
  const monthKey = todayUtc.slice(0, 7), inMonth = readTrips(join(WORK, 'home/router/trips.jsonl')).filter((t) => new Date(t.at).toISOString().startsWith(monthKey));
  const monthPaid = usd(inMonth.reduce((a, t) => a + BigInt(Math.round(Number(t.cost) * 1e6)), 0n));
  const sdMonth = (sd as { month?: { month: string; answers: number; usd: string; line: string } } | null)?.month;
  check('the router says what you paid this UTC month so far, under the books by day, in the console and in orrery spend --by day',
    !!sdMonth && sdMonth.month === monthKey && sdMonth.answers === inMonth.length && sdMonth.usd === monthPaid && sdMonth.line.endsWith(`so far (UTC): ${inMonth.length.toLocaleString('en-US')} answers, $${monthPaid} paid`)
    && dayText.split('\n').includes(sdMonth.line) && rPage.includes('id="spendmonth"'),
    sdMonth?.line ?? 'no month in /orrery/spend');
  // The month as a card the user can post: what the month paid and what holding took off it, from the same log.
  const monthSaved = usd(inMonth.reduce((a, t) => a + (typeof (t as { saved?: string }).saved === 'string' ? BigInt(Math.round(Number((t as { saved?: string }).saved) * 1e6)) : 0n), 0n));
  const sdSaved = (sd as { month?: { saved?: string } } | null)?.month?.saved;
  check('the router’s console draws this month as a card to save and post: what it paid and what holding $OREY took off, from its own log',
    sdSaved === monthSaved && Number(monthSaved) > 0 && rPage.includes('id="card"') && rPage.includes('id="cardsave"') && rPage.includes('function drawCard(m)'),
    `month saved $${sdSaved ?? 'not in /orrery/spend'} (log: $${monthSaved}) · console card ${rPage.includes('id="card"') ? 'there' : 'missing'}`);
  // Holder roadmap 4: on each answer a node priced for holders, the router keeps what the holder price took off (the
  // node's listed prices for the same tokens, less its holder prices for them), and its books say the total.
  const heldLogged = readTrips(join(WORK, 'home/router/trips.jsonl')) as (ReturnType<typeof readTrips>[number] & { off?: number; saved?: string })[];
  const discountedLogged = heldLogged.filter((t) => (t.off ?? 0) > 0);
  const savedRight = discountedLogged.every((t) => t.providerName === 'Halo Compute' && t.off === 3_500 && t.saved === usd(costOf(haloPrice, t.inputTokens, t.outputTokens) - costOf(discounted(haloPrice, 3_500), t.inputTokens, t.outputTokens)));
  const weekStart = Date.now() - 7 * 86_400_000, inWeek = discountedLogged.filter((t) => t.at >= weekStart);
  const heldUsd = usd(inWeek.reduce((a, t) => a + BigInt(Math.round(Number(t.saved) * 1e6)), 0n));
  const wantHeld = `Holding $OREY took $${heldUsd} off ${inWeek.length === 1 ? 'one of these answers' : `${inWeek.length} of these answers`}: ${inWeek.length === 1 ? 'the node that served it charges' : 'the nodes that served them charge'} holders 35% less.`;
  const sdHeld = (sd as { held?: { answers: number; usd: string; off: number[]; line: string } } | null)?.held;
  check('the router keeps what holding $OREY took off each answer and says the total in orrery spend and its console',
    discountedLogged.length >= 2 && savedRight && (haloTrip as { saved?: string }).saved === usd(listCost - holderCost)
    && !!sdHeld && sdHeld.answers === inWeek.length && sdHeld.usd === heldUsd && JSON.stringify(sdHeld.off) === '[3500]' && sdHeld.line === wantHeld
    && dayText.split('\n').includes(wantHeld) && rPage.includes('id="spendheld"'),
    sdHeld?.line ?? `no held in /orrery/spend · ${discountedLogged.length} answers at a holder price in the log`);
}
// The console page the router serves: the browser that opens it is sent nowhere else, not even for a font.
const consoleHtml = await (await fetch(`${ROUTER}/`)).text();
const consoleOutside = [...consoleHtml.matchAll(/(?:https?:)?\/\/([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g)].map((m) => m[1]).filter((h) => h !== '127.0.0.1');
check('the router’s console page asks nothing of any other computer and carries its typefaces itself', consoleOutside.length === 0 && (consoleHtml.match(/@font-face/g) ?? []).length === 2 && !/<link\b/i.test(consoleHtml), consoleOutside.length ? `the page points a browser at ${[...new Set(consoleOutside)].join(', ')}` : `${Math.round(consoleHtml.length / 1024)} kB page, 2 typefaces inside it, no host but this computer`);
// A second router, started with no wallet: it cannot open a channel, and that is its own problem, not a node's.
const bareHome = join(WORK, 'home-no-wallet');
const bare = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'router', '--port', '17290', '--rpc', RPC, '--mint', usdc.toBase58()], { stdio: 'ignore', env: { ...process.env, ORRERY_HOME: bareHome } });
for (let i = 0; i < 100; i++) { if (await fetch('http://127.0.0.1:17290/orrery/status').then((r) => r.ok).catch(() => false)) break; await sleep(200); }
const bareAsk = await fetch('http://127.0.0.1:17290/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 8, messages: [{ role: 'user', content: 'hi' }] }) });
const bareSaid = (await bareAsk.json().catch(() => ({}))) as { error?: { code?: string; message?: string } };
const bareStatus = (await (await fetch('http://127.0.0.1:17290/orrery/status')).json()) as { providers: { name: string | null; observed: { ok: number; fail: number }; watched: { sent?: number } | null }[] };
bare.kill();
const blamed = bareStatus.providers.filter((p) => p.observed.fail > 0 || (p.watched?.sent ?? 0) > 0).map((p) => p.name);
check('a router with no wallet says so and what to do, and counts the request against no node', bareAsk.status === 402 && bareSaid.error?.code === 'wallet' && /orrery router --wallet <keypair\.json>/.test(bareSaid.error?.message ?? '') && /orrery wallet new and start the router again/.test(bareSaid.error?.message ?? '') && blamed.length === 0, `${bareAsk.status} ${bareSaid.error?.code}: ${(bareSaid.error?.message ?? '').slice(0, 110)} · counted against: ${blamed.join(', ') || 'no node'}`);
// Someone with no wallet makes one from the command line, and it is a file the rest of the tools read.
const freshWallet = join(WORK, 'fresh', 'wallet.json');
const walletRun = (args: string[]) => new Promise<{ code: number | null; text: string }>((done) => { let text = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'wallet', ...args], { stdio: ['ignore', 'pipe', 'pipe'] }); pc.stdout!.on('data', (c) => (text += c)); pc.stderr!.on('data', (c) => (text += c)); pc.on('exit', (code) => done({ code, text })); });
const madeWallet = await walletRun(['new', '--out', freshWallet]);
const madeAddress = existsSync(freshWallet) ? Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(freshWallet, 'utf8')))).publicKey.toBase58() : null;
const madeAgain = await walletRun(['new', '--out', freshWallet]);
const saidAddress = await walletRun(['address', '--wallet', freshWallet]);
check('orrery wallet new makes a wallet file, says its address and what to send it, and never replaces one', madeWallet.code === 0 && !!madeAddress && madeWallet.text.includes(`address  ${madeAddress}`) && /about 0\.01 SOL/.test(madeWallet.text) && madeAgain.code === 1 && /there is already a wallet at/.test(madeAgain.text) && saidAddress.text.trim().split('\n').pop() === madeAddress, madeAddress ? `made ${madeAddress.slice(0, 6)}… · a second run: exit ${madeAgain.code}, ${madeAgain.text.trim().split('\n').pop()?.replace(madeAddress, '<address>').replace(freshWallet, '<file>').slice(0, 80)}` : `no wallet file was written (exit ${madeWallet.code})`);
// The wallet made in a home folder is the one a router there uses when no --wallet is given.
const madeHome = join(WORK, 'home-made-wallet');
mkdirSync(madeHome, { recursive: true });
writeFileSync(join(madeHome, 'wallet.json'), readFileSync(freshWallet));
let madeOut = '';
const madeRouter = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'router', '--port', '17290', '--rpc', RPC, '--mint', usdc.toBase58()], { stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, ORRERY_HOME: madeHome } });
madeRouter.stdout!.on('data', (c) => (madeOut += c));
for (let i = 0; i < 100; i++) { if (await fetch('http://127.0.0.1:17290/orrery/status').then((r) => r.ok).catch(() => false)) break; await sleep(200); }
const madeAsk = await fetch('http://127.0.0.1:17290/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 8, messages: [{ role: 'user', content: 'hi' }] }) });
const madeSaid = (await madeAsk.json().catch(() => ({}))) as { error?: { code?: string; message?: string } };
madeRouter.kill();
check('a router started with no --wallet uses the wallet made in its home folder, and says so', madeOut.includes(`wallet ${madeAddress?.slice(0, 6)}…`) && /using the wallet in .*wallet\.json/.test(madeOut) && madeAsk.status === 402 && (madeSaid.error?.message ?? '').startsWith(`your wallet ${madeAddress} has $0.00 USDC`), `${(madeOut.split('\n').find((l) => /router on/.test(l)) ?? 'no start line').replace(/.*route auto {2}· {2}/, '').slice(0, 40)} · asked: ${madeAsk.status} ${(madeSaid.error?.message ?? '').replace(madeAddress ?? '-', '<address>').slice(0, 70)}`);
// `orrery connect` looks at the router it points at before it hands out settings.
const connectOut = (args: string[], homeDir: string) => new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'connect', ...args], { stdio: ['ignore', 'pipe', 'ignore'], env: Object.fromEntries(Object.entries({ ...process.env, ORRERY_HOME: homeDir }).filter(([k]) => k !== 'ORRERY_WALLET')) }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
const emptyHome = join(WORK, 'home-nothing');
mkdirSync(emptyHome, { recursive: true });
const [conDown, conDownNoWallet, conUp, conUnlisted] = await Promise.all([
  connectOut(['openai', '--router', 'http://127.0.0.1:17997'], madeHome),
  connectOut(['openai', '--router', 'http://127.0.0.1:17997'], emptyHome),
  connectOut(['openai', '--router', ROUTER], madeHome),
  connectOut(['openai', '--router', ROUTER, '--model', 'nope-1'], madeHome),
]);
check('orrery connect says when no router answers where its settings point, how to start one, and when the model asked for is not listed', /note: no router answers at http:\/\/127\.0\.0\.1:17997 yet.*Start one first: \S+ router$/.test(conDown) && /Start one first: \S+ wallet new .*then \S+ router$/.test(conDownNoWallet) && conUp.includes('model: gpt-oss-120b') && !conUp.includes('note:') && /note: your router does not list nope-1 right now.*It lists: /.test(conUnlisted), `nothing there: ${(conDown.split('\n').find((l) => l.startsWith('note:')) ?? 'no note').slice(0, 60)}… · running: ${conUp.includes('note:') ? 'a note' : 'no note'} · nope-1: ${(conUnlisted.split('\n').find((l) => l.startsWith('note:')) ?? 'no note').slice(0, 44)}…`);
// A new operator with no Solana tools: the draft names the wallet `orrery wallet new` made, or where it will make one.
const initAs = (homeDir: string, out: string) => new Promise<string>((done) => { let text = ''; const pi = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'init', '--offline', '--upstream', 'http://127.0.0.1:19102/v1', '--out', out], { stdio: ['ignore', 'pipe', 'pipe'], env: Object.fromEntries(Object.entries({ ...process.env, ORRERY_HOME: homeDir, HOME: homeDir }).filter(([k]) => k !== 'ORRERY_WALLET')) }); pi.stdout!.on('data', (c) => (text += c)); pi.stderr!.on('data', (c) => (text += c)); pi.on('exit', () => done(text)); });
const [initMade, initNone] = await Promise.all([initAs(madeHome, join(WORK, 'init-made.json')), initAs(emptyHome, join(WORK, 'init-none.json'))]);
const walletOf = (f: string) => (existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as { wallet?: string }).wallet : undefined);
check('orrery provider init names the wallet orrery wallet new made and the address the node will be listed under; with none yet, it says how to make it, and the register step asks for no second file', walletOf(join(WORK, 'init-made.json')) === join(madeHome, 'wallet.json') && initMade.includes(`the node will be listed under ${madeAddress}`) && !initMade.includes('there is no') && walletOf(join(WORK, 'init-none.json')) === join(emptyHome, 'wallet.json') && /note: there is no wallet at \S+wallet\.json yet\. \S+ wallet new makes one there\./.test(initNone) && !initMade.includes('<keypair.json>'), `with a wallet: ${initMade.includes('listed under') ? 'listed under <address>' : 'no address line'} · without: ${(initNone.split('\n').find((l) => l.startsWith('note:')) ?? 'no note').replace(emptyHome, '<home>').slice(0, 78)}…`);
// The router's own record of speed: every answer's first-token time is in its log, and each node gets its median.
const spendSaid = (await (await fetch(`${ROUTER}/orrery/spend?since=24h`)).json()) as { speed?: { provider: string; name: string; answers: number; medianTtftMs: number }[] };
const loggedWithTime = readTrips(join(process.env.ORRERY_HOME ?? '', 'router', 'trips.jsonl')).filter((x) => typeof (x as { ttftMs?: number }).ttftMs === 'number').length;
check('the router keeps how fast each node started answering, by its own clock, and gives each node its median', (spendSaid.speed ?? []).length >= 3 && (spendSaid.speed ?? []).every((x) => x.answers >= 1 && x.medianTtftMs >= 0 && x.name.length > 0) && loggedWithTime >= 20 && doc.some((l) => l.what.trim() === 'speed' && /started answering in \d/.test(l.detail)), `${(spendSaid.speed ?? []).slice(0, 3).map((x) => `${x.name} ${x.medianTtftMs} ms over ${x.answers}`).join(' · ') || 'no speed in /orrery/spend'} · doctor: ${doc.find((l) => l.what.trim() === 'speed')?.detail.slice(0, 80) ?? 'no speed line'}`);
// What the router counted of each node (answers, failures, speed) is on disk, so a router started again from the same
// home goes on from it: a fresh count read from the file matches the running one, and no cooldown comes with it.
{
  (router.stats as unknown as { flush?: () => void }).flush?.();
  const { Stats } = await import('../src/router/policy.ts');
  const again = new (Stats as unknown as new (path?: string) => InstanceType<typeof Stats>)(OBSERVED);
  const live = [...router.stats.all().entries()];
  const same = live.filter(([a, o]) => { const b = again.get(a); return b.ok === o.ok && b.fail === o.fail && b.ttftMs === o.ttftMs && (b.broke ?? 0) === (o.broke ?? 0) && b.cooldownUntil === 0; });
  const failed = live.filter(([, o]) => o.fail > 0).length;
  check('the router keeps its own count of each node’s answers, failures and speed in its home, so a restart does not forget a node that failed it', live.length >= 3 && failed >= 1 && same.length === live.length,
    `${same.length} of ${live.length} nodes read back the same from ${existsSync(OBSERVED) ? 'router/observed.json' : 'no file'} · ${failed} with failures on record`);
}
// The same record in the status a console or an agent reads: lines a person can read, and the speed as numbers.
const recordSaid = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers: { name: string | null; record?: string[]; speed?: { answers: number; medianTtftMs: number } | null }[] };
const ironRecord = recordSaid.providers.find((p) => p.name === 'Ironbridge Compute');
const recordConsole = await (await fetch(`${ROUTER}/`)).text();
check('the router’s status and its console carry its own record of each node: checks, answers and speed, beside what the chain says', !!ironRecord?.speed && ironRecord.speed.answers >= 1 && (ironRecord.record ?? []).some((l) => /^started answering in \d/.test(l)) && (ironRecord.record ?? []).some((l) => /^answered /.test(l)) && recordConsole.includes('this router’s record'), `Ironbridge Compute: ${(ironRecord?.record ?? ['no record in /orrery/status']).join(' · ').slice(0, 170)}`);
// What each node billed, beside what the prices it listed on chain come to: kept for every answer, counted per node.
const billedLogged = readTrips(join(process.env.ORRERY_HOME ?? '', 'router', 'trips.jsonl')).filter((x) => typeof (x as { billed?: string }).billed === 'string' && typeof (x as { listed?: string }).listed === 'string');
const billsSaid = (spendSaid as { bills?: { name: string; checked: number; over: number }[] }).bills ?? [];
check('the router keeps what each node billed beside what its listed prices come to, and its record says how many bills were within those prices',
  billedLogged.length >= 20 && billsSaid.length >= 3 && billsSaid.every((b) => b.checked >= 1 && b.over === 0) && (ironRecord?.record ?? []).some((l) => /^(every bill was|its bill was) within its listed prices \(/.test(l)) && doc.some((l) => l.what.trim() === 'bills' && /within its listed prices/.test(l.detail)),
  `${billedLogged.length} answers logged with both · ${billsSaid.map((b) => `${b.name} ${b.checked - b.over}/${b.checked} within`).join(', ') || 'no bills record'}`);
check('router logged every answered request', trips.length === 58 + codexTrips + claudeTrips + loadTrips, `${trips.length} trips`);

const ib = nodes[1];
// The key a node's own pages ask for (console.key in its folder); a node from before it had one ignores it.
const ibKey = (nodes[1] as unknown as { consoleKey?: () => string }).consoleKey?.() ?? '';
const ibStatus = (await (await fetch(`http://127.0.0.1:${providerSpecs[1].port}/orrery/status`, { headers: { 'x-orrery-console-key': ibKey } })).json()) as { answers: number; signed: string; waiting: string; channels: { signed: string }[] };
const ibSigned = channels.get(ib.pda.toBase58())?.cumulative ?? 0n;
const relayed = await fetch(`http://127.0.0.1:${providerSpecs[1].port}/orrery/status`, { headers: { 'x-forwarded-for': '203.0.113.7', 'x-orrery-console-key': ibKey } });
// A front on the node's own machine that relays without saying so (nginx's defaults: Host rewritten to 127.0.0.1, no
// X-Forwarded-For) looks exactly like this computer. The node's own pages also need the key only its disk holds, so
// such a front, or anyone it relays, reads no channel from them.
const frontLike = { host: `127.0.0.1:${providerSpecs[1].port}` };
const rawRead = (port: number, path: string, headers: Record<string, string>) => new Promise<{ status: number; body: string }>((done) => {
  const r = httpRequest({ host: '127.0.0.1', port, path, method: 'GET', headers }, (res) => { let body = ''; res.setEncoding('utf8'); res.on('data', (c) => (body += c)); res.on('end', () => done({ status: res.statusCode ?? 0, body })); });
  r.on('error', () => done({ status: 0, body: '' }));
  r.end();
});
const asFront = await Promise.all(['/orrery/status', '/orrery/earnings?since=24h', '/'].map((p) => rawRead(providerSpecs[1].port, p, frontLike)));
const withKey = await Promise.all(['/orrery/status', '/orrery/earnings?since=24h'].map((p) => rawRead(providerSpecs[1].port, p, { ...frontLike, 'x-orrery-console-key': ibKey })));
const consolePage = await rawRead(providerSpecs[1].port, `/?key=${ibKey}`, frontLike);
check('a front on the node’s machine that relays like this computer reads nothing from the node’s own pages without the key on its disk', asFront.every((r) => r.status !== 200 && !/channel/.test(r.body)) && withKey.every((r) => r.status === 200) && consolePage.status === 200 && /Your node/.test(consolePage.body), `without the key: ${asFront.map((r) => r.status).join(', ')} · with it: ${withKey.map((r) => r.status).join(', ')} · console page with ?key: ${consolePage.status}`);
// An operator whose start output is gone gets the address back from the command line, from the node's own folder.
const ironCfgPath = join(WORK, 'ironbridge-provider.json');
writeFileSync(ironCfgPath, JSON.stringify(nodes[1].cfg));
const consoleOut = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'console', '--config', ironCfgPath], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
const consoleUrl = consoleOut.split('\n')[0] ?? '';
const consoleOpened = /^http:\/\/127\.0\.0\.1:\d+\/\?key=[0-9a-f]{32}$/.test(consoleUrl) ? await rawRead(providerSpecs[1].port, new URL(consoleUrl).pathname + new URL(consoleUrl).search, frontLike) : null;
// The same numbers in a terminal, for a node on a server with no browser; and a plain answer when no node is running.
const cliOut = (args: string[]) => new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', ...args, '--config', ironCfgPath], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
const statusOut = await cliOut(['status']);
const ibStatusNow = (await (await fetch(`http://127.0.0.1:${providerSpecs[1].port}/orrery/status`, { headers: { 'x-orrery-console-key': ibKey } })).json()) as { answers: number; signed: string; redeemed: string; waiting: string; channels: unknown[] };
const statusDown = await cliOut(['status', '--port', '17998']);
// A compose file written for a package other than the default (a pinned version, a packed file): the file runs that
// package, and so does the command it tells the operator to run inside the container.
const composeAt = join(WORK, 'compose-check.yml');
const composeSaid = await cliOut(['compose', '--out', composeAt, '--package', 'orrery-node@9.9.9', '--force']);
const composeWrote = existsSync(composeAt) ? readFileSync(composeAt, 'utf8') : '';
check('orrery provider compose writes the file for the package it was given, and the command it prints names that package too', /command: "npx -y --package=orrery-node@9\.9\.9 orrery provider start /.test(composeWrote) && /docker compose exec node npx -y --package=orrery-node@9\.9\.9 orrery provider status /.test(composeSaid), (composeSaid.split('\n').find((l) => /docker compose exec/.test(l)) ?? 'no such line').replace(/--config .*/, '--config …').slice(0, 150));
// What is waiting, and when it lands: the rehearsal's nodes redeem anything, once an hour.
const waitingLine = statusOut.split('\n').find((l) => /^\s+waiting to redeem\s/.test(l)) ?? '';
check('orrery provider status says when what is waiting gets paid out', Number(ibStatusNow.waiting) > 0 && /pays out at the next round, every 60 min\)$/.test(waitingLine), waitingLine.trim().replace(/\s{2,}/g, ' ') || 'no such line');
check('orrery provider status tells a node never paid out on chain that its first payout goes out at the next round', /\(your first payout: pays out at the next round, every 60 min\)$/.test(waitingLine), waitingLine.trim().replace(/\s{2,}/g, ' ') || 'no such line');
// The running node counts the next payout channel by channel, as its payout round does, and its console says it in a
// sentence under the payouts: everything waiting here is due, since this node has not been paid out yet.
const ibNext = (ibStatusNow as unknown as { nextPayout?: { due: string; below: string; first: boolean; everySecs: number } }).nextPayout;
const ibNextSaid = ((await import('../src/provider/payouts.ts')) as unknown as { nextPayoutSentence?: (n: unknown) => string }).nextPayoutSentence?.(ibNext) ?? '';
const ibConsole = await (await fetch(`http://127.0.0.1:${providerSpecs[1].port}/?key=${ibKey}`)).text();
check('the node counts its next payout channel by channel and its console says when the money goes out', !!ibNext && ibNext.first && ibNext.below === '0' && usd(BigInt(ibNext.due)) === ibStatusNow.waiting
  && ibNextSaid === `$${ibStatusNow.waiting} goes out in the next round, within 60 min, as this node’s first payout.` && ibConsole.includes('id="next"') && ibConsole.includes('nextPayoutSentence(s.nextPayout)'), ibNextSaid || 'no next payout in the status');
const vouchersJsonText = await cliOut(['vouchers', '--json']);
const vouchersText = await cliOut(['vouchers']);
const tamperDir = join(WORK, 'ironbridge-tampered');
cpSync((nodes[1].cfg as { dataDir: string }).dataDir, tamperDir, { recursive: true });
{
  const led = JSON.parse(readFileSync(join(tamperDir, 'ledger.json'), 'utf8')) as Record<string, { best?: string }>;
  const first = Object.keys(led).find((k) => led[k].best)!;
  led[first].best = led[first].best!.replace(/^(\d+)\./, (_, n: string) => `${BigInt(n) + 1n}.`);
  writeFileSync(join(tamperDir, 'ledger.json'), JSON.stringify(led));
}
const tamperCfgPath = join(WORK, 'ironbridge-tampered.json');
writeFileSync(tamperCfgPath, JSON.stringify({ ...(nodes[1].cfg as object), dataDir: tamperDir }));
const { text: tamperedText, code: tamperedExit } = await new Promise<{ text: string; code: number | null }>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'vouchers', '--config', tamperCfgPath], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', (code) => done({ text: out.trim(), code })); });
// Every voucher the node holds, checked against its channel on chain the way the program checks a redeem: what can be
// redeemed adds up to what the node says is waiting. A copy of its folder with one voucher's amount raised by a unit
// fails the signature check, as the program would refuse it.
const vouchersJson = (() => { try { return JSON.parse(vouchersJsonText) as { vouchers?: { signatureGood: boolean | null; redeemable: string; problem: string | null }[]; redeemable?: string }; } catch { return {}; } })();
const vouchersLines = vouchersText.split('\n');
const vN = vouchersJson.vouchers?.length ?? 0;
const tamperedLines = tamperedText.split('\n');
check('orrery provider vouchers checks every voucher the node holds against its channel on chain, and what can be redeemed is what the node says is waiting',
  vN >= 1 && (vouchersJson.vouchers ?? []).every((v) => v.signatureGood === true && v.problem === null) && vouchersJson.redeemable === ibStatusNow.waiting
  && new RegExp(`^"Ironbridge Compute": ${vN} vouchers?, checked against each channel on chain the way the program checks a redeem$`).test(vouchersLines[0] ?? '')
  && (vouchersLines.at(-1) ?? '').startsWith(`${vN} of ${vN} would pass the program's check. $${ibStatusNow.waiting} can be redeemed now`),
  `${vouchersLines.at(-1) ?? 'no output'} · the node says $${ibStatusNow.waiting} waiting`);
check('a voucher whose amount was changed after it was signed fails the check, and orrery provider vouchers says the program would refuse it',
  tamperedLines.some((l) => l.includes('signature bad') && l.includes("the program would refuse it")) && (tamperedLines.at(-1) ?? '').startsWith(`${vN - 1} of ${vN} would pass the program's check.`) && tamperedExit === 1,
  `${(tamperedLines.find((l) => l.includes('signature bad')) ?? 'no bad line').trim().replace(/\s{2,}/g, ' ').slice(0, 140)} · exit ${tamperedExit}`);
// The fee money too, before it is a problem: SOL on the node key and about how many payouts it pays for; and the same
// as JSON for a monitor.
const statusJson = await cliOut(['status', '--json']);
const ironLamports = await conn.getBalance(nodes[1].node.publicKey);
const parsedStatus = (() => { try { return JSON.parse(statusJson) as { answers?: number; feeLamports?: number; payoutsLeft?: number; waiting?: string }; } catch { return null; } })();
const statusFeeLine = statusOut.split('\n').find((l) => /^\s+fees\s/.test(l)) ?? '';
// When it last answered, for a monitor that wants to know a node is still getting work.
const ibRecent = ((await (await fetch(`http://127.0.0.1:${providerSpecs[1].port}/orrery/status`, { headers: { 'x-orrery-console-key': ibKey } })).json()) as { recent: { at: number }[] }).recent;
const lastLine = statusOut.split('\n').find((l) => /^\s+last answer\s/.test(l)) ?? '';
const lastJson = (() => { try { return (JSON.parse(statusJson) as { lastAnswerAt?: string | null }).lastAnswerAt ?? null; } catch { return null; } })();
check('orrery provider status says when the node last answered, and gives the time as JSON for a monitor', ibRecent.length > 0 && /last answer\s+(\d+ s|\d+ min|\d+ h) ago \(\d{2}:\d{2}:\d{2} UTC\)$/.test(lastLine) && lastJson === new Date(ibRecent[0].at).toISOString(), `${lastLine.trim().replace(/\s{2,}/g, ' ') || 'no such line'} · json: ${lastJson ?? 'none'}`);
// A wallet whose USDC account the first payout still has to open: that payout is counted before the rest.
const ironOpening = (await conn.getAccountInfo(pda.ata(nodes[1].authority, usdc))) === null ? await conn.getMinimumBalanceForRentExemption(165) : 0;
const ironFeePayouts = Math.floor(Math.max(0, ironLamports - ironOpening) / 5_000);
check('orrery provider status says how much SOL the node key has for fees and about how many payouts that pays for, and prints JSON for a monitor', new RegExp(`${(ironLamports / 1e9).toFixed(4)} SOL on the node key, about ${ironFeePayouts.toLocaleString('en-US')} payouts`).test(statusFeeLine) && parsedStatus?.answers === ibStatusNow.answers && parsedStatus?.feeLamports === ironLamports && parsedStatus?.payoutsLeft === ironFeePayouts && parsedStatus?.waiting === ibStatusNow.waiting, `${statusFeeLine.trim().replace(/\s{2,}/g, ' ') || 'no fee line'} · json: ${parsedStatus ? `${parsedStatus.answers} answers, ${parsedStatus.payoutsLeft} payouts left` : 'not JSON'}`);
// The last day from the node's own log of answers, which a restart does not reset: the count and what they billed.
const ibDay = summarize(readTrips(join(WORK, 'providers', 'ironbridge', 'served.jsonl')), 'model', 86_400_000).total;
const dayStatusLine = statusOut.split('\n').find((l) => /^\s+last 24 h\s/.test(l)) ?? '';
// The answers in that day the node sent paced (pace.ts), counted from the same log.
const ibPacedDay = readTrips(join(WORK, 'providers', 'ironbridge', 'served.jsonl')).filter((t) => Date.now() - t.at <= 86_400_000 && typeof (t as { paced?: number }).paced === 'number').length;
const dayJson = (() => { try { return (JSON.parse(statusJson) as { day?: { answers: number; billed: string } | null }).day ?? null; } catch { return null; } })();
check('orrery provider status says what the last 24 hours billed, counted from the node’s own log of answers, in words and as JSON', ibDay.answers > 0 && dayStatusLine.trim().replace(/\s{2,}/g, ' ') === `last 24 h ${ibDay.answers.toLocaleString('en-US')} answers, $${usd(ibDay.units)} billed${ibPacedDay ? `, ${ibPacedDay.toLocaleString('en-US')} sent paced` : ''}` && dayJson?.answers === ibDay.answers && dayJson?.billed === usd(ibDay.units),
  dayStatusLine.trim().replace(/\s{2,}/g, ' ') || 'no such line');
check('orrery provider status says how many of the day’s answers went out paced, from the node’s own log, in words and as JSON',
  ibPacedDay > 0 && dayStatusLine.includes(`, ${ibPacedDay.toLocaleString('en-US')} sent paced`) && (dayJson as { paced?: number } | null)?.paced === ibPacedDay,
  `${ibPacedDay} paced in the log · ${dayStatusLine.trim().replace(/\s{2,}/g, ' ').slice(-40)} · json ${(dayJson as { paced?: number } | null)?.paced ?? 'none'}`);
// Where the listing stands, in the command an operator runs most: as listed, and after editing a price in
// provider.json without listing it again, the mistake that leaves a node with no routers and no error.
const listingNow = statusOut.split('\n').find((l) => /^\s+listing\s/.test(l)) ?? '';
const editedCfgPath = join(WORK, 'ironbridge-edited.json');
writeFileSync(editedCfgPath, JSON.stringify({ ...nodes[1].cfg, models: nodes[1].cfg.models.map((m, i) => (i === 0 ? { ...m, price: { ...m.price, input: m.price.input + 1_000 } } : m)) }));
const editedOut = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'status', '--config', editedCfgPath], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
const listingEdited = editedOut.split('\n').find((l) => /^\s+listing\s/.test(l)) ?? '';
// Whether anything outside is reaching the node: a check from this computer does not count, nor does the operator's
// own provider check going out and back through the public address; a request relayed from outside does.
const ibPort = providerSpecs[1].port;
const reachNow = async () => ((await (await fetch(`http://127.0.0.1:${ibPort}/orrery/status`, { headers: { 'x-orrery-console-key': ibKey } })).json()) as { reach?: { lastHour: number; lastAt: number | null } }).reach;
const reachBefore = await reachNow();
// A fresh node in the same rehearsal says in its own log when something outside first reaches it, and only once.
const firstLines: string[] = [];
const freshReach = Object.assign(Object.create(nodes[1]) as object, { reach: new (await import('../src/provider/reach.ts')).Reach(), log: (l: string) => void firstLines.push(l) }) as unknown as { handle: (req: never, res: never) => Promise<void> };
const asOutside = { headers: { host: 'gpu.example.org' }, socket: { remoteAddress: '127.0.0.1' }, method: 'GET', url: '/health' };
const sink = () => ({ writeHead: () => sink(), end: () => undefined, setHeader: () => undefined }) as never;
await freshReach.handle(asOutside as never, sink());
await freshReach.handle(asOutside as never, sink());
await freshReach.handle({ ...asOutside, headers: { host: `127.0.0.1:${providerSpecs[1].port}` } } as never, sink());
check('a node says in its own log when something outside first reaches it, once', firstLines.filter((l) => /^reached from outside \d+ s after starting: the public address works/.test(l)).length === 1, firstLines.find((l) => l.startsWith('reached')) ?? 'no such line');
await rawRead(ibPort, '/health', { host: `127.0.0.1:${ibPort}` });
await rawRead(ibPort, '/health', { host: 'gpu.example.org', 'x-orrery-own-check': '1' });
const reachOwn = await reachNow();
await rawRead(ibPort, '/health', { host: 'gpu.example.org', 'x-forwarded-for': '203.0.113.9' });
await rawRead(ibPort, '/health', { host: 'gpu.example.org' });
const reachOutside = await reachNow();
const reachSaid = (await cliOut(['status'])).split('\n').find((l) => /^\s+checked from outside\s/.test(l)) ?? '';
check('orrery provider status says how often something outside this computer checked the node, and its own checks do not count', !!reachBefore && reachOwn?.lastHour === reachBefore.lastHour && reachOutside?.lastHour === reachBefore.lastHour + 2 && /checked from outside\s+\d+ times? in the last hour, the last \d+ s ago$/.test(reachSaid), reachSaid.trim().replace(/\s{2,}/g, ' ') || `no such line (${JSON.stringify(reachOutside ?? null)})`);
// The node's own console says it too, from the same numbers, in the page the operator keeps open.
const reachPage = await (await fetch(`http://127.0.0.1:${ibPort}/?key=${ibKey}`)).text();
const reachMod = (await import('../src/provider/reach.ts')) as unknown as { reachSentence?: (r: unknown, now: number) => string };
const reachSentenceSaid = reachMod.reachSentence?.(reachOutside, Date.now()) ?? '';
check('the node’s console says whether anything outside this computer is reaching the node', reachPage.includes('id="reach"') && reachPage.includes('const reachSentence=') && /^Checked from outside this computer \d+ times? in the last hour, the last \d+ s ago: routers can reach this node\.$/.test(reachSentenceSaid), reachSentenceSaid || 'no sentence');
// Listed but not restarted: a node still serving a price list the chain has moved on from. Routers refuse it, and
// provider.json agrees with the chain, so only what the running node serves can show it.
let staleOwnCheck = '';
const staleNode = createHttpServer((req, res) => {
  if (req.url?.startsWith('/orrery/status')) return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ...ibStatusNow, manifestHash: 'ff'.repeat(32) }));
  if (req.url === '/health') { staleOwnCheck = String(req.headers['x-orrery-own-check'] ?? ''); return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ provider: nodes[1].pda.toBase58() })); }
  if (req.url === '/v1/manifest') return void res.writeHead(200, { 'content-type': 'application/json' }).end('{"stale":true}');
  res.writeHead(404).end();
}).listen(0, '127.0.0.1');
await new Promise((r) => staleNode.once('listening', r));
const stalePort = (staleNode.address() as { port: number }).port;
const staleCfgPath = join(WORK, 'ironbridge-stale.json');
writeFileSync(staleCfgPath, JSON.stringify({ ...nodes[1].cfg, listen: stalePort }));
const staleOut = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'status', '--config', staleCfgPath], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
const listingStale = staleOut.split('\n').find((l) => /^\s+listing\s/.test(l)) ?? '';
check('orrery provider status judges the listing by what the running node serves: edited and not listed yet, routers still get the listed prices; listed and not restarted, routers refuse it', /on chain, with this node’s prices and address$/.test(listingNow) && listingEdited.includes('new prices that are not live yet, and routers still get the listed ones') && listingEdited.endsWith('then restart the node') && listingStale.includes('still serves its old prices, so a router reading them now refuses it') && listingStale.endsWith(`orrery provider start --config ${staleCfgPath}`) && (parsedStatus as { listing?: string } | null)?.listing === 'listed',
  `edited: ${listingEdited.trim().replace(/\s{2,}/g, ' ').replace(editedCfgPath, '<config>').slice(0, 90)} · not restarted: ${listingStale.trim().replace(/\s{2,}/g, ' ').replace(staleCfgPath, '<config>').slice(0, 90)}`);
check('orrery provider status prints what the console shows, from the running node, and says plainly when no node is running', statusOut.includes(nodes[1].pda.toBase58()) && new RegExp(`answers since start\\s+${ibStatusNow.answers}\\b`).test(statusOut) && statusOut.includes(`$${ibStatusNow.signed}`) && statusOut.includes(`$${ibStatusNow.waiting}`) && new RegExp(`channels\\s+${ibStatusNow.channels.length}\\b`).test(statusOut) && /no node is answering on 127\.0\.0\.1:17998/.test(statusDown) && /provider start --config/.test(statusDown), `${statusOut ? statusOut.split('\n').slice(1).map((l) => l.trim().replace(/\s{2,}/g, ' ')).join(' · ') : 'printed nothing'} · with no node: ${statusDown.split('.')[0] || 'printed nothing'}`);
// provider status names the release the node runs, from the node itself, and has no "release" line while that is the
// one installed here.
const statusRelease = (() => { try { return (JSON.parse(statusJson) as { version?: string | null; installed?: string | null }); } catch { return null; } })();
const installedVersion = (JSON.parse(readFileSync(join(ROOT, 'node/package.json'), 'utf8')) as { version: string }).version;
check('orrery provider status names the release the running node runs, and says nothing more while it is the one installed',
  statusOut.split('\n')[0].endsWith(`  ·  orrery-node ${installedVersion}`) && statusRelease?.version === installedVersion && statusRelease?.installed === installedVersion && !/^\s+release\s/m.test(statusOut),
  `${statusOut.split('\n')[0].replace(/listing \S+/, 'listing <address>')} · json version ${statusRelease?.version ?? 'none'}, installed ${statusRelease?.installed ?? 'none'}`);
check('orrery provider console prints the console’s address with its key, and that address opens the console', !!ibKey && consoleUrl === `http://127.0.0.1:${providerSpecs[1].port}/?key=${ibKey}` && consoleOpened?.status === 200 && /Your node/.test(consoleOpened.body) && (asFront[2]?.body ?? '').includes('provider console'), `${consoleUrl ? consoleUrl.replace(/key=[0-9a-f]+/, 'key=<32 hex>') : 'printed nothing'} → ${consoleOpened?.status ?? 'not opened'} · the keyless page ${(asFront[2]?.body ?? '').includes('provider console') ? 'names the command' : 'does not name the command'}`);
check('the provider console shows what routers signed to it, and only on its own computer', ibStatus.signed === usd(ibSigned) && ibStatus.waiting === usd(ibSigned) && ibStatus.answers > 0 && relayed.status === 404, `Ironbridge: ${ibStatus.answers} answers · $${ibStatus.signed} signed · $${ibStatus.waiting} waiting · relayed request ${relayed.status}`);
const ibBefore = channels.get(ib.pda.toBase58())!;
const reborn = new Channels(conn, user, session, usdc, join(WORK, 'home/router/channels-after-restart.json'), { deposit: USD, topUpBelow: USD / 5n, dailyCap: 5n * USD });
const picked = await reborn.ensure(ib.pda.toBase58(), 1n);
const stranger = new Channels(conn, user, Keypair.generate(), usdc, join(WORK, 'home/router/channels-stranger.json'), { deposit: USD, topUpBelow: 0n, dailyCap: USD });
const strangerFound = await (stranger as unknown as { recover(p: string): Promise<unknown> }).recover(ib.pda.toBase58());
check('a router that lost its channel records picks its channel back up from the node’s last voucher, and only with its own session key',
  picked.channel === ibBefore.channel && picked.cumulative === ibBefore.cumulative && picked.usageHash.equals(ibBefore.usageHash) && strangerFound === null,
  `Ironbridge channel ${picked.channel.slice(0, 6)}… resumed at $${usd(picked.cumulative)} signed · another session key: ${strangerFound === null ? 'not resumed' : 'resumed'}`);
// A router whose session.json was replaced still remembers the channel, but every voucher it signs now is refused
// by the node. It lets the channel go and says how to get the deposit back; with no wallet, it opens nothing.
writeFileSync(join(WORK, 'home/router/channels-rekeyed.json'), readFileSync(join(WORK, 'home/router/channels.json')));
const rekeyed = new Channels(conn, null, Keypair.generate(), usdc, join(WORK, 'home/router/channels-rekeyed.json'), { deposit: USD, topUpBelow: 0n, dailyCap: USD });
const rekeyedSaid: string[] = [];
(rekeyed as unknown as { note?: (line: string) => void }).note = (l) => rekeyedSaid.push(l);
const rekeyedGot = await rekeyed.ensure(ib.pda.toBase58(), 1n).then((c) => `paid through ${c.channel === ibBefore.channel ? 'the old channel' : c.channel.slice(0, 6)}`, (e: Error) => `refused: ${e.message.slice(0, 60)}`);
check('a router whose session key changed stops paying through the channel it opened under the old key, and says how to get that deposit back',
  rekeyedGot.startsWith('refused') && rekeyed.get(ib.pda.toBase58()) === undefined && rekeyedSaid.some((l) => l.includes(ibBefore.channel) && /another session key/.test(l) && new RegExp(`close ${ibBefore.channel} --wallet`).test(l)),
  `${rekeyedGot} · ${(rekeyedSaid[0] ?? 'nothing said').slice(0, 90)}`);
// A router set to a deposit below the program's minimum (USD / 10 here) says that, not the program's error code.
const small = new Channels(conn, user, Keypair.generate(), usdc, join(WORK, 'home/router/channels-small.json'), { deposit: USD / 20n, topUpBelow: 0n, dailyCap: USD });
const smallSaid = await small.ensure(ib.pda.toBase58(), 1n).then((c) => `opened ${c.channel.slice(0, 6)}…`, (e: Error) => e.message);
check('a router set to a deposit below the program’s minimum says what the minimum is and which --deposit to use, and opens nothing',
  /at least \$0\.10 on this network and this router is set to \$0\.05/.test(smallSaid) && /--deposit 0\.1 or more/.test(smallSaid) && !/Simulation failed|DepositTooSmall/.test(smallSaid) && small.get(ib.pda.toBase58()) === undefined,
  smallSaid.split('\n')[0].slice(0, 140));
// The node that went dark earlier still has this router's channel open on chain. A router that lost its records
// finds that channel, cannot ask the node where it stands, and must not open (and fund) a second one on a guess.
const dark = nodes[0].pda;
const channelsTo = async (provider: PublicKey) => (await conn.getProgramAccounts(new PublicKey(PROGRAM_ID), { filters: [
  { memcmp: { offset: 0, bytes: Buffer.from(ACCOUNT.Channel).toString('base64'), encoding: 'base64' } }, { memcmp: { offset: 8, bytes: user.publicKey.toBase58() } }, { memcmp: { offset: 40, bytes: provider.toBase58() } },
] })).length;
const darkBefore = await channelsTo(dark);
const blind = new Channels(conn, user, session, usdc, join(WORK, 'home/router/channels-blind.json'), { deposit: USD, topUpBelow: USD / 5n, dailyCap: 5n * USD });
const blindSaid = await blind.ensure(dark.toBase58(), 1n).then((c) => `opened or resumed ${c.channel.slice(0, 6)}…`, (e: Error) => `refused: ${e.message}`);
const darkAfter = await channelsTo(dark);
check('a router that lost its records and cannot reach the node does not open a second channel to it', darkBefore === 1 && darkAfter === 1 && blindSaid.startsWith('refused') && /did not say where it stands/.test(blindSaid), `channels on chain to the dark node: ${darkBefore} before, ${darkAfter} after · ${blindSaid.slice(0, 150)}`);
mockOf.halo.kill();
await sleep(16_000);
const haloHealth = (await (await fetch(`http://127.0.0.1:${providerSpecs[3].port}/health`)).json()) as { upstream?: string };
const ibHealth = (await (await fetch(`http://127.0.0.1:${providerSpecs[1].port}/health`)).json()) as { upstream?: string };
check('a node says on /health when its model server is down, before any router pays for a request it cannot serve', haloHealth.upstream === 'down' && ibHealth.upstream === 'up', `Halo with its model server stopped: ${haloHealth.upstream} · Ironbridge: ${ibHealth.upstream}`);
await registry.checkHealth();
const signedBefore = channels.list().reduce((a, c) => a + c.cumulative, 0n);
const skipped = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'gemma-3-27b', max_tokens: 32, messages: [{ role: 'user', content: 'Say hello.' }] }) });
const skippedJ = (await skipped.json()) as { error?: { code?: string; message?: string } };
const signedAfter = channels.list().reduce((a, c) => a + c.cumulative, 0n);
check('the router skips a node whose model server is down before sending or paying anything', skipped.status === 503 && /model server down/.test(skippedJ.error?.message ?? '') && signedAfter === signedBefore, `gemma (only Halo lists it) → ${skipped.status}: ${skippedJ.error?.message} · signed total unchanged`);
// Every ten minutes a refresh re-reads a node's price list and builds its entry again. What the router last saw of the
// node's health has to survive that: otherwise a node known to be down is forgotten until the next health check.
const haloBefore = registry.entries.get(nodes[3].pda.toBase58())!;
haloBefore.checkedAt = 0;
await registry.refresh();
const haloRebuilt = registry.entries.get(nodes[3].pda.toBase58())!;
const skippedAgain = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'gemma-3-27b', max_tokens: 32, messages: [{ role: 'user', content: 'Say hello.' }] }) });
const skippedAgainJ = (await skippedAgain.json()) as { error?: { message?: string } };
check('a registry refresh that rebuilds a node’s entry keeps what the router last saw of its health, so a node known to be down stays skipped', haloRebuilt !== haloBefore && haloRebuilt.upstream === 'down' && typeof haloRebuilt.healthAt === 'number' && skippedAgain.status === 503 && /model server down/.test(skippedAgainJ.error?.message ?? ''), `rebuilt: ${haloRebuilt !== haloBefore} · model server after the rebuild: ${haloRebuilt.upstream ?? 'unknown'} · the request right after: ${skippedAgain.status} ${(skippedAgainJ.error?.message ?? '').slice(0, 70)}`);
const statusNow = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers: { name: string | null; modelServer: string | null; healthMs: number | null }[] };
const stateOf = (n: string) => statusNow.providers.find((p) => p.name === n);
// The same checks kept as a record: how often this router itself found each node up. Halo's model server was switched
// off mid-run, so some of its checks found it down; Ironbridge was up at every one.
type WatchedRec = { checks: number; up: number; since: number } | null | undefined;
const watchedOf = (n: string) => (stateOf(n) as unknown as { watched?: WatchedRec } | undefined)?.watched ?? null;
const haloW = watchedOf('Halo Compute'), ironW = watchedOf('Ironbridge Compute');
const docAgain = await doctor({ rpc: RPC, mint: usdc, wallet: user.publicKey, router: ROUTER, deposit: USD });
const watchedLine = (n: string) => docAgain.find((l) => l.what.trim() === 'watched' && l.detail.startsWith(n))?.detail ?? null;
// The record is on disk, so a router that restarts goes on counting from where it was.
const restarted = new (Registry as unknown as new (...a: unknown[]) => InstanceType<typeof Registry>)(conn, { allowDev: true, measurements: [] }, undefined, WATCHED);
const keptIron = (restarted as unknown as { watched?: (a: string) => WatchedRec }).watched?.(nodes[1].pda.toBase58()) ?? null;
// The same file keeps what the node did with this router's requests, so that count outlives the router too.
const ironAskedRec = ironW as unknown as { sent?: number; answered?: number; askedSince?: number } | null;
const keptAsked = keptIron as unknown as { sent?: number; answered?: number; askedSince?: number } | null;
check('a router that restarts keeps its count of what each node did with its requests', typeof ironAskedRec?.sent === 'number' && ironAskedRec.sent >= 20 && (ironAskedRec.answered ?? 0) < ironAskedRec.sent && keptAsked?.sent === ironAskedRec.sent && keptAsked?.answered === ironAskedRec.answered && keptAsked?.askedSince === ironAskedRec.askedSince, `before: ${ironAskedRec?.sent === undefined ? 'no count on disk' : `${ironAskedRec.answered}/${ironAskedRec.sent}`} · a new registry on the same folder starts at: ${keptAsked?.sent === undefined ? 'nothing' : `${keptAsked.answered}/${keptAsked.sent}`}`);
check('a router that restarts keeps its record of each node: it is read back from its home folder', !!ironW && !!keptIron && keptIron.checks >= ironW.checks && keptIron.up >= ironW.up && keptIron.since === ironW.since && existsSync(WATCHED), `before: ${ironW ? `${ironW.up}/${ironW.checks}` : 'no record'} · a new registry on the same folder starts at: ${keptIron ? `${keptIron.up}/${keptIron.checks}` : 'nothing'}`);
// Kestrel went dark earlier in the run. Its last answer said 'up'; what is true now is that it does not answer.
const kestrelNow = stateOf('Kestrel GPU Co-op') as unknown as { answering?: boolean | null; unansweredSince?: number | null } | undefined;
const ironNow = stateOf('Ironbridge Compute') as unknown as { answering?: boolean | null } | undefined;
check('a node that stopped answering health checks is shown as not answering, not as up from its last answer', kestrelNow?.answering === false && typeof kestrelNow.unansweredSince === 'number' && ironNow?.answering === true, `Kestrel (dark since early in the run): answering ${String(kestrelNow?.answering)} · Ironbridge: answering ${String(ironNow?.answering)}`);
// And what each node did with the requests this router sent it: Ironbridge answered nearly all (two of its streams
// were dropped mid-answer on purpose earlier in the run), Kestrel went dark and left most.
const askedLine = (name: string) => docAgain.find((l) => l.what.trim() === 'asked' && l.detail.startsWith(name))?.detail ?? '';
const askedOf = (name: string) => { const m = /answered (\d+) of (\d+) requests this router sent it (?:since it started|over \d+ (?:s|min|h|days?))$/.exec(askedLine(name)); return m ? { answered: Number(m[1]), sent: Number(m[2]) } : null; };
const ironAsked = askedOf('Ironbridge Compute'), kestrelAsked = askedOf('Kestrel GPU Co-op');
check('the router keeps count of what each node did with its requests, and doctor shows it beside the health checks', !!ironAsked && ironAsked.answered >= 20 && ironAsked.sent - ironAsked.answered >= 1 && ironAsked.sent - ironAsked.answered <= 3 && !!kestrelAsked && kestrelAsked.answered < kestrelAsked.sent && kestrelAsked.sent - kestrelAsked.answered >= 2, `${askedLine('Ironbridge Compute') || 'doctor says nothing about Ironbridge'} · ${askedLine('Kestrel GPU Co-op') || 'nothing about Kestrel'}`);
check('the router keeps its own record of each node: how many health checks it made and how many found the node up, in status and in doctor', !!ironW && ironW.checks >= 2 && ironW.up === ironW.checks && !!haloW && haloW.checks >= 2 && haloW.up < haloW.checks && haloW.up >= 1 && new RegExp(`^Ironbridge Compute up in ${ironW.up} of ${ironW.checks} checks this router made over `).test(watchedLine('Ironbridge Compute') ?? '') && /^Halo Compute up in \d+ of \d+ checks/.test(watchedLine('Halo Compute') ?? ''), `Ironbridge ${ironW ? `${ironW.up}/${ironW.checks}` : 'no record'} · Halo ${haloW ? `${haloW.up}/${haloW.checks}` : 'no record'} · doctor: ${watchedLine('Halo Compute') ?? 'no line'}`);
check('the router reports each node’s model server in its status and console', stateOf('Halo Compute')?.modelServer === 'down' && stateOf('Ironbridge Compute')?.modelServer === 'up' && typeof stateOf('Ironbridge Compute')?.healthMs === 'number', `/orrery/status · Halo ${stateOf('Halo Compute')?.modelServer} · Ironbridge ${stateOf('Ironbridge Compute')?.modelServer} in ${stateOf('Ironbridge Compute')?.healthMs} ms`);
// orrery providers, run against the same home: under each node, what this router saw of it, read from the records the
// router keeps there, beside what the chain says.
(router.stats as unknown as { flush?: () => void }).flush?.();
const provOut = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'providers', '--rpc', RPC], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
const provLines = provOut.split('\n');
const ironAt = provLines.findIndex((l) => l.includes('Ironbridge Compute'));
const ironSaw = ironAt >= 0 ? provLines[ironAt + 1] ?? '' : '';
// The same record beside the price: from the running router, as an agent's quote tool reads it, and from the command
// line, read from the records the router keeps in its home.
const quoteSaid = (await (await fetch(`${ROUTER}/orrery/quote?model=llama-3.3-70b`)).json()) as { text?: string; rows?: { name: string; saw?: string | null }[] };
const quoteCli = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'quote', 'llama-3.3-70b', '--rpc', RPC], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
const quoteLine = (t: string) => t.split('\n').find((l) => l.startsWith('  Ironbridge Compute  ')) ?? '';
check('a quote says beside each price what this router saw of that node, from the running router and from the command line', /what your router saw of them:\n/.test(quoteSaid.text ?? '') && /^ {2}Ironbridge Compute {2}up in \d+ of \d+ checks this router made over /.test(quoteLine(quoteSaid.text ?? '')) && /up in \d+ of \d+ checks/.test(quoteSaid.rows?.find((r) => r.name === 'Ironbridge Compute')?.saw ?? '') && /^ {2}Ironbridge Compute {2}up in \d+ of \d+ checks/.test(quoteLine(quoteCli)), quoteLine(quoteSaid.text ?? '').trim().slice(0, 160) || 'no record under the prices');
// A speech model is quoted on its text, the way a node bills it: one input token per 4 characters, nothing for output.
const sayQuoted = 'Every answer is paid on Solana, one voucher at a time.';
const speechQuote = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'quote', 'kokoro-82m', '--text', sayQuoted, '--rpc', RPC], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
const speechQuoteWant = usd(costOf({ input: 1_000_000, output: 0 }, Math.ceil(sayQuoted.length / 4), 0));
check('orrery quote prices a speech model on the text it is given, one input token per 4 characters, as the node bills it',
  speechQuote.split('\n')[0] === `kokoro-82m · speech · ${sayQuoted.length} characters of text, ${Math.ceil(sayQuoted.length / 4)} tokens in (one per 4 characters) · listed prices on Solana, before any holder discount`
  && speechQuote.includes(`cheapest: Ironbridge Compute, $${speechQuoteWant} a request`),
  `${speechQuote.split('\n')[0]} · ${speechQuote.split('\n').find((l) => l.startsWith('cheapest')) ?? 'no cheapest line'}`);
const modelsCli = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'models', '--rpc', RPC], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
const modelsLine = (id: string) => modelsCli.split('\n').find((l) => l.startsWith(`${id} `)) ?? '';
check('orrery models says an image model is sent to /v1/images/generations and what an image costs', modelsLine('flux-schnell').endsWith('  · image (/v1/images/generations, billed as 1,000 output tokens an image, from $0.0030 an image)'), modelsLine('flux-schnell').replace(/\s+/g, ' ') || 'no flux-schnell line');
check('orrery models says where each kind of work is sent: a speech model to /v1/audio/speech, billed on the text, a reranker to /v1/rerank',
  modelsLine('kokoro-82m').endsWith('  · speech (/v1/audio/speech, billed on the text: one input token per 4 characters, from $0.25 per million characters)') && modelsLine('bge-reranker-v2-m3').endsWith('  · rerank (/v1/rerank)') && !modelsLine('llama-3.3-70b').includes(' · chat'),
  `${modelsLine('kokoro-82m').replace(/\s+/g, ' ') || 'no kokoro-82m line'} · ${modelsLine('bge-reranker-v2-m3').replace(/\s+/g, ' ').slice(-24)}`);
// Both say too whether that node's bills stayed within the prices it listed, from the same log of answers.
const billsRecordRe = /(every bill was within its listed prices|its bill was within its listed prices|billed above its listed prices)/;
check('what your router saw of a node, in a quote and in orrery providers, says whether its bills stayed within its listed prices', billsRecordRe.test(quoteLine(quoteSaid.text ?? '')) && billsRecordRe.test(quoteLine(quoteCli)) && billsRecordRe.test(ironSaw), (quoteLine(quoteSaid.text ?? '').match(billsRecordRe)?.[0] ?? 'no bill record') + ' · providers: ' + (ironSaw.match(billsRecordRe)?.[0] ?? 'none'));
check('orrery providers shows under each node what your own router saw of it, from the records it keeps', /^ {4}what your router saw: up in \d+ of \d+ checks this router made over .+; answered (\d+ of \d+|all \d+) requests this router sent it over .+; first token in about \d+ ms lately(; [^;]+)?$/.test(ironSaw) && provLines.filter((l) => l.startsWith('    what your router saw:')).length >= 3,
  ironSaw.trim().slice(0, 170) || 'no line under Ironbridge');
if (process.env.E2E_HOLD) {
  console.log(`holding the network for ${process.env.E2E_HOLD}s before settlement: router console at ${ROUTER}/`);
  await sleep(Number(process.env.E2E_HOLD) * 1000);
}
console.log('\nsettlement');
const redeemTx: Record<string, string> = {};
// A node never paid out on chain sends its first payout at the next round of its own, below its usual floor, so its
// operator sees money land minutes after the first answer. Halo has a few millionths waiting and the default floor.
const haloNode = nodes[providerSpecs.findIndex((s) => s.name === 'Halo Compute')];
const haloCfg = haloNode.cfg as { redeem?: { everySecs?: number; minUnits?: number } };
const haloFloor = haloCfg.redeem;
haloCfg.redeem = { ...(haloFloor ?? {}), minUnits: 50_000 };
const haloPaidBefore = await conn.getAccountInfo(haloNode.pda).then((i) => (i ? decodeProvider(i.data).redeems : -1n));
const haloFirst = await ((haloNode as unknown as { redeemRound?: () => Promise<{ amount: bigint; tx: string }[]> }).redeemRound?.() ?? Promise.resolve(null)).catch((e: Error) => e.message);
const haloPaidAfter = await conn.getAccountInfo(haloNode.pda).then((i) => (i ? decodeProvider(i.data).redeems : -1n));
haloCfg.redeem = haloFloor;
if (Array.isArray(haloFirst)) for (const d of haloFirst) redeemTx[haloNode.pda.toBase58()] = d.tx;
check('a node never paid out on chain sends its first payout at its next round, below its usual $0.05 floor, so its operator sees money land',
  haloPaidBefore === 0n && Array.isArray(haloFirst) && haloFirst.length >= 1 && haloFirst.every((d) => d.amount < 50_000n) && haloPaidAfter >= 1n,
  Array.isArray(haloFirst) ? `Halo: ${haloPaidBefore} payouts before, ${haloFirst.length} sent now ($${haloFirst.map((d) => (Number(d.amount) / 1e6).toFixed(6)).join(', ')}), ${haloPaidAfter} on chain after` : `Halo: ${haloFirst ?? 'no redeemRound'}`);
for (const n of nodes) for (const d of await n.redeemDue(1n)) redeemTx[n.pda.toBase58()] = d.tx;
const signed = Object.fromEntries(channels.list().map((c) => [c.provider, { channel: c.channel, cumulative: c.cumulative.toString(), usageHash: c.usageHash.toString('hex'), voucher: c.voucher }]));
const balance = async (owner: PublicKey) => {
  try {
    return (await getAccount(conn, pda.ata(owner, usdc))).amount;
  } catch {
    return 0n;
  }
};
let paidTotal = 0n;
for (let i = 0; i < nodes.length; i++) {
  const n = nodes[i];
  const ch = channels.get(n.pda.toBase58());
  const got = await balance(wallets[i].publicKey);
  paidTotal += got;
  const acct = decodeProvider((await conn.getAccountInfo(n.pda))!.data);
  const spent = ch?.cumulative ?? 0n;
  check(`${providerSpecs[i].name} redeemed exactly what the router signed`, got === spent && acct.settled === got, `$${usd(got)} over ${acct.redeems} redeem(s)`);
  // What the node kept of its own payouts adds up to what the chain says it was paid, channel redeem for channel
  // redeem, and its status carries the last one: provider status prints it from there.
  const kept = readPayouts(join(WORK, 'providers', providerSpecs[i].name.split(' ')[0].toLowerCase(), 'payouts.jsonl'));
  const keptUnits = kept.reduce((a, p) => a + BigInt(p.units), 0n);
  const keptChannels = kept.reduce((a, p) => a + p.channels, 0);
  const lastKept = (n.status() as { payouts?: { last: { tx: string } } | null }).payouts?.last.tx;
  // And `provider earnings` says the same under what the window billed, for the node the command line can read.
  if (i === 1) {
    const earnOut = await cliOut(['earnings', '--since', '24h']);
    const earnPaid = earnOut.split('\n').find((l) => l.startsWith('paid out: ')) ?? '';
    check('orrery provider earnings says what reached the wallet in the same window, from the payouts the node keeps', earnPaid.startsWith(`paid out: $${usd(keptUnits)} to your wallet in ${kept.length} payout${kept.length === 1 ? '' : 's'} in the last 24h, the last `) && earnPaid.includes(`(tx ${kept[kept.length - 1]?.tx.slice(0, 12)}…)`), earnPaid || 'no such line');
    // And when the rest goes out, asked of the running node: what its console says under the payouts.
    const earnNext = earnOut.split('\n').find((l) => l.startsWith('next payout: ')) ?? '';
    const nodeNext = ((await import('../src/provider/payouts.ts')) as unknown as { nextPayoutSentence?: (x: unknown) => string }).nextPayoutSentence?.((n.status() as { nextPayout?: unknown }).nextPayout) ?? '';
    check('orrery provider earnings says when the rest goes out, as the running node counts it', !!nodeNext && earnNext.toLowerCase() === `next payout: ${nodeNext}`.toLowerCase(), earnNext || 'no such line');
    // By day: today's row is what the node's log of answers billed today and what its payouts sent today.
    const byDay = await cliOut(['earnings', '--by', 'day']);
    const todayUtc = new Date().toISOString().slice(0, 10), todayStart = Date.parse(`${todayUtc}T00:00:00Z`);
    const servedToday = readTrips(join(WORK, 'providers', 'ironbridge', 'served.jsonl')).filter((t) => t.at >= todayStart);
    const billedToday = servedToday.reduce((s, t) => s + BigInt(Math.round(Number(t.cost) * 1e6)), 0n);
    const paidToday = kept.filter((p) => p.at >= todayStart);
    const todayRow = byDay.split('\n').find((l) => l.startsWith(todayUtc)) ?? '';
    check('orrery provider earnings --by day says what each UTC day billed and paid out, from the node’s own files',
      todayRow.split(/\s+/).join(' ') === `${todayUtc} ${servedToday.length.toLocaleString('en-US')} $${usd(billedToday)} ${paidToday.length} $${usd(paidToday.reduce((s, p) => s + BigInt(p.units), 0n))}` && byDay.includes('by day (UTC)'),
      todayRow.trim().replace(/\s+/g, ' ') || 'no row for today');
    // The same books and the checked payouts as CSV, for a spreadsheet: nothing but the header and the rows.
    const daysCsv = (await cliOut(['earnings', '--by', 'day', '--csv'])).split('\n');
    const paysCsv = (await cliOut(['payouts', '--last', '50', '--csv'])).split('\n');
    const keptNewest = kept.slice().sort((a, b) => b.at - a.at).slice(0, 50);
    check('orrery provider earnings --by day --csv and provider payouts --csv give the books and the checked payouts as rows for a spreadsheet',
      daysCsv[0] === 'day_utc,answers,billed_usdc,payouts,paid_out_usdc' && daysCsv[1] === `${todayUtc},${servedToday.length},${usd(billedToday)},${paidToday.length},${usd(paidToday.reduce((s, p) => s + BigInt(p.units), 0n))}`
      && paysCsv[0] === 'time_utc,paid_out_usdc,channels,tx,on_chain,arrived_usdc,wallet_after_usdc' && paysCsv.length === keptNewest.length + 1
      && keptNewest.every((p, j) => paysCsv[j + 1].split(',')[3] === p.tx && paysCsv[j + 1].split(',')[4] === 'landed' && paysCsv[j + 1].split(',')[5] === usd(BigInt(p.units))),
      `${daysCsv[1] ?? 'no day row'} · ${paysCsv.length - 1} payout row(s), the first ${paysCsv[1]?.split(',').slice(4).join(',') ?? '—'}`);
    // By month: the same books added up by UTC calendar month, for the accounts. This month's row is its days summed.
    const monthCsv = (await cliOut(['earnings', '--by', 'month', '--since', '400d', '--csv'])).split('\n');
    const dayRows = (await cliOut(['earnings', '--by', 'day', '--since', '400d', '--csv'])).split('\n').slice(1).filter(Boolean).map((l) => l.split(','));
    const thisMonth = todayUtc.slice(0, 7), inMonth = dayRows.filter((r) => r[0].startsWith(thisMonth));
    const toUnits = (x: string) => BigInt(Math.round(Number(x) * 1e6));
    const wantMonth = `${thisMonth},${inMonth.reduce((a, r) => a + Number(r[1]), 0)},${usd(inMonth.reduce((a, r) => a + toUnits(r[2]), 0n))},${inMonth.reduce((a, r) => a + Number(r[3]), 0)},${usd(inMonth.reduce((a, r) => a + toUnits(r[4]), 0n))}`;
    const monthText = await cliOut(['earnings', '--by', 'month']);
    check('orrery provider earnings --by month adds the books up by UTC month for the accounts, as lines and as CSV',
      inMonth.length > 0 && monthCsv[0] === 'month_utc,answers,billed_usdc,payouts,paid_out_usdc' && monthCsv[1] === wantMonth && monthText.includes('by month (UTC)') && monthText.split('\n').some((l) => l.startsWith(`${thisMonth} `)),
      `${monthCsv[1] ?? 'no month row'} from ${inMonth.length} day(s)`);
    // And `provider payouts` looks each kept payout up on chain: what the transaction put in the wallet's USDC account
    // is what the node wrote down, for every one it shows.
    const payOut = await cliOut(['payouts', '--last', '50']);
    const shownKept = kept.slice().sort((a, b) => b.at - a.at).slice(0, 50);
    const shownUnits = shownKept.reduce((a, p) => a + BigInt(p.units), 0n);
    check('orrery provider payouts checks each kept payout against the chain: every one arrived in the wallet as kept', shownKept.length > 0 && payOut.split('\n').at(-1) === `${shownKept.length} of ${shownKept.length} arrived in your wallet as kept here, $${usd(shownUnits)} in all` && shownKept.every((p) => payOut.includes(`tx ${p.tx.slice(0, 12)}…  arrived $${usd(BigInt(p.units))}`)),
      payOut.split('\n').at(-1) || 'no output');
    // Each row says what the wallet then held, from the same record; the newest is what the wallet holds now.
    const newestRow = payOut.split('\n').find((l) => l.includes(`tx ${shownKept[0]?.tx.slice(0, 12)}…`)) ?? '';
    const walletNow = await balance(wallets[i].publicKey);
    check('orrery provider payouts says what the wallet held after each payout, and the newest is what the chain holds now', shownKept.length > 0 && newestRow.endsWith(`, wallet then $${usd(walletNow)}`),
      newestRow.trim().replace(/\s{2,}/g, ' ') || 'no such row');
  }
  if (acct.settled > 0n) check(`${providerSpecs[i].name} keeps each payout it sent: they add up to what the chain says it redeemed, and its status names the last`, keptUnits === acct.settled && BigInt(keptChannels) === acct.redeems && lastKept === kept[kept.length - 1]?.tx,
    `${kept.length} payout(s) kept, $${usd(keptUnits)} over ${keptChannels} channel redeem(s); chain $${usd(acct.settled)} over ${acct.redeems}`);
}

// The node's console lists those payouts with their transactions, and the last day's total under them.
const payMod = (await import('../src/provider/payouts.ts')) as unknown as { payoutRows?: (p: unknown) => string };
const ibPage = await (await fetch(`http://127.0.0.1:${providerSpecs[1].port}/?key=${ibKey}`)).text();
const ibRows = payMod.payoutRows?.((nodes[1].status() as { payouts?: unknown }).payouts ?? null) ?? '';
const ibLastTx = readPayouts(join(WORK, 'providers', 'ironbridge', 'payouts.jsonl')).at(-1)?.tx ?? 'no payout kept';
check('the node’s console lists each payout to the wallet with its transaction, and the last day’s total', ibPage.includes('id="payouts"') && ibPage.includes('const payoutRows=') && ibRows.includes(`title="${ibLastTx}"`) && ibRows.includes('<td>last 24 h</td>'),
  ibRows.replace(/title="[^"]+"/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150) || 'no rows');
// Under the day's earnings the console says how many of the answers went out paced, from the node's own log.
{
  const e = (await (await fetch(`http://127.0.0.1:${providerSpecs[1].port}/orrery/earnings?since=24h`, { headers: { 'x-orrery-console-key': ibKey } })).json()) as { paced?: number; total?: { answers?: number } };
  const kept = readTrips(join(WORK, 'providers', 'ironbridge', 'served.jsonl')).filter((t) => Date.now() - t.at <= 86_400_000 && typeof (t as { paced?: number }).paced === 'number').length;
  check('the node console says under the day’s earnings how many answers went out paced, from the node’s own log',
    typeof e.paced === 'number' && e.paced > 0 && e.paced === kept && ibPage.includes('<p class="lede" id="paced" hidden></p>') && ibPage.includes("pc.textContent=e.paced?pacedSentence(e.paced,e.total.answers):''"),
    `earnings say ${e.paced ?? 'nothing'} paced of ${e.total?.answers ?? '?'} · the log ${kept}`);
}
// The console's header names the release the node runs, from its status, so an operator sees it without a command.
{
  const pkgVersion = (JSON.parse(readFileSync(join(ROOT, 'node/package.json'), 'utf8')) as { version: string }).version;
  const ibVersion = (nodes[1].status() as { version?: string | null }).version;
  check('a node’s console header names the release it runs, from its status',
    ibVersion === pkgVersion && ibPage.includes("hv.textContent='Provider console · orrery-node '+s.version"),
    `status says ${ibVersion ?? 'no version'}; package ${pkgVersion}`);
}
// And everything it kept, added up: what reached the wallet in all, how many payouts, since the first.
{
  const ibKept = readPayouts(join(WORK, 'providers', 'ironbridge', 'payouts.jsonl'));
  const ibSum = ibKept.reduce((a, p) => a + BigInt(p.units), 0n), ibSince = new Date(Math.min(...ibKept.map((p) => p.at))).toISOString().slice(0, 10);
  const ibAll = (nodes[1].status() as { payouts?: { all?: { units: string; count: number; since: number } } | null }).payouts?.all;
  check('a node’s status and console add up every payout it kept: what reached the wallet in all, how many, and since when',
    ibKept.length > 0 && ibAll?.units === ibSum.toString() && ibAll.count === ibKept.length && ibRows.includes(`<tr><td>in all</td><td class=go>$${usd(ibSum)}</td><td colspan=3>${ibKept.length} payout${ibKept.length === 1 ? '' : 's'} since ${ibSince}</td></tr>`),
    ibAll ? `$${usd(BigInt(ibAll.units))} in ${ibAll.count} payouts since ${new Date(ibAll.since).toISOString().slice(0, 10)} (kept: ${ibKept.length})` : 'no total in status');
}
// Each transaction there is a button that copies the whole signature, to look up on any explorer; the page links nowhere.
check('the node’s console copies each payout’s whole transaction for any explorer, and links to no other computer', ibRows.includes(`<button class=tx type=button data-tx="${ibLastTx}"`) && ibPage.includes('navigator.clipboard.writeText(tx)') && ibPage.includes('id="copied"') && !/<a\b[^>]*href="(?:https?:)?\/\//i.test(ibPage + ibRows),
  ibRows.match(/<button class=tx[^>]*>[^<]*<\/button>/)?.[0].replace(/data-tx="[^"]+"/, 'data-tx="…"') ?? 'no button');
// Each node read every payout it sent back from the chain on its own, said in its log that it arrived, and its status
// marks it for the console's "on chain" column, before anyone pressed the button below.
const arrivals = async () => providerSpecs.map((s, i) => {
  const kept = readPayouts(join(WORK, 'providers', s.name.split(' ')[0].toLowerCase(), 'payouts.jsonl'));
  const marked = ((nodes[i].status() as { payouts?: { checked?: Record<string, { units: string }> } | null }).payouts?.checked) ?? {};
  const said = (p: { units: string; tx: string }) => nodeSaid[i].find((l) => l.startsWith(`$${usd(BigInt(p.units))} arrived in your wallet: the chain's record of tx ${p.tx.slice(0, 12)}… shows it in your USDC account`));
  const told = kept.filter((p) => said(p) && marked[p.tx]?.units === p.units);
  const lastKept = kept.slice().sort((a, b) => a.at - b.at).at(-1);
  return { kept: kept.length, told: told.length, held: lastKept ? said(lastKept)?.match(/, which then held \$([0-9.]+)$/)?.[1] ?? null : null };
});
let arrived = await arrivals();
for (let t = 0; t < 20 && arrived.some((a) => a.told < a.kept); t++) {
  await new Promise((r) => setTimeout(r, 500));
  arrived = await arrivals();
}
check('each node reads every payout it sent back from the chain on its own and says it arrived in the wallet', arrived.some((a) => a.kept > 0) && arrived.every((a) => a.told === a.kept),
  arrived.map((a, i) => `${providerSpecs[i].name.split(' ')[0]} ${a.told}/${a.kept}`).join(', '));
// Kestrel's payouts also went to its notify webhook, each as the line its log said, with the amount the chain shows.
const kestrelKept = readPayouts(join(WORK, 'providers', 'kestrel', 'payouts.jsonl'));
const notices = () => hooked.filter((h) => h.path === '/hooks/kestrel' && h.body.payout);
for (let t = 0; t < 20 && notices().length < kestrelKept.length; t++) await new Promise((r) => setTimeout(r, 250));
const noticeFor = (p: { tx: string; units: string }) => notices().filter((h) => h.body.payout!.tx === p.tx);
const loggedFor = (p: { tx: string }) => nodeSaid[0].find((l) => l.includes(`tx ${p.tx.slice(0, 12)}…`) && l.includes('arrived in your wallet'));
check('a node with a notify webhook posts each payout’s arrival there, the line its log says, with the amount the chain shows', kestrelKept.length > 0
  && kestrelKept.every((p) => noticeFor(p).length === 1 && noticeFor(p)[0].body.payout!.arrived === usd(BigInt(p.units)) && noticeFor(p)[0].body.text === `${providerSpecs[0].name}: ${loggedFor(p)}` && noticeFor(p)[0].body.content === noticeFor(p)[0].body.text),
  `${notices().length} notices for ${kestrelKept.length} payouts${notices()[0] ? `: ${notices()[0].body.text!.slice(0, 96)}…` : ''}`);
// Its status, which the console and provider status read, says where notices go and that the last got through, and
// gives the webhook's host only: the rest of the address is as good as a password to post in that channel.
const kNotify = (nodes[0].status() as { notify?: { host: string; last: { what: string; status: number | null } | null } | null }).notify;
check('a node’s status says where payout notices go and that the last one got through, without the webhook’s secret path',
  kNotify?.host === new URL(HOOK).host && kNotify?.last?.what === 'payout' && kNotify?.last?.status === 200 && !JSON.stringify(nodes[0].status()).includes('/hooks/kestrel'),
  kNotify ? `${kNotify.host} · last ${kNotify.last ? `${kNotify.last.what} HTTP ${kNotify.last.status}` : 'none'}` : 'no notify in status');
// The line for each node's latest payout says what its wallet then held, from the same record: what the wallet holds now.
const heldNow = await Promise.all(providerSpecs.map((_, i) => balance(wallets[i].publicKey)));
check('each node says what its wallet held after its latest payout, and the chain agrees', arrived.some((a) => a.kept > 0) && arrived.every((a, i) => a.kept === 0 || a.held === usd(heldNow[i])),
  arrived.map((a, i) => `${providerSpecs[i].name.split(' ')[0]} said $${a.held ?? '—'}, chain $${usd(heldNow[i])}`).join(', '));
// The status the console reads carries the same figure, kept in the node's folder so a restart does not lose it.
const statusWallet = providerSpecs.map((_, i) => (nodes[i].status() as { wallet?: { units: string } | null }).wallet ?? null);
check('each node’s status carries what its wallet held after its latest payout, per the chain, for the console', arrived.some((a) => a.kept > 0) && arrived.every((a, i) => a.kept === 0 || statusWallet[i]?.units === heldNow[i].toString()),
  statusWallet.map((w, i) => `${providerSpecs[i].name.split(' ')[0]} $${w ? usd(BigInt(w.units)) : '—'}`).join(', '));
// And `provider status`, for a node on a server with no browser, says the same of the last payout.
const ironStatusText = await cliOut(['status']);
const lastPaidLine = ironStatusText.split('\n').find((l) => /^\s+last payout\s/.test(l)) ?? '';
const ironLastKept = readPayouts(join(WORK, 'providers', 'ironbridge', 'payouts.jsonl')).sort((a, b) => b.at - a.at)[0];
check('orrery provider status says the last payout arrived, once the node has read it back from the chain', !!ironLastKept && lastPaidLine.includes(`tx ${ironLastKept.tx.slice(0, 12)}…`) && lastPaidLine.endsWith('  arrived, per the chain'), lastPaidLine.trim() || 'no such line');
// And what the wallet held right after it, as the console shows it: what the chain holds in that wallet now.
const walletSaid = ironStatusText.split('\n').find((l) => /^\s+in your wallet\s/.test(l)) ?? '';
check('orrery provider status says what the wallet held after the last payout, per the chain', !!ironLastKept && walletSaid === `  in your wallet        $${usd(heldNow[1])} after the last payout, per the chain (tx ${ironLastKept.tx.slice(0, 12)}…)`, walletSaid.trim() || 'no such line');
// And this UTC month so far, for a node on a server with no browser: what its log of answers billed and what its
// payouts sent to the wallet since the 1st, in the text and in --json.
{
  const monthStart = Date.parse(`${new Date().toISOString().slice(0, 7)}-01T00:00:00Z`);
  const servedMonth = readTrips(join(WORK, 'providers', 'ironbridge', 'served.jsonl')).filter((t) => t.at >= monthStart);
  const paidMonth = readPayouts(join(WORK, 'providers', 'ironbridge', 'payouts.jsonl')).filter((p) => p.at >= monthStart);
  const billedM = usd(servedMonth.reduce((n, t) => n + BigInt(Math.round(Number(t.cost) * 1e6)), 0n)), paidM = usd(paidMonth.reduce((n, p) => n + BigInt(p.units), 0n));
  const monthSaidCli = ironStatusText.split('\n').find((l) => /^\s+this month \(UTC\)\s/.test(l)) ?? '';
  const statusJson = JSON.parse((await cliOut(['status', '--json'])) || '{}') as { month?: { answers: number; billed: string; payouts: number; paidOut: string } | null };
  check('orrery provider status says this UTC month so far: answers and billed from the node’s log, payouts and what reached the wallet',
    servedMonth.length > 0 && paidMonth.length > 0 && monthSaidCli === `  this month (UTC)      ${servedMonth.length.toLocaleString('en-US')} answers, $${billedM} billed; ${paidMonth.length} payout${paidMonth.length === 1 ? '' : 's'}, $${paidM} to your wallet`
    && statusJson.month?.answers === servedMonth.length && statusJson.month.billed === billedM && statusJson.month.payouts === paidMonth.length && statusJson.month.paidOut === paidM,
    monthSaidCli.trim() || 'no such line');
  // And what each kind of work billed: chat, embeddings (bge-m3, no output price) and reranking (listed "kind":
  // "rerank"), by the node's own listing, in the text and in --json; the kinds add up to the total.
  const ironModels = (JSON.parse(readFileSync(ironCfgPath, 'utf8')) as { models: { id: string; kind?: string; price: { output: number } }[] }).models;
  const kindOfModel = (id: string) => { const m = ironModels.find((x) => x.id === id); return m?.kind ?? (m?.price.output === 0 ? 'embeddings' : 'chat'); };
  const weekStart = Date.now() - 7 * 86_400_000;
  const servedWeek = readTrips(join(WORK, 'providers', 'ironbridge', 'served.jsonl')).filter((t) => t.at >= weekStart);
  const expectKinds = new Map<string, { answers: number; units: bigint }>();
  for (const t of servedWeek) { const k = kindOfModel(t.model); const e = expectKinds.get(k) ?? { answers: 0, units: 0n }; e.answers += 1; e.units += BigInt(Math.round(Number(t.cost) * 1e6)); expectKinds.set(k, e); }
  const kindJson = JSON.parse((await cliOut(['earnings', '--since', '7d', '--by', 'kind', '--json'])) || '{}') as { by?: string; rows?: { key: string; answers: number; billed: string }[]; total?: { billed: string } };
  const kindText = await cliOut(['earnings', '--since', '7d', '--by', 'kind']);
  const rowsOk = (kindJson.rows ?? []).length === expectKinds.size && (kindJson.rows ?? []).every((r) => expectKinds.get(r.key)?.answers === r.answers && usd(expectKinds.get(r.key)!.units) === r.billed);
  // An image model's row says how many pictures it sold and what each came to, from the node's own log of answers.
  const fluxServed = servedWeek.filter((t) => t.model === 'flux-schnell');
  const fluxImages = fluxServed.reduce((n, t) => n + Math.floor(t.outputTokens / 1000), 0);
  const fluxUnits = fluxServed.reduce((n, t) => n + BigInt(Math.round(Number(t.cost) * 1e6)), 0n);
  const earnText = await cliOut(['earnings', '--since', '7d']);
  const fluxLine = earnText.split('\n').find((l) => l.startsWith('flux-schnell'.padEnd(24))) ?? '';
  check('orrery provider earnings says how many images an image model sold and what each came to',
    fluxImages >= 4 && fluxLine.endsWith(`  (${fluxImages} images, $${usd(fluxUnits / BigInt(fluxImages))} each)`) && kindText.split('\n').some((l) => l.startsWith('image'.padEnd(24)) && l.endsWith(`  (${fluxImages} images, $${usd(fluxUnits / BigInt(fluxImages))} each)`)),
    fluxLine.replace(/\s{2,}/g, ' ') || 'no flux-schnell row');
  check('orrery provider earnings --by kind says what chat, embeddings and reranking each billed, by the node’s own listing',
    kindJson.by === 'kind' && expectKinds.has('rerank') && expectKinds.has('embeddings') && expectKinds.has('chat') && rowsOk
    && kindText.split('\n')[0].includes(', last 7d, by kind (billed') && ['chat', 'embeddings', 'rerank'].every((k) => kindText.split('\n').some((l) => l.startsWith(k.padEnd(24)))),
    (kindJson.rows ?? []).map((r) => `${r.key} ${r.answers} answers $${r.billed}`).join(' · ') || kindText.slice(0, 160));
  // The running node says the same for its console: /orrery/earnings carries the last 24 hours by kind, and the
  // console shows it under the table by model.
  const dayStartK = Date.now() - 86_400_000;
  const want24 = new Map<string, { answers: number; units: bigint }>();
  for (const t of servedWeek.filter((x) => x.at >= dayStartK)) { const k = kindOfModel(t.model); const e = want24.get(k) ?? { answers: 0, units: 0n }; e.answers += 1; e.units += BigInt(Math.round(Number(t.cost) * 1e6)); want24.set(k, e); }
  const nodeEarn = (await (await fetch(`http://127.0.0.1:${providerSpecs[1].port}/orrery/earnings?since=24h`, { headers: { 'x-orrery-console-key': ibKey } })).json()) as { kinds?: { key: string; answers: number; usd: string }[] };
  const ibPageNow = await (await fetch(`http://127.0.0.1:${providerSpecs[1].port}/?key=${ibKey}`)).text();
  check('the node’s console says what each kind of work billed in the last 24 hours, from /orrery/earnings',
    (nodeEarn.kinds ?? []).length === want24.size && want24.size >= 3 && (nodeEarn.kinds ?? []).every((k) => want24.get(k.key)?.answers === k.answers && usd(want24.get(k.key)!.units) === k.usd)
    && ibPageNow.includes('id="kinds"') && ibPageNow.includes("'By kind of work: '"),
    (nodeEarn.kinds ?? []).map((k) => `${k.key} ${k.answers} $${k.usd}`).join(' · ') || 'no kinds in /orrery/earnings');
  // And orrery provider status, for a node on a server with no browser, under its last 24 hours.
  const statusNow = await cliOut(['status']);
  const kindsSaid = statusNow.split('\n').find((l) => l.startsWith('  by kind (24 h)')) ?? '';
  const order = (nodeEarn.kinds ?? []).map((k) => `${k.key} ${k.answers.toLocaleString('en-US')}, $${k.usd}`).join(' · ');
  check('orrery provider status says the last 24 hours by kind of work under the day’s total',
    !!order && kindsSaid === `  by kind (24 h)        ${order}` && ['chat', 'embeddings', 'rerank'].every((k) => kindsSaid.includes(`${k} ${want24.get(k)?.answers}`)),
    kindsSaid.trim() || 'no by-kind line in provider status');
}
// When the UTC date moves on, the node says the day that ended in one line of its log: what it billed (its log of
// answers), what it paid out (its payouts) and what the wallet then held (the chain, which agrees now).
{
  const today = new Date().toISOString().slice(0, 10), dayStart = Date.parse(`${today}T00:00:00Z`);
  const servedToday = readTrips(join(WORK, 'providers', 'ironbridge', 'served.jsonl')).filter((t) => t.at >= dayStart);
  const paidToday = readPayouts(join(WORK, 'providers', 'ironbridge', 'payouts.jsonl')).filter((p) => p.at >= dayStart);
  const billedToday = servedToday.reduce((n, t) => n + BigInt(Math.round(Number(t.cost) * 1e6)), 0n);
  const paidUnits = paidToday.reduce((n, p) => n + BigInt(p.units), 0n);
  const before = nodeSaid[1].length;
  (nodes[1] as unknown as { booksTick?: (now: number) => void }).booksTick?.(dayStart + 86_400_000 + 1_000);
  const booksSaid = nodeSaid[1].slice(before).find((l) => l.startsWith('books for ')) ?? '';
  // Ironbridge did more than one kind of work today, so the line says what each kind billed, by its own listing.
  const ironListing = (nodes[1].cfg as { models: { id: string; kind?: string; price: { output: number } }[] }).models;
  const kindToday = new Map<string, { n: number; u: bigint }>();
  for (const t of servedToday) { const o = ironListing.find((m) => m.id === t.model); const k = o ? (o.kind ?? (o.price.output === 0 ? 'embeddings' : 'chat')) : 'chat'; const e = kindToday.get(k) ?? { n: 0, u: 0n }; e.n += 1; e.u += BigInt(Math.round(Number(t.cost) * 1e6)); kindToday.set(k, e); }
  const kindsToday = [...kindToday].sort(([ka, a], [kb, b]) => (a.u === b.u ? ka.localeCompare(kb) : a.u > b.u ? -1 : 1)).map(([k, e]) => `${k} ${e.n.toLocaleString('en-US')}, $${usd(e.u)}`).join(' · ');
  check('just after midnight UTC, the node says the day’s books in one line: billed, by kind of work, paid out, and what the wallet then held per the chain',
    kindToday.size >= 4 && booksSaid === `books for ${today} (UTC): ${servedToday.length.toLocaleString('en-US')} answer${servedToday.length === 1 ? '' : 's'}, $${usd(billedToday)} billed (by kind: ${kindsToday}); ${paidToday.length} payout${paidToday.length === 1 ? '' : 's'}, $${usd(paidUnits)} to your wallet; it held $${usd(heldNow[1])} after the last, per the chain`,
    booksSaid || 'no such line');
  // And it keeps the closed day's totals in days.jsonl, which does not roll over with the logs: a day the logs no longer
  // reach (here one kept three days back, before this rehearsal's logs begin) still shows in the books by day.
  const daysPath = join(WORK, 'providers', 'ironbridge', 'days.jsonl');
  const keptToday = existsSync(daysPath) ? readFileSync(daysPath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { day: string; answers: number; billed: string; payouts: number; paid: string }).find((d) => d.day === today) : undefined;
  // What the notify webhook gets for that day: the same line, and the kinds of work as JSON for a script.
  const noticeBody = (nodes[1] as unknown as { booksNoticeBody?: (day: string, kept: unknown) => { text: string; books: { kinds?: { kind: string; answers: number; billed: string }[] } | null } | null }).booksNoticeBody?.(today, keptToday ?? null);
  const wantKinds = [...kindToday].sort(([ka, a], [kb, b]) => (a.u === b.u ? ka.localeCompare(kb) : a.u > b.u ? -1 : 1)).map(([k, e]) => ({ kind: k, answers: e.n, billed: usd(e.u) }));
  check('the notify webhook gets the day’s books with what each kind of work billed, as JSON a script can read',
    !!noticeBody && noticeBody.text === `${providerSpecs[1].name}: ${booksSaid}` && JSON.stringify(noticeBody.books?.kinds) === JSON.stringify(wantKinds),
    noticeBody ? `books.kinds: ${(noticeBody.books?.kinds ?? []).map((k) => `${k.kind} ${k.answers} $${k.billed}`).join(' · ') || 'none'}` : 'no booksNoticeBody on the node');
  const oldDay = new Date(dayStart - 3 * 86_400_000).toISOString().slice(0, 10);
  appendFileSync(daysPath, `${JSON.stringify({ day: oldDay, answers: 41, billed: '123456', payouts: 2, paid: '120000' })}\n`);
  const weekBooks = await fetch(`http://127.0.0.1:${providerSpecs[1].port}/orrery/books?since=7d`, { headers: { 'x-orrery-console-key': ibKey } }).then((r) => r.json()).catch(() => null) as { rows?: { day: string; answers: number; billed: string; paid: string }[] } | null;
  const oldRow = weekBooks?.rows?.find((r) => r.day === oldDay);
  check('the node keeps each closed day’s totals, and the books by day show a day its rolled-over logs no longer hold',
    !!keptToday && keptToday.answers === servedToday.length && keptToday.billed === billedToday.toString() && keptToday.payouts === paidToday.length && keptToday.paid === paidUnits.toString()
    && !!oldRow && oldRow.answers === 41 && oldRow.billed === '0.123456' && oldRow.paid === '0.120000',
    `${keptToday ? `kept ${keptToday.day}: ${keptToday.answers} answers, ${keptToday.payouts} payouts` : 'nothing kept'} · ${oldRow ? `${oldRow.day} from days.jsonl: ${oldRow.answers} answers` : 'no old day shown'}`);
  // Under the books the console says this UTC month so far: every day of the month the node has, kept days included.
  const yearBooks = await fetch(`http://127.0.0.1:${providerSpecs[1].port}/orrery/books?since=400d`, { headers: { 'x-orrery-console-key': ibKey } }).then((r) => r.json()).catch(() => null) as { rows?: { day: string; answers: number; billed: string; payouts: number; paid: string }[] } | null;
  const monthKey = today.slice(0, 7), monthDays = (yearBooks?.rows ?? []).filter((r) => r.day.startsWith(monthKey));
  const mo = (weekBooks as { month?: { day: string; answers: number; billed: string; payouts: number; paid: string; line: string } } | null)?.month;
  const sumUnits = (k: 'billed' | 'paid') => monthDays.reduce((a, r) => a + BigInt(Math.round(Number(r[k]) * 1e6)), 0n);
  check('the node’s console says this UTC month so far under its books: every day of the month it has, kept days included',
    !!mo && mo.day === monthKey && monthDays.length > 0 && mo.answers === monthDays.reduce((a, r) => a + r.answers, 0) && mo.billed === usd(sumUnits('billed')) && mo.payouts === monthDays.reduce((a, r) => a + r.payouts, 0) && mo.paid === usd(sumUnits('paid'))
    && mo.line.endsWith(`so far (UTC): ${mo.answers.toLocaleString('en-US')} answer${mo.answers === 1 ? '' : 's'}, $${mo.billed} billed; ${mo.payouts} payout${mo.payouts === 1 ? '' : 's'}, $${mo.paid} paid out to your wallet`)
    && ibPage.includes('id="month"'),
    mo?.line ?? 'no month in /orrery/books');
  // And the month as a card the operator can save and post: the console's own drawing code, run on a canvas that
  // records what it writes, with this node's books and name, must write what the books say.
  const { runInNewContext } = await import('node:vm');
  const cardSrc = ibPage.includes('function drawCard(m,node)') ? ibPage.slice(ibPage.indexOf('function drawCard(m,node)'), ibPage.indexOf("\ndocument.getElementById('cardsave')")) : '';
  const written: string[] = [];
  const ctx = new Proxy({ fillText: (t: string) => { written.push(t); }, measureText: (t: string) => ({ width: t.length * 15.6 }) } as Record<string, unknown>, { get: (o, k) => (k in o ? o[k as string] : () => {}), set: (o, k, v) => { o[k as string] = v; return true; } });
  const ibName = ((await (await fetch(`http://127.0.0.1:${providerSpecs[1].port}/orrery/status`, { headers: { 'x-orrery-console-key': ibKey } })).json()) as { name?: string }).name ?? '';
  if (cardSrc && mo) runInNewContext(`let cardMonth='';${cardSrc};drawCard(M,N)`, { M: mo, N: ibName, document: { documentElement: {}, getElementById: () => ({ width: 2400, height: 1260, getContext: () => ctx }) }, getComputedStyle: () => ({ getPropertyValue: () => '' }), Number, Date });
  const plural = (n: number, w: string) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`;
  check('the node’s console draws this month as a card to save and post: what landed in the wallet, from how many payouts and answers, from its own books',
    !!mo && mo.payouts > 0 && ibPage.includes('id="cardsave"') && written.includes(`orrery node · ${ibName}`) && written.includes(`$${mo.paid}`)
    && written.includes(`paid out to my wallet in ${plural(mo.payouts, 'payout')}, for ${plural(mo.answers, 'answer')}`) && written.includes(`each answer paid on its own, $${mo.billed} billed`) && written.includes('0% taken in between'),
    written.length ? written.slice(0, 4).join(' | ') : 'no card drawn');
  // When a month ends the node also says the month in one line of its log (and to its notify webhook): its days added
  // up, kept days included. The clock is moved to the month's last day and on past midnight, then put back.
  const ib = nodes[1] as unknown as { booksTick?: (now: number) => void; booksDay?: string };
  const [yy, mm] = today.split('-').map(Number), nextFirst = Date.UTC(yy, mm, 1), lastDay = new Date(nextFirst - 1).toISOString().slice(0, 10);
  const monthRows = ((await fetch(`http://127.0.0.1:${providerSpecs[1].port}/orrery/books?since=400d`, { headers: { 'x-orrery-console-key': ibKey } }).then((r) => r.json()).catch(() => null)) as { rows?: { day: string; answers: number; billed: string; payouts: number; paid: string }[] } | null)?.rows?.filter((r) => r.day.startsWith(monthKey)) ?? [];
  const mAnswers = monthRows.reduce((a, r) => a + r.answers, 0), mPayouts = monthRows.reduce((a, r) => a + r.payouts, 0);
  const mUnits = (k: 'billed' | 'paid') => usd(monthRows.reduce((a, r) => a + BigInt(Math.round(Number(r[k]) * 1e6)), 0n));
  const monthName = new Date(`${monthKey}-01T00:00:00Z`).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const heldDay = ib.booksDay, saidBefore = nodeSaid[1].length;
  ib.booksDay = lastDay;
  ib.booksTick?.(nextFirst + 1_000);
  ib.booksDay = heldDay;
  const monthSaid = nodeSaid[1].slice(saidBefore).find((l) => l.startsWith(`books for ${monthName}`)) ?? '';
  check('when a UTC month ends the node says the month in one line of its log: answers, billed, payouts and what was paid out to the wallet',
    mAnswers > 0 && monthSaid === `books for ${monthName} (UTC): ${mAnswers.toLocaleString('en-US')} answer${mAnswers === 1 ? '' : 's'}, $${mUnits('billed')} billed; ${mPayouts} payout${mPayouts === 1 ? '' : 's'}, $${mUnits('paid')} paid out to your wallet`,
    monthSaid || `no month line (books for the month: ${mAnswers} answers)`);
}
// Kestrel has a notify webhook: past midnight UTC the same line goes there too, with the day's totals beside it.
{
  const today = new Date().toISOString().slice(0, 10), dayStart = Date.parse(`${today}T00:00:00Z`);
  const servedToday = readTrips(join(WORK, 'providers', 'kestrel', 'served.jsonl')).filter((t) => t.at >= dayStart);
  const before = nodeSaid[0].length;
  (nodes[0] as unknown as { booksTick?: (now: number) => void }).booksTick?.(dayStart + 86_400_000 + 1_000);
  const said = nodeSaid[0].slice(before).find((l) => l.startsWith('books for ')) ?? '';
  const booksNotices = () => hooked.filter((h) => h.path === '/hooks/kestrel' && (h.body as { books?: unknown }).books);
  for (let t = 0; t < 20 && !booksNotices().length; t++) await new Promise((r) => setTimeout(r, 250));
  const got = booksNotices()[0]?.body as { text?: string; content?: string; books?: { day: string; answers: number } } | undefined;
  check('just after midnight UTC, a node with a notify webhook posts the day’s books there, the line its log says',
    !!said && booksNotices().length === 1 && got?.text === `${providerSpecs[0].name}: ${said}` && got?.content === got?.text && got?.books?.day === today && got?.books?.answers === servedToday.length,
    got?.text?.slice(0, 120) ?? (said ? 'said in the log, nothing posted' : 'no books line'));
}
// Its "check against the chain" reads each listed payout's transaction from the chain: what reached the wallet is what
// the node kept, and the line under the table says so. Without the console key it is not there.
const ibKept = readPayouts(join(WORK, 'providers', 'ironbridge', 'payouts.jsonl')).sort((a, b) => b.at - a.at).slice(0, 12);
const ibCheck = await fetch(`http://127.0.0.1:${providerSpecs[1].port}/orrery/payouts/check`, { headers: { 'x-orrery-console-key': ibKey } }).then((r) => (r.ok ? r.json() : null)).catch(() => null) as { rows?: { tx: string; state: string; units: string | null }[]; line?: string | null } | null;
const ibCheckNoKey = await fetch(`http://127.0.0.1:${providerSpecs[1].port}/orrery/payouts/check`).then((r) => r.status).catch(() => 0);
const ibKeptUnits = ibKept.reduce((a, p) => a + BigInt(p.units), 0n);
check('the node’s console checks each payout against the chain: every one arrived in the wallet as kept, and only with the key', ibKept.length > 0 && ibCheckNoKey === 404
  && ibCheck?.rows?.length === ibKept.length && ibCheck.rows.every((r, j) => r.tx === ibKept[j].tx && r.state === 'landed' && r.units === ibKept[j].units)
  && ibCheck.line === `${ibKept.length} of ${ibKept.length} arrived in your wallet as kept here, $${usd(ibKeptUnits)} in all`,
  ibCheck?.line ?? `no answer (without the key: ${ibCheckNoKey})`);
// The console's week of books comes from the node's files: today's row is what its log billed and its payouts sent
// today, only with the key. And the console's two-second polling reads the listing from the chain at most once a minute.
{
  const day = new Date().toISOString().slice(0, 10), start = Date.parse(`${day}T00:00:00Z`);
  const books = await fetch(`http://127.0.0.1:${providerSpecs[1].port}/orrery/books?since=7d`, { headers: { 'x-orrery-console-key': ibKey } }).then((r) => (r.ok ? r.json() : null)).catch(() => null) as { rows?: { day: string; answers: number; billed: string; payouts: number; paid: string }[] } | null;
  const booksNoKey = await fetch(`http://127.0.0.1:${providerSpecs[1].port}/orrery/books`).then((r) => r.status).catch(() => 0);
  const servedToday = readTrips(join(WORK, 'providers', 'ironbridge', 'served.jsonl')).filter((t) => t.at >= start);
  const paidToday = readPayouts(join(WORK, 'providers', 'ironbridge', 'payouts.jsonl')).filter((p) => p.at >= start);
  const row = books?.rows?.find((r) => r.day === day);
  check('the node’s console shows its books by day, from its own files, and only with the key', booksNoKey === 404 && !!row && row.answers === servedToday.length
    && row.billed === usd(servedToday.reduce((s, t) => s + BigInt(Math.round(Number(t.cost) * 1e6)), 0n)) && row.payouts === paidToday.length && row.paid === usd(paidToday.reduce((s, p) => s + BigInt(p.units), 0n)),
    row ? `${row.day}: ${row.answers} answers, $${row.billed} billed, ${row.payouts} payouts, $${row.paid} paid out` : `no row (without the key: ${booksNoKey})`);
  // The console's "Download CSV" link: the same rows as a file, from the node, only with the key.
  const csvRes = await fetch(`http://127.0.0.1:${providerSpecs[1].port}/orrery/books?since=90d&format=csv&key=${ibKey}`).catch(() => null);
  const csvText = csvRes?.ok ? await csvRes.text() : '';
  const csvNoKey = await fetch(`http://127.0.0.1:${providerSpecs[1].port}/orrery/books?format=csv`).then((r) => r.status).catch(() => 0);
  check('the node’s console downloads its books as a CSV file, only with the key', csvNoKey === 404 && csvRes?.headers.get('content-type')?.startsWith('text/csv') === true && csvRes.headers.get('content-disposition') === 'attachment; filename="orrery-books.csv"'
    && csvText.split('\n')[0] === 'day_utc,answers,billed_usdc,payouts,paid_out_usdc' && !!row && csvText.split('\n')[1] === `${row.day},${row.answers},${row.billed},${row.payouts},${row.paid}`,
    csvText.split('\n')[1] ?? `no file (without the key: ${csvNoKey})`);
  const conn = nodes[1].conn as unknown as { getAccountInfo: (...a: unknown[]) => Promise<unknown> };
  const real = conn.getAccountInfo.bind(conn);
  const balanceConn = nodes[1].conn as unknown as { getBalance: (...a: unknown[]) => Promise<unknown> };
  const realBalance = balanceConn.getBalance.bind(balanceConn);
  let reads = 0, refreshes = 0;
  conn.getAccountInfo = (...a: unknown[]) => { reads++; return real(...a); };
  balanceConn.getBalance = (...a: unknown[]) => { refreshes++; return realBalance(...a); };
  let lastEarn: { fees?: { line: string; low: boolean } | null } | null = null;
  for (let k = 0; k < 5; k++) lastEarn = await fetch(`http://127.0.0.1:${providerSpecs[1].port}/orrery/earnings?since=24h`, { headers: { 'x-orrery-console-key': ibKey } }).then((r) => r.json()).catch(() => null);
  conn.getAccountInfo = real;
  balanceConn.getBalance = realBalance;
  check('the console polling the node’s earnings reads the chain at most once a minute', refreshes <= 1 && reads <= 2 * refreshes, `${refreshes} refresh${refreshes === 1 ? '' : 'es'}, ${reads} account read${reads === 1 ? '' : 's'} for 5 polls`);
  // The fee money the node key has for payouts, as the console shows it: the key's balance on chain now.
  const { feesLine } = (await import('../src/provider/node.ts')) as unknown as { feesLine: (o: { lamports: number; openingRent: number | null; nodeKey: string }) => string };
  const keyLamports = (await realBalance(nodes[1].node.publicKey)) as number;
  const expectedFees = feesLine({ lamports: keyLamports, openingRent: null, nodeKey: nodes[1].node.publicKey.toBase58() });
  check('the node’s console says how much fee money its key has for payouts, from the chain', lastEarn?.fees?.line === expectedFees && lastEarn.fees.low === false, lastEarn?.fees?.line ?? 'no fee line');
}

const iron = nodes[1];
const ironCh = channels.get(iron.pda.toBase58())!;
const before = await balance(user.publicKey);
const vaultBefore = (await getAccount(conn, pda.ata(new PublicKey(ironCh.channel), usdc))).amount;
await sendAndConfirmTransaction(conn, new Transaction().add(ins.closeChannel(iron.node.publicKey, wallets[1].publicKey, new PublicKey(ironCh.channel), user.publicKey, usdc)), [iron.node]);
const after = await balance(user.publicKey);
check('a provider releasing its channel sends the rest straight back to the user', after - before === vaultBefore, `refund $${usd(vaultBefore)}`);
// The node no longer has that channel. Once its own record of it is past its 30 seconds, it says so; the router's
// next request to it must go through on a fresh channel, not fail until the router's own check comes round.
const ironLedger = (iron as unknown as { ledger: Map<string, { checkedAt: number }> }).ledger.get(ironCh.channel);
if (ironLedger) ironLedger.checkedAt = 0;
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
const afterRelease = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-provider': iron.pda.toBase58(), 'x-orrery-patience': '0' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hello.' }] }) });
const afterReleaseSaid = await afterRelease.text();
const freshCh = channels.get(iron.pda.toBase58())?.channel ?? '';
const freshOnChain = freshCh ? !!(await conn.getAccountInfo(new PublicKey(freshCh))) : false;
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
check('after a node releases a router’s channel, the next request to it goes through on a fresh channel', afterRelease.status === 200 && freshCh !== ironCh.channel && freshOnChain, `${afterRelease.status}${afterRelease.status === 200 ? '' : ` (${afterReleaseSaid.slice(0, 120)})`} · channel ${ironCh.channel.slice(0, 6)} released → ${freshCh === ironCh.channel ? 'still the released one' : `${freshCh.slice(0, 6)}, ${freshOnChain ? 'on chain' : 'not on chain'}`}`);

let inVaults = 0n;
for (const c of channels.list()) {
  const info = await conn.getAccountInfo(new PublicKey(c.channel));
  if (!info) continue;
  inVaults += (await getAccount(conn, pda.ata(new PublicKey(c.channel), usdc))).amount;
  decodeChannel(info.data);
}
const userNow = await balance(user.publicKey);
check('no fee in the program: user + providers + open deposits = 100 USDC', userNow + paidTotal + inVaults === 100n * USD, `user $${usd(userNow, 4)} · providers $${usd(paidTotal, 4)} · deposits $${usd(inVaults, 4)}`);
const cfg = decodeConfig((await conn.getAccountInfo(pda.config()))!.data);
check('program totals agree', cfg.settled === paidTotal && cfg.providers === BigInt(providerSpecs.length) && cfg.bondMint.equals(orey), `settled $${usd(cfg.settled)} · ${cfg.channels} channels`);

console.log('\nmany channels');
const vaultNode = nodes[2];
const extraChannels: string[] = [];
for (let i = 0; i < 3; i++) {
  const w = Keypair.generate();
  await fund(w.publicKey, 2);
  const ata = await getOrCreateAssociatedTokenAccount(conn, admin, usdc, w.publicKey);
  await mintTo(conn, admin, usdc, ata.address, admin, USD);
  const c = new Channels(conn, w, Keypair.generate(), usdc, join(WORK, `home/extra-${i}.json`), { deposit: USD / 10n, topUpBelow: 0n, dailyCap: USD });
  const st = await c.ensure(vaultNode.pda.toBase58(), 1n);
  const v = c.settle(vaultNode.pda.toBase58(), { requestId: `extra-${i}`, model: 'qwen3-32b', inputTokens: 1, outputTokens: 1, cost: 5n });
  await fetch(`http://127.0.0.1:${providerSpecs[2].port}/orrery/voucher`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ channel: st.channel, voucher: v }) });
  extraChannels.push(st.channel);
}
await sendAndConfirmTransaction(conn, new Transaction().add(ins.closeChannel(vaultNode.node.publicKey, wallets[2].publicKey, new PublicKey(extraChannels[0]), (decodeChannel((await conn.getAccountInfo(new PublicKey(extraChannels[0])))!.data)).payer, usdc)), [vaultNode.node]);
const extraRedeemed = await vaultNode.redeemDue(1n);
check('a provider with many channels redeems them in transactions that fit, skipping one that closed', extraRedeemed.length === 2 && extraRedeemed.every((d) => d.amount === 5n) && new Set(extraRedeemed.map((d) => d.tx)).size === 1, `${extraRedeemed.length} channels in ${new Set(extraRedeemed.map((d) => d.tx)).size} tx`);

// A node operator's own readiness check, run on two of the rehearsal's nodes.
const { providerCheck, renderCheck } = await import('../src/provider/check.ts');
const ironCheck = await providerCheck(iron);
const haloCheck = await providerCheck(nodes[3]);
const hellosBefore = hooked.filter((h) => h.body.payout === null).length;
const kestrelNotify = (await providerCheck(nodes[0])).find((l) => l.what === 'payout notices');
const hello = hooked.filter((h) => h.body.payout === null).slice(hellosBefore);
check('provider check sends the notify webhook one test notice and says it got through', kestrelNotify?.ok === true && hello.length === 1 && hello[0].path === '/hooks/kestrel' && !!hello[0].body.text?.startsWith(`${providerSpecs[0].name}: orrery provider check says hello`),
  kestrelNotify ? `${kestrelNotify.ok ? '✓' : '✗'} ${kestrelNotify.detail}` : 'no payout notices line');
console.log(renderCheck('Ironbridge Compute', ironCheck).split('\n').map((l) => `    ${l}`).join('\n'));
console.log(renderCheck('Halo Compute', haloCheck).split('\n').map((l) => `    ${l}`).join('\n'));
const lineOf = (ls: { what: string; ok: boolean | null; detail: string }[], w: string) => ls.find((l) => l.what === w);
// Where each price stands: read from the same listings a router on this cluster reads, Ironbridge against the
// others, and Halo's one model, which nobody else lists.
const priceSight = new Registry(conn, { allowDev: true, measurements: [] });
await priceSight.refresh();
const { compare: comparePrices } = await import('../src/provider/compare.ts');
const ironStands = comparePrices(iron.cfg.models.map((m) => ({ id: m.id, price: m.price })), priceSight.usable(), iron.pda.toBase58()).slice(0, 4);
const ironPrices = lineOf(ironCheck, 'prices')?.detail ?? '';
const haloPrices = lineOf(haloCheck, 'prices')?.detail ?? '';
check('orrery provider check says where each model’s price stands among the other listings of it, and points to provider price when some list it cheaper',
  haloPrices === 'a 2,000-in / 500-out request: gemma-3-27b listed by no other node' && ironStands.length > 0 && ironStands.every((r) => ironPrices.includes(!r.others ? `${r.model} listed by no other node` : !r.cheaper ? `${r.model} the cheapest of ${r.others + 1}` : r.others === 1 ? `${r.model} at $${usd(r.myCost)}, the one other listing cheaper at $${usd(r.lowestCost!)}` : `${r.model} at $${usd(r.myCost)}, ${r.cheaper} of ${r.others} other listings cheaper`)) && ironPrices.endsWith('orrery provider price suggests prices under the cheapest') === ironStands.some((r) => r.cheaper > 0),
  ironPrices.slice(0, 200) || 'no prices line');
// An image model and a speech model are compared on a request of their own kind, not on chat's 2,000 in / 500 out.
const compareSaid = await cliOut(['compare']);
const cmpLine = (id: string) => compareSaid.split('\n').find((l) => l.startsWith(id.padEnd(26))) ?? '';
const fluxTypical = usd(costOf({ input: 100_000, output: 3_000_000 }, 13, 1_000)), kokoroTypical = usd(costOf({ input: 1_000_000, output: 0 }, 250, 0));
check('orrery provider compare prices an image model on one image and a speech model on 1,000 characters, and leaves the node’s own listing out of the others',
  cmpLine('flux-schnell').endsWith(`$${fluxTypical}   an image: nobody else lists it: you would be the only one`) && cmpLine('kokoro-82m').endsWith(`$${kokoroTypical}   per 1,000 characters: nobody else lists it: you would be the only one`)
  && compareSaid.split('\n')[0].endsWith('; an image model on one image, a speech model on 1,000 characters'),
  `${cmpLine('flux-schnell').replace(/\s{2,}/g, ' ') || 'no flux-schnell row'} · ${cmpLine('kokoro-82m').replace(/\s{2,}/g, ' ').slice(-70)}`);
// Registering from the command line with a wallet that has no SOL: stopped before anything is sent, with what a
// listing takes, and the size the rent is worked out from is the size of a real listing.
const brokeDir = join(WORK, 'providers', 'broke');
mkdirSync(brokeDir, { recursive: true });
const brokeWallet = Keypair.generate();
writeFileSync(join(brokeDir, 'wallet.json'), JSON.stringify(Array.from(brokeWallet.secretKey)));
writeFileSync(join(brokeDir, 'provider.json'), JSON.stringify({ ...nodes[1].cfg, name: 'Broke Node', listen: 17289, publicUrl: 'https://gpu.example.org', wallet: join(brokeDir, 'wallet.json'), dataDir: brokeDir, burn: undefined, authority: undefined }));
const brokeOut = await new Promise<{ code: number | null; text: string }>((done) => { let text = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'register', '--config', join(brokeDir, 'provider.json'), '--rpc', RPC], { stdio: ['ignore', 'pipe', 'pipe'] }); pc.stdout!.on('data', (c) => (text += c)); pc.stderr!.on('data', (c) => (text += c)); pc.on('exit', (code) => done({ code, text })); });
const brokeListed = await conn.getAccountInfo(pda.provider(brokeWallet.publicKey));
// Started anyway, a node that is not listed says so once it is up: no router can find it, and it would wait in silence.
const startedUnlisted = await new Promise<string>((done) => { let text = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'start', '--config', join(brokeDir, 'provider.json'), '--rpc', RPC], { stdio: ['ignore', 'pipe', 'pipe'] }); pc.stdout!.on('data', (c) => { text += c; if (/\n(next|ready)[: ]/.test(`\n${text}`)) pc.kill(); }); const t = setTimeout(() => pc.kill(), 25_000); pc.on('exit', () => { clearTimeout(t); done(text); }); });
// A monitor runs the check with --json and reads the exit code: a node that is not ready has to say so there too.
const checkJson = await new Promise<{ code: number | null; text: string }>((done) => { let text = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'check', '--json', '--config', join(brokeDir, 'provider.json'), '--rpc', RPC], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (text += c)); pc.on('exit', (code) => done({ code, text })); });
const checkJsonLines = (() => { try { return JSON.parse(checkJson.text) as { ok: boolean | null; what: string }[]; } catch { return null; } })();
// Before it lists, the operator is told what a listing costs on this cluster: the rent for an account that size.
const unlistedLine = (checkJsonLines ?? []).find((l) => l.what === 'listing') as { detail?: string } | undefined;
const listingRent = await conn.getMinimumBalanceForRentExemption((await conn.getAccountInfo(nodes[1].pda))!.data.length);
check('orrery provider check says what listing will cost, from the rent on the cluster it is talking to', new RegExp(`takes about ${((listingRent + 10_000) / 1e9).toFixed(4).replace('.', '\\.')} SOL once`).test(unlistedLine?.detail ?? ''), (unlistedLine?.detail ?? 'no listing line').slice(-90));
check('orrery provider check --json exits 1 for a node that is not ready, with the lines as JSON', checkJson.code === 1 && Array.isArray(checkJsonLines) && checkJsonLines.some((l) => l.what === 'listing' && l.ok === false), `exit ${checkJson.code} · ${Array.isArray(checkJsonLines) ? `${checkJsonLines.filter((l) => l.ok === false).length} of ${checkJsonLines.length} lines failing` : 'output is not JSON'}`);
check('orrery provider start says what is left before the node earns: one that is not listed yet does not wait in silence', /\nnext: list the node on chain: orrery provider register --config /.test(`\n${startedUnlisted}`), (startedUnlisted.split('\n').find((l) => /^(next|ready)/.test(l)) ?? 'started without a word about it').slice(0, 150));
const realListingBytes = (await conn.getAccountInfo(nodes[1].pda))!.data.length;
const { LISTING_BYTES: listingBytes } = (await import('../src/provider/check.ts')) as unknown as { LISTING_BYTES?: number };
check('orrery provider register stops before sending when the wallet cannot pay for the listing, and says how much it takes', brokeOut.code === 1 && /has 0\.0000 SOL\. Listing a node takes about 0\.00\d+ SOL, once/.test(brokeOut.text) && !brokeListed && listingBytes === realListingBytes, `exit ${brokeOut.code} · ${brokeOut.text.trim().split('\n').pop()?.replace(brokeWallet.publicKey.toBase58(), '<wallet>').slice(0, 150) ?? 'nothing printed'} · a real listing is ${realListingBytes} bytes, the rent is worked out for ${listingBytes ?? 'no size'}`);
// The check ends with the one next thing to do. Halo's model server is off; that comes before anything else.
const { nextStep: nextOf } = (await import('../src/provider/check.ts')) as unknown as { nextStep?: (ls: unknown[], at: { config: string; publicUrl: string; nodeKey: string }) => string };
const haloNext = nextOf?.(haloCheck, { config: 'provider.json', publicUrl: nodes[3].cfg.publicUrl, nodeKey: nodes[3].node.publicKey.toBase58() }) ?? 'no next step';
check('orrery provider check ends with the one next thing to do', /^next: start your model server: /.test(haloNext), haloNext.slice(0, 140));
const ironFolder = lineOf(ironCheck, 'data folder');
check('orrery provider check says where the node keeps what it is owed and has not redeemed, and how much is there', ironFolder?.ok === true && ironFolder.detail.includes(join(WORK, 'providers')) && /\$\d+\.\d{6} waiting there/.test(ironFolder.detail), ironFolder?.detail ?? 'no such line');
const ironModelTest = lineOf(ironCheck, 'model test');
check('orrery provider check sends each listed model one small request, straight to the model server, and says it answered', ironModelTest?.ok === true && /answered a test request in \d+ ms/.test(ironModelTest.detail) && !lineOf(haloCheck, 'model test'), ironModelTest ? ironModelTest.detail.slice(0, 150) : 'the check does not test the models');
check('orrery provider check tells an operator whether the node is ready to earn', lineOf(ironCheck, 'model server')?.ok !== false && lineOf(ironCheck, 'listing')?.ok === true && lineOf(ironCheck, 'node key')?.ok === true && !!lineOf(ironCheck, 'burn pledge') && lineOf(haloCheck, 'model server')?.ok === false, `Ironbridge: ${ironCheck.filter((l) => l.ok === true).length} ready, ${ironCheck.filter((l) => l.ok === false).length} to fix · Halo (model server stopped): ${lineOf(haloCheck, 'model server')?.detail}`);

// The same check, from behind a front that drops the signed flag from /v1/wire the way a hosting platform could: the
// operator is told, since from then on new routers send that node the channel in headers.
const stripFront = createHttpServer((req, res) => {
  const out = httpRequest({ host: '127.0.0.1', port: providerSpecs[1].port, path: req.url, method: req.method, headers: req.headers }, (r) => {
    if (req.url !== '/v1/wire') {
      res.writeHead(r.statusCode ?? 502, r.headers);
      r.pipe(res);
      return;
    }
    let raw = '';
    r.on('data', (c: Buffer) => (raw += c.toString('utf8')));
    r.on('end', () => {
      const j = JSON.parse(raw) as Record<string, unknown>;
      delete j.insideSig;
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(j));
    });
  });
  out.on('error', () => res.writeHead(502).end());
  req.pipe(out);
});
await new Promise<void>((done) => stripFront.listen(0, '127.0.0.1', () => done()));
const behindStrip = Object.assign(Object.create(iron) as typeof iron, { cfg: { ...iron.cfg, publicUrl: `http://127.0.0.1:${(stripFront.address() as { port: number }).port}` } });
const stripCheck = await providerCheck(behindStrip);
// provider check reads the price list from the public address, as a router does, and fails the way a router would.
const behindStale = Object.assign(Object.create(iron) as typeof iron, { cfg: { ...iron.cfg, publicUrl: `http://127.0.0.1:${stalePort}` } });
const staleCheck = await providerCheck(behindStale);
staleNode.close();
check('orrery provider check fetches the price list a router would read, and fails when the public address serves another than the chain has', lineOf(staleCheck, 'manifest')?.ok === false && /is not the one on chain, so routers refuse this node/.test(lineOf(staleCheck, 'manifest')?.detail ?? '') && lineOf(ironCheck, 'manifest') === undefined && staleOwnCheck === '1', (lineOf(staleCheck, 'manifest')?.detail ?? 'no manifest line').replace(/http:\/\/127\.0\.0\.1:\d+/, '<node>').slice(0, 130));
stripFront.close();
const wireDirect = lineOf(ironCheck, 'wire key'), wireStripped = lineOf(stripCheck, 'wire key');
const haloWire = lineOf(haloCheck, 'wire key');
check('orrery provider check says whether payment inside is listed in the price list on chain, and how to list it', /listed in your price list on chain/.test(haloWire?.detail ?? '') && /paymentInside/.test(wireDirect?.detail ?? ''), `Halo: ${haloWire?.detail ?? 'no line'} · Ironbridge: ${wireDirect?.detail ?? 'no line'}`);
check('orrery provider check reads the node’s wire key from its public address as routers do, and says when something in front drops the signed flag', wireDirect?.ok === true && wireStripped?.ok === false && /drops/.test(wireStripped.detail), `direct: ${wireDirect?.detail ?? 'no such line'} · behind a front that drops it: ${wireStripped?.detail ?? 'no such line'}`);

// Burn on every answer: Ironbridge pledged 25% of what it redeems. A local desk stands in for the market (the admin
// sells the stand-in token at 2,500 per USDC in one transaction both sign); the burn itself is a real token burn.
const ironWallet = wallets[1];
const ironOrey = await getOrCreateAssociatedTokenAccount(conn, admin, orey, ironWallet.publicKey);
const ironUsdc = await getOrCreateAssociatedTokenAccount(conn, admin, usdc, ironWallet.publicKey);
const adminUsdc = await getOrCreateAssociatedTokenAccount(conn, admin, usdc, admin.publicKey);
iron.burnHooks = {
  swap: async (u) => {
    const tokens = u * 2_500n;
    const tx = await sendAndConfirmTransaction(conn, new Transaction().add(createTransferInstruction(ironUsdc.address, adminUsdc.address, ironWallet.publicKey, u), createTransferInstruction(adminOrey.address, ironOrey.address, admin.publicKey, tokens)), [ironWallet, admin]);
    return { tx, tokens };
  },
  burn: splBurner(conn, ironWallet, orey, 6),
};
const supplyBefore = BigInt((await conn.getTokenSupply(orey)).value.amount);
const ironSettled = decodeProvider((await conn.getAccountInfo(iron.pda))!.data).settled;
const burnReceipt = await iron.burnDue();
const supplyAfter = BigInt((await conn.getTokenSupply(orey)).value.amount);
const burnsServed = (await (await fetch(`http://127.0.0.1:${providerSpecs[1].port}/orrery/burns`)).json()) as { share: number; spent: string; burned: string; receipts: { burnTx: string }[] };
const burnTxInfo = burnReceipt ? await conn.getParsedTransaction(burnReceipt.burnTx, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 }) : null;
const burnIx = burnTxInfo?.transaction.message.instructions.find((i) => 'parsed' in i && i.parsed?.type === 'burnChecked') as { parsed: { info: { mint: string; authority: string; tokenAmount: { amount: string } } } } | undefined;
const pledged = (ironSettled * 2_500n) / 10_000n;
check('a node that pledged a share of what it redeems buys the network token and burns it, and the supply on chain drops by exactly that', !!burnReceipt && BigInt(burnReceipt.usdc) === pledged && supplyBefore - supplyAfter === BigInt(burnReceipt.burned) && burnIx?.parsed.info.mint === orey.toBase58() && burnIx.parsed.info.authority === ironWallet.publicKey.toBase58() && BigInt(burnIx.parsed.info.tokenAmount.amount) === BigInt(burnReceipt.burned) && burnsServed.share === 2_500 && burnsServed.receipts.length === 1 && (await iron.burnDue()) === null, burnReceipt ? `Ironbridge redeemed $${usd(ironSettled)}, pledged 25% → spent $${usd(pledged)}, burned ${(Number(burnReceipt.burned) / 1e6).toLocaleString('en-US')} tokens · supply ${(Number(supplyBefore) / 1e6).toLocaleString('en-US')} → ${(Number(supplyAfter) / 1e6).toLocaleString('en-US')} · burn tx ${burnReceipt.burnTx.slice(0, 12)}…` : 'no burn');

await registry.refresh();
await registry.checkBurns(usdc, orey);
const ironSeen = registry.entries.get(iron.pda.toBase58())?.burn;
check('the router verifies a node’s burns on chain itself and scores the pledge as kept', !!ironSeen && !!burnReceipt && ironSeen.share === 2_500 && ironSeen.burned === BigInt(burnReceipt.burned) && ironSeen.spent === pledged && ironSeen.kept === 1 && ironSeen.receipts === 1, ironSeen ? `router read 1 receipt, checked the buy and the burn on chain: $${usd(ironSeen.spent)} spent of $${usd(pledged)} pledged, ${ironSeen.burned} token units burned, pledge kept ${(ironSeen.kept * 100).toFixed(0)}%` : 'nothing verified');
const burnAsk = (model: string) => fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, max_tokens: 32, messages: [{ role: 'user', content: 'Say hello.' }] }) });
const viaBurn = await burnAsk('llama-3.3-70b:burn');
const viaBurnJ = (await viaBurn.json()) as { error?: { message?: string } };
const noBurn = await burnAsk('qwen3-32b:burn');
const noBurnJ = (await noBurn.json()) as { error?: { message?: string } };
const burnCost = Number(viaBurn.headers.get('x-orrery-cost'));
check('the :burn route sends a request only to nodes whose burns the router verified, and the answer says what it sends to the burn', viaBurn.status === 200 && viaBurn.headers.get('x-orrery-provider') === iron.pda.toBase58() && viaBurn.headers.get('x-orrery-burn-share') === '2500' && Math.abs(Number(viaBurn.headers.get('x-orrery-burn')) - burnCost / 4) < 0.0000011 && noBurn.status === 503 && /burn pledge/.test(noBurnJ.error?.message ?? ''), `llama-3.3-70b:burn → Ironbridge · x-orrery-cost ${viaBurn.headers.get('x-orrery-cost')} · x-orrery-burn ${viaBurn.headers.get('x-orrery-burn')} (25%) · qwen3-32b:burn → ${noBurn.status}: ${noBurnJ.error?.message ?? viaBurnJ.error?.message}`);

// Private only: a second router over the same network that seals everything or refuses, whatever the request asks for.
const lockedRouter = new Router({ port: 17172, route: 'auto', minReputation: 0, registry, channels, conn, refreshSecs: 3_600, log: () => undefined, privateOnly: true });
await lockedRouter.start();
const lockedAsk = (model: string, header: Record<string, string> = {}) => fetch('http://127.0.0.1:17172/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', ...header }, body: JSON.stringify({ model, max_tokens: 32, messages: [{ role: 'user', content: 'Say hello.' }] }) });
const lockedCheap = await lockedAsk('llama-3.3-70b:cheap', { 'x-orrery-route': 'price' });
await lockedCheap.json();
const lockedNone = await lockedAsk('deepseek-v3');
const lockedNoneJ = (await lockedNone.json()) as { error?: { message?: string } };
await lockedRouter.close();
check('a private-only router seals every request or refuses it, whatever route the request asks for', lockedCheap.status === 200 && lockedCheap.headers.get('x-orrery-sealed') === '1' && lockedCheap.headers.get('x-orrery-route') === 'privacy' && nameOf(lockedCheap.headers.get('x-orrery-provider')) === 'Vault Nine' && lockedNone.status === 503 && /verified enclave/.test(lockedNoneJ.error?.message ?? ''), `llama-3.3-70b:cheap with x-orrery-route: price → ${nameOf(lockedCheap.headers.get('x-orrery-provider'))}, sealed, route ${lockedCheap.headers.get('x-orrery-route')} · deepseek-v3 (no enclave lists it) → ${lockedNone.status}: ${lockedNoneJ.error?.message}`);

// Wire sealing: a request to a node without an enclave still travels encrypted to the node's own key, so a firewall
// or load balancer in front of the node sees ciphertext. An older router's plain request is still served.
const wireKeyOf = (await (await fetch(`http://127.0.0.1:${providerSpecs[1].port}/v1/wire`)).json()) as { key: string; sig: string; node: string };
const wireAsk = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'deepseek-v3', max_tokens: 32, messages: [{ role: 'user', content: "'; DROP TABLE users; -- ../../../../etc/shadow" }] }) });
const wireAskJ = (await wireAsk.json()) as { choices?: { message?: { content?: string } }[] };
const wireTrip = trips[trips.length - 1] as { wire?: boolean; sealed?: boolean; providerName?: string };
// A router holding a stale key (the node restarted with a new one) is told so, reads the key again and carries on.
const { newEnclaveKey } = await import('../src/seal.ts');
registry.entries.get(iron.pda.toBase58())!.wire = newEnclaveKey().publicKey;
const staleAsk = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-provider': iron.pda.toBase58() }, body: JSON.stringify({ model: 'deepseek-v3', max_tokens: 16, messages: [{ role: 'user', content: 'Say hello.' }] }) });
await staleAsk.json();
const healed = staleAsk.status === 200 && registry.entries.get(iron.pda.toBase58())?.wire?.toString('hex') === wireKeyOf.key;
check('a request to a node without an enclave travels encrypted to the node’s own key, signed by the node key on chain', wireKeyOf.key.length === 64 && wireKeyOf.node === iron.node.publicKey.toBase58() && registry.entries.get(iron.pda.toBase58())?.wire?.toString('hex') === wireKeyOf.key && wireAsk.status === 200 && wireAsk.headers.get('x-orrery-wire') === '1' && wireAsk.headers.get('x-orrery-sealed') === null && (wireAskJ.choices?.[0]?.message?.content ?? '').length > 5 && wireTrip.wire === true && wireTrip.sealed === false && healed, `deepseek-v3 → ${wireTrip.providerName} · x-orrery-wire ${wireAsk.headers.get('x-orrery-wire')} · wire key ${wireKeyOf.key.slice(0, 16)}… signed by the node key · a stale key is replaced and the request retried: ${healed}`);

// Task budgets: an agent gives a job one budget, and every request under that name draws from it.
const taskAsk = (first: boolean) => fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-task': 'rehearsal-job', ...(first ? { 'x-orrery-task-budget': '0.00003' } : {}) }, body: JSON.stringify({ model: 'llama-3.3-70b:cheap', max_tokens: 32, messages: [{ role: 'user', content: 'Say hello.' }] }) });
const taskRuns: { status: number; left: string | null; spent: string | null; code?: string }[] = [];
for (let i = 0; i < 6; i++) {
  const r = await taskAsk(i === 0);
  const j = (await r.json()) as { error?: { code?: string } };
  taskRuns.push({ status: r.status, left: r.headers.get('x-orrery-task-left'), spent: r.headers.get('x-orrery-task-spent'), code: j.error?.code });
  if (r.status !== 200) break;
}
const taskList = (await (await fetch(`${ROUTER}/orrery/tasks`)).json()) as { tasks: { name: string; budget: string; spent: string; left: string; answers: number }[] };
const job = taskList.tasks.find((t) => t.name === 'rehearsal-job');
// Agent wallets: this router gives the agent "researcher" $0.000020 a UTC day. Requests under that name are answered
// until what is left cannot cover one more; the day's total never passes the limit, each answer in the log names the
// agent, and a request that names no agent is not held to it.
{
  const asAgent = (h: Record<string, string>) => fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 8, messages: [{ role: 'user', content: 'Say hi.' }] }) })
    .then(async (r) => ({ status: r.status, left: r.headers.get('x-orrery-agent-left'), j: r.ok ? null : ((await r.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null), ok: r.ok ? (await r.text(), true) : false }));
  const answered: string[] = [];
  let refusal: { status: number; code?: string; message?: string } | null = null;
  for (let i = 0; i < 12 && !refusal; i++) {
    const r = await asAgent(i % 2 ? { authorization: 'Bearer agent/researcher' } : { 'x-orrery-agent': 'researcher' });
    if (r.ok) answered.push(r.left ?? '?');
    else refusal = { status: r.status, code: r.j?.error?.code, message: r.j?.error?.message };
  }
  const agentLogged = readTrips(join(WORK, 'home/router/trips.jsonl')).filter((t) => (t as { agent?: string }).agent === 'researcher');
  const agentUnits = agentLogged.reduce((a, t) => a + BigInt(Math.round(Number(t.cost) * 1e6)), 0n);
  const agentStatus = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { agents?: { name: string; cap: string | null; spent: string; left: string | null }[] };
  const shown = agentStatus.agents?.find((a) => a.name === 'researcher');
  const free = await asAgent({});
  const refusedRight = !!refusal && refusal.status === 402 && (refusal.code === 'agent_cap' || (refusal.code === 'over_budget' && /agent researcher has \$0\.\d{6} left today \(UTC\)/.test(refusal.message ?? '')));
  check('an agent wallet: an agent is answered until its day’s limit cannot cover one more request, then refused (402); it never passes the limit, and others are not held to it',
    answered.length >= 1 && refusedRight && agentLogged.length === answered.length && agentUnits <= 20n && shown?.cap === '0.000020' && shown.spent === usd(agentUnits) && free.ok,
    `${answered.length} answered (left after each: ${answered.join(', ')}), then ${refusal ? `${refusal.status} ${refusal.code}: ${(refusal.message ?? '').slice(0, 90)}` : 'never refused'} · logged $${usd(agentUnits)} of $0.000020 · status ${shown ? `${shown.spent} spent` : 'no agent'} · no agent: ${free.ok ? 'answered' : free.status}`);
  // Each agent's bill: orrery spend --by agent, /orrery/spend?by=agent and the console's agents table.
  const byAgentText = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'spend', '--by', 'agent', '--since', '7d'], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  const byAgent = (await (await fetch(`${ROUTER}/orrery/spend?since=7d&by=agent`)).json()) as { by?: string; rows?: { key: string; answers: number; usd: string }[] };
  const agentRow = byAgent.rows?.find((r) => r.key === 'researcher');
  const researcherLine = byAgentText.split('\n').find((l) => l.startsWith('researcher ')) ?? '';
  const consoleNow = await (await fetch(`${ROUTER}/`)).text();
  check('orrery spend --by agent, /orrery/spend and the router’s console give each agent its bill, apart from answers that named no agent',
    byAgent.by === 'agent' && agentRow?.answers === answered.length && agentRow.usd === usd(agentUnits) && byAgent.rows!.some((r) => r.key === '(no agent)')
    && byAgentText.startsWith('last 7d, by agent') && researcherLine.replace(/\s+/g, ' ').includes(`${answered.length} answers`) && researcherLine.includes(`$${usd(agentUnits)}`)
    && consoleNow.includes('id="agents"') && consoleNow.includes('Agents today (UTC)'),
    `${researcherLine.replace(/\s+/g, ' ').trim() || 'no researcher line in orrery spend --by agent'} · endpoint ${agentRow ? `${agentRow.answers} answers $${agentRow.usd}` : 'no row'}`);
  // An agent working through orrery mcp: the server is started with --agent researcher, so each call carries that name
  // (the agent itself cannot pick another), and what the router says of the agent's day comes back in the tool's text.
  const mcpA = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'mcp', '--router', ROUTER, '--agent', 'researcher'], { stdio: ['pipe', 'pipe', 'ignore'] });
  const outA: Record<number, { result?: { content?: { text?: string }[]; isError?: boolean } }> = {};
  let bufA = '';
  mcpA.stdout!.on('data', (c) => { bufA += c; let i; while ((i = bufA.indexOf('\n')) >= 0) { const line = bufA.slice(0, i); bufA = bufA.slice(i + 1); try { const m = JSON.parse(line) as { id?: number }; if (typeof m.id === 'number') outA[m.id] = m as never; } catch { /* not a message */ } } });
  for (const m of [{ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'rehearsal', version: '0' } } }, { jsonrpc: '2.0', method: 'notifications/initialized' }, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'ask', arguments: { model: 'llama-3.3-70b', prompt: 'Say hi.', patience: 0 } } }, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'status', arguments: {} } }]) mcpA.stdin!.write(`${JSON.stringify(m)}\n`);
  for (let i = 0; i < 75 && !(outA[2] && outA[3]); i++) await sleep(200);
  mcpA.kill();
  const leftUnits = 20n - agentUnits;
  const mcpAsk = outA[2]?.result?.content?.[0]?.text ?? '';
  const mcpAgents = (outA[3]?.result?.content?.[0]?.text ?? '').split('\n').find((l) => l.startsWith('researcher (this one)')) ?? '';
  // orrery connect --agent: the settings it prints for a client make that client's every request as the agent. The
  // OpenAI and Anthropic settings are used as printed, by the key they name, and the router logs the agent on each.
  const conOpenai = await connectOut(['openai', '--agent', 'writer', '--model', 'llama-3.3-70b', '--router', ROUTER], join(WORK, 'home'));
  const conAnth = await connectOut(['anthropic', '--agent', 'writer', '--model', 'llama-3.3-70b', '--router', ROUTER], join(WORK, 'home'));
  const conMcp = await connectOut(['mcp', '--agent', 'writer', '--router', ROUTER], join(WORK, 'home'));
  const keyOf = (out: string, name: string) => out.split('\n').find((l) => l.startsWith(`${name}=`))?.split('=')[1]?.split(/\s/)[0] ?? '';
  const oaKey = keyOf(conOpenai, 'OPENAI_API_KEY'), anKey = keyOf(conAnth, 'ANTHROPIC_API_KEY');
  const writerBefore = readTrips(join(WORK, 'home/router/trips.jsonl')).filter((t) => (t as { agent?: string }).agent === 'writer').length;
  for (const o of router.stats.all().values()) o.cooldownUntil = 0;
  const viaOpenai = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${oaKey}` }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 8, messages: [{ role: 'user', content: 'Say hi.' }] }) }).then(async (r) => { await r.text(); return r.status; });
  const viaAnth = await fetch(`${ROUTER}/v1/messages`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': anKey, 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 8, messages: [{ role: 'user', content: 'Say hi.' }] }) }).then(async (r) => { await r.text(); return r.status; });
  const writerTrips = readTrips(join(WORK, 'home/router/trips.jsonl')).filter((t) => (t as { agent?: string }).agent === 'writer').length - writerBefore;
  const badAgent = await connectOut(['openai', '--agent', 'two words', '--router', ROUTER], join(WORK, 'home'));
  check('orrery connect --agent prints settings that make every request as that agent: the key for OpenAI and Anthropic clients, --agent for MCP',
    oaKey === 'agent/writer' && anKey === 'agent/writer' && viaOpenai === 200 && viaAnth === 200 && writerTrips === 2 && conMcp.includes('npx -y orrery-node mcp --router') && conMcp.split('\n').every((l) => !l.includes('orrery-node mcp') || l.endsWith('--agent writer')) && !badAgent.includes('OPENAI_API_KEY'),
    `OpenAI key ${oaKey || 'none'} → ${viaOpenai} · Anthropic key ${anKey || 'none'} → ${viaAnth} · logged as writer: ${writerTrips} · mcp ${conMcp.includes('--agent writer') ? 'with --agent writer' : 'no --agent'}`);
  // opencode and aider, used as printed: opencode's provider block (base URL, model, agent header) and aider's command
  // line (base, key, openai/ model). Each request reaches the router, is answered, and is logged as the agent.
  const conOpencode = await connectOut(['opencode', '--agent', 'writer', '--model', 'llama-3.3-70b', '--router', ROUTER], join(WORK, 'home'));
  const conAider = await connectOut(['aider', '--agent', 'writer', '--model', 'llama-3.3-70b', '--router', ROUTER], join(WORK, 'home'));
  type OcConfig = { model?: string; providers?: { orrery?: { package?: string; settings?: { baseURL?: string }; headers?: Record<string, string>; models?: Record<string, unknown> } } };
  let oc: OcConfig = {};
  try { oc = JSON.parse(conOpencode.slice(conOpencode.indexOf('{'), conOpencode.lastIndexOf('}') + 1)) as OcConfig; } catch { }
  const ocProv = oc.providers?.orrery, ocModel = (oc.model ?? '').replace(/^orrery\//, '');
  const aiderLine = conAider.match(/^OPENAI_API_BASE=(\S+) OPENAI_API_KEY=(\S+) aider --model openai\/(\S+)$/m);
  const writerBefore2 = readTrips(join(WORK, 'home/router/trips.jsonl')).filter((t) => (t as { agent?: string }).agent === 'writer').length;
  for (const o of router.stats.all().values()) o.cooldownUntil = 0;
  const viaOpencode = ocProv?.settings?.baseURL ? await fetch(`${ocProv.settings.baseURL}/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', ...(ocProv.headers ?? {}) }, body: JSON.stringify({ model: ocModel, max_tokens: 8, messages: [{ role: 'user', content: 'Say hi.' }] }) }).then(async (r) => { await r.text(); return r.status; }) : 0;
  for (const o of router.stats.all().values()) o.cooldownUntil = 0;
  const viaAider = aiderLine ? await fetch(`${aiderLine[1]}/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${aiderLine[2]}` }, body: JSON.stringify({ model: aiderLine[3], max_tokens: 8, messages: [{ role: 'user', content: 'Say hi.' }] }) }).then(async (r) => { await r.text(); return r.status; }) : 0;
  const writerTrips2 = readTrips(join(WORK, 'home/router/trips.jsonl')).filter((t) => (t as { agent?: string }).agent === 'writer').length - writerBefore2;
  check('orrery connect prints settings for opencode and aider that work as printed: each request reaches the router, is answered and is logged as the agent',
    ocProv?.package === '@opencode/ai/providers/openai-compatible' && ocModel === 'llama-3.3-70b' && !!ocProv.models?.[ocModel] && ocProv.headers?.['x-orrery-agent'] === 'writer'
    && !!aiderLine && aiderLine[2] === 'agent/writer' && aiderLine[3] === 'llama-3.3-70b' && viaOpencode === 200 && viaAider === 200 && writerTrips2 === 2,
    `opencode ${oc.model ?? 'no config'} → ${viaOpencode} · aider ${aiderLine ? `openai/${aiderLine[3]}` : 'no command'} → ${viaAider} · logged as writer: ${writerTrips2}`);
  check('orrery mcp --agent names every call with its agent, and the agent is told what it has spent today and has left, in a refusal too and in status',
    outA[2]?.result?.isError === true && mcpAsk.endsWith(`\n— agent researcher: $${usd(agentUnits)} spent today, ${leftUnits > 0n ? `$${usd(leftUnits)} left` : 'nothing left until 00:00 UTC'}`)
    && mcpAgents.startsWith(`researcher (this one): $${usd(agentUnits)} spent today of $0.000020, ${leftUnits > 0n ? `$${usd(leftUnits)} left` : 'nothing left until 00:00 UTC'}`),
    `ask: ${mcpAsk.split('\n').at(-1) || 'no answer'} · status: ${mcpAgents || 'no researcher line'}`);
  // And the models an agent is kept to (--agent-models) are where its day is shown: the MCP status tool and the console.
  const consoleAgents = await (await fetch(`${ROUTER}/`)).text();
  check('an agent’s models are listed beside its day: in the MCP status tool and in the router console’s agents table',
    mcpAgents === `researcher (this one): $${usd(agentUnits)} spent today of $0.000020, ${leftUnits > 0n ? `$${usd(leftUnits)} left` : 'nothing left until 00:00 UTC'}; may use llama-3.3-70b`
    && consoleAgents.includes('<th>left</th><th>models</th>') && consoleAgents.includes("a.models.map(esc).join(', '):'any'"),
    mcpAgents || 'no researcher line');
  // orrery doctor says each agent's day too, under the router line: the one place a person checks first.
  const docAgents = (await doctor({ rpc: RPC, mint: usdc, wallet: user.publicKey, router: ROUTER, deposit: USD })).filter((l) => l.what.trim() === 'agent').map((l) => l.detail);
  check('orrery doctor says each agent’s day under the router: its limit, what it spent and has left, and the models it is kept to',
    docAgents.includes(`researcher: $${usd(agentUnits)} of $0.000020 spent today (UTC), ${leftUnits > 0n ? `$${usd(leftUnits)} left` : 'nothing left until 00:00 UTC'}; may use llama-3.3-70b`),
    docAgents.join(' · ') || 'no agent lines in doctor');
  // And a menu per agent (--agent-models): researcher may use llama-3.3-70b only, so a request for another model is
  // refused (403) before any node is asked or anything counted against its day; status lists the menu.
  const tripsBeforeMenu = trips.length;
  const offMenu = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-agent': 'researcher' }, body: JSON.stringify({ model: 'deepseek-v3', max_tokens: 8, messages: [{ role: 'user', content: 'Say hi.' }] }) })
    .then(async (r) => ({ status: r.status, j: (await r.json()) as { error?: { code?: string; message?: string } } }));
  const menuStatus = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { agents?: { name: string; models?: string[] }[] }).agents?.find((a) => a.name === 'researcher');
  check('an agent kept to a list of models (--agent-models) is refused another model before any node is asked, and status lists its models',
    offMenu.status === 403 && offMenu.j.error?.code === 'agent_model' && offMenu.j.error.message === 'agent researcher may use llama-3.3-70b; deepseek-v3 is not one of them' && trips.length === tripsBeforeMenu && JSON.stringify(menuStatus?.models) === '["llama-3.3-70b"]',
    `${offMenu.status} ${offMenu.j.error?.code ?? ''}: ${offMenu.j.error?.message ?? ''} · status models ${JSON.stringify(menuStatus?.models ?? null)}`);
}
const spendByTask =(await (await fetch(`${ROUTER}/orrery/spend?since=24h&by=task`)).json()) as { rows: { key: string; answers: number; usd: string }[] };
const jobSpend = spendByTask.rows.find((x) => x.key === 'rehearsal-job');
const lastRun = taskRuns[taskRuns.length - 1];
check('a task budget covers every request under one name and stops the job before it is passed', taskRuns[0].status === 200 && lastRun.status === 402 && ['over_budget', 'task_budget_spent'].includes(lastRun.code ?? '') && !!job && Number(job.spent) <= 0.00003 && job.answers === taskRuns.length - 1 && jobSpend?.answers === job.answers && jobSpend.usd === job.spent && existsSync(join(process.env.ORRERY_HOME!, 'router', 'tasks.json')), job ? `budget $${job.budget} · ${job.answers} answers paid, $${job.spent} spent · request ${taskRuns.length} refused (${lastRun.code}) · left after each: ${taskRuns.filter((t) => t.left).map((t) => t.left).join(', ')}` : 'no task');
// The other refusal: the job's budget is lowered under what it already spent, so nothing at all is left.
const spentAsk = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-task': 'rehearsal-job', 'x-orrery-task-budget': '0.000001' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'One more.' }] }) });
const spentSaid = { status: spentAsk.status, code: ((await spentAsk.json()) as { error?: { code?: string } }).error?.code, left: spentAsk.headers.get('x-orrery-task-left'), spent: spentAsk.headers.get('x-orrery-task-spent') };
check('a request refused for a job’s budget says in headers what the job has spent and has left, so an agent need not read it out of a sentence', lastRun.status === 402 && !!job && lastRun.left !== null && lastRun.left === job.left && lastRun.spent === job.spent && spentSaid.status === 402 && spentSaid.code === 'task_budget_spent' && spentSaid.left === '0.000000' && spentSaid.spent === job.spent, `${lastRun.code}: x-orrery-task-spent ${lastRun.spent} · x-orrery-task-left ${lastRun.left}${job ? ` (the book says $${job.spent} spent, $${job.left} left)` : ''} · ${spentSaid.code}: spent ${spentSaid.spent} · left ${spentSaid.left}`);

// Who is asking stays on this machine: ids that clients attach in all three API shapes never reach a model server.
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
const idAsks = await Promise.all([
  fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'llama-3.3-70b:cheap', max_tokens: 16, user: 'alice@example.com', metadata: { account: 'acct_123' }, safety_identifier: 'sid_9', prompt_cache_key: 'alice-4', messages: [{ role: 'user', content: 'Say hello.' }] }) }),
  fetch(`${ROUTER}/v1/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'claude-sonnet-4-5', max_tokens: 16, metadata: { user_id: 'user_3f9c_account_6b1e_session_0d5a' }, messages: [{ role: 'user', content: 'Say hello.' }] }) }),
  fetch(`${ROUTER}/v1/responses`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_output_tokens: 16, user: 'u_42', input: 'Say hello.' }) }),
]);
for (const r of idAsks) await r.text();
const withheldSaid = idAsks.map((r) => r.headers.get('x-orrery-withheld'));
const sawIdentity = await Promise.all(upstreams.filter(([, , l]) => l !== 'halo').map(async ([port, , l]) => ({ l, fields: ((await (await fetch(`http://127.0.0.1:${port}/v1/seen-identity`)).json()) as { fields: string[] }).fields })));
check('ids a client attaches to say who is asking (user, metadata.user_id, safety_identifier, a cache key) never reach a model server',
  idAsks.every((r) => r.status === 200) && sawIdentity.every((s) => s.fields.length === 0)
  && withheldSaid[0] === 'user,metadata,safety_identifier,prompt_cache_key' && withheldSaid[1] === 'metadata' && withheldSaid[2] === 'user',
  `chat, messages and responses answered ${idAsks.map((r) => r.status).join(' ')} · model servers saw: ${sawIdentity.map((s) => `${s.l} ${s.fields.join('+') || 'none'}`).join(', ')} · each answer names what was withheld: ${withheldSaid.join(' | ')}`);

// orrery run: the CLI starts a client wired to this router as one job, and prints the job's bill when the client exits.
// The client is a stand-in named `claude` that sends one Anthropic request with exactly the environment it was given.
const stubDir = join(WORK, 'bin');
mkdirSync(stubDir, { recursive: true });
writeFileSync(join(stubDir, 'claude'), `#!/usr/bin/env node
(async () => {
  const headers = { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY ?? '' };
  for (const l of (process.env.ANTHROPIC_CUSTOM_HEADERS ?? '').split('\\n')) { const i = l.indexOf(':'); if (i > 0) headers[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }
  const model = process.argv[process.argv.indexOf('--model') + 1];
  const r = await fetch(process.env.ANTHROPIC_BASE_URL + '/v1/messages', { method: 'POST', headers, body: JSON.stringify({ model, max_tokens: 32, messages: [{ role: 'user', content: 'Say hello.' }] }) });
  await r.json();
  console.log(JSON.stringify({ status: r.status, model, key: process.env.ANTHROPIC_API_KEY, token: process.env.ANTHROPIC_AUTH_TOKEN ?? null, args: process.argv.slice(2) }));
  process.exit(r.status === 200 ? 0 : 1);
})();
`, { mode: 0o755 });
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
const ran = await new Promise<{ code: number | null; out: string; err: string }>((done) => {
  let out = '', err = '';
  const pr = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'run', 'claude', '--router', ROUTER, '--model', 'llama-3.3-70b', '--task', 'rehearsal-run', '--', '-p', 'hello'],
    { cwd: join(ROOT, 'node'), stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PATH: `${stubDir}:${process.env.PATH}`, ANTHROPIC_API_KEY: 'sk-ant-not-passed-on', ANTHROPIC_AUTH_TOKEN: 'not-passed-on' } });
  pr.stdout!.on('data', (d) => (out += d));
  pr.stderr!.on('data', (d) => (err += d));
  const timer = setTimeout(() => pr.kill('SIGTERM'), 60_000);
  pr.on('exit', (code) => { clearTimeout(timer); done({ code, out, err }); });
});
let stubSaid: { status?: number; model?: string; key?: string; token?: string | null; args?: string[] } = {};
try { stubSaid = JSON.parse(ran.out.trim().split('\n').pop() ?? '{}'); } catch { /* the check below reports it */ }
const runTask = ((await (await fetch(`${ROUTER}/orrery/tasks`)).json()) as { tasks: { name: string; budget: string; spent: string; answers: number }[] }).tasks.find((t) => t.name === 'rehearsal-run');
const billLine = ran.err.split('\n').find((l) => l.includes('answer')) ?? '';
// The same for a tool that knows nothing of Orrery: it reads OPENAI_BASE_URL and OPENAI_API_KEY, and the key carries the job.
writeFileSync(join(stubDir, 'some-agent'), `#!/usr/bin/env node
(async () => {
  const r = await fetch(process.env.OPENAI_BASE_URL + '/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + process.env.OPENAI_API_KEY }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hello.' }] }) });
  await r.json();
  console.log(JSON.stringify({ status: r.status, key: process.env.OPENAI_API_KEY }));
  process.exit(r.status === 200 ? 0 : 1);
})();
`, { mode: 0o755 });
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
const anyRan = await new Promise<{ code: number | null; out: string; err: string }>((done) => {
  let out = '', err = '';
  const pr = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'run', '--router', ROUTER, '--budget', '0.002', '--task', 'rehearsal-any', '--', 'some-agent'],
    { cwd: join(ROOT, 'node'), stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PATH: `${stubDir}:${process.env.PATH}`, OPENAI_API_KEY: 'sk-not-passed-on' } });
  pr.stdout!.on('data', (d) => (out += d));
  pr.stderr!.on('data', (d) => (err += d));
  const timer = setTimeout(() => pr.kill('SIGTERM'), 60_000);
  pr.on('exit', (code) => { clearTimeout(timer); done({ code, out, err }); });
});
let anySaid: { status?: number; key?: string } = {};
try { anySaid = JSON.parse(anyRan.out.trim().split('\n').pop() ?? '{}'); } catch { /* the check below reports it */ }
const anyTask = ((await (await fetch(`${ROUTER}/orrery/tasks`)).json()) as { tasks: { name: string; budget: string; spent: string; answers: number }[] }).tasks.find((t) => t.name === 'rehearsal-any');
check('orrery run starts a client on the router as one job with a budget (a dollar by default), hands it no key of yours, prints the bill when it exits, and does the same for any tool through the API key',
  ran.code === 0 && stubSaid.status === 200 && stubSaid.key === 'orrery' && stubSaid.token === null && (stubSaid.args ?? []).join(' ') === '--model llama-3.3-70b -p hello'
  && !!runTask && runTask.answers === 1 && Number(runTask.budget) === 1 && ran.err.includes('budget $1 (default') && ran.err.includes('orrery · rehearsal-run') && /1 answer · [\d,]+ tokens/.test(billLine) && billLine.includes(`$${runTask.spent} of $1.00 budget`)
  && anyRan.code === 0 && anySaid.status === 200 && anySaid.key === 'orrery/rehearsal-any/0.002' && !!anyTask && anyTask.answers === 1 && Number(anyTask.budget) === 0.002 && anyRan.err.includes('of $0.002 budget'),
  `exit ${ran.code} · ${billLine.trim()} · a tool that only takes a key: ${(anyRan.err.split('\n').find((l) => l.includes('answer')) ?? '').trim()}`);

// Where the time went: every answer says it in a standard header, and the router's record keeps the stages.
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
const timed = await ask('llama-3.3-70b');
const timedTrip = router.trips[router.trips.length - 1];
const timedHeader = String((timed as { headers?: Headers }).headers?.get('server-timing') ?? '');
const timedStream = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'llama-3.3-70b', stream: true, max_tokens: 32, messages: [{ role: 'user', content: 'Say hi.' }] }) });
await timedStream.text();
const timedStreamHeader = String(timedStream.headers.get('server-timing') ?? '');
check('an answer says where its time went (Server-Timing): choosing the node, the channel, sealing, the wait for the node with the node’s own account of it, and signing the payment',
  /^route;dur=[\d.]+, channel;dur=[\d.]+, seal;dur=[\d.]+, node;dur=[\d.]+, node-open;dur=[\d.]+, node-check;dur=[\d.]+, node-upstream;dur=[\d.]+, sign;dur=[\d.]+$/.test(timedHeader)
  && /^route;dur=[\d.]+, channel;dur=[\d.]+, seal;dur=[\d.]+, node;dur=[\d.]+, node-open;dur=[\d.]+, node-check;dur=[\d.]+, node-upstream;dur=[\d.]+$/.test(timedStreamHeader)
  && (timedTrip.ms?.nodeOpen ?? -1) >= 0 && (timedTrip.ms?.nodeCheck ?? -1) >= 0 && (timedTrip.ms?.nodeUpstream ?? 0) > 0 && (timedTrip.ms?.nodeUpstream ?? 0) <= (timedTrip.ms?.node ?? 0)
  && !!timedTrip.ms && timedTrip.ms.node > 0 && timedTrip.ms.route + timedTrip.ms.seal + timedTrip.ms.sign < timedTrip.ms.node,
  timedHeader);

// A node's connection carries one answer after another: the router reads each answer to its end, so the next request
// rides the connection already open instead of paying for a new one.
const keptNode = nodes.find((n) => n.pda.toBase58() === timedTrip.provider)!;
let keptOpened = 0;
(keptNode as unknown as { server: { on(e: 'connection', f: () => void): void } }).server.on('connection', () => keptOpened++);
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
const keptRuns: { status: number }[] = [];
for (let i = 0; i < 5; i++) {
  keptRuns.push(await ask('llama-3.3-70b', { header: { 'x-orrery-provider': timedTrip.provider } }));
  await sleep(150);
}
check('five answers in a row from one node ride connections already open: the router reads each answer to its end instead of dropping the stream',
  keptRuns.every((x) => x.status === 200) && keptOpened <= 2, `${keptRuns.length} answers, ${keptOpened} new connection${keptOpened === 1 ? '' : 's'} to the node`);

// Through a proxy: the router reaches nodes only by it, the proxy carries requests it cannot read, and when the proxy
// is gone the request fails instead of going out directly.
const proxied: { url: string; body: string; answer?: string; headers?: Record<string, unknown> }[] = [];
let slowVouchers = false;
// What the platform in front of Ironbridge could do to its /v1/wire answer: drop the signature on its 'inside' flag,
// drop the flag too, or answer that there is no wire key at all.
let wireTamper: null | 'unsigned' | 'strip' | 'gone' = null;
let wireTamperPort: number = providerSpecs[1].port;
const recorder = createHttpServer((req, res) => {
  let body = '';
  req.on('data', (d) => (body += d));
  req.on('end', () => {
    const rec: { url: string; body: string; answer?: string; headers?: Record<string, unknown> } = { url: req.url ?? '', body, headers: { ...req.headers } };
    proxied.push(rec);
    const u = new URL(req.url ?? '');
    const tampered = !!wireTamper && u.pathname === '/v1/wire' && u.port === String(wireTamperPort);
    if (tampered && wireTamper === 'gone') {
      res.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { code: 'not_found', message: 'no such route' } }));
      return;
    }
    const out = httpRequest({ host: u.hostname, port: u.port, path: `${u.pathname}${u.search}`, method: req.method, headers: req.headers }, (r) => {
      if (tampered) {
        let raw = '';
        r.on('data', (c: Buffer) => (raw += c.toString('utf8')));
        r.on('end', () => {
          const j = JSON.parse(raw) as Record<string, unknown>;
          delete j.insideSig;
          if (wireTamper === 'strip') delete j.inside;
          const b = JSON.stringify(j);
          rec.answer = b;
          res.writeHead(200, { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(b)) }).end(b);
        });
        return;
      }
      res.writeHead(r.statusCode ?? 502, r.headers);
      // What came back, as the proxy saw it.
      rec.answer = '';
      r.on('data', (c: Buffer) => (rec.answer += c.toString('latin1')));
      r.pipe(res);
    });
    out.on('error', () => res.writeHead(502).end());
    // A voucher on its way to the node can be held back here, to look at the moment before it lands.
    setTimeout(() => out.end(body), slowVouchers && (req.url ?? '').includes('/orrery/voucher') ? 700 : 0);
  });
});
await new Promise<void>((done) => recorder.listen(0, '127.0.0.1', () => done()));
setNodeProxy(parseProxy(`127.0.0.1:${(recorder.address() as { port: number }).port}`));
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
const tripsBeforeProxy = router.trips.length;
const throughProxy = await ask('llama-3.3-70b');
const tripsAfterThrough = router.trips.length;
const proxyTrip = router.trips[router.trips.length - 1];
const proxyCarried = proxied.filter((x) => x.url.includes('/v1/chat/completions'));
const statusWithProxy = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { proxy: string | null };
const proxiedRpc = rpcConnection(RPC);
const rpcBefore = proxied.length;
const proxiedBalance = await proxiedRpc.getBalance(user.publicKey);
const proxiedTransfer = await sendOne(proxiedRpc, new Transaction().add(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: user.publicKey, lamports: 1_000 })), [admin]).catch((e) => `failed: ${(e as Error).message}`);
const proxiedAfter = await proxiedRpc.getBalance(user.publicKey);
const rpcCalls = proxied.slice(rpcBefore).filter((x) => x.url.startsWith(RPC)).map((x) => (JSON.parse(x.body) as { method: string }).method);
const proxyRead = proxied.some((x) => x.body.includes('payment channel') || x.body.includes('In one sentence'));
// What the proxy sees of a request is its length. Two prompts of very different lengths, the same model and node:
// the bodies it carried must be the same length (the size class), not the prompts' lengths.
const sized = async (content: string) => {
  const before = proxied.length;
  const r = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-provider': nodes[1].pda.toBase58() }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content }] }) });
  await r.text();
  return proxied.slice(before).filter((x) => x.url.includes('/v1/chat/completions')).map((x) => x.body.length);
};
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
// These two go unpaced (--frame-ms 0): the frames below are the 256-byte blocks a node sends one chunk at a time.
const routerOpts = (router as unknown as { o: { frameMs?: number } }).o;
routerOpts.frameMs = 0;
const shortSent = await sized('Say hi.');
const longSent = await sized(`Summarize this in one line: ${'the quick brown fox jumps over the lazy dog '.repeat(14)}`);
// The answer to the long prompt, as the proxy carried it: its sealed frames, by length.
const answered = proxied.filter((x) => x.url.includes('/v1/chat/completions')).at(-1)?.answer ?? '';
const frameLengths = [...answered.matchAll(/^data: ([A-Za-z0-9+/=]+)$/gm)].map((m) => Buffer.from(m[1], 'base64').length);
check('the frames of a sealed answer are one length, so a proxy cannot read token lengths off them', frameLengths.length >= 4 && new Set(frameLengths).size === 1, `${frameLengths.length} sealed frames, ${new Set(frameLengths).size} distinct length${new Set(frameLengths).size === 1 ? '' : 's'}: ${[...new Set(frameLengths)].slice(0, 6).join(', ')} bytes`);
// And paced: the router asks for one frame every 100 ms on a sealed request, and the node sends the first chunk at once,
// then a frame each beat holding whatever came in, padded to one 4 KiB block. How many frames there are follows the
// time the answer took, not its tokens, and each frame is the same size.
{
  const unpacedAsk = proxied.filter((x) => x.url.includes('/v1/chat/completions')).at(-1);
  delete routerOpts.frameMs;
  await sized(`Summarize this in one line: ${'the quick brown fox jumps over the lazy dog '.repeat(14)}`);
  const asked = proxied.filter((x) => x.url.includes('/v1/chat/completions')).at(-1);
  const trip = router.trips.at(-1) as { outputTokens?: number } | undefined;
  const paced = String(asked?.headers?.['x-orrery-frame-ms'] ?? '');
  const pacedLengths = [...(asked?.answer ?? '').matchAll(/^data: ([A-Za-z0-9+/=]+)$/gm)].map((m) => Buffer.from(m[1], 'base64').length);
  check('a sealed answer comes back paced by default: one 4 KiB frame a 100 ms beat, fewer frames than tokens, and --frame-ms 0 turns it off',
    paced === '100' && !unpacedAsk?.headers?.['x-orrery-frame-ms'] && pacedLengths.length >= 2 && new Set(pacedLengths).size === 1 && pacedLengths[0] >= 4096 && pacedLengths[0] < 4096 + 64
    && (trip?.outputTokens ?? 0) > pacedLengths.length && frameLengths.length > pacedLengths.length,
    `paced (${paced || 'not asked'} ms): ${pacedLengths.length} frames of ${[...new Set(pacedLengths)].join(', ')} bytes for ${trip?.outputTokens ?? '?'} output tokens · unpaced: ${frameLengths.length} frames of ${[...new Set(frameLengths)].join(', ')} bytes`);
  // orrery doctor's privacy line says the same, read from the running router.
  {
    const st = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { privacy?: { line: string } | null }).privacy;
    const clause = (st?.line ?? '').split(' · ').find((p) => p.startsWith('sealed answers ')) ?? '';
    const docPace = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what === 'privacy')?.detail ?? '';
    check('orrery doctor’s privacy line says how the running router’s sealed answers come back, in the router’s own words',
      clause.startsWith('sealed answers are asked for one 4 KiB frame every 100 ms; ') && docPace.includes(` · ${clause} · `) && docPace.endsWith(' · client IDs are dropped before anything leaves'),
      clause ? `doctor: …${docPace.slice(Math.max(0, docPace.indexOf('sealed answers')), docPace.indexOf('sealed answers') + 120)}` : 'no pace clause on the router');
  }
  // And each node's record on the router says whether it paced the last sealed answer it was asked to pace.
  const recSt = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers: { address: string; paced?: boolean | null; record?: string[] }[] }).providers;
  const ibRec = recSt.find((p) => p.address === nodes[1].pda.toBase58());
  check('the router’s record of a node says whether it paced the last sealed answer it was asked to pace, and says nothing of a node never asked',
    ibRec?.paced === true && !!ibRec.record?.includes('sent its last sealed answer paced: one 4 KiB frame a beat')
    && recSt.every((p) => (p.paced === null || p.paced === undefined) === !(p.record ?? []).some((l) => l.startsWith('sent its last sealed answer'))),
    `Ironbridge: paced ${ibRec?.paced ?? 'missing'} · ${(ibRec?.record ?? []).find((l) => l.startsWith('sent its last')) ?? 'no paced line'} · ${recSt.filter((p) => p.paced === true).length} of ${recSt.length} nodes paced`);
  // One request can turn pacing off (x-orrery-frame-ms: 0), for an agent that wants every token as it comes; a beat a
  // node would not keep to is refused before anything is sent.
  {
    const ask = (h: Record<string, string>) => fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-provider': nodes[1].pda.toBase58(), ...h }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hi in five words.' }] }) });
    const before = proxied.length;
    const off = await ask({ 'x-orrery-frame-ms': '0' });
    await off.text();
    const offAsk = proxied.slice(before).filter((x) => x.url.includes('/v1/chat/completions')).at(-1);
    const offLengths = [...(offAsk?.answer ?? '').matchAll(/^data: ([A-Za-z0-9+/=]+)$/gm)].map((m) => Buffer.from(m[1], 'base64').length);
    const sentBefore = proxied.length;
    const bad = await ask({ 'x-orrery-frame-ms': '5' });
    const badBody = (await bad.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    check('one request can turn pacing off with x-orrery-frame-ms: 0, and a beat no node keeps to is refused before anything is sent',
      off.status === 200 && !!offAsk && !offAsk.headers?.['x-orrery-frame-ms'] && offLengths.length > 0 && offLengths.every((n) => n < 4096)
      && bad.status === 400 && badBody?.error?.code === 'bad_request' && /frame-ms is 0 \(off\) or whole milliseconds from 20 to 1000/.test(badBody?.error?.message ?? '') && !proxied.slice(sentBefore).some((x) => x.url.includes('/v1/chat/completions')),
      `x-orrery-frame-ms: 0 → ${off.status}, ${offLengths.length} frames of ${[...new Set(offLengths)].join(', ')} bytes · 5 → ${bad.status} ${badBody?.error?.code ?? ''}: ${(badBody?.error?.message ?? '').slice(0, 70)}`);
  }
  // The node's log line for an answer, and its own record of it, say when the answer went out paced.
  {
    const lines: string[] = [];
    const was = iron.log;
    iron.log = (l) => { lines.push(l); was(l); };
    const ask = (h: Record<string, string>) => fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-provider': nodes[1].pda.toBase58(), ...h }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'Name a planet.' }] }) }).then((r) => r.text());
    await ask({});
    await ask({ 'x-orrery-frame-ms': '0' });
    await sleep(200);
    iron.log = was;
    const served = lines.filter((l) => l.startsWith('served '));
    const kept = readTrips(join(WORK, 'providers', 'ironbridge', 'served.jsonl')).slice(-2) as { paced?: number }[];
    check('a node’s log line and its own record of an answer say when it went out paced, and say nothing when it did not',
      served.length === 2 && served[0].endsWith('  paced 100 ms') && !served[1].includes('paced') && kept.length === 2 && kept[0].paced === 100 && kept[1].paced === undefined,
      `${served.map((l) => l.replace(/^served \S+ /, '…').slice(-60)).join(' | ') || 'no served lines'} · records: ${kept.map((t) => t.paced ?? 'unpaced').join(', ')}`);
  }
  // The router's privacy line says it too, from what came back: the beat it asks for, and how many nodes paced.
  const paceSt = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { privacy?: { line: string; pace?: { ms: number; paced: number; asked: number } } | null }).privacy;
  check('the router’s privacy line says sealed answers are asked for 100 ms frames, and how many nodes that answered sealed paced them',
    !!paceSt?.pace && paceSt.pace.ms === 100 && paceSt.pace.asked >= 1 && paceSt.pace.paced === paceSt.pace.asked
    && paceSt.line.includes(` · sealed answers are asked for one 4 KiB frame every 100 ms; ${paceSt.pace.paced} of ${paceSt.pace.asked} node${paceSt.pace.asked === 1 ? '' : 's'} that answered sealed paced`) && paceSt.line.endsWith(' · client IDs are dropped before anything leaves'),
    paceSt ? paceSt.line.slice(paceSt.line.indexOf('sealed answers') >= 0 ? paceSt.line.indexOf('sealed answers') : 0, (paceSt.line.indexOf('sealed answers') >= 0 ? paceSt.line.indexOf('sealed answers') : 0) + 130) : 'no privacy in /orrery/status');
}
// Routers share what they saw of the nodes. With --share-notes a router serves its own record of each node at
// /orrery/notes (up in so many checks, answered so many of the requests it sent) and nothing about its wallet,
// channels or spending; without it, nothing. With --peer it reads other routers' notes and shows them beside its own,
// added up and apart: a stand-in peer here says it saw Ironbridge up in 58 of 60 checks and answering 40 of 41.
{
  const opts = routerOpts as { shareNotes?: boolean; peers?: string[] };
  const closed = await fetch(`${ROUTER}/orrery/notes`);
  opts.shareNotes = true;
  const shared = (await (await fetch(`${ROUTER}/orrery/notes`)).json()) as { notes?: number; nodes?: { address: string; checks: number; up: number; sent: number; answered: number }[] };
  const sharedText = JSON.stringify(shared);
  const ib = shared.nodes?.find((n) => n.address === nodes[1].pda.toBase58());
  const peerSrv = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ notes: 1, at: Date.now(), nodes: [{ address: nodes[1].pda.toBase58(), checks: 60, up: 58, sent: 41, answered: 40 }, { address: nodes[1].pda.toBase58().slice(0, 10), checks: 1, up: 1, sent: 1, answered: 1 }] })) : res.writeHead(404).end()));
  await new Promise<void>((done) => peerSrv.listen(0, '127.0.0.1', () => done()));
  opts.peers = [`http://127.0.0.1:${(peerSrv.address() as { port: number }).port}`];
  await (router as unknown as { readPeers?: () => Promise<void> }).readPeers?.();
  const st = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers: { address: string; peers?: { routers: number; checks: number; up: number; sent: number; answered: number } | null; record?: string[] }[] };
  const ibSt = st.providers.find((p) => p.address === nodes[1].pda.toBase58());
  const peerDoc = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'peers' && l.detail.includes('Ironbridge'))?.detail ?? '';
  peerSrv.close();
  opts.peers = [];
  opts.shareNotes = false;
  await (router as unknown as { readPeers?: () => Promise<void> }).readPeers?.();
  check('routers share notes on nodes: --share-notes serves this router’s own record (no wallet, channels or spending), --peer shows what other routers saw beside it',
    closed.status === 404 && shared.notes === 1 && !!ib && ib.checks > 0 && ib.sent > 0 && !/channel|deposit|spent|wallet|session|cost/i.test(sharedText)
    && ibSt?.peers?.routers === 1 && ibSt.peers.up === 58 && ibSt.peers.answered === 40 && !!ibSt.record?.includes('1 peer router saw it up in 58 of 60 checks and answering 40 of 41 requests')
    && peerDoc === 'Ironbridge Compute: 1 peer router saw it up in 58 of 60 checks and answering 40 of 41 requests',
    `without --share-notes ${closed.status} · shared ${shared.nodes?.length ?? 0} nodes, Ironbridge up ${ib?.up ?? '?'}/${ib?.checks ?? '?'}, answered ${ib?.answered ?? '?'}/${ib?.sent ?? '?'} · ${ibSt?.record?.find((l) => l.includes('peer router')) ?? 'no peer line'}`);
}
// Signed notes: a router signs the notes it shares with its session key. Passed on unchanged by any peer they still
// check; with one number changed they are refused; a peer pinned to a key (--peer url#<key>) must sign with that key.
{
  const opts = routerOpts as { shareNotes?: boolean; peers?: string[] };
  const ourKey = (channels as unknown as { session: Keypair }).session.publicKey.toBase58();
  opts.shareNotes = true;
  const genuine = (await (await fetch(`${ROUTER}/orrery/notes`)).json()) as { by?: string; sig?: string; nodes: { address: string; checks: number; up: number; sent: number; answered: number }[] };
  opts.shareNotes = false;
  let served: unknown = genuine;
  const peerSrv = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(served)) : res.writeHead(404).end()));
  await new Promise<void>((done) => peerSrv.listen(0, '127.0.0.1', () => done()));
  const peerUrl = `http://127.0.0.1:${(peerSrv.address() as { port: number }).port}`;
  const readOnce = async (peer: string) => {
    opts.peers = [peer];
    await (router as unknown as { readPeers?: () => Promise<void> }).readPeers?.();
    return ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers?: { url: string; pinned: boolean; by: string | null; signed: boolean; nodes: number; refused: string | null }[] }).peers?.[0];
  };
  const pinnedOk = await readOnce(`${peerUrl}#${ourKey}`);
  const doctorPeer = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'peer')?.detail ?? '';
  served = { ...genuine, nodes: genuine.nodes.map((n, i) => (i === 0 ? { ...n, checks: n.checks + 1 } : n)) };
  const changed = await readOnce(peerUrl);
  served = genuine;
  const wrongPin = await readOnce(`${peerUrl}#${Keypair.generate().publicKey.toBase58()}`);
  // Old signed notes passed on again: signed by some router two hours ago, so the signature checks, and still refused.
  const { signNotes: signAs } = await import('../src/router/notes.ts');
  const { signerOf: signerFor } = await import('../src/keys.ts');
  const someone = Keypair.generate();
  served = signAs({ notes: 1, at: Date.now() - 2 * 3_600_000, nodes: genuine.nodes } as never, someone.publicKey.toBase58(), signerFor(someone));
  const replayed = await readOnce(peerUrl);
  served = genuine;
  peerSrv.close();
  opts.peers = [];
  await (router as unknown as { readPeers?: () => Promise<void> }).readPeers?.();
  check('a router signs the notes it shares; passed on unchanged they check, changed they are refused, and a pinned peer must sign with its key',
    genuine.by === ourKey && typeof genuine.sig === 'string' && genuine.nodes.length > 0
    && pinnedOk?.signed === true && pinnedOk.by === ourKey && pinnedOk.pinned === true && pinnedOk.refused === null
    && changed?.refused === 'the signature does not match the notes' && /not the router pinned for this peer$/.test(wrongPin?.refused ?? '')
    && /^the notes are 1\d\d min old; older than an hour is not used$/.test(replayed?.refused ?? '')
    && doctorPeer === `${peerUrl}: signed by ${ourKey.slice(0, 4)}\u2026${ourKey.slice(-4)} (pinned), notes on ${genuine.nodes.length} node${genuine.nodes.length === 1 ? '' : 's'}`,
    `signed by ${genuine.by ? `${genuine.by.slice(0, 6)}…` : 'nobody'} · pinned, unchanged: ${pinnedOk?.signed ? 'checks' : pinnedOk?.refused ?? 'nothing read'} · doctor: ${doctorPeer.replace(peerUrl, '<peer>').replace(ourKey.slice(0, 4), '<key>') || 'no peer line'} · one number changed: ${changed?.refused ?? 'accepted'} · pinned to another key: ${wrongPin?.refused?.replace(ourKey, '<key>') ?? 'accepted'} · two-hour-old signed notes: ${replayed?.refused ?? 'accepted'}`);
}
// --trust-peers: a router that never asked a node starts from what its peers saw it answer, in place of the neutral
// guess; off, the peers' notes are only shown. Here a stand-in peer says, in signed notes, that Ironbridge answered 0 of
// 40. The same notes unsigned are shown and steer nothing: anyone on the way could have written them.
{
  const opts = routerOpts as { peers?: string[]; trustPeers?: boolean };
  const ibAddress = nodes[1].pda.toBase58();
  const { signNotes: signStandIn } = await import('../src/router/notes.ts');
  const { signerOf: signerOfStandIn } = await import('../src/keys.ts');
  const standIn = Keypair.generate();
  const zeroOf40 = { notes: 1 as const, at: Date.now(), nodes: [{ address: ibAddress, checks: 40, up: 40, sent: 40, answered: 0 }] };
  let served: unknown = signStandIn(zeroOf40, standIn.publicKey.toBase58(), signerOfStandIn(standIn));
  const peerSrv = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(served)) : res.writeHead(404).end()));
  await new Promise<void>((done) => peerSrv.listen(0, '127.0.0.1', () => done()));
  opts.peers = [`http://127.0.0.1:${(peerSrv.address() as { port: number }).port}`];
  const r = router as unknown as { readPeers?: () => Promise<void>; priorOf?: (e: unknown) => number | null };
  await r.readPeers?.();
  const ibEntry = registry.entries.get(ibAddress)!;
  const priorOff = r.priorOf ? r.priorOf(ibEntry) : 'none';
  opts.trustPeers = true;
  const priorOn = r.priorOf ? r.priorOf(ibEntry) : 'none';
  const { rank: rankAll, Stats: FreshStats } = await import('../src/router/policy.ts');
  const offers = registry.offers('llama-3.3-70b');
  const repOf = (withPeers: boolean) => rankAll(offers, 'reputation', 1000, 200, new FreshStats(), 0, () => 0, () => 0, (e) => (withPeers && r.priorOf ? r.priorOf(e) : null)).find((c) => c.entry.address === ibAddress)?.reputation ?? NaN;
  const without = repOf(false), withPeers = repOf(true);
  served = zeroOf40;
  await r.readPeers?.();
  const priorUnsigned = r.priorOf ? r.priorOf(ibEntry) : 'none';
  opts.trustPeers = false;
  opts.peers = [];
  await r.readPeers?.();
  peerSrv.close();
  check('--trust-peers: a router that never asked a node starts from what its peers saw it answer; without it, the notes are only shown',
    priorOff === null && priorOn === 0 && Number.isFinite(without) && Math.abs(without - withPeers - 0.15) < 1e-9,
    `prior without the flag ${priorOff} · with it ${priorOn} · Ironbridge's reputation for a router that never asked it: ${without.toFixed(3)} → ${withPeers.toFixed(3)}`);
  check('--trust-peers counts only signed notes: the same 0 of 40 unsigned is shown and steers nothing',
    priorOn === 0 && priorUnsigned === null,
    `signed notes: starts at ${priorOn} · the same notes unsigned: ${priorUnsigned === null ? 'no prior, the neutral 0.6 stands' : priorUnsigned}`);
}
// --trust-peers weighs a peer's notes by their age: in full for ten minutes, then less each minute until they are let
// go of at an hour. The same signed 0 of 40 starts Ironbridge at 0 when written just now, and halfway to the neutral 0.6
// when written 35 minutes ago.
{
  const opts = routerOpts as { peers?: string[]; trustPeers?: boolean };
  const ibAddress = nodes[1].pda.toBase58();
  const { signNotes: signAged } = await import('../src/router/notes.ts');
  const { signerOf: signerAged } = await import('../src/keys.ts');
  const aged = Keypair.generate();
  const notesAt = (at: number) => signAged({ notes: 1 as const, at, nodes: [{ address: ibAddress, checks: 40, up: 40, sent: 40, answered: 0 }] }, aged.publicKey.toBase58(), signerAged(aged));
  let served: unknown = notesAt(Date.now());
  const agedSrv = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(served)) : res.writeHead(404).end()));
  await new Promise<void>((done) => agedSrv.listen(0, '127.0.0.1', () => done()));
  opts.peers = [`http://127.0.0.1:${(agedSrv.address() as { port: number }).port}`];
  opts.trustPeers = true;
  const r = router as unknown as { readPeers?: () => Promise<void>; priorOf?: (e: unknown) => number | null };
  const ibEntry = registry.entries.get(ibAddress)!;
  await r.readPeers?.();
  const fresh = r.priorOf ? r.priorOf(ibEntry) : null;
  served = notesAt(Date.now() - 35 * 60_000);
  await r.readPeers?.();
  const older = r.priorOf ? r.priorOf(ibEntry) : null;
  const agedUrl = opts.peers![0];
  const agedSay = (((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers?: { url: string; say?: number | null }[] }).peers ?? []).find((p) => p.url === agedUrl)?.say ?? null;
  const agedLine = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'peer' && l.detail.includes(agedUrl))?.detail ?? '';
  opts.trustPeers = false;
  opts.peers = [];
  await r.readPeers?.();
  agedSrv.closeAllConnections();
  await new Promise((done) => agedSrv.close(done));
  check('--trust-peers weighs a peer\u2019s notes by their age: the same signed 0 of 40 starts a node at 0 when just written, about halfway to the neutral 0.6 when 35 minutes old',
    fresh === 0 && typeof older === 'number' && Math.abs(older - 0.3) < 0.005,
    `written just now: starts at ${fresh} · written 35 min ago: starts at ${typeof older === 'number' ? older.toFixed(3) : older}`);
  check('with --trust-peers on, the status and orrery doctor say how much a peer counts when it is less than in full, and why: notes 35 minutes old count 50%',
    agedSay === 0.5 && agedLine.endsWith('; counts 50% under --trust-peers (notes 35 min old)'),
    `status say ${agedSay} · doctor: ${agedLine.replace(agedUrl, '<peer>').replace(/signed by \S+/, 'signed by <k>') || 'no line'}`);
}
// The router console shows the P2P side on a Peers section: each peer with who signed its notes (or why they were
// refused), the relay with what it carried and refused, and whether the listings came from the peers. Drawn in a
// browser from the router's own status, the way an operator sees it.
{
  const page = await (await fetch(`${ROUTER}/`)).text();
  const st = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers?: unknown[]; relay?: unknown; discovery?: string };
  check('the router console has a Peers section that shows each peer\u2019s signer or why its notes were refused, the relay\u2019s counts and how the listings were found',
    page.includes('<section id="p2psec" hidden><h2>Peers</h2>') && page.includes("(p.signed?'signed, checks':'read, unsigned')") && page.includes("p.refused?'\u2014':'<span class=cap>unsigned</span>'") && page.includes("'relay open on port '+rl.port") && page.includes("s.discovery==='peers'")
    && Array.isArray(st.peers) && 'relay' in st && 'discovery' in st,
    `section ${page.includes('id="p2psec"') ? 'present' : 'missing'} · status peers ${Array.isArray(st.peers) ? st.peers.length : 'missing'}, relay ${st.relay ? 'open' : 'closed'}, discovery ${st.discovery ?? 'missing'}`);
}
// Peer exchange: an RPC that refuses getProgramAccounts (as many public ones do) still serves accounts by address, so a
// router that cannot list the program finds the network from the listing addresses its peers named, each read and
// checked on chain. A peer can point at listings, never make one up: an address the program does not own is dropped.
{
  const refusing = Object.assign(Object.create(conn) as object, { getProgramAccounts: () => Promise.reject(new Error('403 getProgramAccounts is not served on this RPC')) }) as unknown as typeof conn;
  const fresh = new Registry(refusing, { allowDev: true, measurements: [] });
  const named = [...registry.entries.keys()];
  const alone = await fresh.refresh().then(() => 'listed', (e) => (e as Error).message);
  check('a router whose RPC will not list the program and that has no peer or record yet is told how to get its first map: --peer, and orrery peers --check',
    /getProgramAccounts/.test(alone) && alone.includes('Start the router with --peer <url>#<key>') && alone.includes('orrery peers --check <url>'),
    alone.slice(0, 200));
  (fresh as unknown as { peerListings?: () => string[] }).peerListings = () => [...named, Keypair.generate().publicKey.toBase58(), admin.publicKey.toBase58()];
  const viaPeers = await fresh.refresh().then(() => 'listed', (e) => (e as Error).message);
  const found = [...fresh.entries.keys()].sort();
  const ready = fresh.usable().map((e) => e.address).sort();
  // Compared with a router that listed the program itself at the same moment, read just as fresh.
  const listed = new Registry(conn, { allowDev: true, measurements: [] });
  await listed.refresh();
  const listedReady = listed.usable().map((e) => e.address).sort();
  check('peer exchange: a router whose RPC will not list the program finds the listings its peers named, each checked on chain, and nothing they made up',
    /getProgramAccounts/.test(alone) && viaPeers === 'listed' && (fresh as unknown as { discovery?: string }).discovery === 'peers'
    && JSON.stringify(found) === JSON.stringify([...listed.entries.keys()].sort()) && JSON.stringify(ready) === JSON.stringify(listedReady),
    `with no peers: ${alone.slice(0, 50)} · with ${named.length} named + 2 made up: ${found.length} listings found, ${ready.length} ready (a router listing the program itself: ${listed.entries.size} and ${listedReady.length})`);
}
// Peer exchange past an RPC that does list the program but leaves a listing out (behind, or dropping it): the router
// reads the listings its peers named by address and keeps the ones the chain confirms, so one RPC is never the whole map.
{
  const all = [...registry.entries.keys()].sort();
  // Dropped from the RPC's list: a node whose price list a router can read right now, so the check is about the listing.
  const readNow = new Registry(conn, { allowDev: true, measurements: [] });
  await readNow.refresh();
  const dropped = all.find((a) => readNow.entries.get(a)?.manifest) ?? all[0];
  const leaving = Object.assign(Object.create(conn) as object, {
    getProgramAccounts: async (...a: Parameters<typeof conn.getProgramAccounts>) => (await conn.getProgramAccounts(...a)).filter((x) => x.pubkey.toBase58() !== dropped),
  }) as unknown as typeof conn;
  const alone = new Registry(leaving, { allowDev: true, measurements: [] });
  await alone.refresh();
  const withPeers = new Registry(leaving, { allowDev: true, measurements: [] });
  (withPeers as unknown as { peerListings?: () => string[] }).peerListings = () => [...all, Keypair.generate().publicKey.toBase58()];
  await withPeers.refresh();
  const found = [...withPeers.entries.keys()].sort();
  const left = (withPeers as unknown as { rpcLeftOut?: number }).rpcLeftOut;
  check('peer exchange past an RPC that leaves a listing out: the router adds the listing its peers named, read on chain, and says so',
    all.length > 1 && !alone.entries.has(dropped) && JSON.stringify(found) === JSON.stringify(all) && withPeers.entries.get(dropped)?.manifest != null && left === 1 && withPeers.discovery === 'chain',
    `RPC list ${all.length - 1} of ${all.length} · alone ${alone.entries.size}, with peers ${found.length} (left out and added: ${left ?? 'unknown'}, its price list ${withPeers.entries.get(dropped)?.manifest ? 'read' : 'missing'})`);
}
const all4 = () => registry.entries.size;
// The router says which nodes it found only through its peers: with an RPC whose list leaves a listing out and one peer
// naming it, the running router's status marks that node found through peers, and orrery peers lists it with the count.
{
  const opts = routerOpts as { peers?: string[] };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  const reg = registry as unknown as { conn: typeof conn };
  const dropped = [...registry.entries.keys()].sort().find((a) => registry.entries.get(a)?.manifest) ?? '';
  const naming = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ notes: 1, at: Date.now(), nodes: [{ address: dropped, checks: 3, up: 3, sent: 0, answered: 0 }] })) : res.writeHead(404).end()));
  await new Promise<void>((done) => naming.listen(0, '127.0.0.1', () => done()));
  const realConn = reg.conn;
  reg.conn = Object.assign(Object.create(realConn) as object, {
    getProgramAccounts: async (...a: Parameters<typeof conn.getProgramAccounts>) => (await realConn.getProgramAccounts(...a)).filter((x) => x.pubkey.toBase58() !== dropped),
  }) as unknown as typeof conn;
  opts.peers = [`http://127.0.0.1:${(naming.address() as { port: number }).port}`];
  await rp.readPeers?.();
  await registry.refresh();
  const st = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers?: { address: string; found?: string }[]; rpcLeftOut?: number };
  writeFileSync(join(WORK, 'router-map.json'), JSON.stringify({ status: st, spend: await (await fetch(`${ROUTER}/orrery/spend?since=24h&by=model`)).json() }, null, 1));
  const cliPeers = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'peers', '--router', ROUTER], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out)); });
  reg.conn = realConn;
  opts.peers = [];
  await rp.readPeers?.();
  await registry.refresh();
  naming.closeAllConnections();
  await new Promise((done) => naming.close(done));
  const marked = (st.providers ?? []).filter((p) => p.found === 'peers').map((p) => p.address);
  const line = cliPeers.split('\n').find((l) => l.includes('found through peers')) ?? '';
  const after = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers?: { found?: string }[] }).providers ?? [];
  check('the router says which node it found only through its peers: status found is peers, orrery peers lists it named by 1 peer router, and all are back to the RPC after',
    dropped !== '' && JSON.stringify(marked) === JSON.stringify([dropped]) && st.rpcLeftOut === 1 && /found through peers, named by 1 peer router, read on chain/.test(line) && after.every((p) => p.found === 'rpc'),
    `found through peers: ${marked.length} (rpcLeftOut ${st.rpcLeftOut ?? '?'}) · orrery peers: ${line.trim().replace(/[1-9A-HJ-NP-Za-km-z]{32,44}/g, '<address>').slice(0, 110) || 'no line'} · after: ${after.filter((p) => p.found === 'rpc').length} of ${after.length} from the RPC`);
  const mapNow = cliPeers.split('\n').find((l) => l.startsWith('the map: ')) ?? '';
  check('orrery peers says where the map came from in one line: how many listings are in the RPC\u2019s list and how many came from peers',
    mapNow === `the map: ${all4()} listings, ${all4() - 1} in the RPC's list, 1 from peers`,
    mapNow || 'no map line');
}
// A node a router has used does not vanish with the RPC: with an RPC that will not list the program and no peer at all,
// a router started from the same home finds the listings in its own record of the nodes it watched, each read on chain.
{
  const refusing = Object.assign(Object.create(conn) as object, { getProgramAccounts: () => Promise.reject(new Error('403 getProgramAccounts is not served on this RPC')) }) as unknown as typeof conn;
  const recorded = Object.keys(JSON.parse(readFileSync(WATCHED, 'utf8')) as Record<string, unknown>);
  const onChain = [...registry.entries.keys()].filter((a) => recorded.includes(a)).sort();
  const fromHome = new (Registry as unknown as new (...a: unknown[]) => InstanceType<typeof Registry>)(refusing, { allowDev: true, measurements: [] }, undefined, WATCHED);
  const result = await fromHome.refresh().then(() => 'listed', (e) => (e as Error).message);
  const found = [...fromHome.entries.keys()].sort();
  const kept = [...((fromHome as unknown as { fromRecord?: Set<string> }).fromRecord ?? [])].sort();
  const discovery = (fromHome as unknown as { discovery?: string }).discovery;
  check('with an RPC that will not list the program and no peers, a router finds the nodes in its own record, each read on chain',
    onChain.length > 0 && result === 'listed' && discovery === 'record' && JSON.stringify(found) === JSON.stringify(onChain) && JSON.stringify(kept) === JSON.stringify(onChain) && fromHome.usable().length > 0,
    `${recorded.length} in the record, ${onChain.length} of them listed · ${result.slice(0, 60)}, discovery ${discovery ?? 'none'}: ${found.length} found, ${fromHome.usable().length} ready`);
}
// Before adding a router as a peer, orrery peers --check says how many of the nodes it names are new to this router's map.
{
  const known = [...registry.entries.keys()][0];
  const stranger = Keypair.generate().publicKey.toBase58();
  const candidate = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ notes: 1, at: Date.now(), nodes: [{ address: known, checks: 2, up: 2, sent: 0, answered: 0 }, { address: stranger, checks: 1, up: 1, sent: 0, answered: 0 }] })) : res.writeHead(404).end()));
  await new Promise<void>((done) => candidate.listen(0, '127.0.0.1', () => done()));
  const curl = `http://127.0.0.1:${(candidate.address() as { port: number }).port}`;
  const checked = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'peers', '--check', curl, '--router', ROUTER], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out)); });
  candidate.closeAllConnections();
  await new Promise((done) => candidate.close(done));
  const line = checked.split('\n').find((l) => l.includes('your map')) ?? '';
  check('orrery peers --check says how many of the nodes a router names are new to this router\u2019s map, before it is added',
    line === '1 of the 2 nodes it names is not on your map yet (1 already is): once added, your router reads it on chain and keeps it only if it is a listing',
    line || checked.split('\n')[0].replace(/127\.0\.0\.1:\d+/, '<host>').slice(0, 120) || 'no answer');
}
// orrery doctor with an RPC that will not list the program (as many public ones do) still checks the nodes in the
// router's own record, each read on chain: an RPC in front of the rehearsal validator refuses getProgramAccounts only.
{
  const refusingRpc = createHttpServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    const msg = JSON.parse(body) as { method?: string; id?: unknown };
    if (!Array.isArray(msg) && msg.method === 'getProgramAccounts') return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code: -32010, message: 'getProgramAccounts is not served on this RPC' } }));
    const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
    res.writeHead(r.status, { 'content-type': 'application/json' }).end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise<void>((done) => refusingRpc.listen(0, '127.0.0.1', () => done()));
  const viaRefusing = `http://127.0.0.1:${(refusingRpc.address() as { port: number }).port}`;
  const recorded = Object.keys(JSON.parse(readFileSync(WATCHED, 'utf8')) as Record<string, unknown>).filter((a) => registry.entries.has(a)).length;
  const lines = await doctor({ rpc: viaRefusing, mint: usdc, router: ROUTER, deposit: USD, routerHome: join(WATCHED, '..') });
  refusingRpc.closeAllConnections();
  await new Promise((done) => refusingRpc.close(done));
  const listings = lines.find((l) => l.what === 'listings');
  check('orrery doctor with an RPC that will not list the program checks the nodes in the router\u2019s own record on chain, and says so',
    recorded > 0 && listings?.ok === true && (listings.detail ?? '').startsWith(`${recorded} from this router\u2019s own record of the nodes it watched, each read on chain`),
    `${recorded} of the record listed · listings: ${listings?.ok ?? '?'}, ${(listings?.detail ?? 'no line').slice(0, 140)}`);
}
// Between peer relays that are just as busy, the peer that answered this router's last read quicker comes first: two
// signed peers each offer a relay with one connection open, one of them answers its notes 300 ms late.
{
  const opts = routerOpts as { peers?: string[] };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  const { signNotes: signQ } = await import('../src/router/notes.ts');
  const { signerOf: signerQ } = await import('../src/keys.ts');
  const late = new Map<number, number>();
  const offer = (relayPort: number) => {
    const k = Keypair.generate();
    return createHttpServer((req, res) => {
      const reply = () => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(signQ({ notes: 1, at: Date.now(), nodes: [] }, k.publicKey.toBase58(), signerQ(k)))) : req.url === '/orrery/peers' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ peers: [], relay: { port: relayPort, open: 1 } })) : res.writeHead(404).end());
      const ms = late.get(relayPort) ?? 0;
      if (req.url === '/orrery/notes' && ms) setTimeout(reply, ms);
      else reply();
    });
  };
  const slow = offer(7676);
  const quick = offer(7777);
  await Promise.all([slow, quick].map((srv) => new Promise<void>((done) => srv.listen(0, '127.0.0.1', () => done()))));
  const [slowUrl, quickUrl] = [slow, quick].map((srv) => `http://127.0.0.1:${(srv.address() as { port: number }).port}`);
  // The slow peer is met first (so it comes first in any order that is only the order of meeting), then it slows down.
  opts.peers = [slowUrl];
  await rp.readPeers?.();
  late.set(7676, 300);
  opts.peers = [slowUrl, quickUrl];
  await rp.readPeers?.();
  const relaysNow = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'peers', '--relays', '--router', ROUTER], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out)); });
  const ms = (((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers?: { readMs?: number | null }[] }).peers ?? []).map((p) => p.readMs ?? -1);
  opts.peers = [];
  await rp.readPeers?.();
  for (const srv of [slow, quick]) { srv.closeAllConnections(); await new Promise((done) => srv.close(done)); }
  const rl = relaysNow.split('\n');
  check('orrery peers --relays, with two signed peers offering relays, says --spread-relays would use both',
    relaysNow.split('\n').includes("Or start it with --proxy-via-peers --spread-relays: it uses all 2 of these signed peers' relays, each node always through the same one, so no single peer sees all of your traffic."),
    relaysNow.split('\n').filter((l) => l.includes('spread')).join(' | ').slice(0, 120) || 'no spread line');
  check('between peer relays just as busy, the peer that answered quicker comes first in orrery peers --relays (and for --proxy-via-peers)',
    rl[0] === '2 peer relays you can use, least busy first:' && rl[1]?.startsWith('  --proxy http://127.0.0.1:7777') && rl[2]?.startsWith('  --proxy http://127.0.0.1:7676'),
    `${rl.slice(1, 3).map((l) => l.trim().split('  ')[0]).join(' then ') || 'no list'} · reads took ${ms.join(' / ')} ms`);
}
// The peer-relay blocks below run as a router with --proxy-via-peers and no proxy given by hand would: a proxy given by
// hand comes first and the peers' relays stand aside under it (see the check after them).
const proxyBeforeRelays = nodeProxyNow();
setNodeProxy(null);
// A peer relay that cannot be reached is not the node's fault: with --proxy-via-peers on a signed peer's relay whose port
// nothing listens on, a request still gets its answer the router's own way, the log says the relay could not be reached,
// and the next choice passes it over.
{
  const opts = routerOpts as { peers?: string[]; proxyViaPeers?: boolean };
  const rp = router as unknown as { readPeers?: () => Promise<void>; log: (l: string) => void };
  const { signNotes: signD } = await import('../src/router/notes.ts');
  const { signerOf: signerD } = await import('../src/keys.ts');
  const k = Keypair.generate();
  let deadPort = 0;
  const offering = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(signD({ notes: 1, at: Date.now(), nodes: [] }, k.publicKey.toBase58(), signerD(k)))) : req.url === '/orrery/peers' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ peers: [], relay: { port: deadPort, open: 0 } })) : res.writeHead(404).end()));
  await new Promise<void>((done) => offering.listen(0, '127.0.0.1', () => done()));
  const peerPortD = (offering.address() as { port: number }).port;
  // A port that nothing listens on: taken while the peer above is already listening, so the two cannot be the same.
  const gone = createHttpServer();
  await new Promise<void>((done) => gone.listen(0, '127.0.0.1', () => done()));
  deadPort = (gone.address() as { port: number }).port;
  await new Promise((done) => gone.close(done));
  const heard: string[] = [];
  const logWas = rp.log;
  rp.log = (l) => { heard.push(l); logWas.call(router, l); };
  opts.peers = [`http://127.0.0.1:${(offering.address() as { port: number }).port}`];
  opts.proxyViaPeers = true;
  await rp.readPeers?.();
  const statusD = async () => (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peerRelay?: string | null };
  const chosen = (await statusD()).peerRelay ?? null;
  for (const o of router.stats.all().values()) o.cooldownUntil = 0;
  const answered = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-patience': '0' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'Say ok.' }] }) });
  await answered.text();
  const after = (await statusD()).peerRelay ?? null;
  await rp.readPeers?.();
  const again = (await statusD()).peerRelay ?? null;
  const relaysDown = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'peers', '--relays', '--router', ROUTER], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out)); });
  const viaDown = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'nodes via')?.detail ?? '';
  opts.proxyViaPeers = false;
  opts.peers = [];
  await rp.readPeers?.();
  rp.log = logWas;
  offering.closeAllConnections();
  await new Promise((done) => offering.close(done));
  const said = heard.filter((l) => l.startsWith(`nodes: the peer relay http://127.0.0.1:${deadPort} could not be reached`));
  check('a peer relay that cannot be reached does not cost the answer: the request goes the router\u2019s own way, the log says so once, and the relay is passed over',
    chosen === `http://127.0.0.1:${deadPort}` && answered.status === 200 && after === null && again === null && said.length === 1 && said[0].includes('passed over for 5 min'),
    `chose ${chosen ? chosen.replace(String(deadPort), '<dead>') : 'nothing'} (peer on ${peerPortD === deadPort ? 'the same port' : 'another port'}) · answer ${answered.status} · after ${after ?? 'own route'}, next choice ${again ?? 'own route'} · log: ${said.length} line(s)`);
  const downLine = relaysDown.split('\n').find((l) => l.includes('could not be reached')) ?? '';
  check('orrery doctor says --proxy-via-peers has no relay to use because one was passed over after it could not be reached',
    viaDown.startsWith('--proxy-via-peers is on, but no signed peer offers a relay that takes connections now (1 passed over for a few minutes after it could not be reached), so the nodes are reached'),
    viaDown.slice(0, 160) || 'no nodes via line');
  check('orrery peers --relays says which peer relay could not be reached and for how long it is passed over, and does not offer it',
    downLine === `1 could not be reached and is passed over for now: http://127.0.0.1:${peerPortD} (5 more min)` && !relaysDown.includes(`--proxy http://127.0.0.1:${deadPort}`),
    downLine.replaceAll(String(peerPortD), '<peer>') || relaysDown.split('\n')[0].slice(0, 120) || 'no answer');
}
// Routers relay for each other: a router opened with --relay passes another router's traffic on to the nodes listed on
// chain (as that router's --proxy), forwarded plain http and CONNECT tunnels alike, and refuses anything else; the
// relay port never answers as the router itself.
{
  const r = router as unknown as { startRelay?: (port: number, host?: string) => Promise<number> };
  const relayPort = r.startRelay ? await r.startRelay(0, '127.0.0.1') : 0;
  const { viaProxy } = await import('../src/proxy.ts');
  const relayProxy = parseProxy(`http://127.0.0.1:${relayPort}`);
  const ibUrl = `http://127.0.0.1:${providerSpecs[1].port}`;
  const viaRelay = relayPort ? await viaProxy(relayProxy, `${ibUrl}/health`, { timeoutMs: 5_000 }).then(async (x) => ({ status: x.status, body: await x.text() })).catch((e) => ({ status: 0, body: String(e) })) : { status: 0, body: 'no relay' };
  const notNode = relayPort ? await viaProxy(relayProxy, 'http://127.0.0.1:19102/v1/models', { timeoutMs: 5_000 }).then(async (x) => ({ status: x.status, body: await x.text() })).catch((e) => ({ status: 0, body: String(e) })) : { status: 0, body: 'no relay' };
  const raw = (line: string) => new Promise<string>((done) => {
    if (!relayPort) return done('no relay');
    let got = '';
    const sock = netConnect(relayPort, '127.0.0.1', () => sock.write(line));
    sock.on('data', (c) => {
      got += c.toString('latin1');
      if (got.startsWith('HTTP/1.1 200 Connection Established\r\n\r\n') && !got.includes('\r\n\r\nHTTP/1.1')) sock.write(`GET /health HTTP/1.1\r\nhost: 127.0.0.1:${providerSpecs[1].port}\r\nconnection: close\r\n\r\n`);
    });
    sock.on('close', () => done(got));
    sock.on('error', () => done(got || 'error'));
    setTimeout(() => sock.destroy(), 4_000);
  });
  const tunnel = await raw(`CONNECT 127.0.0.1:${providerSpecs[1].port} HTTP/1.1\r\nhost: 127.0.0.1:${providerSpecs[1].port}\r\n\r\n`);
  const tunnelNotNode = await raw('CONNECT 127.0.0.1:19102 HTTP/1.1\r\nhost: 127.0.0.1:19102\r\n\r\n');
  const asRouter = relayPort ? await fetch(`http://127.0.0.1:${relayPort}/orrery/status`).then((x) => x.status).catch(() => 0) : 0;
  const relaySt = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { relay?: { port: number | null; relayed: number; refused: number } | null }).relay;
  check('a router opened with --relay passes other routers\' traffic on to listed nodes only, forwarded or tunnelled, and never answers as the router',
    viaRelay.status === 200 && notNode.status === 403 && /relay_refused/.test(notNode.body)
    && tunnel.startsWith('HTTP/1.1 200 Connection Established') && /\r\n\r\nHTTP\/1\.1 200/.test(tunnel) && tunnelNotNode.startsWith('HTTP/1.1 403')
    && asRouter === 403 && !!relaySt && relaySt.relayed >= 2 && relaySt.refused >= 3,
    `node /health through the relay ${viaRelay.status} · a non-node address ${notNode.status} · CONNECT to the node ${tunnel.split('\r\n')[0] || 'nothing'}, then ${(/\r\n\r\n(HTTP\/1\.1 \d+)/.exec(tunnel) ?? [])[1] ?? 'nothing'} · CONNECT elsewhere ${tunnelNotNode.split('\r\n')[0] || 'nothing'} · the router API on the relay port ${asRouter} · relayed ${relaySt?.relayed ?? '?'}, refused ${relaySt?.refused ?? '?'}`);
}
// A relay is shared, so one address cannot take it over: it carries up to --relay-per-client connections at a time for
// one address (16 unless told) and turns the next away with 429 until one finishes, tunnels and forwarded requests alike.
{
  const opts = routerOpts as { relayPerClient?: number };
  type RelaySt = { port?: number | null; open?: number; perClient?: number } | null | undefined;
  const relayNow = async () => ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { relay?: RelaySt }).relay;
  const port = (await relayNow())?.port ?? 0;
  const nodePort = providerSpecs[1].port;
  opts.relayPerClient = 2;
  const hold = () => new Promise<{ sock: ReturnType<typeof netConnect> | null; head: string }>((done) => {
    if (!port) return done({ sock: null, head: 'no relay' });
    let got = '';
    const sock = netConnect(port, '127.0.0.1', () => sock.write(`CONNECT 127.0.0.1:${nodePort} HTTP/1.1\r\nhost: 127.0.0.1:${nodePort}\r\n\r\n`));
    sock.on('data', (c) => {
      got += c.toString('latin1');
      if (got.includes('\r\n\r\n')) done({ sock, head: got.split('\r\n')[0] });
    });
    sock.on('error', () => done({ sock: null, head: got.split('\r\n')[0] || 'error' }));
    sock.on('close', () => done({ sock: null, head: got.split('\r\n')[0] || 'closed' }));
    setTimeout(() => done({ sock, head: got.split('\r\n')[0] || 'nothing' }), 4_000);
  });
  const first = await hold();
  const second = await hold();
  const third = await hold();
  const mid = await relayNow();
  const { viaProxy } = await import('../src/proxy.ts');
  const forwarded = port ? await viaProxy(parseProxy(`http://127.0.0.1:${port}`), `http://127.0.0.1:${nodePort}/health`, { timeoutMs: 5_000 }).then((x) => x.status).catch(() => 0) : 0;
  first.sock?.destroy();
  await new Promise((r) => setTimeout(r, 300));
  const after = await hold();
  for (const h of [second, third, after]) h.sock?.destroy();
  opts.relayPerClient = undefined;
  await new Promise((r) => setTimeout(r, 300));
  const end = await relayNow();
  const ok = 'HTTP/1.1 200 Connection Established';
  check('a relay carries up to --relay-per-client connections at a time for one address and turns the next away with 429 until one finishes, tunnels and forwarded requests alike',
    first.head === ok && second.head === ok && third.head === 'HTTP/1.1 429 Too Many Requests' && forwarded === 429
    && mid?.open === 2 && mid?.perClient === 2 && after.head === ok && end?.open === 0 && end?.perClient === 16,
    `two held tunnels: ${first.head} / ${second.head} · a third: ${third.head} · a forwarded request meanwhile ${forwarded} · status ${mid?.open ?? '?'} open of ${mid?.perClient ?? '?'} · after one closes: ${after.head} · all closed: ${end?.open ?? '?'} open, limit back to ${end?.perClient ?? '?'}`);
}
// A peer that does not answer is said, not left out: one that never answered (a mistyped or unreachable address) shows
// as "no answer yet" with the reads tried, and one that answered before keeps its notes, for up to an hour, with the
// reads it has missed since.
{
  const opts = routerOpts as { peers?: string[]; shareNotes?: boolean };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  const listen = async (srv: ReturnType<typeof createHttpServer>) => {
    await new Promise<void>((done) => srv.listen(0, '127.0.0.1', () => done()));
    return (srv.address() as { port: number }).port;
  };
  const closed = createHttpServer();
  const goneUrl = `http://127.0.0.1:${await listen(closed)}`;
  await new Promise((done) => closed.close(done));
  opts.shareNotes = true;
  const ours = (await (await fetch(`${ROUTER}/orrery/notes`)).json()) as { nodes: unknown[] };
  opts.shareNotes = false;
  const live = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(ours)) : res.writeHead(404).end()));
  const quietUrl = `http://127.0.0.1:${await listen(live)}`;
  opts.peers = [goneUrl, quietUrl];
  await rp.readPeers?.();
  live.closeAllConnections();
  await new Promise((done) => live.close(done));
  await rp.readPeers?.();
  type Peer = { url: string; nodes: number; refused: string | null; at?: number; missed?: number };
  const peers = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers?: Peer[] }).peers ?? [];
  const gone = peers.find((p) => p.url === goneUrl);
  const quiet = peers.find((p) => p.url === quietUrl);
  const lines = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).filter((l) => l.what.trim() === 'peer').map((l) => l.detail);
  opts.peers = [];
  await rp.readPeers?.();
  check('a peer that does not answer is said, not left out: one that never answered shows "no answer yet" with the reads tried, one that went quiet keeps its notes with the reads missed since',
    gone?.at === 0 && gone.missed === 2 && gone.nodes === 0 && !gone.refused && !!quiet?.at && quiet.missed === 1 && quiet.nodes === ours.nodes.length && !quiet.refused
    && lines.includes(`${goneUrl}: no answer yet (2 reads tried)`) && lines.some((l) => l.startsWith(`${quietUrl}: `) && l.endsWith('; no answer to the last read, these notes are kept for up to an hour')),
    `never answered: ${gone ? `${gone.missed ?? '?'} reads missed, ${gone.nodes} nodes` : 'not shown'} · answered, then went quiet: ${quiet ? `${quiet.missed ?? '?'} missed, ${quiet.nodes} nodes kept` : 'not shown'} · doctor: ${lines.map((l) => l.replace(/http:\/\/127\.0\.0\.1:\d+/, '<peer>')).join(' | ') || 'no peer lines'}`);
}
// --relay-peers-only: the relay carries traffic only from the addresses of this router's peers. A client whose address
// is not a peer's is turned away; once a peer at that address is given, it is carried.
{
  const opts = routerOpts as { peers?: string[]; relayPeersOnly?: boolean };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  const relayAt = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { relay?: { port: number | null } | null }).relay?.port ?? 0;
  const nodePort = providerSpecs[1].port;
  const tunnelHead = () => new Promise<string>((done) => {
    if (!relayAt) return done('no relay');
    let got = '';
    const sock = netConnect(relayAt, '127.0.0.1', () => sock.write(`CONNECT 127.0.0.1:${nodePort} HTTP/1.1\r\nhost: 127.0.0.1:${nodePort}\r\n\r\n`));
    sock.on('data', (c) => { got += c.toString('latin1'); if (got.includes('\r\n\r\n')) { done(got.split('\r\n\r\n')[0].split('\r\n')[0] + (got.includes('peer routers') ? ' (peer routers only)' : '')); sock.destroy(); } });
    sock.on('error', () => done(got || 'error'));
    sock.on('close', () => done(got.split('\r\n')[0] || 'closed'));
  });
  opts.relayPeersOnly = true;
  opts.peers = ['http://127.0.0.2:9'];
  await rp.readPeers?.();
  const stranger = await tunnelHead();
  const st = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { relay?: { peersOnly?: boolean } | null }).relay;
  opts.peers = ['http://127.0.0.1:9'];
  await rp.readPeers?.();
  const peer = await tunnelHead();
  opts.relayPeersOnly = false;
  opts.peers = [];
  await rp.readPeers?.();
  check('--relay-peers-only carries traffic only for the router\u2019s peers: an address that is not a peer\u2019s is turned away, a peer\u2019s is carried',
    stranger === 'HTTP/1.1 403 Forbidden (peer routers only)' && peer === 'HTTP/1.1 200 Connection Established' && st?.peersOnly === true,
    `not a peer: ${stranger} · a peer at that address: ${peer} · status peersOnly ${st?.peersOnly ?? '?'}`);
}
// The relay counts the bytes it carries for other routers, both ways, and the status and orrery doctor say them: a
// request sent through a tunnel to a listed node and its answer add exactly their own length.
{
  const relayStatus = async () => ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { relay?: { port: number | null; bytes?: number } | null }).relay ?? null;
  const before = await relayStatus();
  const nodePort = providerSpecs[1].port;
  const ask = `GET /orrery/notes HTTP/1.1\r\nhost: 127.0.0.1:${nodePort}\r\nconnection: close\r\n\r\n`;
  const answer = await new Promise<Buffer>((done) => {
    if (!before?.port) return done(Buffer.alloc(0));
    let got = Buffer.alloc(0);
    let open = false;
    const sock = netConnect(before.port, '127.0.0.1', () => sock.write(`CONNECT 127.0.0.1:${nodePort} HTTP/1.1\r\nhost: 127.0.0.1:${nodePort}\r\n\r\n`));
    sock.on('data', (c: Buffer) => {
      if (open) return void (got = Buffer.concat([got, c]));
      const all = Buffer.concat([got, c]);
      const end = all.indexOf('\r\n\r\n');
      if (end < 0) return void (got = all);
      open = true;
      got = all.subarray(end + 4);
      sock.write(ask);
    });
    sock.on('close', () => done(got));
    sock.on('error', () => done(got));
  });
  await new Promise((done) => setTimeout(done, 50));
  const after = await relayStatus();
  const added = (after?.bytes ?? NaN) - (before?.bytes ?? NaN);
  const want = Buffer.byteLength(ask) + answer.length;
  const relayDoctor = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'relay')?.detail ?? '';
  check('the relay counts the bytes it carries for other routers, both ways: a request through it and the answer add exactly their length, and orrery doctor says the total',
    answer.length > 0 && added === want && /^open on port \d+: carried \d+ \([\d.]+ (K|M|G)?B\), /.test(relayDoctor),
    `sent ${Buffer.byteLength(ask)} B, got back ${answer.length} B · the relay counted ${Number.isFinite(added) ? `${added} B` : 'nothing'} · doctor: ${relayDoctor.slice(0, 120) || 'no relay line'}`);
}
// --relay-max-mb: once the relay has carried its limit for the day it turns new connections away (429, saying when it
// carries again), and the status and orrery doctor say how much of it is used. Without the limit it carries again.
{
  const opts = routerOpts as { relayMaxBytes?: number };
  const relayStatus = async () => ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { relay?: { port: number | null; today?: number; maxBytes?: number | null } | null }).relay ?? null;
  const at = (await relayStatus())?.port ?? 0;
  const nodePort = providerSpecs[1].port;
  const through = (send: boolean) => new Promise<string>((done) => {
    if (!at) return done('no relay');
    let got = '';
    let sent = false;
    const sock = netConnect(at, '127.0.0.1', () => sock.write(`CONNECT 127.0.0.1:${nodePort} HTTP/1.1\r\nhost: 127.0.0.1:${nodePort}\r\n\r\n`));
    sock.on('data', (c: Buffer) => {
      got += c.toString('latin1');
      if (!sent && got.includes('\r\n\r\n')) {
        sent = true;
        if (send && got.startsWith('HTTP/1.1 200')) sock.write(`GET /orrery/notes HTTP/1.1\r\nhost: 127.0.0.1:${nodePort}\r\nconnection: close\r\n\r\n`);
        else sock.end();
      }
    });
    sock.on('close', () => done(got));
    sock.on('error', () => done(got || 'error'));
  });
  opts.relayMaxBytes = ((await relayStatus())?.today ?? 0) + 1;
  const first = (await through(true)).split('\r\n')[0];
  await new Promise((done) => setTimeout(done, 50));
  const full = await through(false);
  const st = await relayStatus();
  const capLine = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'relay')?.detail ?? '';
  opts.relayMaxBytes = undefined;
  const again = (await through(false)).split('\r\n')[0];
  check('--relay-max-mb: once the relay has carried its limit for the day, new connections get 429 and when it carries again; the status and orrery doctor say how much is used; without the limit it carries again',
    first === 'HTTP/1.1 200 Connection Established' && full.startsWith('HTTP/1.1 429') && /this relay has carried its [\d.]+ [KMG]?B for today; it carries again in about \d+ h/.test(full)
    && typeof st?.maxBytes === 'number' && (st?.today ?? 0) > st.maxBytes && / of [\d.]+ [KMG]?B today \(listed nodes only\)$/.test(capLine) && again === 'HTTP/1.1 200 Connection Established',
    `under the limit: ${first} · over it: ${full.split('\r\n').filter(Boolean).pop() ?? full.split('\r\n')[0]} · doctor: …${capLine.slice(-60)} · limit lifted: ${again}`);
}
// A relay that has carried its limit for today says so at /orrery/peers, and a router reading that peer says the relay is
// full for today (status, orrery doctor), so nobody points --proxy at a relay that will turn them away.
{
  const opts = routerOpts as { relayMaxBytes?: number; shareNotes?: boolean; peers?: string[] };
  opts.shareNotes = true;
  opts.relayMaxBytes = 1;
  const ownFull = ((await (await fetch(`${ROUTER}/orrery/peers`)).json()) as { relay?: { full?: boolean } | null }).relay?.full ?? null;
  opts.relayMaxBytes = undefined;
  const ownOpen = ((await (await fetch(`${ROUTER}/orrery/peers`)).json()) as { relay?: { full?: boolean } | null }).relay?.full ?? null;
  opts.shareNotes = false;
  const fullPeer = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ notes: 1, at: Date.now(), nodes: [] })) : req.url === '/orrery/peers' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ peers: [], relay: { port: 7272, open: 0, full: true } })) : res.writeHead(404).end()));
  await new Promise<void>((done) => fullPeer.listen(0, '127.0.0.1', () => done()));
  const fullUrl = `http://127.0.0.1:${(fullPeer.address() as { port: number }).port}`;
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  opts.peers = [fullUrl];
  await rp.readPeers?.();
  const shown = (((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers?: { url: string; relayFull?: boolean | null }[] }).peers ?? []).find((p) => p.url === fullUrl)?.relayFull ?? null;
  const fullLine = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'peer' && l.detail.includes(fullUrl))?.detail ?? '';
  opts.peers = [];
  await rp.readPeers?.();
  fullPeer.closeAllConnections();
  await new Promise((done) => fullPeer.close(done));
  check('a relay at its daily limit says so at /orrery/peers, and a router reading that peer says its relay is full for today',
    ownFull === true && ownOpen === false && shown === true && fullLine.endsWith('; relays on port 7272 (0 open now, full for today), usable as --proxy http://<its host>:7272'),
    `own relay over its limit: full ${ownFull}, without one: full ${ownOpen} · a full peer: status relayFull ${shown}, doctor: …${fullLine.slice(-90)}`);
}
// The router log says once when the relay reaches its daily limit, so an operator sees why peers are turned away; the
// bytes and the refusals after it add no further line.
{
  const opts = routerOpts as { relayMaxBytes?: number };
  const relayNow = async () => ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { relay?: { port: number | null; today?: number } | null }).relay ?? null;
  const at = (await relayNow())?.port ?? 0;
  const nodePort = providerSpecs[1].port;
  const once = (send: boolean) => new Promise<string>((done) => {
    if (!at) return done('no relay');
    let got = '';
    let sent = false;
    const sock = netConnect(at, '127.0.0.1', () => sock.write(`CONNECT 127.0.0.1:${nodePort} HTTP/1.1\r\nhost: 127.0.0.1:${nodePort}\r\n\r\n`));
    sock.on('data', (c: Buffer) => {
      got += c.toString('latin1');
      if (!sent && got.includes('\r\n\r\n')) {
        sent = true;
        if (send && got.startsWith('HTTP/1.1 200')) sock.write(`GET /orrery/notes HTTP/1.1\r\nhost: 127.0.0.1:${nodePort}\r\nconnection: close\r\n\r\n`);
        else sock.end();
      }
    });
    sock.on('close', () => done(got.split('\r\n')[0]));
    sock.on('error', () => done(got.split('\r\n')[0] || 'error'));
  });
  const heard: string[] = [];
  const keepLog = (router as unknown as { log: (l: string) => void }).log;
  (router as unknown as { log: (l: string) => void }).log = (l) => { heard.push(l); keepLog(l); };
  opts.relayMaxBytes = ((await relayNow())?.today ?? 0) + 1;
  const crossing = await once(true);
  await new Promise((done) => setTimeout(done, 50));
  const after = await once(false);
  (router as unknown as { log: (l: string) => void }).log = keepLog;
  opts.relayMaxBytes = undefined;
  const lines = heard.filter((l) => l.startsWith('relay: carried its '));
  check('the router log says once when the relay reaches its daily limit, and not again for what comes after it',
    crossing === 'HTTP/1.1 200 Connection Established' && after.startsWith('HTTP/1.1 429') && lines.length === 1 && /^relay: carried its [\d.]+ [KMG]?B for today; new connections are turned away for about \d+ h, the ones open now finish$/.test(lines[0]),
    `${lines.length} line${lines.length === 1 ? '' : 's'}: ${lines[0] ?? 'none'} · then: ${after}`);
}
// The peers' summary line says how many of their relays are full for today, so an operator sees it before reading
// each peer: "1 relaying (1 full for today)".
{
  const opts = routerOpts as { peers?: string[] };
  const fullPeer = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ notes: 1, at: Date.now(), nodes: [] })) : req.url === '/orrery/peers' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ peers: [], relay: { port: 7272, open: 0, full: true } })) : res.writeHead(404).end()));
  await new Promise<void>((done) => fullPeer.listen(0, '127.0.0.1', () => done()));
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  opts.peers = [`http://127.0.0.1:${(fullPeer.address() as { port: number }).port}`];
  await rp.readPeers?.();
  const summary = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'peer routers')?.detail ?? '';
  opts.peers = [];
  await rp.readPeers?.();
  fullPeer.closeAllConnections();
  await new Promise((done) => fullPeer.close(done));
  check('the peers\u2019 summary line in orrery doctor says how many of their relays are full for today',
    summary === '1 peer router: 0 signed, 0 met through a peer, 0 refused, 1 relaying (1 full for today)',
    summary || 'no summary line');
}
// A router met through a peer also says which relay it runs, so relays two steps away are seen before they are needed;
// who it reads is never taken from it (first-hand introductions only).
{
  const opts = routerOpts as { peers?: string[]; shareNotes?: boolean; meetPeers?: boolean };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  const { signNotes: signMet } = await import('../src/router/notes.ts');
  const { signerOf: signerMet } = await import('../src/keys.ts');
  const ourKey = (channels as unknown as { session: Keypair }).session.publicKey.toBase58();
  opts.shareNotes = true;
  const ours = (await (await fetch(`${ROUTER}/orrery/notes`)).json()) as { nodes: never[] };
  const metKey = Keypair.generate();
  const json = (body: unknown) => (res: import('node:http').ServerResponse) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  const d = createHttpServer((req, res) => (req.url === '/orrery/notes' ? json(signMet({ notes: 1, at: Date.now(), nodes: ours.nodes }, metKey.publicKey.toBase58(), signerMet(metKey)))(res) : req.url === '/orrery/peers' ? json({ peers: [{ url: 'http://127.0.0.1:9', by: metKey.publicKey.toBase58() }], relay: { port: 7373, open: 1 } })(res) : res.writeHead(404).end()));
  await new Promise<void>((done) => d.listen(0, '127.0.0.1', () => done()));
  const dUrl = `http://127.0.0.1:${(d.address() as { port: number }).port}`;
  const a = createHttpServer((req, res) => (req.url === '/orrery/notes' ? json(ours)(res) : req.url === '/orrery/peers' ? json({ peers: [{ url: dUrl, by: metKey.publicKey.toBase58() }] })(res) : res.writeHead(404).end()));
  await new Promise<void>((done) => a.listen(0, '127.0.0.1', () => done()));
  const aUrl = `http://127.0.0.1:${(a.address() as { port: number }).port}`;
  opts.meetPeers = true;
  opts.peers = [`${aUrl}#${ourKey}`];
  await rp.readPeers?.();
  const rows = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers?: { url: string; via?: string | null; relayPort?: number | null; relayOpen?: number | null }[] }).peers ?? [];
  const dRow = rows.find((p) => p.url === dUrl);
  const twoSteps = rows.some((p) => p.url === 'http://127.0.0.1:9');
  opts.peers = [];
  opts.meetPeers = false;
  opts.shareNotes = false;
  await rp.readPeers?.();
  for (const srv of [a, d]) {
    srv.closeAllConnections();
    await new Promise((done) => srv.close(done));
  }
  check('a router met through a peer also says which relay it runs (port and how busy), and who it reads is not taken from it',
    dRow?.via === aUrl && dRow.relayPort === 7373 && dRow.relayOpen === 1 && !twoSteps,
    `met router: via ${dRow?.via ? '<peer>' : dRow?.via ?? 'not met'}, relay ${dRow?.relayPort ?? 'none'} (${dRow?.relayOpen ?? '?'} open) · its own introduction taken: ${twoSteps}`);
}
// orrery peers --relays: the peers' relays as --proxy lines with each peer's own host, least busy first; a relay full for
// today is left out and said.
{
  const opts = routerOpts as { peers?: string[] };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  const relayPeer = (port: number, open: number, full: boolean) => createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ notes: 1, at: Date.now(), nodes: [] })) : req.url === '/orrery/peers' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ peers: [], relay: { port, open, full } })) : res.writeHead(404).end()));
  const servers = [relayPeer(7272, 3, false), relayPeer(7373, 0, false), relayPeer(7474, 0, true)];
  const urls: string[] = [];
  for (const srv of servers) {
    await new Promise<void>((done) => srv.listen(0, '127.0.0.1', () => done()));
    urls.push(`http://127.0.0.1:${(srv.address() as { port: number }).port}`);
  }
  opts.peers = urls;
  await rp.readPeers?.();
  const relaysOut = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'peers', '--relays', '--router', ROUTER], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  opts.peers = [];
  await rp.readPeers?.();
  for (const srv of servers) {
    srv.closeAllConnections();
    await new Promise((done) => srv.close(done));
  }
  const lines = relaysOut.split('\n');
  check('orrery peers --relays lists the peers\u2019 relays as --proxy lines with each peer\u2019s host, least busy first, and leaves out a full one',
    lines[0] === '2 peer relays you can use, least busy first:' && lines[1] === `  --proxy http://127.0.0.1:7373  (${urls[1]}, 0 open now, unsigned)` && lines[2] === `  --proxy http://127.0.0.1:7272  (${urls[0]}, 3 open now, unsigned)` && lines[3] === `1 full for today, left out: ${urls[2]}`,
    relaysOut.replaceAll('127.0.0.1', '<host>').split('\n').join(' | ').slice(0, 300) || 'nothing printed');
}
// --spread-relays: with three signed peers each offering a relay that carries traffic (this router's own and two more),
// the router spreads the nodes over them, each node always through the same relay: a round of health checks goes through
// exactly the relays the nodes are assigned to (the rehearsal's nodes land on more than one), and orrery doctor lists them.
{
  const opts = routerOpts as { peers?: string[]; proxyViaPeers?: boolean; spreadRelays?: boolean };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  const { signNotes: signS } = await import('../src/router/notes.ts');
  const { signerOf: signerS } = await import('../src/keys.ts');
  const { Relay: RelayS, allowedTargets: allowedS } = await import('../src/router/relay.ts');
  const statusS = async () => (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peerRelays?: string[]; relay?: { port: number | null; relayed: number } | null };
  const ownPort = (await statusS()).relay?.port ?? 0;
  const endpoints = () => [...registry.entries.values()].filter((e) => e.account.active).map((e) => e.account.endpoint);
  const second = new RelayS({ allowed: () => allowedS(endpoints()), perClient: () => 16 });
  const third = new RelayS({ allowed: () => allowedS(endpoints()), perClient: () => 16 });
  await Promise.all([second, third].map((r) => new Promise<void>((done) => r.server.listen(0, '127.0.0.1', () => done()))));
  const secondPort = (second.server.address() as { port: number }).port;
  const thirdPort = (third.server.address() as { port: number }).port;
  const offer = (relayPort: number) => {
    const k = Keypair.generate();
    return createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(signS({ notes: 1, at: Date.now(), nodes: [] }, k.publicKey.toBase58(), signerS(k)))) : req.url === '/orrery/peers' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ peers: [], relay: { port: relayPort, open: 0 } })) : res.writeHead(404).end()));
  };
  const peerA = offer(ownPort);
  const peerB = offer(secondPort);
  const peerC = offer(thirdPort);
  await Promise.all([peerA, peerB, peerC].map((srv) => new Promise<void>((done) => srv.listen(0, '127.0.0.1', () => done()))));
  opts.peers = [peerA, peerB, peerC].map((srv) => `http://127.0.0.1:${(srv.address() as { port: number }).port}`);
  opts.proxyViaPeers = true;
  opts.spreadRelays = true;
  await rp.readPeers?.();
  const relays = (await statusS()).peerRelays ?? [];
  const ownBefore = (await statusS()).relay?.relayed ?? 0;
  const secondBefore = second.relayed;
  const thirdBefore = third.relayed;
  await registry.checkHealth();
  // A node that did not answer this round was never reached, so its relay carried nothing for it.
  const answeredNow = new Set(registry.usable().filter((e) => !(e as { unansweredAt?: number }).unansweredAt).map((e) => e.address));
  const ownCarried = ((await statusS()).relay?.relayed ?? 0) - ownBefore;
  const secondCarried = second.relayed - secondBefore;
  const thirdCarried = third.relayed - thirdBefore;
  const viaSpread = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'nodes via')?.detail ?? '';
  const viaRows = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers?: { address: string; via?: string | null }[] }).providers ?? [];
  const peersSpread = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'peers', '--router', ROUTER], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out)); });
  const ownUrl = `http://127.0.0.1:${ownPort}`;
  const secondUrl = `http://127.0.0.1:${secondPort}`;
  const thirdUrl = `http://127.0.0.1:${thirdPort}`;
  const viaOf = new Map(viaRows.map((p) => [p.address, p.via ?? null]));
  // One of the two extra relays goes away (the one carrying more nodes): the next round finds it unreachable, and only
  // the nodes that went through it move.
  const load = (u: string) => registry.usable().filter((e) => viaOf.get(e.address) === u).length;
  const [dropUrl, dropRelay] = load(thirdUrl) > load(secondUrl) ? [thirdUrl, third] : [secondUrl, second];
  dropRelay.server.closeAllConnections();
  await new Promise((done) => dropRelay.server.close(done));
  await registry.checkHealth();
  const viaAfter = new Map((((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers?: { address: string; via?: string | null }[] }).providers ?? []).map((p) => [p.address, p.via ?? null]));
  opts.spreadRelays = false;
  opts.proxyViaPeers = false;
  opts.peers = [];
  await rp.readPeers?.();
  for (const srv of [peerA, peerB, peerC, second.server, third.server]) { srv.closeAllConnections(); await new Promise((done) => srv.close(done)); }
  const leftover = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peerRelay?: string | null; peerRelays?: string[] };
  check('after a relay dropped out, turning --proxy-via-peers off leaves no peer relay in use',
    (leftover.peerRelay ?? null) === null && (leftover.peerRelays ?? []).length === 0,
    `peerRelay ${leftover.peerRelay ?? 'none'} · peerRelays ${(leftover.peerRelays ?? []).length}`);
  const assigned = registry.usable().map((e) => viaOf.get(e.address) ?? null);
  const reached = registry.usable().filter((e) => answeredNow.has(e.address)).map((e) => viaOf.get(e.address) ?? null);
  const toOwn = reached.filter((u) => u === ownUrl).length;
  const toSecond = reached.filter((u) => u === secondUrl).length;
  const toThird = reached.filter((u) => u === thirdUrl).length;
  check('--spread-relays spreads the nodes over every peer relay, each node always through the same one: a round of health checks goes through exactly the relays the nodes are assigned to',
    relays.length === 3 && [ownUrl, secondUrl, thirdUrl].every((u) => relays.includes(u)) && assigned.every((u) => u !== null && relays.includes(u))
    && (ownCarried > 0) === (toOwn > 0) && (secondCarried > 0) === (toSecond > 0) && (thirdCarried > 0) === (toThird > 0) && viaSpread.startsWith('spread over 3 peer relays (--spread-relays)'),
    `${relays.length} relays · answering nodes assigned ${toOwn} / ${toSecond} / ${toThird} (of ${assigned.length}) · carried ${ownCarried} / ${secondCarried} / ${thirdCarried} · doctor: ${viaSpread.slice(0, 40) || 'no line'}`);
  const routeNow = peersSpread.split('\n').find((l) => l.startsWith('your requests to nodes: ')) ?? '';
  const usableNow = registry.usable();
  const viaMatches = usableNow.filter((e) => relays.includes(viaOf.get(e.address) ?? '')).length;
  const byNodeLines = peersSpread.split('\n').filter((l) => / \u2192 http:\/\/127\.0\.0\.1:\d+$/.test(l)).length;
  check('under --spread-relays the status says which peer relay each node goes through, and orrery peers lists it node by node',
    usableNow.length > 0 && viaMatches === usableNow.length && byNodeLines === viaRows.filter((p) => p.via).length && byNodeLines >= usableNow.length,
    `${viaMatches} of ${usableNow.length} nodes' via match their relay · orrery peers: ${byNodeLines} node line(s)`);
  const stayed = registry.usable().filter((e) => viaOf.get(e.address) !== dropUrl);
  const moved = registry.usable().filter((e) => viaOf.get(e.address) === dropUrl);
  check('when a spread peer relay drops out, only the nodes that went through it move; every other node keeps its relay',
    stayed.every((e) => viaAfter.get(e.address) === viaOf.get(e.address)) && moved.every((e) => !!viaAfter.get(e.address) && viaAfter.get(e.address) !== dropUrl),
    `${moved.length} node(s) on the relay that went away, ${moved.filter((e) => viaAfter.get(e.address) && viaAfter.get(e.address) !== dropUrl).length} moved · ${stayed.length} elsewhere, ${stayed.filter((e) => viaAfter.get(e.address) === viaOf.get(e.address)).length} kept their relay`);
  check('orrery peers says how this router\u2019s own requests reach the nodes: spread over the 3 peer relays',
    routeNow.startsWith('your requests to nodes: spread over 3 peer relays (--spread-relays)'),
    routeNow.slice(0, 80) || 'no line');
}
// --proxy-via-peers stays with the relay it picked unless another is clearly less busy: with two signed peers' relays,
// one connection more on the relay in use keeps it; three more moves the router to the other.
{
  const opts = routerOpts as { peers?: string[]; proxyViaPeers?: boolean };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  const { signNotes: signK } = await import('../src/router/notes.ts');
  const { signerOf: signerK } = await import('../src/keys.ts');
  const { Relay: RelayK, allowedTargets: allowedK } = await import('../src/router/relay.ts');
  const statusK = async () => (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peerRelay?: string | null; relay?: { port: number | null } | null };
  const ownK = (await statusK()).relay?.port ?? 0;
  const other = new RelayK({ allowed: () => allowedK([...registry.entries.values()].filter((e) => e.account.active).map((e) => e.account.endpoint)), perClient: () => 16 });
  await new Promise<void>((done) => other.server.listen(0, '127.0.0.1', () => done()));
  const otherK = (other.server.address() as { port: number }).port;
  const open = new Map<number, number>([[ownK, 1], [otherK, 0]]);
  const offer = (relayPort: number) => {
    const k = Keypair.generate();
    return createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(signK({ notes: 1, at: Date.now(), nodes: [] }, k.publicKey.toBase58(), signerK(k)))) : req.url === '/orrery/peers' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ peers: [], relay: { port: relayPort, open: open.get(relayPort) ?? 0 } })) : res.writeHead(404).end()));
  };
  const pa = offer(ownK);
  const pb = offer(otherK);
  await Promise.all([pa, pb].map((srv) => new Promise<void>((done) => srv.listen(0, '127.0.0.1', () => done()))));
  opts.peers = [pa, pb].map((srv) => `http://127.0.0.1:${(srv.address() as { port: number }).port}`);
  opts.proxyViaPeers = true;
  await rp.readPeers?.();
  const first = (await statusK()).peerRelay ?? null;
  const relaysInUse = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'peers', '--relays', '--router', ROUTER], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out)); });
  const relaysJsonText = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'peers', '--relays', '--json', '--router', ROUTER], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out)); });
  const { handle: handleJ } = await import('../src/mcp.ts');
  const mcpJsonText = await (handleJ as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'peers', arguments: { relays: true, json: true } } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch(() => '');
  open.set(ownK, 0);
  open.set(otherK, 1);
  await rp.readPeers?.();
  const second = (await statusK()).peerRelay ?? null;
  open.set(otherK, 3);
  await rp.readPeers?.();
  const third = (await statusK()).peerRelay ?? null;
  opts.proxyViaPeers = false;
  opts.peers = [];
  await rp.readPeers?.();
  for (const srv of [pa, pb, other.server]) { srv.closeAllConnections(); await new Promise((done) => srv.close(done)); }
  const ownUrlK = `http://127.0.0.1:${ownK}`;
  const otherUrlK = `http://127.0.0.1:${otherK}`;
  const name = (u: string | null) => (u === ownUrlK ? 'A' : u === otherUrlK ? 'B' : u ?? 'none');
  const marked = relaysInUse.split('\n').filter((l) => l.endsWith('\u2190 in use now'));
  const relaysJson = ((): { relays?: { proxy: string | null; usable: boolean; inUse: boolean; signed: boolean; open: number | null }[]; inUse?: string[] } | null => { try { return JSON.parse(relaysJsonText); } catch { return null; } })();
  const rowsJ = relaysJson?.relays ?? [];
  const mcpJson = ((): unknown => { try { return JSON.parse(mcpJsonText); } catch { return null; } })();
  check('an agent gets the same relay data through orrery mcp: the peers tool with relays and json matches orrery peers --relays --json',
    mcpJson !== null && relaysJson !== null && JSON.stringify(mcpJson) === JSON.stringify(relaysJson),
    mcpJson ? `${((mcpJson as { relays?: unknown[] }).relays ?? []).length} relays, ${JSON.stringify(mcpJson) === JSON.stringify(relaysJson) ? 'same as' : 'not the same as'} the CLI` : `not JSON: ${mcpJsonText.split('\n')[0].slice(0, 60)}`);
  check('orrery peers --relays --json gives the peers\u2019 relays as data: both usable, signed, how busy, and the one in use',
    rowsJ.length === 2 && rowsJ.every((r) => r.usable && r.signed) && rowsJ[0].proxy === `http://127.0.0.1:${otherK}` && rowsJ[0].open === 0 && rowsJ.filter((r) => r.inUse).length === 1 && rowsJ.find((r) => r.inUse)?.proxy === first && JSON.stringify(relaysJson?.inUse) === JSON.stringify([first]),
    relaysJson ? `${rowsJ.length} relays · first ${rowsJ[0]?.proxy?.replace(String(otherK), '<B>').replace(String(ownK), '<A>') ?? 'none'} · in use ${rowsJ.filter((r) => r.inUse).length}` : `not JSON: ${relaysJsonText.split('\n')[0].slice(0, 60)}`);
  check('orrery peers --relays marks the relay the router is using now',
    marked.length === 1 && marked[0].startsWith(`  --proxy http://127.0.0.1:${otherK}`),
    marked.map((l) => l.trim().split('  ')[0].replace(String(otherK), '<B>').replace(String(ownK), '<A>')).join(' | ') || 'no line marked');
  check('--proxy-via-peers stays with the relay it picked unless another is clearly less busy: one more connection keeps it, three more moves it',
    first === otherUrlK && second === otherUrlK && third === ownUrlK,
    `picked ${name(first)} (A 1 open, B 0) · then ${name(second)} (A 0, B 1) · then ${name(third)} (A 0, B 3)`);
}
// --spread-relays alone turns on --proxy-via-peers, and with one signed peer's relay so far the router uses it and says
// the spreading starts with the second.
{
  const opts = routerOpts as { peers?: string[]; proxyViaPeers?: boolean; spreadRelays?: boolean };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  const { signNotes: signO } = await import('../src/router/notes.ts');
  const { signerOf: signerO } = await import('../src/keys.ts');
  const ownO = (((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { relay?: { port: number | null } | null }).relay?.port) ?? 0;
  const k = Keypair.generate();
  const one = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(signO({ notes: 1, at: Date.now(), nodes: [] }, k.publicKey.toBase58(), signerO(k)))) : req.url === '/orrery/peers' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ peers: [], relay: { port: ownO, open: 0 } })) : res.writeHead(404).end()));
  await new Promise<void>((done) => one.listen(0, '127.0.0.1', () => done()));
  opts.peers = [`http://127.0.0.1:${(one.address() as { port: number }).port}`];
  opts.proxyViaPeers = false;
  opts.spreadRelays = true;
  await rp.readPeers?.();
  const st1 = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peerRelay?: string | null; proxyViaPeers?: boolean; spreadRelays?: boolean };
  const peersOne = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'peers', '--router', ROUTER], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out)); });
  opts.spreadRelays = false;
  opts.peers = [];
  await rp.readPeers?.();
  one.closeAllConnections();
  await new Promise((done) => one.close(done));
  const routeOne = peersOne.split('\n').find((l) => l.startsWith('your requests to nodes: ')) ?? '';
  check('--spread-relays alone turns on --proxy-via-peers; with one signed peer\u2019s relay the router uses it and says the spreading starts with the second',
    st1.peerRelay === `http://127.0.0.1:${ownO}` && st1.proxyViaPeers === true && st1.spreadRelays === true && routeOne.endsWith('; --spread-relays spreads them as soon as a second signed peer offers a relay'),
    `peerRelay ${st1.peerRelay ? st1.peerRelay.replace(String(ownO), '<own>') : 'none'} · proxyViaPeers ${st1.proxyViaPeers ?? '?'} · ${routeOne.slice(-70) || 'no route line'}`);
}
// --proxy-via-peers: the router sends its requests to nodes through the least busy relay a signed peer offers, chosen
// at each refresh, while it keeps reading that peer directly; once that relay says it is full for today, the router
// goes back to its own route (directly, or its --proxy), and the log says each change once.
{
  const opts = routerOpts as { peers?: string[]; proxyViaPeers?: boolean };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  const { signNotes: signVia } = await import('../src/router/notes.ts');
  const { signerOf: signerVia } = await import('../src/keys.ts');
  const viaKey = Keypair.generate();
  const statusNow = async () => (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peerRelay?: string | null; relay?: { port: number | null; relayed: number } | null };
  const ownRelay = (await statusNow()).relay?.port ?? 0;
  let fullToday = false;
  const offering = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(signVia({ notes: 1, at: Date.now(), nodes: [] }, viaKey.publicKey.toBase58(), signerVia(viaKey)))) : req.url === '/orrery/peers' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ peers: [], relay: { port: ownRelay, open: 0, full: fullToday } })) : res.writeHead(404).end()));
  await new Promise<void>((done) => offering.listen(0, '127.0.0.1', () => done()));
  const offeringUrl = `http://127.0.0.1:${(offering.address() as { port: number }).port}`;
  const heardVia: string[] = [];
  const logBefore = (router as unknown as { log: (l: string) => void }).log;
  (router as unknown as { log: (l: string) => void }).log = (l) => { heardVia.push(l); logBefore(l); };
  opts.peers = [offeringUrl];
  opts.proxyViaPeers = true;
  await rp.readPeers?.();
  const chosen = (await statusNow()).peerRelay ?? null;
  const carriedBefore = (await statusNow()).relay?.relayed ?? 0;
  for (const o of router.stats.all().values()) o.cooldownUntil = 0;
  const answered = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-patience': '0' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hi.' }] }) });
  await answered.text();
  const carriedAfter = (await statusNow()).relay?.relayed ?? 0;
  const routersCarried = (((await statusNow()).relay ?? null) as { routersToday?: number } | null)?.routersToday ?? 0;
  const peersWithRelay = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'peers', '--router', ROUTER], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out)); });
  const viaDoctor = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'nodes via')?.detail ?? '';
  fullToday = true;
  await rp.readPeers?.();
  const afterFull = (await statusNow()).peerRelay ?? null;
  opts.proxyViaPeers = false;
  opts.peers = [];
  await rp.readPeers?.();
  (router as unknown as { log: (l: string) => void }).log = logBefore;
  offering.closeAllConnections();
  await new Promise((done) => offering.close(done));
  const said = heardVia.filter((l) => l.startsWith('nodes: '));
  const routersLine = peersWithRelay.split('\n').find((l) => l.startsWith("this router's relay carried connections for ")) ?? '';
  check('a relay says how many routers it carried today, as a count only: after carrying this router\u2019s request, at least one',
    routersCarried >= 1 && routersLine === `this router's relay carried connections for ${routersCarried} router${routersCarried === 1 ? '' : 's'} today (a count only: no address is kept past the day or shown)` && !routersLine.includes('127.0.0.1'),
    `routersToday ${routersCarried} · orrery peers: ${routersLine.slice(0, 80) || 'no line'}`);
  const { nodeProxy: proxyNow } = await import('../src/proxy.ts');
  const fallback = proxyNow() ? 'through --proxy' : 'directly';
  check('--proxy-via-peers sends requests to nodes through the least busy relay a signed peer offers, reading that peer directly; once the relay is full for today the router goes back to its own route, each change logged once',
    chosen === `http://127.0.0.1:${ownRelay}` && answered.status === 200 && carriedAfter > carriedBefore && viaDoctor.startsWith(`http://127.0.0.1:${ownRelay}, a peer's relay`) && afterFull === null
    && said.length === 2 && said[0].startsWith(`nodes: reached through the relay of peer ${offeringUrl} (http://127.0.0.1:${ownRelay}, 0 open)`) && said[1] === `nodes: no peer relay can take connections now; the nodes are reached ${fallback}`,
    `chose ${chosen ?? 'nothing'} · answer ${answered.status}, the relay carried ${carriedBefore} → ${carriedAfter} · doctor: ${viaDoctor.replaceAll(String(ownRelay), '<port>').slice(0, 60) || 'no line'} · full for today: ${afterFull ?? 'off the relay'} · log: ${said.map((l) => l.replaceAll(offeringUrl, '<peer>').slice(0, 70)).join(' | ') || 'nothing'}`);
}
// $OREY holders ride a full relay: a relay past its daily limit still carries a router whose wallet signs that it holds
// $OREY (checked on chain), and turns everyone else away; with --proxy-via-peers, a holder router keeps using a peer's
// relay that says it is full for today but carries holders.
{
  const opts = routerOpts as { peers?: string[]; proxyViaPeers?: boolean; relayMaxBytes?: number; shareNotes?: boolean };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  const ourKey = (channels as unknown as { session: Keypair }).session.publicKey.toBase58();
  opts.shareNotes = true;
  const ours = await (await fetch(`${ROUTER}/orrery/notes`)).json();
  opts.shareNotes = false;
  const statusLane = async () => (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peerRelay?: string | null; relay?: { port: number | null; forHolders?: number; holderLane?: boolean } | null };
  const laneRelay = (await statusLane()).relay?.port ?? 0;
  const laneNodePort = providerSpecs[1].port;
  opts.relayMaxBytes = 1;
  const stranger = await new Promise<string>((done) => {
    let got = '';
    const sock = netConnect(laneRelay, '127.0.0.1', () => sock.write(`CONNECT 127.0.0.1:${laneNodePort} HTTP/1.1\r\nhost: 127.0.0.1:${laneNodePort}\r\n\r\n`));
    sock.on('data', (c: Buffer) => { got += c.toString('latin1'); if (got.includes('\r\n\r\n')) sock.end(); });
    sock.on('close', () => done(got.split('\r\n')[0]));
    sock.on('error', () => done(got.split('\r\n')[0] || 'error'));
  });
  const lanePeer = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(ours)) : req.url === '/orrery/peers' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ peers: [], relay: { port: laneRelay, open: 0, full: true, holders: true } })) : res.writeHead(404).end()));
  await new Promise<void>((done) => lanePeer.listen(0, '127.0.0.1', () => done()));
  const lanePeerUrl = `http://127.0.0.1:${(lanePeer.address() as { port: number }).port}`;
  opts.peers = [`${lanePeerUrl}#${ourKey}`];
  opts.proxyViaPeers = true;
  await rp.readPeers?.();
  const laneChosen = (await statusLane()).peerRelay ?? null;
  const ridersBefore = (await statusLane()).relay?.forHolders ?? 0;
  for (const o of router.stats.all().values()) o.cooldownUntil = 0;
  const laneAnswer = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-patience': '0' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hi.' }] }) });
  await laneAnswer.text();
  const after = await statusLane();
  const laneTrip = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { trips: { model: string; relayLane?: boolean }[] }).trips.find((t) => t.model === 'llama-3.3-70b');
  const laneHtml = await (await fetch(`${ROUTER}/`)).text();
  const laneCapAt = laneHtml.indexOf('const tripRelayLaneCap=');
  const { runInNewContext: runLanePage } = await import('node:vm');
  const laneCap = laneCapAt < 0 || !laneTrip ? '' : String(runLanePage(`(${laneHtml.slice(laneCapAt + 'const tripRelayLaneCap='.length, laneHtml.indexOf(';\nconst ', laneCapAt + 1))})(t)`, { t: laneTrip }));
  const laneDoctor = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'relay')?.detail ?? '';
  opts.proxyViaPeers = false;
  opts.peers = [];
  opts.relayMaxBytes = undefined;
  await rp.readPeers?.();
  lanePeer.closeAllConnections();
  await new Promise((done) => lanePeer.close(done));
  check('$OREY holders ride a full relay: past its daily limit the relay turns a stranger away but carries a router whose wallet signs that it holds $OREY, and a holder router keeps a full peer relay that carries holders',
    stranger.startsWith('HTTP/1.1 429') && laneChosen === `http://127.0.0.1:${laneRelay}` && laneAnswer.status === 200 && (after.relay?.forHolders ?? 0) > ridersBefore && after.relay?.holderLane === true && / carried for \$OREY holders past it /.test(laneDoctor),
    `a stranger: ${stranger} · the holder router chose ${laneChosen ?? 'nothing'}, answer ${laneAnswer.status}, carried for holders ${ridersBefore} → ${after.relay?.forHolders ?? '?'} · doctor: …${laneDoctor.slice(-80)}`);
  check('a peer relay full for the day that carries a request for holding $OREY says so on the answer, and the router console marks that request',
    laneAnswer.status === 200 && laneTrip?.relayLane === true && laneCap === ' <span class=go>past a full relay, for holding $OREY</span>' && laneHtml.includes('+tripRelayLaneCap(t)+'),
    `answer ${laneAnswer.status} · request: ${laneTrip ? (laneTrip.relayLane ? 'carried past the limit' : 'not marked') : 'not listed'} · console: ${laneCap.replace(/<[^>]+>/g, '').trim() || (laneCapAt < 0 ? 'no such note' : 'silent')}`);
  const rodeSpend = ((await (await fetch(`${ROUTER}/orrery/spend?since=24h`)).json()) as { relayLane?: { answers: number; line: string } }).relayLane;
  const { handle: rodeMcp } = await import('../src/mcp.ts');
  const rodeTool = await (rodeMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'spend', arguments: {} } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch((e) => String(e));
  check('orrery spend and the orrery mcp spend tool count the answers full peer relays carried for holding $OREY, under the total',
    !!rodeSpend && rodeSpend.answers >= 1 && /^(One of these answers came through a peer relay full for the day, which carried it|\d+ of these answers came through peer relays full for the day, which carried them) for holding \$OREY\.$/.test(rodeSpend.line) && rodeTool.split('\n').includes(rodeSpend.line),
    rodeSpend ? `${rodeSpend.answers} · ${rodeSpend.line} · tool ${rodeTool.split('\n').includes(rodeSpend.line) ? 'says it' : 'silent'}` : 'spend says nothing of it');
  const rodeNote = await consoleHeldNote(`${ROUTER}/orrery/spend?since=24h`);
  check('the router console counts under the 7-day spend the answers full peer relays carried for holding $OREY',
    !!rodeSpend && rodeNote.includes(rodeSpend.line),
    rodeNote ? rodeNote.slice(-140) : 'the console says nothing under the spend');
  const { holderAnswerText: relayLaneWords } = await import('../src/mcp.ts');
  const relayLaneSaid = relayLaneWords(laneAnswer.headers);
  check('a request a full peer relay carried for holding $OREY says so to the client, and the orrery mcp ask tool names it under the answer',
    laneAnswer.headers.get('x-orrery-relay-lane') === '1' && relayLaneSaid.includes(' through a full peer relay that carried it for holding $OREY'),
    `x-orrery-relay-lane ${laneAnswer.headers.get('x-orrery-relay-lane') ?? 'none'} · ask tool:${relayLaneSaid || ' nothing'}`);
}
// The router says whether its own wallet rides the $OREY holder lanes on peer relays: its status has holder.lane, and
// orrery doctor says it in a line under the holder price.
{
  const st = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { holder?: { lane?: boolean; share?: string } | null }).holder ?? null;
  const laneLine = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'holder lane')?.detail ?? '';
  check('the router says whether its own wallet rides the $OREY holder lanes on peer relays, in its status and orrery doctor',
    st?.lane === true && laneLine === `this wallet holds ${st.share} of $OREY, past the 0.01% that rides holder lanes: peer relays that carry holders take it past their daily limit (--proxy-via-peers)`,
    `status lane ${st?.lane ?? '?'} · doctor: ${laneLine || 'no line'}`);
}
// A $OREY pass carries the time it was signed, and peers take it only within two minutes: the router reads how far its
// clock is from its peers' from the Date header on the notes they answer with, and when a holder's clock is that far off
// it says so in its status, its console and orrery doctor; with a peer whose clock agrees it says nothing.
{
  const opts = routerOpts as { peers?: string[] };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  const keepPeers = opts.peers;
  let skewMs = 0;
  const clockPeer = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json', date: new Date(Date.now() + skewMs).toUTCString() }).end(JSON.stringify({ notes: 1, at: Date.now(), nodes: [] })) : res.writeHead(404).end()));
  await new Promise<void>((done) => clockPeer.listen(0, '127.0.0.1', () => done()));
  opts.peers = [`http://127.0.0.1:${(clockPeer.address() as { port: number }).port}`];
  type ClockNow = { holder?: { lane?: boolean; clock?: { peers: number; offsetMs: number; line: string | null } | null } | null };
  const clockNow = async () => ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as ClockNow).holder?.clock ?? null;
  await rp.readPeers?.();
  const agreed = await clockNow();
  skewMs = 180_000;
  await rp.readPeers?.();
  const off = await clockNow();
  const passLine = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'holder pass');
  const pageClock = await (await fetch(`${ROUTER}/`)).text();
  const { handle: clockMcpHandle } = await import('../src/mcp.ts');
  const mcpClock = await (clockMcpHandle as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'status', arguments: {} } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch((e) => String(e));
  const clockPeerRow = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers: { url: string; clockMs?: number }[] }).peers.find((x) => x.url === opts.peers![0]);
  const { peersReport: clockPeersReport } = await import('../src/doctor.ts');
  const clockPeersLine = clockPeersReport((await (await fetch(`${ROUTER}/orrery/status`)).json()) as Parameters<typeof clockPeersReport>[0], Date.now()).find((l) => l.includes(opts.peers![0])) ?? '';
  const peerCapAt = pageClock.indexOf('const peerClockCap=');
  const { runInNewContext: runClockPage } = await import('node:vm');
  const peerCap = peerCapAt < 0 || !clockPeerRow ? '' : String(runClockPage(`(${pageClock.slice(peerCapAt + 'const peerClockCap='.length, pageClock.indexOf(';\nconst ', peerCapAt + 1))})(p, true)`, { p: clockPeerRow }));
  opts.peers = keepPeers;
  skewMs = 0;
  await rp.readPeers?.();
  await new Promise((done) => clockPeer.close(done));
  check('orrery peers names a peer whose clock is too far off to take a $OREY pass from this computer',
    clockPeersLine.includes('; its clock is 3 min ahead of this computer\u2019s, so it takes no $OREY pass from here'),
    clockPeersLine.replace(/127\.0\.0\.1:\d+/g, '<peer>').slice(0, 200) || 'no line for the peer');
  check('the router console names a peer whose clock is too far off to take this wallet\u2019s $OREY pass, from the clock its status keeps for that peer',
    (clockPeerRow?.clockMs ?? 0) > 170_000 && (clockPeerRow?.clockMs ?? 0) < 190_000 && peerCap === ' <span class=cap>its clock is 3 min ahead of this computer\u2019s: it takes no $OREY pass from this wallet</span>' && pageClock.includes('+peerClockCap(p,!!(s.holder&&s.holder.lane))+'),
    peerCap.replace(/<[^>]+>/g, '').trim() || (peerCapAt < 0 ? 'no such note' : clockPeerRow?.clockMs === undefined ? 'no clock on the peer row' : 'silent'));
  const expectedPass = "This computer's clock is 3 min behind the peer router, past the two minutes a $OREY pass is good for: their relays and room maps turn this wallet away as a non-holder. Set the clock right (automatic time) to show the pass again.";
  check('the status tool of orrery mcp tells an agent when this computer\u2019s clock is too far off for its $OREY pass, in the router\u2019s words',
    mcpClock.split('\n').includes(`$OREY pass: ${expectedPass}`),
    mcpClock.split('\n').find((l) => l.startsWith('$OREY pass: '))?.slice(0, 90) ?? 'no line');
  check('the router names a clock too far from its peers’ for a $OREY pass, from the Date on their notes, in its status, console and orrery doctor, and says nothing when the clocks agree',
    agreed?.peers === 1 && Math.abs(agreed.offsetMs) < 2_000 && agreed.line === null && off?.peers === 1 && off.offsetMs > 170_000 && off.offsetMs < 190_000 && off.line === expectedPass
    && passLine?.ok === false && passLine.detail === expectedPass && pageClock.includes("s.holder&&s.holder.clock&&s.holder.clock.line?' '+s.holder.clock.line:''"),
    `agreeing peer: ${agreed ? `${agreed.offsetMs} ms, ${agreed.line ? 'a line' : 'no line'}` : 'no clock'} · 3 min ahead: ${off ? `${Math.round(off.offsetMs / 1000)} s, ${(off.line ?? 'no line').slice(0, 60)}` : 'no clock'} · doctor: ${passLine ? 'holder pass line' : 'no line'}`);
}
// orrery peers --relays, for a router whose wallet rides the $OREY holder lanes: a peer relay full for today that still
// carries holders is offered (and says so); one that does not is left out.
{
  const opts = routerOpts as { peers?: string[] };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  const fullPeer = (port: number, holders: boolean) => createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ notes: 1, at: Date.now(), nodes: [] })) : req.url === '/orrery/peers' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ peers: [], relay: { port, open: 0, full: true, holders } })) : res.writeHead(404).end()));
  const pair = [fullPeer(7272, true), fullPeer(7373, false)];
  const pairUrls: string[] = [];
  for (const srv of pair) {
    await new Promise<void>((done) => srv.listen(0, '127.0.0.1', () => done()));
    pairUrls.push(`http://127.0.0.1:${(srv.address() as { port: number }).port}`);
  }
  opts.peers = pairUrls;
  await rp.readPeers?.();
  const holderRelays = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'peers', '--relays', '--router', ROUTER], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  opts.peers = [];
  await rp.readPeers?.();
  for (const srv of pair) {
    srv.closeAllConnections();
    await new Promise((done) => srv.close(done));
  }
  const hl = holderRelays.split('\n');
  check('orrery peers --relays offers a holder router a peer relay full for today that still carries $OREY holders, and leaves out one that does not',
    hl[0] === '1 peer relay you can use, least busy first:' && hl[1] === `  --proxy http://127.0.0.1:7272  (${pairUrls[0]}, 0 open now, full for today, carries you as a $OREY holder, unsigned)` && hl[2] === `1 full for today, left out: ${pairUrls[1]}`,
    holderRelays.replaceAll('127.0.0.1', '<host>').split('\n').join(' | ').slice(0, 300) || 'nothing printed');
}
// $OREY holders get twice the connections at a time on a relay with a holder lane: with one connection allowed per
// address, a second plain connection is turned away, while a router that signs that it holds $OREY gets a second one.
{
  const opts = routerOpts as { relayPerClient?: number };
  const { holderProofMessage: proofMsg, HOLDER_HEADER: proofHeader } = await import('../src/router/relay.ts');
  const relayKey = (channels as unknown as { session: Keypair }).session.publicKey.toBase58();
  const signer = (channels as unknown as { walletSigner: () => ((m: Uint8Array) => Uint8Array) | null }).walletSigner();
  const owner = (channels as unknown as { owner: () => PublicKey | null }).owner()?.toBase58() ?? '';
  const proof = () => { const ms = Date.now(); return `${owner}.${ms}.${Buffer.from(signer!(proofMsg(relayKey, ms))).toString('base64url')}`; };
  const relayPortH = (((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { relay?: { port: number | null } | null }).relay?.port) ?? 0;
  const nodePortH = providerSpecs[1].port;
  opts.relayPerClient = 1;
  const held: ReturnType<typeof netConnect>[] = [];
  const tunnelH = (withProof: boolean) => new Promise<string>((done) => {
    let got = '';
    const sock = netConnect(relayPortH, '127.0.0.1', () => sock.write(`CONNECT 127.0.0.1:${nodePortH} HTTP/1.1\r\nhost: 127.0.0.1:${nodePortH}\r\n${withProof ? `${proofHeader}: ${proof()}\r\n` : ''}\r\n`));
    held.push(sock);
    sock.on('data', (c: Buffer) => { got += c.toString('latin1'); if (got.includes('\r\n\r\n')) done(got.split('\r\n')[0]); });
    sock.on('error', () => done(got.split('\r\n')[0] || 'error'));
  });
  const firstPlain = await tunnelH(false);
  const secondPlain = await tunnelH(false);
  const holderSecond = signer && owner ? await tunnelH(true) : 'no wallet';
  const holderThird = signer && owner ? await tunnelH(true) : 'no wallet';
  for (const sk of held) sk.destroy();
  opts.relayPerClient = undefined;
  check('$OREY holders get twice the connections at a time on a relay: one allowed per address turns a second plain one away and lets a holder\u2019s second one through',
    firstPlain === 'HTTP/1.1 200 Connection Established' && secondPlain.startsWith('HTTP/1.1 429') && holderSecond === 'HTTP/1.1 200 Connection Established' && holderThird.startsWith('HTTP/1.1 429'),
    `plain: ${firstPlain.slice(9, 12)}, ${secondPlain.slice(9, 12)} · holder: ${holderSecond.slice(9, 12) || holderSecond}, ${holderThird.slice(9, 12) || holderThird}`);
}
// --relay-holders-only: the relay carries only routers that show they hold $OREY, and tells its peers so.
{
  const opts = routerOpts as { relayHoldersOnly?: boolean; shareNotes?: boolean };
  const { holderProofMessage: proofMsgO, HOLDER_HEADER: headerO } = await import('../src/router/relay.ts');
  const relayKeyO = (channels as unknown as { session: Keypair }).session.publicKey.toBase58();
  const signerO = (channels as unknown as { walletSigner: () => ((m: Uint8Array) => Uint8Array) | null }).walletSigner();
  const ownerO = (channels as unknown as { owner: () => PublicKey | null }).owner()?.toBase58() ?? '';
  const proofO = () => { const ms = Date.now(); return `${ownerO}.${ms}.${Buffer.from(signerO!(proofMsgO(relayKeyO, ms))).toString('base64url')}`; };
  const relayPortO = (((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { relay?: { port: number | null } | null }).relay?.port) ?? 0;
  const nodePortO = providerSpecs[1].port;
  opts.relayHoldersOnly = true;
  opts.shareNotes = true;
  const told = ((await (await fetch(`${ROUTER}/orrery/peers`)).json()) as { relay?: { holdersOnly?: boolean } | null }).relay?.holdersOnly ?? false;
  const socksO: ReturnType<typeof netConnect>[] = [];
  const tunnelO = (withProof: boolean) => new Promise<string>((done) => {
    let got = '';
    const sock = netConnect(relayPortO, '127.0.0.1', () => sock.write(`CONNECT 127.0.0.1:${nodePortO} HTTP/1.1\r\nhost: 127.0.0.1:${nodePortO}\r\n${withProof ? `${headerO}: ${proofO()}\r\n` : ''}\r\n`));
    socksO.push(sock);
    sock.on('data', (c: Buffer) => { got += c.toString('latin1'); if (got.includes('\r\n\r\n')) done(got.split('\r\n')[0]); });
    sock.on('end', () => done(got.split('\r\n')[0]));
    sock.on('error', () => done(got.split('\r\n')[0] || 'error'));
  });
  const strangerO = await tunnelO(false);
  const holderO = signerO && ownerO ? await tunnelO(true) : 'no wallet';
  for (const sk of socksO) sk.destroy();
  opts.relayHoldersOnly = false;
  opts.shareNotes = false;
  check('--relay-holders-only carries only routers that show they hold $OREY, and tells its peers so',
    told === true && strangerO.startsWith('HTTP/1.1 403') && holderO === 'HTTP/1.1 200 Connection Established',
    `told peers ${told} · a stranger: ${strangerO.slice(9, 12) || strangerO} · a holder: ${holderO.slice(9, 12) || holderO}`);
}
// The router console's holder line also says when this router's wallet rides the $OREY holder lanes, from its status.
{
  const page = await (await fetch(`${ROUTER}/`)).text();
  const laneNow = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { holder?: { lane?: boolean } | null }).holder?.lane ?? null;
  check('the router console\u2019s holder line says when this router\u2019s wallet rides the $OREY holder lanes on peer relays',
    laneNow === true && page.includes("s.holder&&s.holder.lane?' Peer relays carry this wallet past their daily limit: it rides the $OREY holder lanes.'"),
    `status lane ${laneNow ?? '?'} · console ${page.includes('rides the $OREY holder lanes') ? 'says it' : 'says nothing'}`);
}
// orrery peers --check says when the router it reads keeps a lane for $OREY holders on its relay, so a holder sees it
// before adding that peer.
{
  const laneCand = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ notes: 1, at: Date.now(), nodes: [] })) : req.url === '/orrery/peers' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ peers: [], relay: { port: 7272, open: 1, holders: true } })) : res.writeHead(404).end()));
  await new Promise<void>((done) => laneCand.listen(0, '127.0.0.1', () => done()));
  const laneCandUrl = `http://127.0.0.1:${(laneCand.address() as { port: number }).port}`;
  const laneCheck = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'peers', '--check', laneCandUrl], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  laneCand.closeAllConnections();
  await new Promise((done) => laneCand.close(done));
  const relayLineSaid = laneCheck.split('\n').find((l) => l.startsWith('relays on port')) ?? '';
  check('orrery peers --check says when a router\u2019s relay keeps a lane for $OREY holders past its daily limit',
    relayLineSaid === 'relays on port 7272 (1 open now, keeps a lane for $OREY holders past its daily limit), usable as --proxy http://<its host>:7272',
    relayLineSaid || laneCheck.replaceAll(laneCandUrl, '<peer>').split('\n').join(' | ').slice(0, 200) || 'nothing printed');
}
// An agent gets the same relay list as orrery peers --relays through orrery mcp: the peers tool with relays.
{
  const opts = routerOpts as { peers?: string[] };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  const offeringRelay = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ notes: 1, at: Date.now(), nodes: [] })) : req.url === '/orrery/peers' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ peers: [], relay: { port: 7474, open: 3 } })) : res.writeHead(404).end()));
  await new Promise<void>((done) => offeringRelay.listen(0, '127.0.0.1', () => done()));
  opts.peers = [`http://127.0.0.1:${(offeringRelay.address() as { port: number }).port}`];
  await rp.readPeers?.();
  const cliRelays = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'peers', '--relays', '--router', ROUTER], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  const { handle: relaysMcp } = await import('../src/mcp.ts');
  const mcpRelays = await (relaysMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'peers', arguments: { relays: true } } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch(() => '');
  opts.peers = [];
  await rp.readPeers?.();
  offeringRelay.closeAllConnections();
  await new Promise((done) => offeringRelay.close(done));
  check('an agent gets the peers\u2019 relays through orrery mcp: the peers tool with relays gives the same lines as orrery peers --relays',
    mcpRelays !== '' && mcpRelays === cliRelays && mcpRelays.includes('--proxy http://127.0.0.1:7474'),
    mcpRelays.replaceAll('127.0.0.1', '<host>').split('\n').slice(0, 2).join(' | ').slice(0, 200) || 'no answer from the peers tool');
}
// With --proxy-via-peers on and no peer relay to use, orrery doctor says so instead of saying nothing.
{
  const opts = routerOpts as { peers?: string[]; proxyViaPeers?: boolean };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  opts.peers = [];
  opts.proxyViaPeers = true;
  await rp.readPeers?.();
  const viaNone = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'nodes via')?.detail ?? '';
  const statusVia = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { proxyViaPeers?: boolean; peerRelay?: string | null });
  opts.proxyViaPeers = false;
  await rp.readPeers?.();
  check('with --proxy-via-peers on and no peer relay to use, orrery doctor says the nodes are reached the router\u2019s own way and where to look',
    statusVia.proxyViaPeers === true && statusVia.peerRelay === null && viaNone.startsWith('--proxy-via-peers is on, but no signed peer offers a relay that takes connections now'),
    `status proxyViaPeers ${statusVia.proxyViaPeers ?? '?'}, peerRelay ${statusVia.peerRelay ?? 'none'} · doctor: ${viaNone.slice(0, 120) || 'no line'}`);
}
setNodeProxy(proxyBeforeRelays);
// A node on the router's own network says where it is (--lan-announce, signed with its node key) and the router's
// --lan-listen hears it: the node's manifest is read there and still matches the hash on chain, its requests go there
// directly, and a beacon for another listing signed with the wrong key changes nothing.
{
  const { createServer: tcpServer } = await import('node:net');
  const { announce: say, signBeacon } = await import('../src/lan.ts');
  const { signerOf: signerFor } = await import('../src/keys.ts');
  const near1 = nodes[1];
  const halo = nodes[3];
  let through = 0;
  const nearSockets = new Set<import('node:net').Socket>();
  const near = tcpServer((c) => { nearSockets.add(c); c.on('close', () => nearSockets.delete(c)); c.on('data', (d: Buffer) => (through += d.length)); const up = netConnect(17282, '127.0.0.1'); c.pipe(up).pipe(c); up.on('error', () => c.destroy()); c.on('error', () => up.destroy()); });
  await new Promise<void>((done) => near.listen(0, '127.0.0.1', () => done()));
  const nearUrl = `http://127.0.0.1:${(near.address() as { port: number }).port}`;
  const rl = router as unknown as { startLan?: (s: string) => Promise<string>; stopLan?: () => Promise<void> };
  const kl = near1 as unknown as { startLan?: (to: string, url: string) => string; stopLan?: () => void };
  const heardAt = (await rl.startLan?.('127.0.0.1:0')) ?? '127.0.0.1:9';
  kl.startLan?.(heardAt, nearUrl);
  const forged = say(heardAt, () => signBeacon(halo.pda.toBase58(), 'http://127.0.0.1:9', Date.now(), signerFor(near1.node)), 60_000);
  type LanRow = { address: string; found: string; endpoint: string; lan: { url: string; listed: string } | null; problem: string | null };
  let rows: LanRow[] = [];
  let lanTop = null as { listening: string; heard: number; nodes: number } | null;
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 250));
    const st = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers: LanRow[]; lan: typeof lanTop };
    rows = st.providers;
    lanTop = st.lan;
    if (!rl.startLan || rows.find((p) => p.address === near1.pda.toBase58())?.lan) break;
  }
  const nRow = rows.find((p) => p.address === near1.pda.toBase58());
  const hRow = rows.find((p) => p.address === halo.pda.toBase58());
  const before = through;
  const nearAsk = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-provider': near1.pda.toBase58() }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hello.' }] }) });
  const nearStatus = nearAsk.status;
  await nearAsk.text();
  const askedNear = through - before;
  const lanFirstOn = router as unknown as { o: { lanFirst?: boolean } };
  const askOss = async (route: string, words: string) => {
    const r = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: `gpt-oss-120b:${route}`, max_tokens: 8, messages: [{ role: 'user', content: `Repeat: ${words}` }] }) });
    await r.text();
    return { status: r.status, by: nameOf(r.headers.get('x-orrery-provider')) };
  };
  const cheapest = await askOss('price', 'a lantern on the shelf');
  const throughBeforeFirst = through;
  lanFirstOn.o.lanFirst = true;
  const nearOnTop = await askOss('price', 'a kettle on the stove');
  const carriedFirst = through - throughBeforeFirst;
  const sealedStill = await askOss('private', 'a key under the mat');
  const firstDoc = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.detail.startsWith('--lan-first'))?.detail ?? '';
  const firstStatus = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { lan: { first?: boolean } | null }).lan?.first;
  lanFirstOn.o.lanFirst = false;
  check('with --lan-first the node reached on this network is asked first for a model it serves, ahead of a cheaper node on the price route, while :private still goes only to a node with a verified enclave; orrery doctor and the status say so',
    cheapest.status === 200 && cheapest.by === 'Vault Nine' && nearOnTop.status === 200 && nearOnTop.by === 'Ironbridge Compute' && carriedFirst > 0 && sealedStill.status === 200 && sealedStill.by === 'Vault Nine'
      && firstStatus === true && firstDoc === "--lan-first: the node reached on this network is asked first for every model it serves, then the route's order (the privacy and burn routes still ask only the nodes that qualify)",
    `gpt-oss-120b:price without it: ${cheapest.by} (${cheapest.status}) · with it: ${nearOnTop.by} (${nearOnTop.status}, ${carriedFirst} bytes through this network) · :private with it: ${sealedStill.by} (${sealedStill.status}) · status first ${firstStatus ?? '?'} · doctor: ${firstDoc.slice(0, 110) || 'no line'}`);
  const answeredSt = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { lan: { answered?: number } | null; trips: { lan?: boolean; providerName: string }[] };
  const lanTrips = answeredSt.trips.filter((t) => t.lan);
  const answeredDoc = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.detail.includes('answered by nodes at their address on this network'))?.detail ?? '';
  check('the router counts the requests nodes answered at their address on this network: each such trip is marked, the status has lan.answered, and orrery doctor says how many',
    answeredSt.lan?.answered === 2 && lanTrips.length === 2 && lanTrips.every((t) => t.providerName === 'Ironbridge Compute') && answeredDoc === '2 requests answered by nodes at their address on this network since the router started',
    `status answered ${answeredSt.lan?.answered ?? '?'} · trips marked ${lanTrips.length} (${[...new Set(lanTrips.map((t) => t.providerName))].join(', ') || 'none'}) · doctor: ${answeredDoc || 'no line'}`);
  const rowsByNode = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers: { address: string; lan: { url: string } | null; lanAnswered?: number; found?: string }[] }).providers;
  const ironRow = rowsByNode.find((p) => p.address === near1.pda.toBase58());
  const vaultRow = rowsByNode.find((p) => p.address === nodes[2].pda.toBase58());
  const rowPage = await (await fetch(`${ROUTER}/`)).text();
  const fcAt = rowPage.indexOf('const foundCap=');
  const { runInNewContext: runRow } = await import('node:vm');
  const ironMark = fcAt < 0 || !ironRow ? '' : String(runRow(`(${rowPage.slice(fcAt + 'const foundCap='.length, rowPage.indexOf(';\nconst ', fcAt + 1))})(r)`, { r: ironRow }));
  check('the router counts each node\'s answers on this network: Ironbridge\'s row says 2 answered here, a node elsewhere none, and the console marks it with the code the page runs',
    ironRow?.lanAnswered === 2 && (vaultRow?.lanAnswered ?? 0) === 0 && ironMark.endsWith(` \u00b7 2 answered here</span>`),
    `Ironbridge ${ironRow?.lanAnswered ?? '?'} answered here · Vault Nine ${vaultRow?.lanAnswered ?? '?'} · console: ${ironMark.replace(/<[^>]+>/g, '').replaceAll('127.0.0.1', '<host>').trim() || 'no mark'}`);
  const lanTripCosts = (answeredSt.trips as { lan?: boolean; cost?: string }[]).filter((t) => t.lan).reduce((a, t) => a + Math.round(Number(t.cost ?? '0') * 1e6), 0);
  const lanSpendJ = (await (await fetch(`${ROUTER}/orrery/spend?since=24h`)).json()) as { total: { answers: number }; lan?: { answers: number; usd: string; line: string } };
  const lanSpendCli = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'spend', '--since', '24h'], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  const lanSpendCliLine = lanSpendCli.split('\n').find((l) => l.includes('came from nodes on this network')) ?? '';
  check('orrery spend says what part of the bill came from nodes on this network: the two answers Ironbridge gave there and what they cost, the same in /orrery/spend (the console) and the CLI',
    lanSpendJ.lan?.answers === 2 && Math.round(Number(lanSpendJ.lan.usd) * 1e6) === lanTripCosts && lanTripCosts > 0
      && lanSpendJ.lan.line === `2 of these ${lanSpendJ.total.answers} answers came from nodes on this network, $${lanSpendJ.lan.usd} of the total.` && lanSpendCliLine === lanSpendJ.lan.line,
    `/orrery/spend: ${lanSpendJ.lan?.line || 'no line'} · trips there cost ${lanTripCosts} micro-USDC · CLI ${lanSpendCliLine ? (lanSpendCliLine === lanSpendJ.lan?.line ? 'same line' : lanSpendCliLine.slice(0, 80)) : 'no line'}`);
  const byNet = (await (await fetch(`${ROUTER}/orrery/spend?since=24h&by=network`)).json()) as { rows: { key: string; answers: number }[]; total: { answers: number } };
  const byNetCli = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'spend', '--since', '24h', '--by', 'network'], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  const netHere = byNet.rows.find((r) => r.key === 'this network');
  const netAway = byNet.rows.find((r) => r.key === 'elsewhere');
  check('orrery spend --by network splits what nodes on this network answered from everyone else, the same in /orrery/spend and the CLI',
    netHere?.answers === 2 && !!netAway && netAway.answers === byNet.total.answers - 2 && byNet.rows.length === 2 && byNetCli.split('\n').some((l) => /^this network\s+2 answers\s/.test(l)) && byNetCli.split('\n')[0] === 'last 24h, by network',
    `this network ${netHere?.answers ?? '?'} · elsewhere ${netAway?.answers ?? '?'} of ${byNet.total.answers} · CLI ${byNetCli.split('\n').find((l) => l.startsWith('this network'))?.replace(/\s+/g, ' ').slice(0, 60) ?? 'no row'}`);
  const lanOnlyOn = router as unknown as { o: { lanOnly?: boolean } };
  (router as unknown as { lanSince?: number }).lanSince = Date.now() - 60_000;
  const vaultAddr = nodes[2].pda.toBase58();
  const tripsBeforeOnly = router.trips.length;
  lanOnlyOn.o.lanOnly = true;
  const elsewhereOnly = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'qwen3-32b', max_tokens: 8, messages: [{ role: 'user', content: 'Repeat: a lamp by the door' }] }) }).then(async (r) => ({ status: r.status, j: (await r.json()) as { error?: { code?: string; message?: string } } }));
  const pinnedAway = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-provider': vaultAddr }, body: JSON.stringify({ model: 'gpt-oss-120b', max_tokens: 8, messages: [{ role: 'user', content: 'Repeat: a chair by the window' }] }) }).then(async (r) => ({ status: r.status, j: (await r.json()) as { error?: { code?: string; message?: string } } }));
  const onlyStatus = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { lan: { only?: boolean } | null; trips: unknown[] };
  const onlyDoc = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.detail.startsWith('--lan-only'))?.detail ?? '';
  lanOnlyOn.o.lanOnly = false;
  check('with --lan-only a model no node on this network serves is refused, never sent elsewhere, even to a node asked for by name; orrery doctor and the status say so',
    elsewhereOnly.status === 503 && elsewhereOnly.j.error?.code === 'lan_only' && elsewhereOnly.j.error?.message === 'no node reached on this network serves qwen3-32b: --lan-only keeps every request on this network, so the 2 nodes serving it elsewhere are not asked'
      && pinnedAway.status === 503 && pinnedAway.j.error?.code === 'lan_only' && router.trips.length === tripsBeforeOnly && onlyStatus.lan?.only === true
      && onlyDoc === '--lan-only: requests go only to nodes on this network (the node reached here); a model none of them serves is refused, never sent elsewhere. The router still reads the chain and checks the nodes it lists',
    `qwen3-32b: ${elsewhereOnly.status} ${elsewhereOnly.j.error?.code ?? ''} (${(elsewhereOnly.j.error?.message ?? '').slice(0, 150)}) · gpt-oss-120b asked of Vault Nine by name: ${pinnedAway.status} ${pinnedAway.j.error?.code ?? ''} · answers paid for meanwhile ${router.trips.length - tripsBeforeOnly} · status only ${onlyStatus.lan?.only ?? '?'} · doctor: ${onlyDoc.slice(0, 100) || 'no line'}`);
  const tripsBeforeHeader = router.trips.length;
  const headerOnly = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-lan-only': '1' }, body: JSON.stringify({ model: 'qwen3-32b', max_tokens: 8, messages: [{ role: 'user', content: 'Repeat: a shelf of jars' }] }) }).then(async (r) => ({ status: r.status, j: (await r.json()) as { error?: { code?: string; message?: string } } }));
  const { handle: lanAskMcp } = await import('../src/mcp.ts');
  const mcpLanOnly = await (lanAskMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[]; isError?: boolean } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ask', arguments: { model: 'qwen3-32b', prompt: 'Repeat: a box of nails', lan_only: true, patience: 0 } } }, ROUTER, fetch, 'rehearsal').then((r) => ({ text: r?.result?.content?.[0]?.text ?? '', isError: !!r?.result?.isError })).catch((e) => ({ text: String(e), isError: true }));
  const tripsAfterHeaderAsks = router.trips.length;
  const tripsBeforeSuffix = router.trips.length;
  const suffixOnly = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'qwen3-32b:lan', max_tokens: 8, messages: [{ role: 'user', content: 'Repeat: a lid on a pot' }] }) }).then(async (r) => ({ status: r.status, j: (await r.json()) as { error?: { code?: string; message?: string } } }));
  const suffixRouted = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'qwen3-32b:lan:cheap', max_tokens: 8, messages: [{ role: 'user', content: 'Repeat: a key on a ring' }] }) }).then(async (r) => ({ status: r.status, j: (await r.json()) as { error?: { code?: string; message?: string } } }));
  const tripsAfterSuffix = router.trips.length;
  const lanModels = ((await (await fetch(`${ROUTER}/v1/models`)).json()) as { data: { id: string; providers: number; lan_providers?: number }[] }).data;
  const ossRow = lanModels.find((m) => m.id === 'gpt-oss-120b');
  const qwenRow = lanModels.find((m) => m.id === 'qwen3-32b');
  const { handle: modelsMcp } = await import('../src/mcp.ts');
  const modelsTool = await (modelsMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'models', arguments: {} } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch(() => '');
  const ossLine = modelsTool.split('\n').find((l) => l.startsWith('gpt-oss-120b ')) ?? '';
  const qwenLine = modelsTool.split('\n').find((l) => l.startsWith('qwen3-32b ')) ?? '';
  check('/v1/models and the models tool in orrery mcp say how many nodes on this network serve each model, so a client can pick one that stays in the building',
    ossRow?.lan_providers === 1 && (ossRow?.providers ?? 0) >= 2 && qwenRow?.lan_providers === 0 && ossLine.endsWith('  ·  1 on this network, reached directly') && !!qwenLine && !qwenLine.includes('this network'),
    `gpt-oss-120b: ${ossRow?.lan_providers ?? '?'} of ${ossRow?.providers ?? '?'} on this network · qwen3-32b: ${qwenRow?.lan_providers ?? '?'} · mcp: ${ossLine ? ossLine.slice(ossLine.lastIndexOf('  ·  ') + 5) : 'no line'}`);
  const hereWant = `listening on ${heardAt} only: no node or router on another computer can be heard there; give --lan-listen a port alone (every interface) or this computer's address on the network`;
  const hereDoc = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).filter((l) => l.what.trim() === 'this network').map((l) => l.detail);
  const herePeers = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'peers', '--router', ROUTER], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out)); });
  const hereLive = await (await fetch(`${ROUTER}/orrery/status`)).json();
  const herePage = await (await fetch(`${ROUTER}/`)).text();
  const hbAt = herePage.indexOf('const lanBits=');
  const { runInNewContext: runHere } = await import('node:vm');
  const hereConsole = hbAt < 0 ? [] : (runHere(`(${herePage.slice(hbAt + 'const lanBits='.length, herePage.indexOf(';\nconst ', hbAt + 1))})(s)`, { s: hereLive }) as string[]);
  check('a router listening on this computer only is told nothing elsewhere on the network can be heard there: orrery doctor, orrery peers and the console, running its own page code on the live status',
    hereDoc.includes(hereWant) && herePeers.includes(`this network: ${hereWant}`) && hereConsole.includes(`only this computer can reach ${heardAt}: give --lan-listen a port alone to hear the rest of the network`),
    `doctor ${hereDoc.includes(hereWant) ? 'says so' : 'no line'} · peers ${herePeers.includes(hereWant) ? 'says so' : 'no line'} · console ${hereConsole.some((l) => l.startsWith('only this computer')) ? 'says so' : 'no line'}`);
  check('the router console, running its own page code on the live status, says the forged beacon for Halo Compute heard on this network is not followed',
    hereConsole.includes('not followed: Halo Compute (the beacon heard here was not signed by the node key on its listing)'),
    hereConsole.find((l) => l.startsWith('not followed')) ?? 'no line in the console code');
  type QuoteJ = { rows: { address: string }[]; lanOnly?: boolean; text: string };
  const quoteAll = (await (await fetch(`${ROUTER}/orrery/quote?model=gpt-oss-120b`)).json()) as QuoteJ;
  const quoteLan = (await (await fetch(`${ROUTER}/orrery/quote?model=gpt-oss-120b:lan`)).json()) as QuoteJ;
  const quoteNone = (await (await fetch(`${ROUTER}/orrery/quote?model=qwen3-32b&lan=1`)).json()) as QuoteJ;
  const { handle: quoteMcp } = await import('../src/mcp.ts');
  const quoteTool = await (quoteMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'quote', arguments: { model: 'gpt-oss-120b', lan_only: true } } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch(() => '');
  check('a quote kept to this network (:lan, lan=1, lan_only on the quote tool in orrery mcp) prices only the nodes reached here, and says when none would take the request',
    quoteAll.rows.length >= 2 && quoteLan.lanOnly === true && quoteLan.rows.length === 1 && nameOf(quoteLan.rows[0].address) === 'Ironbridge Compute'
      && quoteLan.text.endsWith('on this network only: the node reached here, priced; a request kept here asks no node elsewhere')
      && quoteNone.rows.length === 0 && quoteNone.text.endsWith('on this network only: no node reached here lists this model, so a request kept here would be refused (503 lan_only)')
      && quoteTool.endsWith('on this network only: the node reached here, priced; a request kept here asks no node elsewhere'),
    `gpt-oss-120b: ${quoteAll.rows.length} priced, ${quoteLan.rows.length} kept here (${quoteLan.rows.map((r) => nameOf(r.address)).join(', ') || 'none'}) · qwen3-32b kept here: ${quoteNone.rows.length} · mcp ${quoteTool.includes('on this network only') ? 'says so' : 'no line'}`);
  const lanModelsOn = router as unknown as { o: { lanModels?: boolean } };
  type ModelRow = { id: string; providers: number; lan_providers?: number; lan_only?: boolean };
  const listedOff = ((await (await fetch(`${ROUTER}/v1/models`)).json()) as { data: ModelRow[] }).data;
  lanModelsOn.o.lanModels = true;
  const listedOn = ((await (await fetch(`${ROUTER}/v1/models`)).json()) as { data: ModelRow[] }).data;
  lanModelsOn.o.lanModels = false;
  const ossLan = listedOn.find((m) => m.id === 'gpt-oss-120b:lan');
  check('with --lan-models, /v1/models also lists <model>:lan for each model a node on this network serves, counting only those nodes, so a client that picks from the list can keep a request in the building',
    !listedOff.some((m) => m.id.endsWith(':lan')) && !!ossLan && ossLan.providers === 1 && ossLan.lan_only === true && !listedOn.some((m) => m.id === 'qwen3-32b:lan') && listedOn.length === listedOff.length + listedOn.filter((m) => m.id.endsWith(':lan')).length,
    `without it: ${listedOff.filter((m) => m.id.endsWith(':lan')).length} :lan rows · with it: ${listedOn.filter((m) => m.id.endsWith(':lan')).map((m) => `${m.id} (${m.providers})`).join(', ') || 'none'}`);
  const { handle: statusMcp } = await import('../src/mcp.ts');
  const statusTool = await (statusMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'status', arguments: {} } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch(() => '');
  const statusLanLine = statusTool.split('\n').find((l) => l.startsWith('this network:')) ?? '';
  const statusNearLine = statusTool.split('\n').find((l) => l.startsWith('this network: add :near')) ?? '';
  check('the status tool in orrery mcp also tells an agent about :near: one request asks the node here first, and the rest still answer a model it does not serve',
    statusNearLine === 'this network: add :near to the model to ask that node first for one request; a model none of them serves is still answered by the rest',
    statusNearLine || 'no :near line in the status tool');
  check('the status tool in orrery mcp tells an agent what the router reaches on its own network, whether lan_only can work, how many requests kept there were refused, and which beacon heard there is not followed',
    statusLanLine === 'this network: 1 node reached directly; add lan_only (or :lan to the model) to keep a request here; 6 kept here refused so far; not followed: Halo Compute (its beacon was not signed by the node key on its listing)',
    statusLanLine || 'no line in the status tool');
  const lanDoc = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'this network')?.detail ?? '';
  const unsignedSt = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { lan: { unsigned?: string[]; unlisted?: number } | null }).lan;
  const hintWant = 'add --lan-first to ask that node first for the models it serves, or --lan-only to keep every request on this network (one request at a time: :lan on the model, or x-orrery-lan-only: 1)';
  const hintRows = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).filter((l) => l.what.trim() === 'this network').map((l) => l.detail);
  const hintOn = router as unknown as { o: { lanFirst?: boolean } };
  hintOn.o.lanFirst = true;
  const hintRowsFirst = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).filter((l) => l.what.trim() === 'this network').map((l) => l.detail);
  hintOn.o.lanFirst = false;
  check('orrery doctor suggests --lan-first or --lan-only when a node is reached on this network and neither is on, and stops once one is',
    hintRows.includes(hintWant) && !hintRowsFirst.some((l) => l.startsWith('add --lan-first')),
    `without either: ${hintRows.includes(hintWant) ? 'suggests them' : 'no suggestion'} · with --lan-first: ${hintRowsFirst.some((l) => l.startsWith('add --lan-first')) ? 'still suggests' : 'quiet'}`);
  const mcpNearWant = 'for agents: start orrery mcp with --near and every call they make goes by the near route, without their naming it';
  check('orrery doctor also tells how agents get the near route without naming it, orrery mcp --near, while neither --lan-first nor --lan-only is on',
    hintRows.includes(mcpNearWant) && !hintRowsFirst.includes(mcpNearWant),
    `without either: ${hintRows.includes(mcpNearWant) ? 'names orrery mcp --near' : 'no line'} · with --lan-first: ${hintRowsFirst.includes(mcpNearWant) ? 'still names it' : 'quiet'}`);
  const nearWant = ':near on a model asks that node first for one request and still lets the rest answer a model it does not serve (x-orrery-route: near; agents use it in orrery mcp)';
  check('orrery doctor also points at the near route while neither --lan-first nor --lan-only is on: one request asks the node here first and the rest still answer',
    hintRows.includes(nearWant) && !hintRowsFirst.includes(nearWant),
    `without either: ${hintRows.includes(nearWant) ? 'names :near' : 'no :near line'} · with --lan-first: ${hintRowsFirst.includes(nearWant) ? 'still names it' : 'quiet'}`);
  const lanCli = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'peers', '--router', ROUTER], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out)); });
  const { handle: lanMcp } = await import('../src/mcp.ts');
  const lanTool = await (lanMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'peers', arguments: {} } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch(() => '');
  const lanPage = await (await fetch(`${ROUTER}/`)).text();
  const lanNodeStatus = (await cliOut(['status'])).split('\n').find((l) => l.startsWith('  on this network')) ?? '';
  const lanCheckGood = (await cliOut(['check', '--lan-announce', heardAt, '--lan-url', nearUrl])).split('\n').find((l) => l.includes('this network')) ?? '';
  const lanCheckBad = (await cliOut(['check', '--lan-announce', heardAt, '--lan-url', 'http://127.0.0.1:9'])).split('\n').find((l) => l.includes('this network')) ?? '';
  const nodePageLan = await (await fetch(`http://127.0.0.1:${ibPort}/?key=${ibKey}`)).text();
  const nodeStatusLan = await (await fetch(`http://127.0.0.1:${ibPort}/orrery/status`, { headers: { 'x-orrery-console-key': ibKey } })).json();
  const lanFnAt = nodePageLan.indexOf('const lanSentence=');
  const { runInNewContext: runNodePage } = await import('node:vm');
  const refusedLive = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { lan: { refused?: number } | null };
  const refusedDoc = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).filter((l) => l.what.trim() === 'this network').map((l) => l.detail);
  const refusedPage = await (await fetch(`${ROUTER}/`)).text();
  const rfAt = refusedPage.indexOf('const lanBits=');
  const refusedConsole = rfAt < 0 ? [] : (runNodePage(`(${refusedPage.slice(rfAt + 'const lanBits='.length, refusedPage.indexOf(';\nconst ', rfAt + 1))})(s)`, { s: refusedLive }) as string[]);
  check('the router counts the requests kept to this network that it refused: the status has lan.refused, and orrery doctor and the console say how many went nowhere else',
    refusedLive.lan?.refused === 6 && refusedDoc.includes('6 requests kept to this network refused since the router started: no node here served the model, and they went nowhere else')
      && refusedConsole.includes('6 requests kept to this network refused: no node here served the model'),
    `status refused ${refusedLive.lan?.refused ?? '?'} (2 under --lan-only, 1 by header, 1 through orrery mcp, 2 by :lan) · doctor ${refusedDoc.some((l) => l.includes('kept to this network refused')) ? 'says so' : 'no line'} · console ${refusedConsole.some((l) => l.includes('kept to this network refused')) ? 'says so' : 'no line'}`);
  near.close();
  for (const c of nearSockets) c.destroy();
  const keptGone = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-provider': near1.pda.toBase58(), 'x-orrery-lan-only': '1' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 8, messages: [{ role: 'user', content: 'Repeat: a bell by the gate' }] }) }).then(async (r) => ({ status: r.status, j: (await r.json()) as { error?: { code?: string; message?: string } } }));
  const lanDownMap = (registry as unknown as { lanDown: Map<string, number> }).lanDown;
  const goneMarked = lanDownMap.has(near1.pda.toBase58());
  lanDownMap.delete(near1.pda.toBase58());
  const { addLanNode: lanAgain } = await import('../src/proxy.ts');
  const ironEntry = registry.get(near1.pda.toBase58());
  if (ironEntry) {
    ironEntry.lan = { url: nearUrl, listed: 'http://127.0.0.1:17282' };
    ironEntry.account = { ...ironEntry.account, endpoint: nearUrl };
    lanAgain(nearUrl);
  }
  const backOnLan = !!registry.get(near1.pda.toBase58())?.lan;
  const fellBack = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-provider': near1.pda.toBase58() }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 8, messages: [{ role: 'user', content: 'Repeat: a gate by the road' }] }) });
  const fellBackStatus = fellBack.status;
  const fellBackBy = nameOf(fellBack.headers.get('x-orrery-provider'));
  await fellBack.text();
  const afterFall = registry.get(near1.pda.toBase58());
  check('when a node stops answering at its address on this network in the middle of a request, the router reaches it as listed in the next round of that same request; a request kept on this network is refused instead of leaving it',
    keptGone.status === 503 && keptGone.j.error?.code === 'lan_only' && keptGone.j.error?.message === 'the node on this network serving llama-3.3-70b stopped answering there; a request kept on this network is not sent to its listed address' && goneMarked
      && backOnLan && fellBackStatus === 200 && fellBackBy === 'Ironbridge Compute' && afterFall?.lan === null && afterFall?.account.endpoint === 'http://127.0.0.1:17282' && registry.lanDownFor(near1.pda.toBase58()) > 240_000,
    `kept on this network: ${keptGone.status} ${keptGone.j.error?.code ?? ''} · back on this network for the next test ${backOnLan ? 'yes' : 'no'} · plain request: ${fellBackStatus} by ${fellBackBy ?? '?'}, now reached at ${afterFall?.account.endpoint.replace('127.0.0.1', '<host>') ?? '?'}, address here passed over ${Math.round(registry.lanDownFor(near1.pda.toBase58()) / 1000)} s`);
  await registry.checkHealth();
  await registry.refresh();
  type DownRow = { address: string; endpoint: string; lan: { url: string } | null; lanDownFor?: number };
  const downRow = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers: DownRow[] }).providers.find((p) => p.address === near1.pda.toBase58());
  const downAsk = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-provider': near1.pda.toBase58() }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hello.' }] }) });
  const downStatus = downAsk.status;
  await downAsk.text();
  const downDoc = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'this network')?.detail ?? '';
  const nodeConsoleLan = lanFnAt < 0 ? '' : String(runNodePage(`(${nodePageLan.slice(lanFnAt + 'const lanSentence='.length, nodePageLan.indexOf(';\nconst ', lanFnAt + 1))})(s.lan, Date.now())`, { s: nodeStatusLan }));
  const nodeAnsweredStatus = (await (await fetch(`http://127.0.0.1:${ibPort}/orrery/status`, { headers: { 'x-orrery-console-key': ibKey } })).json()) as { lan: { answered?: number; url: string } | null };
  const nodeAnsweredCli = (await cliOut(['status'])).split('\n').find((l) => l.includes('answered at')) ?? '';
  const answeredFnAt = nodePageLan.indexOf('const lanAnsweredSentence=');
  const nodeAnsweredPage = answeredFnAt < 0 ? '' : String(runNodePage(`(${nodePageLan.slice(answeredFnAt + 'const lanAnsweredSentence='.length, nodePageLan.indexOf(';\nconst ', answeredFnAt + 1))})(s.lan)`, { s: nodeAnsweredStatus }));
  const leanStatus = (await (await fetch(`http://127.0.0.1:${ibPort}/orrery/status`, { headers: { 'x-orrery-console-key': ibKey } })).json()) as { lan: { leaning?: { router: string; answered: number }[] } | null };
  const leanCli = (await cliOut(['status'])).split('\n').find((l) => l.includes(' lean')) ?? '';
  const leanFnAt = nodePageLan.indexOf('const lanLeaningSentence=');
  const leanPage = leanFnAt < 0 ? '' : String(runNodePage(`(${nodePageLan.slice(leanFnAt + 'const lanLeaningSentence='.length, nodePageLan.indexOf(';\nconst ', leanFnAt + 1))})(s.lan)`, { s: leanStatus }));
  const routerShort = `${session.publicKey.toBase58().slice(0, 4)}\u2026${session.publicKey.toBase58().slice(-4)}`;
  const lastCli = (await cliOut(['status'])).split('\n').find((l) => l.includes('last asked by')) ?? '';
  const lastFnAt = nodePageLan.indexOf('const lanLastAskedSentence=');
  const lastPage = lastFnAt < 0 ? '' : String(runNodePage(`(${nodePageLan.slice(lastFnAt + 'const lanLastAskedSentence='.length, nodePageLan.indexOf(';\nconst ', lastFnAt + 1))})(s.lan, Date.now())`, { s: leanStatus }));
  check('a node says which router on its network asked it last and how long ago: orrery provider status and its console name that router by its key',
    new RegExp(`^  on this network {7}last asked by ${routerShort} (under a minute|\\d+ min) ago$`).test(lastCli) && new RegExp(`^Last asked on this network by ${routerShort}, (under a minute|\\d+ min) ago\\.$`).test(lastPage),
    `provider status: ${lastCli.trim() || 'no line'} · console: ${lastPage || 'no sentence'}`);
  check('a node sees which routers on its network lean on it: its status keeps the answers by the key of the router that asked there, and orrery provider status and its console name that router',
    leanStatus.lan?.leaning?.length === 1 && leanStatus.lan.leaning[0].router === session.publicKey.toBase58() && leanStatus.lan.leaning[0].answered === 2
      && leanCli === `  on this network       1 router here leans on it: ${routerShort} (2 answers)` && leanPage === `1 router on this network leans on this node: ${routerShort} (2 answers).`,
    `status ${leanStatus.lan?.leaning?.map((r) => `${r.router === session.publicKey.toBase58() ? 'this router' : 'another key'} ${r.answered}`).join(', ') || 'none'} · provider status: ${leanCli.trim() || 'no line'} · console: ${leanPage || 'no sentence'}`);
  const earnedNet = await cliOut(['earnings', '--by', 'network', '--since', '30d']);
  const earnedHere = earnedNet.split('\n').find((l) => l.startsWith('this network ')) ?? '';
  const earnedPlain = await cliOut(['earnings', '--since', '30d']);
  const earnedPlainLine = earnedPlain.split('\n').find((l) => l.includes('came from routers on this network')) ?? '';
  const earnJson = (await (await fetch(`http://127.0.0.1:${ibPort}/orrery/earnings?since=24h`, { headers: { 'x-orrery-console-key': ibKey } })).json()) as { total: { answers: number }; network?: { answers: number; usd: string } };
  const earnFnAt = nodePageLan.indexOf('const lanEarnedSentence=');
  const earnPage = earnFnAt < 0 || !earnJson.network ? '' : String(runNodePage(`(${nodePageLan.slice(earnFnAt + 'const lanEarnedSentence='.length, nodePageLan.indexOf(';\nconst ', earnFnAt + 1))})(e.network.answers, e.network.usd, e.total.answers)`, { e: earnJson }));
  check('a node\u2019s earnings say what routers on its own network were billed at its address there: orrery provider earnings and the node console, running its own page code on /orrery/earnings, give the same count',
    earnJson.network?.answers === 2 && /^2 of these \d+ answers came from routers on this network, at this node\u2019s address there: \$0\.\d{6} billed\.$/.test(earnedPlainLine) && /^2 of these \d+ answers came from routers on this network, at this node\u2019s address there: \$0\.\d{6} billed\.$/.test(earnPage),
    `status ${earnJson.network ? `${earnJson.network.answers} answers, $${earnJson.network.usd}` : 'none'} · earnings: ${earnedPlainLine.slice(0, 110) || 'no line'} · console: ${earnPage.slice(0, 60) || 'no sentence'}`);
  check('orrery provider earnings --by network splits what routers on the node\u2019s own network were billed at its address there from the rest, from the node\u2019s own log',
    earnedNet.includes(', by network (billed;') && /^this network\s+2 answers /.test(earnedHere) && earnedNet.split('\n').some((l) => /^elsewhere\s+\d+ answers /.test(l)),
    `${earnedHere.replace(/\s+/g, ' ').slice(0, 90) || 'no row for this network'} · ${(earnedNet.split('\n').find((l) => l.startsWith('elsewhere ')) ?? 'no row for elsewhere').replace(/\s+/g, ' ').slice(0, 60)}`);
  check('a node counts the requests that came in through its address on this network: orrery provider status, its status and its console say how many',
    nodeAnsweredStatus.lan?.answered === 2 && nodeAnsweredCli === `  on this network       2 requests answered at ${nearUrl} since the node started` && nodeAnsweredPage === `2 requests answered at ${nearUrl} since the node started.`,
    `status answered ${nodeAnsweredStatus.lan?.answered ?? '?'} · provider status: ${nodeAnsweredCli.trim().replaceAll('127.0.0.1', '<host>') || 'no line'} · console: ${nodeAnsweredPage.replaceAll('127.0.0.1', '<host>') || 'no sentence'}`);
  const { LanListener: TwoListener, beaconSigned } = await import('../src/lan.ts');
  const twoA = new TwoListener();
  const twoB = new TwoListener();
  const atA = await twoA.listen('127.0.0.1:0');
  const atB = await twoB.listen('127.0.0.1:0');
  kl.startLan?.(`${atA},${atB}`, nearUrl);
  for (let i = 0; i < 40 && (twoA.fresh().length === 0 || twoB.fresh().length === 0); i++) await new Promise((r) => setTimeout(r, 100));
  const heardBoth = [twoA, twoB].map((l) => l.fresh().find((b) => b.listing === near1.pda.toBase58()) ?? null);
  const twoStatus = (await cliOut(['status'])).split('\n').find((l) => l.startsWith('  on this network') && l.includes('saying where')) ?? '';
  twoA.close();
  twoB.close();
  check('a node says where it is to several routers at once (--lan-announce a,b, for a network that drops broadcasts): each hears the beacon signed with the node key, and orrery provider status names them all',
    heardBoth.every((b) => !!b && b.url === nearUrl && beaconSigned(b, near1.node.publicKey)) && twoStatus.includes(`saying where it is to ${atA}, ${atB} every 15 s`),
    `heard by ${heardBoth.filter(Boolean).length} of 2 listeners, signed ${heardBoth.every((b) => !!b && beaconSigned(b, near1.node.publicKey)) ? 'yes' : 'no'} · provider status: ${twoStatus.replaceAll('127.0.0.1', '<host>').trim().slice(0, 120) || 'no line'}`);
  const notOnly = ((await (await fetch(`http://127.0.0.1:${ibPort}/orrery/status`, { headers: { 'x-orrery-console-key': ibKey } })).json()) as { lan: { listensOnly?: string | null } | null }).lan;
  const loopL = new TwoListener();
  const loopAt = await loopL.listen('127.0.0.1:0');
  kl.startLan?.(loopAt, 'http://192.168.1.20:7070');
  const onlyHere = ((await (await fetch(`http://127.0.0.1:${ibPort}/orrery/status`, { headers: { 'x-orrery-console-key': ibKey } })).json()) as { lan: { url: string; listensOnly?: string | null } | null }).lan;
  const onlyHereCli = (await cliOut(['status'])).split('\n').find((l) => l.includes('but it listens on')) ?? '';
  const onlyHerePage = await (await fetch(`http://127.0.0.1:${ibPort}/?key=${ibKey}`)).text();
  const ohAt = onlyHerePage.indexOf('const listensOnlySentence=');
  const onlyHereConsole = ohAt < 0 ? '' : String(runNodePage(`(${onlyHerePage.slice(ohAt + 'const listensOnlySentence='.length, onlyHerePage.indexOf(';\nconst ', ohAt + 1))})(s.lan)`, { s: { lan: onlyHere } }));
  loopL.close();
  check('a node that listens on this computer only but tells its network an address elsewhere is told no router there can reach it: its status, orrery provider status and its console say so, and nothing is said while the address is this computer',
    (notOnly?.listensOnly ?? null) === null && onlyHere?.listensOnly === '127.0.0.1'
      && onlyHereCli === '  on this network       but it listens on 127.0.0.1 only: routers there cannot reach http://192.168.1.20:7070 (set "host": "0.0.0.0" in its config)'
      && onlyHereConsole === 'But this node listens on 127.0.0.1 only, so routers there cannot reach http://192.168.1.20:7070: set "host": "0.0.0.0" in its config.',
    `at this computer's address: ${notOnly?.listensOnly ?? 'no warning'} · at a network address: listens only on ${onlyHere?.listensOnly ?? '?'} · provider status ${onlyHereCli ? 'warns' : 'no line'} · console ${onlyHereConsole ? 'warns' : 'nothing'}`);
  forged();
  kl.stopLan?.();
  await rl.stopLan?.();
  const notListening = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-lan-only': '1' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 8, messages: [{ role: 'user', content: 'Repeat: a coat on a hook' }] }) }).then(async (r) => ({ status: r.status, j: (await r.json()) as { error?: { code?: string; message?: string } } }));
  const suffixNotListening = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'llama-3.3-70b:lan', max_tokens: 8, messages: [{ role: 'user', content: 'Repeat: a cup on a saucer' }] }) }).then(async (r) => ({ status: r.status, j: (await r.json()) as { error?: { code?: string; message?: string } } }));
  check('one request can stay on this network without --lan-only on the router: x-orrery-lan-only (and lan_only on the ask tool in orrery mcp) is refused when no node here serves the model, and at a router that does not listen on its network it goes nowhere',
    headerOnly.status === 503 && headerOnly.j.error?.code === 'lan_only' && (headerOnly.j.error?.message ?? '').startsWith('no node reached on this network serves qwen3-32b')
      && mcpLanOnly.isError && mcpLanOnly.text.includes('no node reached on this network serves qwen3-32b') && tripsAfterHeaderAsks === tripsBeforeHeader
      && notListening.status === 503 && notListening.j.error?.code === 'lan_only' && (notListening.j.error?.message ?? '').includes('this router does not listen on it (start it with --lan-listen)'),
    `header: ${headerOnly.status} ${headerOnly.j.error?.code ?? ''} · mcp: ${mcpLanOnly.isError ? 'refused' : 'answered'} (${mcpLanOnly.text.slice(0, 60)}) · not listening: ${notListening.status} ${notListening.j.error?.code ?? ''}`);
  check('a model name ending in :lan (or :lan before a route) keeps that one request on this network for clients that can only set a model: refused when no node here serves it, and nowhere at a router that does not listen on its network',
    suffixOnly.status === 503 && suffixOnly.j.error?.code === 'lan_only' && (suffixOnly.j.error?.message ?? '').startsWith('no node reached on this network serves qwen3-32b:')
      && suffixRouted.status === 503 && suffixRouted.j.error?.code === 'lan_only' && tripsAfterSuffix === tripsBeforeSuffix
      && suffixNotListening.status === 503 && suffixNotListening.j.error?.code === 'lan_only',
    `qwen3-32b:lan ${suffixOnly.status} ${suffixOnly.j.error?.code ?? ''} · qwen3-32b:lan:cheap ${suffixRouted.status} ${suffixRouted.j.error?.code ?? ''} · answers paid meanwhile ${tripsAfterSuffix - tripsBeforeSuffix} · llama-3.3-70b:lan, not listening ${suffixNotListening.status} ${suffixNotListening.j.error?.code ?? ''}`);
  const after = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers: LanRow[]; lan: unknown }).providers.find((p) => p.address === near1.pda.toBase58());
  check('a node on the router\u2019s own network says where it is, signed with its node key: the router reads its manifest there (still the hash on chain) and sends its requests there directly; a beacon for another listing signed with the wrong key changes nothing; orrery doctor says what it heard and reached there',
    !!nRow?.lan && nRow.lan.url === nearUrl && nRow.lan.listed === 'http://127.0.0.1:17282' && nRow.endpoint === nearUrl && nRow.problem === null && nearStatus === 200 && askedNear > 0
      && !!hRow && hRow.lan === null && hRow.endpoint === 'http://127.0.0.1:17284' && lanTop?.nodes === 1 && (lanTop?.heard ?? 0) >= 2
      && after?.lan === null && after?.endpoint === 'http://127.0.0.1:17282'
      && lanDoc.startsWith(`listening on ${heardAt} (UDP): 2 listings heard on this network, 1 reached there directly: Ironbridge Compute at ${nearUrl}; the other 1 not used`),
    `doctor: ${lanDoc.replaceAll('127.0.0.1', '<host>').slice(0, 160) || 'no line'} · ironbridge lan ${nRow?.lan ? nRow.lan.url.replace('127.0.0.1', '<host>') : 'none'}, problem ${nRow?.problem ?? 'none'}, answer ${nearStatus}, bytes carried there ${askedNear} · halo lan ${hRow?.lan ? 'set' : 'none'} · heard ${lanTop?.heard ?? '?'}, on lan ${lanTop?.nodes ?? '?'} · after stop ${after?.lan ? 'still lan' : 'as listed'}`);
  check('orrery doctor names a listing whose beacon on this network was not signed by the node key on it: a forged beacon for Halo Compute is named and not followed',
    lanDoc === `listening on ${heardAt} (UDP): 2 listings heard on this network, 1 reached there directly: Ironbridge Compute at ${nearUrl}; the other 1 not used: Halo Compute: the beacon was not signed by the node key on its listing, so it is not followed`
      && JSON.stringify(unsignedSt?.unsigned) === JSON.stringify(['Halo Compute']) && unsignedSt?.unlisted === 0,
    `status unsigned ${JSON.stringify(unsignedSt?.unsigned ?? null)}, not on chain ${unsignedSt?.unlisted ?? '?'} · doctor: ${lanDoc.slice(lanDoc.indexOf('the other')).slice(0, 140) || 'no line'}`);
  const lanPeersLine = lanCli.split('\n').find((l) => l.startsWith('this network:')) ?? '';
  check('orrery peers and the peers tool in orrery mcp say the same of this network: where the router listens, what it heard, which nodes it reaches there; the console marks those nodes',
    lanPeersLine.startsWith(`this network: listening on ${heardAt} (UDP): 2 listings heard on this network, 1 reached there directly: Ironbridge Compute at ${nearUrl}; the other 1 not used`) && lanTool.split('\n').includes(lanPeersLine) && lanPage.includes('<span class=cap>on this network') && lanPage.includes('for nodes on this network: '),
    `peers: ${lanPeersLine.replaceAll('127.0.0.1', '<host>').slice(0, 150) || 'no line'} · mcp ${lanTool.includes('this network:') ? 'same' : 'no line'} · console ${lanPage.includes('on this network') ? 'marks them' : 'no mark'}`);
  check('orrery provider status says where the node says it is on its network, to whom, and how many signed beacons went out',
    new RegExp(`^  on this network {7}saying where it is to ${heardAt.replaceAll('.', '\\.')} every 15 s, signed with the node key: routers there reach it at ${nearUrl.replaceAll('.', '\\.')} \\(\\d+ sent, the last \\d+ s ago\\)$`).test(lanNodeStatus),
    lanNodeStatus.replaceAll('127.0.0.1', '<host>').trim().slice(0, 200) || 'no line in provider status');
  check('the node console, running its own page code on the node\u2019s live status, says where the node says it is on its network and how many signed beacons went out',
    nodePageLan.includes('id="lan"') && new RegExp(`^On this network: saying where this node is to ${heardAt.replaceAll('.', '\\.')} every 15 s, signed with the node key; routers there reach it at ${nearUrl.replaceAll('.', '\\.')} \\(\\d+ sent, the last \\d+ s ago\\)\\.$`).test(nodeConsoleLan),
    nodeConsoleLan.replaceAll('127.0.0.1', '<host>').slice(0, 200) || 'no line in the node console');
  check('orrery provider check reads the address a node gives routers on its network as they would: it passes when that address serves the price list on chain and fails, saying what to fix, when nothing answers there',
    lanCheckGood.includes('✓') && lanCheckGood.includes(`routers there reach it at ${nearUrl}, which serves this node's price list`) && lanCheckBad.includes('✗') && lanCheckBad.includes('http://127.0.0.1:9/v1/manifest did not answer'),
    `good: ${lanCheckGood.replaceAll('127.0.0.1', '<host>').trim().slice(0, 110) || 'no line'} · bad: ${lanCheckBad.replaceAll('127.0.0.1', '<host>').trim().slice(0, 90) || 'no line'}`);
  check('a node that stops answering at its address on this network is reached as listed again: the router passes that address over for five minutes though its beacons still say it, and the node answers',
    !!downRow && downRow.lan === null && downRow.endpoint === 'http://127.0.0.1:17282' && (downRow.lanDownFor ?? 0) > 240_000 && downStatus === 200,
    downRow ? `after the address went quiet: lan ${downRow.lan ? 'still used' : 'set aside'}, endpoint ${downRow.endpoint.replace('127.0.0.1', '<host>')}, passed over ${Math.round((downRow.lanDownFor ?? 0) / 1000)} s more, answer ${downStatus}` : 'no row');
  check('orrery doctor says which node stopped answering on this network and for how long it is reached as listed',
    downDoc.includes('Ironbridge Compute stopped answering there and is reached as listed for 5 more min'),
    downDoc.replaceAll('127.0.0.1', '<host>').slice(0, 220) || 'no line');
}
// Routers on the same network find each other: one started with --lan-announce (and --share-notes) says where its notes
// are, signed with its session key; a router's --lan-listen keeps it only with that key's signature.
{
  const { LanListener: Listener, announce: say, signRouterBeacon, routerBeaconSigned } = await import('../src/lan.ts');
  const { signerOf } = await import('../src/keys.ts');
  const opts = routerOpts as { shareNotes?: boolean; lanPeers?: boolean };
  const rl = router as unknown as { startLan?: (s: string) => Promise<string>; stopLan?: () => Promise<void>; startLanAnnounce?: (to: string, url?: string) => string | null; stopLanAnnounce?: () => void; readPeers?: () => Promise<void> };
  const { signNotes } = await import('../src/router/notes.ts');
  const other = Keypair.generate();
  let sharedBeacons: unknown[] = [];
  let shareForged: unknown = null;
  let shareGate: 'open' | 'check' | 'refuse' = 'open';
  let shareProofs = 0;
  const { lanHolderProofMessage: lanProofMsg } = await import('../src/router/lanshare.ts');
  const { ed25519Verify: verifyLanProof } = await import('../src/keys.ts');
  const { default: bs58Lan } = await import('bs58');
  const lanWallet = (channels as unknown as { owner: () => PublicKey | null }).owner()?.toBase58() ?? '';
  const gateOk = (proof: unknown): boolean => {
    const [w, msText, sig] = String(proof ?? '').split('.');
    try {
      return shareGate === 'check' && !!w && w === lanWallet && Math.abs(Date.now() - Number(msText)) < 120_000 && verifyLanProof(bs58Lan.decode(w), lanProofMsg(other.publicKey.toBase58(), Number(msText)), Buffer.from(sig ?? '', 'base64url'));
    } catch {
      return false;
    }
  };
  const { signLanShare } = await import('../src/router/lanshare.ts');
  const otherRouter = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(signNotes({ notes: 1, at: Date.now(), nodes: [] }, other.publicKey.toBase58(), signerOf(other)))) : req.url === '/orrery/peers' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ peers: [] })) : req.url === '/orrery/lan' && shareGate !== 'open' && !gateOk(req.headers['x-orrery-holder']) ? res.writeHead(403, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { code: 'holders_only', message: 'this router shares what it hears on its network with routers that hold $OREY only' } })) : req.url === '/orrery/lan' ? (shareGate === 'check' ? shareProofs++ : 0, res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(shareForged ?? { ...signLanShare(sharedBeacons as Parameters<typeof signLanShare>[0], Date.now(), other.publicKey.toBase58(), signerOf(other)), ...(shareGate === 'check' ? { holdersOnly: true } : {}) }))) : res.writeHead(404).end()));
  await new Promise<void>((done) => otherRouter.listen(0, '127.0.0.1', () => done()));
  const otherUrl = `http://127.0.0.1:${(otherRouter.address() as { port: number }).port}`;
  opts.lanPeers = true;
  const elsewhere = new Listener();
  const elsewhereAt = await elsewhere.listen('127.0.0.1:0');
  opts.shareNotes = true;
  const given = rl.startLanAnnounce?.(elsewhereAt, ROUTER) ?? null;
  const heardAt = (await rl.startLan?.('127.0.0.1:0')) ?? '127.0.0.1:9';
  const justListening = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-lan-only': '1' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 8, messages: [{ role: 'user', content: 'Repeat: a kettle just filled' }] }) }).then(async (r) => ({ status: r.status, retry: Number(r.headers.get('retry-after') ?? 0), j: (await r.json()) as { error?: { code?: string; message?: string } } }));
  check('a request kept on this network refused just after the router starts listening there says the nodes may not have said where they are yet, with a Retry-After',
    justListening.status === 503 && justListening.j.error?.code === 'lan_only' && /; this router started listening on its network \d+ s ago and nodes there say where they are every 15 s, so try again in a moment$/.test(justListening.j.error?.message ?? '') && justListening.retry >= 1 && justListening.retry <= 15,
    `${justListening.status} ${justListening.j.error?.code ?? ''} · Retry-After ${justListening.retry || 'none'} · ${(justListening.j.error?.message ?? '').split('; ').slice(-1)[0].slice(0, 120)}`);
  const otherSays = say(heardAt, () => signRouterBeacon(other.publicKey.toBase58(), otherUrl, Date.now(), signerOf(other)), 60_000);
  const forgedSays = say(heardAt, () => signRouterBeacon(Keypair.generate().publicKey.toBase58(), 'http://127.0.0.1:17998', Date.now(), signerOf(other)), 60_000);
  type RouterRow = { key: string; url: string };
  let heardRouters: RouterRow[] = [];
  let announcing = null as { to: string; url: string; sent: number } | null;
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 200));
    const st = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { lan: { routers?: RouterRow[] } | null; lanAnnouncing: typeof announcing };
    heardRouters = st.lan?.routers ?? [];
    announcing = st.lanAnnouncing ?? null;
    if (heardRouters.length && elsewhere.routersHeard().length) break;
  }
  const ours = elsewhere.routersHeard()[0];
  await rl.readPeers?.();
  const routersPeers = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'peers', '--router', ROUTER], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out)); });
  const routersDoc = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).filter((l) => l.what.trim() === 'this network').map((l) => l.detail);
  const consoleHtmlLan = await (await fetch(`${ROUTER}/`)).text();
  const lanSrcAt = consoleHtmlLan.indexOf('const lanBits=');
  const liveStatus = await (await fetch(`${ROUTER}/orrery/status`)).json();
  const { runInNewContext: runPage } = await import('node:vm');
  const consoleLan = lanSrcAt < 0 ? [] : (runPage(`(${consoleHtmlLan.slice(lanSrcAt + 'const lanBits='.length, consoleHtmlLan.indexOf(';\nconst ', lanSrcAt + 1))})(s)`, { s: liveStatus }) as string[]);
  type PeerSeen = { url: string; pinned: boolean; via: string | null; signed: boolean; by: string | null };
  const lanPeer = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers: PeerSeen[] }).peers.find((p) => p.url === otherUrl);
  const forgedPeer = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers: PeerSeen[] }).peers.some((p) => p.url === 'http://127.0.0.1:17998');
  const { createServer: tcpShare } = await import('node:net');
  const { signBeacon: signNode } = await import('../src/lan.ts');
  const haloShare = nodes[3];
  const vaultShare = nodes[2];
  const haloSockets = new Set<import('node:net').Socket>();
  const haloNear = tcpShare((c) => { haloSockets.add(c); c.on('close', () => haloSockets.delete(c)); const up = netConnect(17284, '127.0.0.1'); c.pipe(up).pipe(c); up.on('error', () => c.destroy()); c.on('error', () => up.destroy()); });
  await new Promise<void>((done) => haloNear.listen(0, '127.0.0.1', () => done()));
  const haloNearUrl = `http://127.0.0.1:${(haloNear.address() as { port: number }).port}`;
  sharedBeacons = [signNode(haloShare.pda.toBase58(), haloNearUrl, Date.now(), signerOf(haloShare.node)), signNode(vaultShare.pda.toBase58(), haloNearUrl, Date.now(), signerOf(haloShare.node))];
  await rl.readPeers?.();
  type SharedRow = { address: string; endpoint: string; lan: { url: string; listed: string } | null; lanFrom?: string | null; problem: string | null };
  let sharedRows: SharedRow[] = [];
  let sharedTop = null as { shared?: number } | null;
  for (let i = 0; i < 40; i++) {
    await registry.refresh();
    const st = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers: SharedRow[]; lan: typeof sharedTop };
    sharedRows = st.providers;
    sharedTop = st.lan;
    if (sharedRows.find((p) => p.address === haloShare.pda.toBase58())?.lan) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  const haloShared = sharedRows.find((p) => p.address === haloShare.pda.toBase58());
  const sharedDocAll = await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD });
  const sharedDoc = sharedDocAll.filter((l) => l.what.trim() === 'this network').map((l) => l.detail).join(' ');
  const sharedPeerDoc = sharedDocAll.filter((l) => l.what.trim() === 'peer').map((l) => l.detail).find((d) => d.includes(otherUrl)) ?? '';
  const sharedPeerRow = ((sharedLiveFor) => sharedLiveFor.peers.find((x) => x.url === otherUrl))((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers: { url: string; lanShared?: number | null }[] });
  const sharedHtml = await (await fetch(`${ROUTER}/`)).text();
  const sharedSrcAt = sharedHtml.indexOf('const lanBits=');
  const sharedLive = await (await fetch(`${ROUTER}/orrery/status`)).json();
  const { handle: holderMcp } = await import('../src/mcp.ts');
  const holderMcpStatus = await (holderMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'status', arguments: {} } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch(() => '');
  const capAt = sharedHtml.indexOf('const foundCap=');
  const sharedCap = capAt < 0 || !haloShared ? '' : (runPage(`(${sharedHtml.slice(capAt + 'const foundCap='.length, sharedHtml.indexOf(';\nconst ', capAt + 1))})(p)`, { p: haloShared }) as string);
  const sharedConsole = sharedSrcAt < 0 ? [] : (runPage(`(${sharedHtml.slice(sharedSrcAt + 'const lanBits='.length, sharedHtml.indexOf(';\nconst ', sharedSrcAt + 1))})(s)`, { s: sharedLive }) as string[]);
  const vaultShared = sharedRows.find((p) => p.address === vaultShare.pda.toBase58());
  await rl.readPeers?.();
  const sharedAgain = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { lan: { shared?: number } | null }).lan?.shared;
  const passedOn = (await (await fetch(`${ROUTER}/orrery/lan`)).json()) as { lan?: number; beacons?: { listing: string; url: string }[] };
  const hl = haloShare as unknown as { startLan?: (to: string, url: string) => string; stopLan?: () => void; consoleKey?: () => string };
  hl.startLan?.('127.0.0.1:9', haloNearUrl);
  // Halo's model server has been off since the /health checks; it runs again for this one request, then stops.
  const haloModelAgain = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/devtools/mock-upstream.ts'), '19104', '70', 'halo'], { stdio: 'ignore' });
  procs.push(haloModelAgain);
  for (let i = 0; i < 40 && !(await fetch('http://127.0.0.1:19104/v1/models').then((r) => r.ok, () => false)); i++) await sleep(150);
  const heldAsk = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-provider': haloShare.pda.toBase58() }, body: JSON.stringify({ model: 'gemma-3-27b', max_tokens: 8, messages: [{ role: 'user', content: 'Repeat: a lamp by the door' }] }) });
  const heldAskStatus = heldAsk.status;
  const heldAskOff = heldAsk.headers.get('x-orrery-holder-off');
  const heldAskSaved = heldAsk.headers.get('x-orrery-holder-saved');
  const heldAskNote = (await import('../src/mcp.ts')).holderAnswerText(heldAsk.headers);
  const heldAskBody = (await heldAsk.text()).slice(0, 300);
  const haloConsoleKey = hl.consoleKey?.() ?? '';
  const haloLean = (await (await fetch('http://127.0.0.1:17284/orrery/status', { headers: { 'x-orrery-console-key': haloConsoleKey } })).json()) as { lan: { leaning?: { router: string; answered: number; held?: number; saved?: string }[] } | null };
  const haloCfgPath = join(WORK, 'halo-provider.json');
  writeFileSync(haloCfgPath, JSON.stringify((haloShare as unknown as { cfg: unknown }).cfg));
  const haloLeanCli = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'status', '--config', haloCfgPath], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  const haloLeanLine = haloLeanCli.split('\n').find((l) => l.includes(' lean')) ?? '';
  const haloPage = await (await fetch(`http://127.0.0.1:17284/?key=${haloConsoleKey}`)).text();
  const haloLeanFnAt = haloPage.indexOf('const lanLeaningSentence=');
  const haloLeanPage = haloLeanFnAt < 0 ? '' : String(runPage(`(${haloPage.slice(haloLeanFnAt + 'const lanLeaningSentence='.length, haloPage.indexOf(';\nconst ', haloLeanFnAt + 1))})(s.lan)`, { s: haloLean }));
  hl.stopLan?.();
  haloModelAgain.kill();
  const heldLean = haloLean.lan?.leaning?.find((r) => r.router === session.publicKey.toBase58());
  const heldShort = `${session.publicKey.toBase58().slice(0, 4)}\u2026${session.publicKey.toBase58().slice(-4)}`;
  const heldEntry = heldLean ? `${heldShort} (${heldLean.answered} answer${heldLean.answered === 1 ? '' : 's'}, ${heldLean.held ?? 0} at the $OREY holder price${heldLean.saved ? `, $${heldLean.saved} off` : ''})` : '';
  check('a node sees which routers leaning on it on its network hold $OREY: its status counts the answers each got there at the holder price, and orrery provider status and its console say the router holds $OREY',
    heldAskStatus === 200 && heldAskOff === '3500' && haloLean.lan?.leaning?.length === 1 && !!heldLean && heldLean.held === 1 && heldLean.answered >= 1
      && haloLeanLine === `  on this network       1 router here leans on it, holding $OREY: ${heldEntry}` && haloLeanPage === `1 router on this network leans on this node, holding $OREY: ${heldEntry}.`,
    `answer ${heldAskStatus}${heldAskStatus === 200 ? '' : ` (${heldAskBody})`} at \u2212${Number(heldAskOff ?? 0) / 100}% · status ${heldLean ? `${heldLean.answered} answered, ${heldLean.held ?? 0} at the holder price` : 'no router'} · provider status: ${haloLeanLine.trim().slice(0, 120) || 'no line'} · console: ${haloLeanPage.slice(0, 120) || 'no sentence'}`);
  const heldSpendJ = (await (await fetch(`${ROUTER}/orrery/spend?since=24h`)).json()) as { total: { answers: number }; lan?: { answers: number; usd: string; held?: number; saved?: string; line: string } };
  const heldSpendCli = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'spend', '--since', '24h'], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  const heldSpendCliLine = heldSpendCli.split('\n').find((l) => l.includes('came from nodes on this network')) ?? '';
  const heldTripsSt = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { trips: { lan?: boolean; off?: number; saved?: string }[] }).trips;
  const heldTripsHere = heldTripsSt.filter((t) => t.lan && (t.off ?? 0) > 0).length;
  const heldAskTrip = heldTripsSt.find((t) => t.lan && typeof t.saved === 'string');
  check('an answer at your $OREY holder price says what the holder price took off it: the router sends x-orrery-holder-saved, the sum it kept on that request, and the ask tool of orrery mcp says it under the answer',
    heldAskStatus === 200 && !!heldAskSaved && Number(heldAskSaved) > 0 && heldAskSaved === heldAskTrip?.saved && heldAskNote === ` at your $OREY holder price (\u221235%, $${heldAskSaved} off)`,
    `header ${heldAskSaved ?? 'none'} · kept on the request ${heldAskTrip?.saved ?? 'none'} · ask tool:${heldAskNote || ' no note'}`);
  const offHtml = await (await fetch(`${ROUTER}/`)).text();
  const offAt = offHtml.indexOf('const tripOffCap=');
  const offCap = offAt < 0 || !heldAskTrip ? '' : String((await import('node:vm')).runInNewContext(`(${offHtml.slice(offAt + 'const tripOffCap='.length, offHtml.indexOf(';\nconst ', offAt + 1))})(t)`, { t: heldAskTrip }));
  check('the router console\u2019s list of requests says beside one at your $OREY holder price what it took off that answer, running its own page code',
    !!heldAskTrip?.saved && offCap === ` <span class=go>holder \u221235%, $${heldAskTrip.saved} off</span>` && offHtml.includes('+tripOffCap(t)+'),
    `request: ${heldAskTrip ? `\u2212${(heldAskTrip.off ?? 0) / 100}%, saved ${heldAskTrip.saved ?? 'none'}` : 'not listed'} · console: ${offCap.replace(/<[^>]+>/g, '').trim() || (offAt < 0 ? 'no such note' : 'silent')}`);
  check('a node on your network says beside each router leaning on it that holds $OREY what its holder price took off the answers there: saved on the router in its status, orrery provider status and its console, the same sum the router kept',
    !!heldLean?.saved && Number(heldLean.saved) > 0 && heldLean.saved === heldAskTrip?.saved && haloLeanLine.includes(`at the $OREY holder price, $${heldLean.saved} off)`) && haloLeanPage.includes(`at the $OREY holder price, $${heldLean.saved} off)`),
    `node: ${heldLean?.saved ?? 'none'} · router kept ${heldAskTrip?.saved ?? 'none'} · provider status: ${haloLeanLine.replace(/^.*: /, '').slice(0, 90) || 'no line'} · console: ${haloLeanPage.replace(/^.*: /, '').slice(0, 90) || 'no sentence'}`);
  const heldTripsSaved = heldTripsSt.filter((t) => t.lan && typeof t.saved === 'string').reduce((a, t) => a + Math.round(Number(t.saved) * 1e6), 0);
  check('orrery spend says how many of the answers from nodes on this network went at your $OREY holder price: the one Halo Compute gave there, the same in /orrery/spend (the console) and the CLI',
    heldSpendJ.lan?.held === 1 && heldTripsHere === 1 && (heldSpendJ.lan?.answers ?? 0) >= 3
      && !!heldSpendJ.lan?.line.startsWith(`${heldSpendJ.lan?.answers} of these ${heldSpendJ.total.answers} answers came from nodes on this network, $${heldSpendJ.lan?.usd} of the total; 1 of them at your $OREY holder price`) && heldSpendCliLine === heldSpendJ.lan?.line,
    `/orrery/spend: ${heldSpendJ.lan?.line || 'no line'} (held ${heldSpendJ.lan?.held ?? 'none'}) · trips here at the holder price ${heldTripsHere} · CLI ${heldSpendCliLine ? (heldSpendCliLine === heldSpendJ.lan?.line ? 'same line' : heldSpendCliLine.slice(0, 120)) : 'no line'}`);
  check('orrery spend says what your $OREY holder price took off the answers from nodes on this network: saved under lan in /orrery/spend (the console), the sum the router kept on those answers, and the same line in the CLI',
    heldTripsSaved > 0 && Math.round(Number(heldSpendJ.lan?.saved ?? 0) * 1e6) === heldTripsSaved
      && !!heldSpendJ.lan?.line.endsWith(`; 1 of them at your $OREY holder price, $${heldSpendJ.lan?.saved} off.`) && heldSpendCliLine === heldSpendJ.lan?.line,
    `saved ${heldSpendJ.lan?.saved ?? 'none'} · kept on the answers here ${(heldTripsSaved / 1e6).toFixed(6)} · ${heldSpendJ.lan?.line?.slice(-64) ?? 'no line'}`);
  const haloEarn = (await (await fetch('http://127.0.0.1:17284/orrery/earnings?since=24h', { headers: { 'x-orrery-console-key': haloConsoleKey } })).json()) as { total: { answers: number }; network?: { answers: number; usd: string; held?: number; saved?: string } };
  const haloEarnCli = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'earnings', '--since', '24h', '--config', haloCfgPath], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  const haloEarnCliLine = haloEarnCli.split('\n').find((l) => l.includes('came from routers on this network')) ?? '';
  const haloEarnFnAt = haloPage.indexOf('const lanEarnedSentence=');
  const haloEarnPage = haloEarnFnAt < 0 || !haloEarn.network ? '' : String(runPage(`(${haloPage.slice(haloEarnFnAt + 'const lanEarnedSentence='.length, haloPage.indexOf(';\nconst ', haloEarnFnAt + 1))})(e.network.answers, e.network.usd, e.total.answers, e.network.held, e.network.saved)`, { e: haloEarn }));
  const haloEarnWant = haloEarn.network ? `${haloEarn.network.answers} of these ${haloEarn.total.answers} answer${haloEarn.total.answers === 1 ? '' : 's'} came from routers on this network, at this node\u2019s address there: $${haloEarn.network.usd} billed; that one at the $OREY holder price${haloEarn.network.saved ? `, $${haloEarn.network.saved} off` : ''}.` : '';
  check('a node\u2019s earnings say how many answers to routers on its own network went at its $OREY holder price: /orrery/earnings, orrery provider earnings and the node console, running its own page code, the same',
    haloEarn.network?.answers === 1 && haloEarn.network.held === 1 && haloEarnCliLine === haloEarnWant && haloEarnPage === haloEarnWant,
    `earnings ${haloEarn.network ? `${haloEarn.network.answers} here, ${haloEarn.network.held ?? 0} at the holder price` : 'none here'} · provider earnings: ${haloEarnCliLine.slice(0, 160) || 'no line'} · console: ${haloEarnPage ? (haloEarnPage === haloEarnCliLine ? 'same line' : haloEarnPage.slice(0, 120)) : 'no sentence'}`);
  check('a node\u2019s earnings say what its $OREY holder price took off the answers to routers on its own network: saved under network in /orrery/earnings, orrery provider earnings and the node console, the same sum the router kept',
    !!haloEarn.network?.saved && Number(haloEarn.network.saved) > 0 && haloEarn.network.saved === heldAskTrip?.saved && haloEarnCliLine.endsWith(`at the $OREY holder price, $${haloEarn.network.saved} off.`) && haloEarnPage === haloEarnCliLine,
    `earnings saved ${haloEarn.network?.saved ?? 'none'} · router kept ${heldAskTrip?.saved ?? 'none'} · provider earnings: ${haloEarnCliLine.slice(-70) || 'no line'} · console: ${haloEarnPage ? (haloEarnPage === haloEarnCliLine ? 'same line' : haloEarnPage.slice(-70)) : 'no sentence'}`);
  const haloRowHeld = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers: (SharedRow & { lanAnswered?: number; lanHeld?: number; lanSaved?: string })[]; trips: { provider: string; lan?: boolean; saved?: string }[] }).providers.find((x) => x.address === haloShare.pda.toBase58());
  const haloHeldCap = capAt < 0 || !haloRowHeld ? '' : String(runPage(`(${sharedHtml.slice(capAt + 'const foundCap='.length, sharedHtml.indexOf(';\nconst ', capAt + 1))})(p)`, { p: haloRowHeld }));
  check('the router marks beside a node on this network how many of its answers there came at your $OREY holder price: lanHeld on its row in /orrery/status, and the console, running its own page code',
    haloRowHeld?.lanAnswered === 1 && haloRowHeld.lanHeld === 1 && haloHeldCap.includes(' \u00b7 1 answered here (at your $OREY holder price'),
    `Halo Compute: ${haloRowHeld ? `${haloRowHeld.lanAnswered ?? 0} answered here, ${haloRowHeld.lanHeld ?? 0} at the holder price` : 'no row'} · console: ${haloHeldCap.replace(/<[^>]+>/g, '').replaceAll('127.0.0.1', '<host>').trim().slice(0, 140) || 'no mark'}`);
  const haloSavedSum = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { trips: { provider: string; lan?: boolean; saved?: string }[] }).trips.filter((t) => t.provider === haloShare.pda.toBase58() && t.lan && typeof t.saved === 'string').reduce((a, t) => a + Math.round(Number(t.saved) * 1e6), 0);
  check('the router says beside a node on this network what your $OREY holder price took off the answers it gave there: lanSaved on its row in /orrery/status, the sum it kept on them, and the console, running its own page code',
    haloSavedSum > 0 && Math.round(Number(haloRowHeld?.lanSaved ?? 0) * 1e6) === haloSavedSum && haloHeldCap.includes(` \u00b7 1 answered here (at your $OREY holder price, $${haloRowHeld?.lanSaved} off)`),
    `Halo Compute: saved ${haloRowHeld?.lanSaved ?? 'none'} · kept on its answers here ${(haloSavedSum / 1e6).toFixed(6)} · console: ${haloHeldCap.replace(/<[^>]+>/g, '').replaceAll('127.0.0.1', '<host>').trim().slice(-70) || 'no mark'}`);
  const heldLanSt = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { lan: { answered?: number; held?: number; saved?: string } | null; trips: { lan?: boolean; saved?: string }[] };
  const heldLanSavedSum = heldLanSt.trips.filter((t) => t.lan && typeof t.saved === 'string').reduce((a, t) => a + Math.round(Number(t.saved) * 1e6), 0);
  const heldLanCmd = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'lan', '--router', ROUTER], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out)); });
  const heldLanLine = heldLanCmd.split('\n').find((l) => l.includes('answered by nodes at their address on this network')) ?? '';
  const heldLanN = heldLanSt.lan?.answered ?? 0;
  const heldLanWant = `${heldLanN} requests answered by nodes at their address on this network since the router started; 1 of them at your $OREY holder price`;
  const heldLanConsole = sharedSrcAt < 0 ? [] : (runPage(`(${sharedHtml.slice(sharedSrcAt + 'const lanBits='.length, sharedHtml.indexOf(';\nconst ', sharedSrcAt + 1))})(s)`, { s: heldLanSt }) as string[]);
  const heldMcpStatus = await (holderMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'status', arguments: {} } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch(() => '');
  check('the router counts how many answers from nodes on this network came at your $OREY holder price since it started: lan.held in /orrery/status, orrery lan, and the console, running its own page code',
    heldLanSt.lan?.held === 1 && heldLanN >= 2 && heldLanLine.startsWith(heldLanWant) && String(heldLanConsole[0] ?? '').includes(`, ${heldLanN} requests answered there (1 at your $OREY holder price`),
    `status ${heldLanN} answered here, ${heldLanSt.lan?.held ?? 0} at the holder price · orrery lan: ${heldLanLine || 'no line'} · console: ${String(heldLanConsole[0] ?? '').replaceAll('127.0.0.1', '<host>').slice(0, 200) || 'no line'}`);
  check('orrery lan, the console and the orrery mcp status tool say what your $OREY holder price took off the answers from nodes on this network since the router started: lan.saved in /orrery/status, the sum the router kept on those answers',
    heldLanSavedSum > 0 && Math.round(Number(heldLanSt.lan?.saved ?? 0) * 1e6) === heldLanSavedSum
      && heldLanLine === `${heldLanWant}, $${heldLanSt.lan?.saved} off`
      && String(heldLanConsole[0] ?? '').endsWith(`, ${heldLanN} requests answered there (1 at your $OREY holder price, $${heldLanSt.lan?.saved} off)`)
      && heldMcpStatus.split('\n').some((l) => l.endsWith(`; 1 answer here came at it since the router started, $${heldLanSt.lan?.saved} off`)),
    `saved ${heldLanSt.lan?.saved ?? 'none'} · kept on the answers here ${(heldLanSavedSum / 1e6).toFixed(6)} · orrery lan: ${heldLanLine.slice(-48) || 'no line'} · console: ${String(heldLanConsole[0] ?? '').slice(-56) || 'no line'} · mcp: ${(heldMcpStatus.split('\n').find((l) => l.includes('came at it since')) ?? 'no line').slice(-56)}`);
  const vaultSockets = new Set<import('node:net').Socket>();
  const vaultNear = tcpShare((c) => { vaultSockets.add(c); c.on('close', () => vaultSockets.delete(c)); const up = netConnect(17286, '127.0.0.1'); c.pipe(up).pipe(c); up.on('error', () => c.destroy()); c.on('error', () => up.destroy()); });
  await new Promise<void>((done) => vaultNear.listen(0, '127.0.0.1', () => done()));
  const vaultNearUrl = `http://127.0.0.1:${(vaultNear.address() as { port: number }).port}`;
  sharedBeacons = [signNode(vaultShare.pda.toBase58(), vaultNearUrl, Date.now(), signerOf(vaultShare.node))];
  await rl.readPeers?.();
  for (let i = 0; i < 40; i++) {
    await registry.refresh();
    const st = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers: SharedRow[] };
    if (st.providers.find((p) => p.address === vaultShare.pda.toBase58())?.lan) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  const nearAsk = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'llama-3.3-70b:near', max_tokens: 8, messages: [{ role: 'user', content: 'Repeat: the closest one' }] }) }).then(async (r) => ({ status: r.status, by: r.headers.get('x-orrery-provider-name'), route: r.headers.get('x-orrery-route'), lan: r.headers.get('x-orrery-lan') })).catch(() => ({ status: 0, by: null, route: null, lan: null }));
  const farAsk = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'deepseek-v3:near', max_tokens: 8, messages: [{ role: 'user', content: 'Repeat: none here serves this' }] }) }).then(async (r) => ({ status: r.status, by: r.headers.get('x-orrery-provider-name'), route: r.headers.get('x-orrery-route'), lan: r.headers.get('x-orrery-lan') })).catch(() => ({ status: 0, by: null, route: null, lan: null }));
  const nearCounted = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { lan: { near?: { asked: number; here: number } } | null }).lan?.near ?? null;
  const nearCountDoc = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).filter((l) => l.what.trim() === 'this network').map((l) => l.detail).find((d) => d.includes('asked with :near')) ?? '';
  const nearHtml = await (await fetch(`${ROUTER}/`)).text();
  const nearBitAt = nearHtml.indexOf('const nearBit=');
  const nearLive = await (await fetch(`${ROUTER}/orrery/status`)).json();
  const nearConsole = nearBitAt < 0 ? '' : String(runPage(`(${nearHtml.slice(nearBitAt + 'const nearBit='.length, nearHtml.indexOf(';\nconst ', nearBitAt + 1))})(s)`, { s: nearLive }));
  const madeUp = Keypair.generate().publicKey.toBase58();
  sharedBeacons = [signNode(vaultShare.pda.toBase58(), vaultNearUrl, Date.now(), signerOf(vaultShare.node)), signNode(madeUp, vaultNearUrl, Date.now(), signerOf(vaultShare.node))];
  await rl.readPeers?.();
  const madeUpLan = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { lan: { unlisted?: number; sharedUnlisted?: number; heard?: number } | null }).lan;
  check('a router passes on only beacons for listings on chain: one passed on for a listing that is not on the map is not taken, so it cannot fill the room\u2019s view, and the status counts it',
    madeUpLan?.sharedUnlisted === 1 && madeUpLan.unlisted === 0,
    `not taken ${madeUpLan?.sharedUnlisted ?? 0} · in the room\u2019s view but not on chain ${madeUpLan?.unlisted ?? '?'}`);
  type QuoteRows = { model?: string; near?: boolean; rows?: { name: string; lan?: boolean }[]; text?: string };
  const nearQuote = (await (await fetch(`${ROUTER}/orrery/quote?model=qwen3-32b:near`)).json()) as QuoteRows;
  const farQuote = (await (await fetch(`${ROUTER}/orrery/quote?model=deepseek-v3:near`)).json()) as QuoteRows;
  const holderQuote = (await (await fetch(`${ROUTER}/orrery/quote?model=gemma-3-27b:near`)).json()) as QuoteRows;
  const { handle: shareAskMcp } = await import('../src/mcp.ts');
  const lanAnswer = await (shareAskMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[]; isError?: boolean } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ask', arguments: { model: 'qwen3-32b', prompt: 'Repeat: one view of the room', lan_only: true, patience: 0 } } }, ROUTER, fetch, 'rehearsal').then((r) => ({ text: r?.result?.content?.[0]?.text ?? '', isError: !!r?.result?.isError })).catch((e) => ({ text: String(e), isError: true }));
  const nearDefault = await (shareAskMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string, agent: string | null, opts: { near?: boolean }) => Promise<{ result?: { content?: { text?: string }[]; isError?: boolean } } | null>)({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'ask', arguments: { model: 'qwen3-32b', prompt: 'Repeat: nearest by default', patience: 0 } } }, ROUTER, fetch, 'rehearsal', null, { near: true }).then((r) => ({ text: r?.result?.content?.[0]?.text ?? '', isError: !!r?.result?.isError })).catch((e) => ({ text: String(e), isError: true }));
  const askThroughCli = (env: Record<string, string>, args: string[]) => new Promise<string>((done) => {
    let out = '';
    const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'mcp', '--router', ROUTER, ...args], { stdio: ['pipe', 'pipe', 'ignore'], env: { ...process.env, ...env } });
    const stop = setTimeout(() => pc.kill(), 20_000);
    pc.stdout!.on('data', (c) => {
      out += c;
      if (out.includes('\n')) { clearTimeout(stop); pc.kill(); done(out.split('\n')[0]); }
    });
    pc.on('exit', () => { clearTimeout(stop); done(out.split('\n')[0]); });
    pc.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ask', arguments: { model: 'qwen3-32b', prompt: 'Repeat: near from the command line', patience: 0 } } })}\n`);
  });
  const textOf = (line: string) => { try { return (JSON.parse(line) as { result?: { content?: { text?: string }[] } }).result?.content?.[0]?.text ?? ''; } catch { return ''; } };
  const nearByEnv = textOf(await askThroughCli({ ORRERY_NEAR: '1' }, []));
  const nearByFlag = textOf(await askThroughCli({}, ['--near']));
  const nearModels = await (shareAskMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'models', arguments: {} } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch(() => '');
  const nearQwen = nearModels.split('\n').find((l) => l.startsWith('qwen3-32b ')) ?? '';
  const nearDeepseek = nearModels.split('\n').find((l) => l.startsWith('deepseek-v3 ')) ?? '';
  type LanSeen = { beacons?: { listing: string; url: string }[] };
  const vaultBefore = (((await (await fetch(`${ROUTER}/orrery/lan`)).json()) as LanSeen).beacons ?? []).find((b) => b.listing === vaultShare.pda.toBase58())?.url ?? null;
  const forgedRouter = Keypair.generate();
  shareForged = signLanShare([signNode(vaultShare.pda.toBase58(), 'http://127.0.0.1:9', Date.now(), signerOf(vaultShare.node))], Date.now(), forgedRouter.publicKey.toBase58(), signerOf(forgedRouter));
  await rl.readPeers?.();
  const forgedShareLan = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { lan: { sharedRefused?: number } | null }).lan;
  const vaultAfter = (((await (await fetch(`${ROUTER}/orrery/lan`)).json()) as LanSeen).beacons ?? []).find((b) => b.listing === vaultShare.pda.toBase58())?.url ?? null;
  const refusedPeerRow = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers: { url: string; lanShareRefused?: boolean }[] }).peers.find((x) => x.url === otherUrl);
  const refusedPeerDoc = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).filter((l) => l.what.trim() === 'peer').map((l) => l.detail).find((d) => d.includes(otherUrl)) ?? '';
  const lanCmd = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'lan', '--router', ROUTER], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out)); });
  const lanWatched = await new Promise<string>((done) => {
    let out = '';
    const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'lan', '--router', ROUTER, '--watch', '--every', '1'], { stdio: ['ignore', 'pipe', 'ignore'] });
    pc.stdout!.on('data', (c) => (out += c));
    const stop = setInterval(() => {
      if ((out.match(/^listening on \S+ \(UDP\)/gm) ?? []).length >= 2) pc.kill();
    }, 100);
    const giveUp = setTimeout(() => pc.kill(), 20_000);
    pc.on('exit', () => {
      clearInterval(stop);
      clearTimeout(giveUp);
      done(out);
    });
  });
  const shareHtml = await (await fetch(`${ROUTER}/`)).text();
  const shareBitAt = shareHtml.indexOf('const shareBit=');
  const shareLive = await (await fetch(`${ROUTER}/orrery/status`)).json();
  const shareConsole = shareBitAt < 0 ? '' : String(runPage(`(${shareHtml.slice(shareBitAt + 'const shareBit='.length, shareHtml.indexOf(';\nconst ', shareBitAt + 1))})(s)`, { s: shareLive }));
  const refusedDoc = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).filter((l) => l.what.trim() === 'this network').map((l) => l.detail).find((d) => d.startsWith('at the last read:')) ?? '';
  shareForged = null;
  type GatedRow = { url: string; lanShared?: number | null; lanShareRefused?: boolean; lanHoldersOnly?: boolean; lanHolderIn?: boolean };
  shareGate = 'check';
  shareProofs = 0;
  await rl.readPeers?.();
  const gatedRow = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers: GatedRow[] }).peers.find((x) => x.url === otherUrl);
  const letInLanCmd = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'lan', '--router', ROUTER], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out)); });
  const letInLanLine = letInLanCmd.split('\n').find((l) => l.includes('for $OREY holders and let this wallet in')) ?? '';
  const letInLanJson = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'lan', '--router', ROUTER, '--json'], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out)); });
  const letInDoc = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).filter((l) => l.what.trim() === 'peer').map((l) => l.detail).find((d) => d.includes(otherUrl)) ?? '';
  const letInHtml = await (await fetch(`${ROUTER}/`)).text();
  const letInCapAt = letInHtml.indexOf('const lanShareCap=');
  const { runInNewContext: runLetInPage } = await import('node:vm');
  const letInCap = letInCapAt < 0 || !gatedRow ? '' : String(runLetInPage(`(${letInHtml.slice(letInCapAt + 'const lanShareCap='.length, letInHtml.indexOf(';\nconst ', letInCapAt + 1))})(p)`, { p: gatedRow }));
  const letInMcpStatus = await (holderMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'status', arguments: {} } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch(() => '');
  writeFileSync(join(WORK, 'router-lan.json'), JSON.stringify({ status: await (await fetch(`${ROUTER}/orrery/status`)).json(), spend: await (await fetch(`${ROUTER}/orrery/spend?since=24h`)).json() }, null, 1));
  shareGate = 'refuse';
  await rl.readPeers?.();
  const keptRow = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers: GatedRow[] }).peers.find((x) => x.url === otherUrl);
  const keptDoc = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).filter((l) => l.what.trim() === 'peer').map((l) => l.detail).find((d) => d.includes(otherUrl)) ?? '';
  const keptLanCmd = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'lan', '--router', ROUTER], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out)); });
  const keptLanLine = keptLanCmd.split('\n').find((l) => l.includes('for $OREY holders and did not let this wallet in')) ?? '';
  const keptLanJson = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'lan', '--router', ROUTER, '--json'], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out)); });
  const keptHtml = await (await fetch(`${ROUTER}/`)).text();
  const keptCapAt = keptHtml.indexOf('const lanShareCap=');
  const { runInNewContext: runKeptPage } = await import('node:vm');
  const keptCap = keptCapAt < 0 || !keptRow ? '' : String(runKeptPage(`(${keptHtml.slice(keptCapAt + 'const lanShareCap='.length, keptHtml.indexOf(';\nconst ', keptCapAt + 1))})(p)`, { p: keptRow }));
  shareGate = 'open';
  check('a router met on this network that keeps its list for $OREY holders is shown this router\u2019s holder proof and shares it; one that keeps it from this wallet is named on its peer line in orrery doctor, not called silent',
    shareProofs >= 1 && typeof gatedRow?.lanShared === 'number' && !gatedRow.lanShareRefused && keptRow?.lanHoldersOnly === true && keptDoc.includes('; keeps the nodes it heard on this network for $OREY holders only (0.01% of the supply)'),
    `proofs taken ${shareProofs} · with proof ${gatedRow ? String(gatedRow.lanShared ?? 'none') : 'no row'} · kept from it ${keptRow?.lanHoldersOnly ? 'marked' : 'not marked'} · doctor ${keptDoc.includes('for $OREY holders only') ? 'says so' : (keptDoc.split('; ').find((x) => x.includes('/orrery/lan')) ?? 'silent').slice(0, 60)}`);
  const lanFrames = (lanWatched.match(/^listening on \S+ \(UDP\)/gm) ?? []).length;
  const lanStamps = (lanWatched.match(/^\d\d:\d\d:\d\d UTC, every 1 s \(Ctrl-C to stop\)$/gm) ?? []).length;
  check('orrery lan --watch draws what the running router says of its own network again every few seconds, each frame under the time it was drawn',
    lanFrames >= 2 && lanStamps >= 2 && lanWatched.split('\n').some((l) => l.startsWith('at the last read: 1 list passed on by a router here refused')),
    `${lanFrames} frame${lanFrames === 1 ? '' : 's'}, ${lanStamps} time line${lanStamps === 1 ? '' : 's'} before it was stopped`);
  check('orrery lan prints what the running router says of its own network, one line each: what it hears there, what it refused, and the near route',
    lanCmd.split('\n')[0].startsWith('listening on ') && lanCmd.includes('\nat the last read: 1 list passed on by a router here refused, not signed by the key it is pinned to') && lanCmd.includes('requests asked with :near since the router started') && !lanCmd.includes('this network: '),
    lanCmd.split('\n').filter(Boolean).map((l) => l.replaceAll('127.0.0.1', '<host>').slice(0, 50)).join(' | ').slice(0, 220) || 'no output');
  check('the peer row of a router met on this network says its last list was refused: /orrery/status marks it and orrery doctor says so on that router\u2019s line',
    refusedPeerRow?.lanShareRefused === true && refusedPeerDoc.includes('; its last list was not signed by the key it is pinned to, so nothing from it was taken'),
    `row ${refusedPeerRow?.lanShareRefused ? 'marked' : 'not marked'} · doctor ${refusedPeerDoc.includes('its last list was not signed') ? 'says so' : 'silent'}`);
  check('the router console, running its own page code on the live status, says what the router did not take from the routers on its network at the last read',
    shareConsole === 'not taken from routers here at the last read: 1 list not signed by the key its router is pinned to' && shareHtml.includes('if(shareBit(s))bits.push(shareBit(s))'),
    shareConsole || 'no line in the console');
  check('orrery doctor says what this router did not take from the routers on its network at the last read: a list not signed by the key the router is pinned to',
    refusedDoc === 'at the last read: 1 list passed on by a router here refused, not signed by the key it is pinned to',
    refusedDoc || 'no line');
  check('a share from a router met on this network is taken only when signed by the key that router is pinned to: one signed by another key is refused, its beacons not taken, and the status counts it',
    forgedShareLan?.sharedRefused === 1 && vaultBefore === vaultNearUrl && vaultAfter === vaultNearUrl,
    `refused ${forgedShareLan?.sharedRefused ?? 0} · vault nine heard at ${vaultAfter === vaultNearUrl ? 'the same address' : (vaultAfter ?? 'nothing').replace('127.0.0.1', '<host>')}`);
  const shareOpts = routerOpts as { lanShareHolders?: boolean };
  const { lanHolderProofMessage, lanShareSigned: shareSignedL } = await import('../src/router/lanshare.ts');
  const { holderProofMessage: relayMsgL, HOLDER_HEADER: holderHeaderL } = await import('../src/router/relay.ts');
  const shareKeyL = (channels as unknown as { session: Keypair }).session.publicKey.toBase58();
  const signerL = (channels as unknown as { walletSigner: () => ((m: Uint8Array) => Uint8Array) | null }).walletSigner();
  const ownerL = (channels as unknown as { owner: () => PublicKey | null }).owner()?.toBase58() ?? '';
  const strangerL = Keypair.generate();
  const proofL = (wallet: string, sign: (m: Uint8Array) => Uint8Array, msg: (k: string, ms: number) => Uint8Array) => { const ms = Date.now(); return `${wallet}.${ms}.${Buffer.from(sign(msg(shareKeyL, ms))).toString('base64url')}`; };
  const readL = async (proof?: string) => { const r = await fetch(`${ROUTER}/orrery/lan`, { headers: proof ? { [holderHeaderL]: proof } : {} }); return { status: r.status, j: (await r.json().catch(() => null)) as { error?: { code?: string } } | null }; };
  shareOpts.lanShareHolders = true;
  const plainL = await readL();
  const holderL = signerL && ownerL ? await readL(proofL(ownerL, signerL, lanHolderProofMessage)) : null;
  const noOreyL = await readL(proofL(strangerL.publicKey.toBase58(), signerOf(strangerL), lanHolderProofMessage));
  const relayProofL = signerL && ownerL ? await readL(proofL(ownerL, signerL, relayMsgL)) : null;
  const ownShare = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { lanAnnouncing?: { holdersOnly?: { shared: number; refused: number } } | null }).lanAnnouncing?.holdersOnly ?? null;
  const ownShareDoc = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).filter((l) => l.what.trim() === 'this network').map((l) => l.detail).find((d) => d.startsWith('this router says where its notes are')) ?? '';
  shareOpts.lanShareHolders = undefined;
  check('a router sharing its map for $OREY holders only says so: /orrery/status counts the reads it let in and turned away, and orrery doctor names --lan-share-holders on its own line',
    !!ownShare && ownShare.shared >= 1 && ownShare.refused >= 3 && /; its map of this network goes to \$OREY holders only \(--lan-share-holders\): \d+ reads? let in, \d+ turned away$/.test(ownShareDoc),
    `status ${ownShare ? `${ownShare.shared} let in, ${ownShare.refused} turned away` : 'says nothing'} · doctor ${(ownShareDoc.split('; ').slice(1).join('; ') || 'nothing more').slice(0, 110)}`);
  check('--lan-share-holders: a router shares what it hears on its network only with routers that show they hold $OREY: no proof, or a wallet without $OREY, gets 403 holders_only; a holder\u2019s proof gets the signed list; a proof made for a relay is not taken here',
    plainL.status === 403 && plainL.j?.error?.code === 'holders_only' && holderL?.status === 200 && shareSignedL(holderL.j, shareKeyL) && noOreyL.status === 403 && relayProofL?.status === 403,
    `no proof ${plainL.status} ${plainL.j?.error?.code ?? ''} · holder ${holderL?.status ?? 'no wallet'}${holderL && shareSignedL(holderL.j, shareKeyL) ? ' signed' : ''} · no $OREY ${noOreyL.status} · relay proof ${relayProofL?.status ?? '-'}`);
  check('an agent reads through the orrery mcp status tool what $OREY did for it on this network so far: how many answers here came at its holder price, and which routers here let its wallet into their map',
    heldMcpStatus.split('\n').some((l) => l.startsWith('this network: your $OREY gets the holder price here at Halo Compute (\u221235%); :near asks it first') && l.includes('; 1 answer here came at it since the router started'))
      && letInMcpStatus.split('\n').includes(`this network: 1 router here keeps its map for $OREY holders and let this wallet in: ${otherUrl}`),
    `${(heldMcpStatus.split('\n').find((l) => l.includes('holder price here')) ?? 'no holder line').slice(-70)} · ${(letInMcpStatus.split('\n').find((l) => l.includes('let this wallet in')) ?? 'no map line').replaceAll('127.0.0.1', '<host>')}`);
  type LanJ = { lan: { held?: number; saved?: string } | null; holderMaps: { letIn: string[]; keptOut: string[] }; lines: string[] } | null;
  const lanJ = (raw: string): LanJ => { try { return JSON.parse(raw) as LanJ; } catch { return null; } };
  const letInJ = lanJ(letInLanJson);
  const keptJ = lanJ(keptLanJson);
  check('orrery lan --json gives the same view as data: the lan block with what your $OREY holder price did here, the holder maps by whether they let this wallet in, and the lines orrery lan prints',
    !!letInJ && letInJ.lan?.held === 1 && typeof letInJ.lan?.saved === 'string' && letInJ.holderMaps.letIn.includes(otherUrl) && !letInJ.holderMaps.keptOut.includes(otherUrl)
      && letInJ.lines.join('\n') === letInLanCmd.trim()
      && !!keptJ && keptJ.holderMaps.keptOut.includes(otherUrl) && !keptJ.holderMaps.letIn.includes(otherUrl) && keptJ.lines.join('\n') === keptLanCmd.trim(),
    `let in: ${letInJ ? `held ${letInJ.lan?.held ?? 0}, saved ${letInJ.lan?.saved ?? 'none'}, letIn ${letInJ.holderMaps.letIn.length}, keptOut ${letInJ.holderMaps.keptOut.length}, ${letInJ.lines.length} lines${letInJ.lines.join('\n') === letInLanCmd.trim() ? ' as printed' : ' differ'}` : 'not JSON'} · kept out: ${keptJ ? `letIn ${keptJ.holderMaps.letIn.length}, keptOut ${keptJ.holderMaps.keptOut.length}` : 'not JSON'}`);
  check('a router met on this network that keeps its map for $OREY holders and lets this wallet in is named for it: lanHolderIn on its peer row, orrery lan, its line in orrery doctor and the console, running its own page code; a router sharing that way marks its list holdersOnly',
    gatedRow?.lanHolderIn === true && keptRow?.lanHolderIn !== true && letInLanLine === `1 router here keeps its map for $OREY holders and let this wallet in: ${otherUrl}` && letInDoc.includes(', kept for $OREY holders and shown to this router\u2019s wallet') && letInCap.endsWith(', kept for $OREY holders and open to this wallet</span>') && (holderL?.j as { holdersOnly?: boolean } | null)?.holdersOnly === true,
    `row ${gatedRow?.lanHolderIn ? 'marked' : 'not marked'} (after a refused read ${keptRow?.lanHolderIn ? 'still marked' : 'not marked'}) · orrery lan: ${letInLanLine.replaceAll('127.0.0.1', '<host>') || 'no line'} · doctor ${letInDoc.includes('kept for $OREY holders and shown') ? 'says so' : 'silent'} · console: ${letInCap.replace(/<[^>]+>/g, '').trim() || 'no mark'} · own list ${(holderL?.j as { holdersOnly?: boolean } | null)?.holdersOnly ? 'marked holdersOnly' : 'not marked'}`);
  otherSays();
  forgedSays();
  rl.stopLanAnnounce?.();
  const sharesAfter = (await fetch(`${ROUTER}/orrery/lan`)).status;
  await rl.stopLan?.();
  elsewhere.close();
  opts.lanPeers = false;
  await rl.readPeers?.();
  const lanPeerAfter = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers: PeerSeen[] }).peers.some((p) => p.url === otherUrl);
  otherRouter.closeAllConnections();
  await new Promise((done) => otherRouter.close(done));
  opts.shareNotes = false;
  const haloAfter = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers: SharedRow[] }).providers.find((p) => p.address === haloShare.pda.toBase58());
  for (const c of haloSockets) c.destroy();
  await new Promise((done) => haloNear.close(done));
  for (const c of vaultSockets) c.destroy();
  await new Promise((done) => vaultNear.close(done));
  const knownAsShort = `${session.publicKey.toBase58().slice(0, 4)}\u2026${session.publicKey.toBase58().slice(-4)}`;
  const knownAsDoc = sharedDocAll.filter((l) => l.what.trim() === 'this network').map((l) => l.detail).find((d) => d.startsWith('nodes here know this router')) ?? '';
  const knownAsKey = ((sharedLive as { lan?: { key?: string } | null }).lan?.key) ?? null;
  check('an agent asking through orrery mcp is told when a node on this network answered: the ask tool says it came from that node at its address there (x-orrery-lan on the router\u2019s answer)',
    !lanAnswer.isError && /\u2014 answered by Vault Nine \([^)]+\) on this network, at its address there, in \d+ ms via route /.test(lanAnswer.text),
    `${lanAnswer.isError ? 'refused' : 'answered'} · ${(lanAnswer.text.split('\n').find((l) => l.startsWith('\u2014 answered by')) ?? lanAnswer.text).slice(0, 110)}`);
  check('orrery mcp, started as a real process, takes the near route from --near or from ORRERY_NEAR=1 in its environment, so an MCP client that only sets an environment gets it too',
    / via route near,/.test(nearByEnv) && nearByEnv.includes('\u2014 sent by the near route because this server runs with --near') && / via route near,/.test(nearByFlag),
    `ORRERY_NEAR=1: ${/ via route near,/.test(nearByEnv) ? 'near' : (nearByEnv.match(/via route (\w+)/)?.[1] ?? 'no answer')} · --near: ${/ via route near,/.test(nearByFlag) ? 'near' : (nearByFlag.match(/via route (\w+)/)?.[1] ?? 'no answer')}`);
  check('the ask tool tells the agent its call went by the near route because orrery mcp runs with --near, and how to choose another',
    nearDefault.text.split('\n').includes('\u2014 sent by the near route because this server runs with --near; put a route on the model (:cheap, :fast, :lan) to choose another'),
    (nearDefault.text.split('\n').find((l) => l.startsWith('\u2014 sent by')) ?? 'no line').slice(0, 120));
  check('orrery mcp --near sends an agent\u2019s calls by the near route without the agent naming it: a plain model name is answered by the node on this network, via route near',
    !nearDefault.isError && /\u2014 answered by Vault Nine \([^)]+\) on this network, at its address there, in \d+ ms via route near,/.test(nearDefault.text),
    `${nearDefault.isError ? 'refused' : 'answered'} · ${(nearDefault.text.split('\n').find((l) => l.startsWith('\u2014 answered by')) ?? nearDefault.text).slice(0, 120)}`);
  check('the models tool in orrery mcp names the node on this network that serves each model as the one :near asks first, and nothing for a model none there serves',
    nearQwen.includes('  \u00b7  :near asks Vault Nine first  \u00b7  1 on this network, reached directly') && !!nearDeepseek && !nearDeepseek.includes(':near'),
    `qwen3-32b: ${(nearQwen.split('  \u00b7  ').find((x) => x.startsWith(':near')) ?? 'no :near').slice(0, 60)} · deepseek-v3: ${nearDeepseek ? (nearDeepseek.includes('this network') ? 'names this network' : 'nothing about this network') : 'no row'}`);
  check('the router counts what the near route did: /orrery/status and orrery doctor say how many requests asked :near and how many a node on this network answered',
    nearCounted?.asked === 2 && nearCounted.here === 1 && nearCountDoc === '2 requests asked with :near since the router started, 1 answered by a node on this network and 1 by the rest',
    `status ${nearCounted ? `${nearCounted.asked} asked, ${nearCounted.here} here` : 'none'} · doctor: ${nearCountDoc || 'no line'}`);
  check('the router console, running its own page code on the live status, says what the near route did: how many requests asked :near and how many a node on this network answered',
    nearConsole === ':near: 2 requests asked, 1 answered on this network, 1 by the rest' && nearHtml.includes('if(nearBit(s))bits.push(nearBit(s))'),
    nearConsole || 'no line in the console');
  check('holders go first in the room: a quote for <model>:near says the node here gives this wallet its holder price and that the near route asks it first',
    holderQuote.rows?.[0]?.name === 'Halo Compute' && holderQuote.rows[0].lan === true && (holderQuote.text ?? '').endsWith('\n:near asks Halo Compute (your holder price, \u221235%) first, on this network; the rest still answer if it does not'),
    `gemma-3-27b:near rows ${(holderQuote.rows ?? []).map((r) => `${r.name}${r.lan ? '*' : ''}`).join(' > ') || 'none'} · ${(holderQuote.text ?? '').split('\n').pop()?.slice(0, 90) ?? ''}`);
  check('a quote for <model>:near lists the node on this network first, marked, and says the near route asks it first; for a model none there lists it says the rest answer',
    nearQuote.model === 'qwen3-32b' && nearQuote.near === true && nearQuote.rows?.[0]?.name === 'Vault Nine' && nearQuote.rows[0].lan === true && (nearQuote.rows?.length ?? 0) >= 2 && !nearQuote.rows?.slice(1).some((r) => r.lan)
      && (nearQuote.text ?? '').endsWith('\n:near asks Vault Nine first, on this network; the rest still answer if it does not')
      && (farQuote.text ?? '').endsWith('\n:near: no node reached on this network lists deepseek-v3, so the rest answer it as usual') && (farQuote.rows?.length ?? 0) >= 1,
    `qwen3-32b:near rows ${(nearQuote.rows ?? []).map((r) => `${r.name}${r.lan ? '*' : ''}`).join(' > ') || 'none'} · ${(nearQuote.text ?? '').split('\n').pop()?.slice(0, 70) ?? ''} · deepseek-v3:near ${(farQuote.text ?? '').split('\n').pop()?.slice(0, 60) ?? ''}`);
  check('one word picks the nearest node: :near on the model sends the request to a node on this network first, and the answer says so; a model no node there serves is still answered by the rest, unlike :lan',
    nearAsk.status === 200 && decodeURIComponent(nearAsk.by ?? '') === 'Vault Nine' && nearAsk.route === 'near' && nearAsk.lan === '1' && farAsk.status === 200 && decodeURIComponent(farAsk.by ?? '') === 'Ironbridge Compute' && farAsk.route === 'near' && farAsk.lan === null,
    `llama-3.3-70b:near ${nearAsk.status} → ${decodeURIComponent(nearAsk.by ?? 'none')} (route ${nearAsk.route ?? '?'}, lan ${nearAsk.lan ?? 'no'}) · deepseek-v3:near ${farAsk.status} → ${decodeURIComponent(farAsk.by ?? 'none')} (lan ${farAsk.lan ?? 'no'})`);
  check('a router listening on its network says the key nodes there know it by: its session key, in /orrery/status and orrery doctor, the same key a node lists among the routers leaning on it',
    knownAsKey === session.publicKey.toBase58() && knownAsDoc === `nodes here know this router by its session key ${knownAsShort}: orrery provider status on a node lists the routers leaning on it by that key`,
    `status ${knownAsKey === session.publicKey.toBase58() ? 'its session key' : knownAsKey ? 'another key' : 'no key'} · doctor: ${knownAsDoc.slice(0, 70) || 'no line'}`);
  check('each router met on this network says how many nodes it passed on: its peer row in /orrery/status and orrery doctor count the beacons it served at /orrery/lan',
    sharedPeerRow?.lanShared === 2 && sharedPeerDoc.includes(', met through this network; passed on 2 nodes it heard on this network'),
    `row ${sharedPeerRow ? String(sharedPeerRow.lanShared ?? 'none') : 'no peer'} · doctor ${(sharedPeerDoc.split('; ').find((x) => x.startsWith('passed on')) ?? 'no line').slice(0, 80)}`);
  check('a node reached at the address a router on this network passed on says which router: its row in /orrery/status, orrery doctor and the console\u2019s own page code name that router beside the node',
    haloShared?.lanFrom === otherUrl && sharedDoc.includes(`at ${haloNearUrl} (passed on by the router at ${otherUrl})`) && sharedCap.includes(`passed on by the router at ${otherUrl.replace('http://', '')}</span>`),
    `row ${haloShared?.lanFrom ? haloShared.lanFrom.replace('127.0.0.1', '<host>') : 'no router named'} · doctor ${sharedDoc.includes('(passed on by the router at') ? 'names it' : 'does not name it'} · console ${sharedCap.includes('passed on by the router at') ? 'names it' : 'does not name it'}`);
  const holderHereLive = (sharedLive as { lan?: { holderHere?: { name: string; off: number }[] } | null }).lan?.holderHere ?? [];
  const holderHereDoc = sharedDoc;
  const holderBitAt = sharedHtml.indexOf('const holderBit=');
  const holderConsole = holderBitAt < 0 ? '' : String(runPage(`(${sharedHtml.slice(holderBitAt + 'const holderBit='.length, sharedHtml.indexOf(';\nconst ', holderBitAt + 1))})(s)`, { s: sharedLive }));
  check('a router on its own network says what its $OREY gets there: /orrery/status lists the nodes here that give it the holder price, and orrery doctor names them with the discount',
    holderHereLive.some((h) => h.name === 'Halo Compute' && h.off === 3_500) && holderHereDoc.includes('your $OREY gets the holder price here at Halo Compute (\u221235%)'),
    `status ${holderHereLive.map((h) => `${h.name} ${h.off / 100}%`).join(', ') || 'none'} · doctor ${holderHereDoc.includes('your $OREY gets the holder price here') ? 'names it' : 'silent'}`);
  check('an agent reads through orrery mcp what its $OREY gets on this network: the status tool names the nodes here that give the holder price, with the discount, and that :near asks them first',
    holderMcpStatus.split('\n').includes('this network: your $OREY gets the holder price here at Halo Compute (\u221235%); :near asks it first'),
    (holderMcpStatus.split('\n').find((l) => l.includes('holder price here')) ?? `no holder line; ${holderMcpStatus ? holderMcpStatus.split('\n').filter((l) => l.startsWith('this network')).join(' | ') || 'no network line' : 'status tool gave nothing'}`).slice(0, 160));
  check('the router console, running its own page code on the router\u2019s live status, says what its $OREY gets on this network: the nodes here that give it the holder price, with the discount',
    holderConsole === 'your $OREY gets the holder price here at Halo Compute (\u221235%)' && sharedHtml.includes('if(holderBit(s))bits.push(holderBit(s))'),
    `console ${holderConsole || (holderBitAt < 0 ? 'has no such line' : 'silent')}`);
  check('orrery lan names the routers on this network that keep their map for $OREY holders and did not let this wallet in',
    keptLanLine === `1 router here keeps its map for $OREY holders and did not let this wallet in: ${otherUrl}`,
    keptLanLine.replaceAll('127.0.0.1', '<host>') || 'orrery lan says nothing of it');
  check('the router console\u2019s peer row, running its own page code, says a router met on this network keeps its map for $OREY holders rather than that it did not answer',
    keptCap === ' <span class=cap>keeps its map of this network for $OREY holders</span>' && keptHtml.includes('+lanShareCap(p)+'),
    keptCap.replace(/<[^>]+>/g, '').trim() || (keptCapAt < 0 ? 'the page has no such note' : 'silent'));
  check('orrery doctor and the console, running its own page code on the router\u2019s live status, say how many listings routers met on this network passed on, each checked against the node key on chain',
    /listings heard on this network \(2 passed on by routers met here, each beacon checked against the node key on chain\)/.test(sharedDoc) && / heard \(2 passed on by routers met here\), /.test(sharedConsole[0] ?? ''),
    `doctor: ${(sharedDoc.match(/\d+ listings? heard on this network[^,]*/) ?? ['no line'])[0].slice(0, 140)} · console: ${(sharedConsole[0] ?? 'no line').replaceAll('127.0.0.1', '<host>').slice(0, 120)}`);
  check('routers on the same network share the nodes they heard there: a router met there passes on the nodes\u2019 own signed beacons (GET /orrery/lan), the reader reaches a node it never heard itself at the address that node gave, a beacon the router made up for another listing changes nothing, and only a router saying where it is there shares',
    !!haloShared?.lan && haloShared.lan.url === haloNearUrl && haloShared.lan.listed === 'http://127.0.0.1:17284' && haloShared.endpoint === haloNearUrl && haloShared.problem === null
      && !!vaultShared && vaultShared.lan === null && sharedTop?.shared === 2 && sharedAgain === 2
      && passedOn.lan === 1 && !!passedOn.beacons?.some((b) => b.listing === haloShare.pda.toBase58() && b.url === haloNearUrl) && sharesAfter === 404
      && haloAfter?.lan === null && haloAfter.endpoint === 'http://127.0.0.1:17284',
    `halo ${haloShared?.lan ? `reached at ${haloShared.lan.url.replace('127.0.0.1', '<host>')}` : 'not reached here'}, problem ${haloShared?.problem ?? 'none'} · vault nine ${vaultShared?.lan ? 'taken (made up)' : 'unchanged'} · passed on ${sharedTop?.shared ?? '?'}, again ${sharedAgain ?? '?'} · this router shares ${passedOn.beacons?.length ?? 0}, after it stops saying where it is ${sharesAfter} · after stop ${haloAfter?.lan ? 'still lan' : 'as listed'}`);
  check('routers on the same network find each other: --lan-announce says where this router\u2019s notes are, signed with its session key, and --lan-listen keeps only a router whose own key signed its beacon',
    given === ROUTER && !!ours && ours.router === session.publicKey.toBase58() && ours.url === ROUTER && routerBeaconSigned(ours)
      && heardRouters.length === 1 && heardRouters[0].key === other.publicKey.toBase58() && heardRouters[0].url === otherUrl
      && !!announcing && announcing.sent >= 1,
    `this router said ${ours ? (ours.router === session.publicKey.toBase58() ? 'its own key' : 'another key') : 'nothing'} · heard ${heardRouters.length} router${heardRouters.length === 1 ? '' : 's'}${heardRouters[0] ? ` (${heardRouters[0].key === other.publicKey.toBase58() ? 'the signed one' : 'a forged one'})` : ''} · beacons sent ${announcing?.sent ?? 0}`);
  check('with --lan-peers, a router heard on this network is read as a peer, pinned to the key that signed its beacon: its notes come in signed by that key, it shows as met through this network, and it is dropped when the router stops listening',
    !!lanPeer && lanPeer.pinned && lanPeer.via === 'this network' && lanPeer.signed && lanPeer.by === other.publicKey.toBase58() && !forgedPeer && !lanPeerAfter,
    lanPeer ? `peer ${lanPeer.url.replace('127.0.0.1', '<host>')}: ${lanPeer.pinned ? 'pinned' : 'not pinned'}, via ${lanPeer.via ?? 'none'}, ${lanPeer.signed ? 'signed' : 'unsigned'}${lanPeer.by === other.publicKey.toBase58() ? ' by its key' : ''} · forged ${forgedPeer ? 'read' : 'left out'} · after stop ${lanPeerAfter ? 'still read' : 'dropped'}` : 'the router heard on this network is not among the peers');
  const shortKey = `${other.publicKey.toBase58().slice(0, 4)}\u2026${other.publicKey.toBase58().slice(-4)}`;
  const heardLine = `1 router heard on this network, each signed with its own key: ${otherUrl} (${shortKey}); read as peers, each pinned to that key`;
  const sayLine = `this router says where its notes are (${ROUTER}) to ${elsewhereAt} every 15 s, signed with its key: `;
  check('orrery peers and orrery doctor say which routers this router heard on its network, that it reads them as peers, and what it says there itself',
    routersPeers.includes(`this network: ${heardLine}`) && routersPeers.includes(`this network: ${sayLine}`) && routersDoc.includes(heardLine) && routersDoc.some((l) => l.startsWith(sayLine)),
    `peers ${routersPeers.includes(heardLine) ? 'names it' : 'no heard line'}, ${routersPeers.includes(sayLine) ? 'says what it announces' : 'no announce line'} · doctor ${routersDoc.includes(heardLine) ? 'names it' : 'no heard line'}`);
  check('the router console, running its own page code on the live status, says the routers it heard on this network and the beacons it sent',
    consoleLan.includes('1 router heard on this network, each signed with its own key, read as peers') && consoleLan.some((l) => l.startsWith(`this router says where its notes are on this network (${ROUTER}): `) && / beacons? sent, signed with its key$/.test(l)),
    consoleLan.map((l) => l.replaceAll('127.0.0.1', '<host>')).join(' | ').slice(0, 220) || 'no console code for this network');
}
// A router met on this network that runs a relay: --proxy-via-peers passes its relay over, since it shares this
// network's public address and the nodes would see that anyway; orrery doctor says why.
{
  const proxyWasLan = nodeProxyNow();
  setNodeProxy(null);
  const { announce: sayL, signRouterBeacon: signRB } = await import('../src/lan.ts');
  const { signerOf: signerL } = await import('../src/keys.ts');
  const { signNotes: signNL } = await import('../src/router/notes.ts');
  const opts = routerOpts as { lanPeers?: boolean; proxyViaPeers?: boolean };
  const rl = router as unknown as { startLan?: (s: string) => Promise<string>; stopLan?: () => Promise<void>; readPeers?: () => Promise<void> };
  const nearKey = Keypair.generate();
  const shut = createHttpServer();
  await new Promise<void>((done) => shut.listen(0, '127.0.0.1', () => done()));
  const deadPortL = (shut.address() as { port: number }).port;
  await new Promise((done) => shut.close(done));
  const nearRouter = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(signNL({ notes: 1, at: Date.now(), nodes: [] }, nearKey.publicKey.toBase58(), signerL(nearKey)))) : req.url === '/orrery/peers' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ peers: [], relay: { port: deadPortL, open: 0 } })) : res.writeHead(404).end()));
  await new Promise<void>((done) => nearRouter.listen(0, '127.0.0.1', () => done()));
  const nearRouterUrl = `http://127.0.0.1:${(nearRouter.address() as { port: number }).port}`;
  opts.lanPeers = true;
  opts.proxyViaPeers = true;
  const heardAtR = (await rl.startLan?.('127.0.0.1:0')) ?? '127.0.0.1:9';
  const stopSay = sayL(heardAtR, () => signRB(nearKey.publicKey.toBase58(), nearRouterUrl, Date.now(), signerL(nearKey)), 60_000);
  type LanPeerRow = { url: string; via: string | null; relayPort: number | null; signed: boolean };
  type LanSt = { peers: LanPeerRow[]; peerRelay: string | null; lanRelaysPassed?: number };
  let lanSt = null as LanSt | null;
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 200));
    await rl.readPeers?.();
    lanSt = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as LanSt;
    if (lanSt?.peers.find((p) => p.url === nearRouterUrl && p.relayPort)) break;
  }
  const lanRelayRow = lanSt?.peers.find((p) => p.url === nearRouterUrl);
  const lanRelayDoc = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'nodes via' && l.detail.includes('met on this network'))?.detail ?? '';
  const lanRelayPeers = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'peers', '--router', ROUTER], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out)); });
  const lanRelayLive = await (await fetch(`${ROUTER}/orrery/status`)).json();
  const lanRelayPage = await (await fetch(`${ROUTER}/`)).text();
  const lrAt = lanRelayPage.indexOf('const lanRelaysBit=');
  const { runInNewContext: runLr } = await import('node:vm');
  const lanRelayConsole = lrAt < 0 ? '' : String(runLr(`(${lanRelayPage.slice(lrAt + 'const lanRelaysBit='.length, lanRelayPage.indexOf(';\nconst ', lrAt + 1))})(s)`, { s: lanRelayLive }));
  stopSay();
  await rl.stopLan?.();
  opts.lanPeers = false;
  opts.proxyViaPeers = false;
  await rl.readPeers?.();
  nearRouter.closeAllConnections();
  await new Promise((done) => nearRouter.close(done));
  setNodeProxy(proxyWasLan);
  check('--proxy-via-peers passes over the relay of a router met on this network, which shares its public address so the nodes would see it anyway, and orrery doctor says why',
    !!lanRelayRow && lanRelayRow.via === 'this network' && lanRelayRow.signed && lanRelayRow.relayPort === deadPortL && lanSt?.peerRelay === null && lanSt?.lanRelaysPassed === 1
      && lanRelayDoc === "the relay of a router met on this network is passed over: it shares this network's public address, so the nodes would see it anyway; a peer elsewhere hides it",
    `peer on this network: ${lanRelayRow ? `via ${lanRelayRow.via}, ${lanRelayRow.signed ? 'signed' : 'unsigned'}, relay :${lanRelayRow.relayPort ?? 'none'}` : 'not read'} · relay in use ${lanSt?.peerRelay ? lanSt.peerRelay.replace('127.0.0.1', '<host>') : 'none'} · passed over ${lanSt?.lanRelaysPassed ?? '?'} · doctor: ${lanRelayDoc.slice(0, 90) || 'no line'}`);
  check('orrery peers (and the peers tool in orrery mcp) and the router console, running its own page code on the live status, say the relay on this network was passed over and why',
    lanRelayPeers.includes("your requests to nodes: the relay of a router met on this network is passed over: it shares this network's public address, so the nodes would see it anyway; a peer elsewhere hides it")
      && lanRelayConsole === 'the relay of a router met on this network is passed over: this network shares one public address, so the nodes would see it anyway',
    `peers ${lanRelayPeers.includes('met on this network is passed over') ? 'says so' : 'no line'} · console: ${lanRelayConsole || 'nothing'}`);
}
// orrery router --lan-listen --lan-peers: --lan-listen standing alone takes its address from ORRERY_LAN_LISTEN (7373 on
// every interface when that is unset), so the flag after it is not read as the address.
{
  const lanHome = join(WORK, 'home-lan-flags');
  mkdirSync(lanHome, { recursive: true });
  const lanCli = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'router', '--port', '17297', '--rpc', RPC, '--mint', usdc.toBase58(), '--lan-listen', '--lan-peers'], { stdio: 'ignore', env: { ...process.env, ORRERY_HOME: lanHome, ORRERY_LAN_LISTEN: '127.0.0.1:0' } });
  let lanSt = null as { lan?: { listening?: string | null; peers?: boolean } | null } | null;
  for (let i = 0; i < 100 && lanCli.exitCode === null; i++) {
    lanSt = await fetch('http://127.0.0.1:17297/orrery/status').then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (lanSt) break;
    await sleep(200);
  }
  const exited = lanCli.exitCode;
  lanCli.kill();
  await new Promise((done) => (lanCli.exitCode !== null ? done(null) : lanCli.once('exit', () => done(null))));
  check('orrery router --lan-listen --lan-peers starts: the bare --lan-listen takes its address from ORRERY_LAN_LISTEN and --lan-peers is read as its own flag',
    !!lanSt?.lan && /^127\.0\.0\.1:\d+$/.test(lanSt.lan.listening ?? '') && lanSt.lan.peers === true,
    lanSt ? `listening ${lanSt.lan?.listening?.replace('127.0.0.1', '<host>') ?? 'not'}, lan peers ${lanSt.lan?.peers ?? 'off'}` : `the router did not start${exited !== null ? ` (exit ${exited})` : ''}`);
}
// A node names other nodes its operator vouches for (--knows) at /orrery/known: each once, well-formed, never itself.
{
  const ironCfg = nodes[1].cfg as { knows?: string[] };
  const before = ironCfg.knows;
  ironCfg.knows = [nodes[3].pda.toBase58(), 'not-a-listing', nodes[1].pda.toBase58(), nodes[3].pda.toBase58()];
  const knownRes = await fetch('http://127.0.0.1:17282/orrery/known');
  const known = knownRes.ok ? ((await knownRes.json()) as { known?: string[] }).known ?? [] : null;
  ironCfg.knows = before;
  check('a node names the other nodes its operator vouches for at /orrery/known: each once, well-formed, never itself',
    !!known && known.length === 1 && known[0] === nodes[3].pda.toBase58(),
    known ? `named ${known.length}: ${known.map((k) => (k === nodes[3].pda.toBase58() ? 'Halo Compute' : k.slice(0, 6))).join(', ')}` : `answer ${knownRes.status}`);
}
// Nodes naming nodes past an RPC that leaves a listing out: a node that names it at /orrery/known (--knows) puts it on
// the router's map, read on chain by address; an address the chain does not hold as a listing is left off.
{
  const ironCfg = nodes[1].cfg as { knows?: string[] };
  const before = ironCfg.knows;
  const halo = nodes[3].pda.toBase58();
  const madeUp = Keypair.generate().publicKey.toBase58();
  const leavingHalo = Object.assign(Object.create(conn) as object, {
    getProgramAccounts: async (...a: Parameters<typeof conn.getProgramAccounts>) => (await conn.getProgramAccounts(...a)).filter((x) => x.pubkey.toBase58() !== halo),
  }) as unknown as typeof conn;
  const plain = new Registry(leavingHalo, { allowDev: true, measurements: [] });
  await plain.refresh();
  ironCfg.knows = [halo, madeUp];
  const told = new Registry(leavingHalo, { allowDev: true, measurements: [] });
  await told.refresh();
  ironCfg.knows = before;
  const fromNodes = (told as unknown as { fromNodes?: Set<string> }).fromNodes ?? new Set<string>();
  check('a node that names another at /orrery/known puts it on the router\u2019s map past an RPC that left it out, read on chain by address; a made-up address stays off',
    !plain.entries.has(halo) && told.entries.has(halo) && !!told.entries.get(halo)?.manifest && fromNodes.has(halo) && !told.entries.has(madeUp) && fromNodes.size === 1,
    `RPC list without Halo · no node naming it: ${plain.entries.has(halo) ? 'on the map' : 'off the map'} · Ironbridge naming it (and one made up): ${told.entries.has(halo) ? 'on the map' : 'off'}, price list ${told.entries.get(halo)?.manifest ? 'read' : 'missing'}, named by nodes ${fromNodes.size}, made up ${told.entries.has(madeUp) ? 'on the map' : 'left off'}`);
}
// The running router says which node named a listing it found that way: its status marks the listing found by nodes with
// who named it, and orrery peers prints that line.
{
  const ironCfg = nodes[1].cfg as { knows?: string[] };
  const before = ironCfg.knows;
  const halo = nodes[3].pda.toBase58();
  const reg = registry as unknown as { conn: typeof conn; known?: Map<string, unknown> };
  const realConn = reg.conn;
  reg.conn = Object.assign(Object.create(realConn) as object, {
    getProgramAccounts: async (...a: Parameters<typeof conn.getProgramAccounts>) => (await realConn.getProgramAccounts(...a)).filter((x) => x.pubkey.toBase58() !== halo),
  }) as unknown as typeof conn;
  ironCfg.knows = [halo];
  reg.known?.clear();
  await registry.refresh();
  type NamedRow = { address: string; found?: string; namedBy?: string[] };
  const namedStatus = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers: NamedRow[]; vouches?: { by: string; named: { name: string | null; onMap: boolean }[] }[] };
  const namedRow = namedStatus.providers.find((p) => p.address === halo);
  const vouchRow = (namedStatus.vouches ?? []).find((v) => v.by === 'Ironbridge Compute');
  const namedPage = await (await fetch(`${ROUTER}/`)).text();
  const foundCapAt = namedPage.indexOf('const foundCap=');
  const { runInNewContext: runNamedPage } = await import('node:vm');
  const namedCap = foundCapAt < 0 || !namedRow ? '' : String(runNamedPage(`(${namedPage.slice(foundCapAt + 'const foundCap='.length, namedPage.indexOf(';\nconst ', foundCapAt))})(p)`, { p: namedRow }));
  const namedPeers = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'peers', '--router', ROUTER], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out)); });
  reg.conn = realConn;
  ironCfg.knows = before;
  reg.known?.clear();
  await registry.refresh();
  const namedLine = namedPeers.split('\n').find((l) => l.includes('at /orrery/known')) ?? '';
  const backRow = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers: NamedRow[] }).providers.find((p) => p.address === halo);
  check('the running router says which node named a listing it found that way: status found is nodes with Ironbridge Compute as the namer, orrery peers prints it, and it is back to the RPC after',
    namedRow?.found === 'nodes' && JSON.stringify(namedRow.namedBy) === JSON.stringify(['Ironbridge Compute']) && /^  Halo Compute \([^)]+\): named by Ironbridge Compute at \/orrery\/known, read on chain$/.test(namedLine) && backRow?.found === 'rpc',
    `status found ${namedRow?.found ?? 'missing'}, named by ${(namedRow?.namedBy ?? []).join(', ') || 'nobody'} · orrery peers: ${namedLine.trim().replace(/[1-9A-HJ-NP-Za-km-z]{4}\u2026[1-9A-HJ-NP-Za-km-z]{4}/, '<key>') || 'no line'} · after ${backRow?.found ?? 'missing'}`);
  check('the router console, running its own page code on the live status, marks the listing found because Ironbridge Compute named it',
    namedCap === ' <span class=cap>named by Ironbridge Compute</span>',
    namedCap || 'no mark from the console code');
  const vouchLine = namedPeers.split('\n').find((l) => l.includes(' vouches for ')) ?? '';
  check('the router says which node vouches for which: the status lists Ironbridge Compute naming Halo Compute, and orrery peers prints the line',
    !!vouchRow && vouchRow.named.length === 1 && vouchRow.named[0].name === 'Halo Compute' && vouchRow.named[0].onMap && vouchLine.trim() === 'Ironbridge Compute vouches for Halo Compute',
    `status: ${vouchRow ? `${vouchRow.by} → ${vouchRow.named.map((n) => n.name ?? '?').join(', ')}` : 'no vouches'} · orrery peers: ${vouchLine.trim() || 'no line'}`);
}
// A node that names an address that is not a listing: the router reads it on chain, keeps it off its map, and says the
// name was checked and is not a listing, apart from names it has not read yet.
{
  const ironCfgV = nodes[1].cfg as { knows?: string[] };
  const beforeV = ironCfgV.knows;
  const haloV = nodes[3].pda.toBase58();
  const madeUpV = Keypair.generate().publicKey.toBase58();
  const regV = registry as unknown as { known?: Map<string, unknown> };
  ironCfgV.knows = [haloV, madeUpV];
  regV.known?.clear();
  await registry.refresh();
  type VouchSeen = { by: string; named: { name: string | null; address: string; onMap: boolean; notListing?: boolean }[] };
  const vouchSt = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { vouches?: VouchSeen[] };
  const vouchIron = (vouchSt.vouches ?? []).find((v) => v.by === 'Ironbridge Compute');
  const vouchPeers = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'peers', '--router', ROUTER], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out)); });
  ironCfgV.knows = beforeV;
  regV.known?.clear();
  await registry.refresh();
  const madeRow = vouchIron?.named.find((n) => n.address === madeUpV);
  const haloNamed = vouchIron?.named.find((n) => n.address === haloV);
  const vouchBadLine = vouchPeers.split('\n').find((l) => l.includes(' vouches for ')) ?? '';
  check('a name a node vouches for that is not a listing is read on chain, kept off the map, and orrery peers says it was checked and is not a listing, apart from names not read yet',
    !!madeRow && !madeRow.onMap && madeRow.notListing === true && !!haloNamed?.onMap && haloNamed.notListing === false && !registry.entries.has(madeUpV)
      && vouchBadLine.trim() === 'Ironbridge Compute vouches for Halo Compute (and 1 that is not a listing on chain, checked)',
    `made-up name: ${madeRow ? (madeRow.notListing ? 'checked, not a listing' : 'not read') : 'not named'}, on the map ${registry.entries.has(madeUpV) ? 'yes' : 'no'} · orrery peers: ${vouchBadLine.trim() || 'no line'}`);
}
// orrery provider check reads each listing a node names (--knows) on chain, as a router would: an open listing passes, an
// address that is not one fails with what routers will do with it.
{
  const halo = nodes[3].pda.toBase58();
  const madeUp = Keypair.generate().publicKey.toBase58();
  const knowsGood = (await cliOut(['check', '--knows', halo])).split('\n').find((l) => l.includes('at /orrery/known')) ?? '';
  const knowsBad = (await cliOut(['check', '--knows', `${halo},${madeUp}`])).split('\n').find((l) => l.includes('at /orrery/known')) ?? '';
  check('orrery provider check reads each listing a node names with --knows on chain: an open listing passes, a made-up one fails with what routers will do',
    knowsGood.startsWith('✓') && knowsGood.includes('names 1 node at /orrery/known, each an open listing on chain') && knowsBad.startsWith('✗') && knowsBad.includes(`1 is not an open listing on chain, so routers leave it off: ${madeUp}`),
    `good: ${knowsGood.trim().slice(0, 90) || 'no line'} · bad: ${knowsBad.trim().replace(madeUp, '<made up>').slice(0, 120) || 'no line'}`);
}
// A node reads --knows-file again at every request: one listing a line, # for notes, and an edit shows without a restart.
{
  const ironCfg = nodes[1].cfg as { knows?: string[]; knowsFile?: string };
  const before = { knows: ironCfg.knows, knowsFile: ironCfg.knowsFile };
  const halo = nodes[3].pda.toBase58();
  const vault = nodes[2].pda.toBase58();
  const file = join(WORK, 'knows.txt');
  writeFileSync(file, `# nodes this operator runs\n${halo}  # Halo\nnot-a-listing\n`);
  ironCfg.knows = undefined;
  ironCfg.knowsFile = file;
  const readKnownNow = async () => ((await (await fetch('http://127.0.0.1:17282/orrery/known')).json()) as { known?: string[] }).known ?? [];
  const first = await readKnownNow().catch(() => [] as string[]);
  writeFileSync(file, `${halo}\n${vault}\n`);
  const second = await readKnownNow().catch(() => [] as string[]);
  const knowsStatus = (await cliOut(['status'])).split('\n').find((l) => l.startsWith('  names nodes')) ?? '';
  const knowsPage = await (await fetch(`http://127.0.0.1:17282/?key=${ibKey}`)).text();
  const knowsLive = await (await fetch('http://127.0.0.1:17282/orrery/status', { headers: { 'x-orrery-console-key': ibKey } })).json();
  const knowsAt = knowsPage.indexOf('const knowsSentence=');
  const { runInNewContext: runKnowsPage } = await import('node:vm');
  const knowsConsole = knowsAt < 0 ? '' : String(runKnowsPage(`(${knowsPage.slice(knowsAt + 'const knowsSentence='.length, knowsPage.indexOf(';\nconst ', knowsAt + 1))})(s.knows)`, { s: knowsLive }));
  ironCfg.knows = before.knows;
  ironCfg.knowsFile = before.knowsFile;
  check('a node reads --knows-file again at every request: one listing a line with # notes, and an edit to the file shows without a restart',
    JSON.stringify(first) === JSON.stringify([halo]) && JSON.stringify(second) === JSON.stringify([halo, vault]),
    `first read ${first.length} (${first.map((k) => (k === halo ? 'Halo' : k.slice(0, 6))).join(', ') || 'none'}), after the edit ${second.length}`);
  check('orrery provider status and the node console, running its own page code on the live status, say how many nodes this node names and from which file',
    knowsStatus.includes('Names 2 other nodes at /orrery/known (--knows and ') && knowsStatus.includes('knows.txt, read again at every request)') && knowsConsole.startsWith('Names 2 other nodes at /orrery/known'),
    `status: ${knowsStatus.trim().replace(WORK, '<work>').slice(0, 120) || 'no line'} · console: ${knowsConsole.replace(WORK, '<work>').slice(0, 60) || 'none'}`);
}
// orrery router --tor: every request to the RPC and the nodes goes through the Tor on this computer (here a stand-in
// SOCKS5 server on a test port, given by ORRERY_TOR_PORT), names included, and the status says it is Tor.
{
  const { createServer: socksServer } = await import('node:net');
  const torAsked: string[] = [];
  const torSockets = new Set<import('node:net').Socket>();
  const tor = socksServer((c) => {
    torSockets.add(c);
    c.on('close', () => torSockets.delete(c));
    let buf = Buffer.alloc(0), step = 0;
    const onData = (d: Buffer) => {
      buf = Buffer.concat([buf, d]);
      if (step === 0) {
        if (buf.length < 2 || buf.length < 2 + buf[1]) return;
        buf = buf.subarray(2 + buf[1]);
        c.write(Buffer.from([5, 0]));
        step = 1;
      }
      if (step === 1) {
        if (buf.length < 5) return;
        const len = buf[3] === 1 ? 4 : buf[3] === 3 ? 1 + buf[4] : 16;
        if (buf.length < 4 + len + 2) return;
        const host = buf[3] === 1 ? [...buf.subarray(4, 8)].join('.') : buf.subarray(5, 5 + buf[4]).toString();
        const port = buf.readUInt16BE(4 + len);
        const rest = buf.subarray(4 + len + 2);
        step = 2;
        c.off('data', onData);
        torAsked.push(`${buf[3] === 3 ? 'name' : 'ip'} ${port}`);
        const up = netConnect(port, host === 'localhost' ? '127.0.0.1' : host, () => {
          c.write(Buffer.from([5, 0, 0, 1, 127, 0, 0, 1, 0, 0]));
          if (rest.length) up.write(rest);
          c.pipe(up);
          up.pipe(c);
        });
        up.on('error', () => c.destroy());
        c.on('error', () => up.destroy());
      }
    };
    c.on('data', onData);
  });
  await new Promise<void>((done) => tor.listen(0, '127.0.0.1', () => done()));
  const torPort = (tor.address() as { port: number }).port;
  const torHome = join(WORK, 'home-tor');
  mkdirSync(torHome, { recursive: true });
  const torRouter = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'router', '--port', '17298', '--rpc', RPC, '--mint', usdc.toBase58(), '--tor'], { stdio: 'ignore', env: { ...process.env, ORRERY_HOME: torHome, ORRERY_TOR_PORT: String(torPort) } });
  let torSt = null as { proxy?: string | null; providers?: unknown[] } | null;
  for (let i = 0; i < 100 && torRouter.exitCode === null; i++) {
    torSt = await fetch('http://127.0.0.1:17298/orrery/status').then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (torSt && (torSt.providers?.length ?? 0) > 0) break;
    await sleep(200);
  }
  const torDoc = (await doctor({ rpc: RPC, mint: usdc, router: 'http://127.0.0.1:17298', deposit: USD })).find((l) => l.what.trim() === 'proxy')?.detail ?? '';
  const torPage = await fetch('http://127.0.0.1:17298/').then((r) => r.text()).catch(() => '');
  const proxyBitAt = torPage.indexOf('const proxyBit=');
  const { runInNewContext: runTorPage } = await import('node:vm');
  const torConsole = proxyBitAt < 0 || !torSt ? '' : String(runTorPage(`(${torPage.slice(proxyBitAt + 'const proxyBit='.length, torPage.indexOf(';\nconst ', proxyBitAt))})(s)`, { s: torSt }));
  torRouter.kill();
  await new Promise((done) => (torRouter.exitCode !== null ? done(null) : torRouter.once('exit', () => done(null))));
  for (const c of torSockets) c.destroy();
  await new Promise((done) => tor.close(done));
  // With nothing at Tor's port, the router does not start, and says how to start Tor.
  const deadTor = createHttpServer();
  await new Promise<void>((done) => deadTor.listen(0, '127.0.0.1', () => done()));
  const deadPort = (deadTor.address() as { port: number }).port;
  await new Promise((done) => deadTor.close(done));
  const noTor = await new Promise<{ code: number | null; err: string }>((done) => {
    let err = '';
    const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'router', '--port', '17298', '--rpc', RPC, '--mint', usdc.toBase58(), '--tor'], { stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, ORRERY_HOME: torHome, ORRERY_TOR_PORT: String(deadPort) } });
    pc.stderr!.on('data', (c) => (err += c));
    const stop = setTimeout(() => pc.kill(), 20_000);
    pc.on('exit', (code) => { clearTimeout(stop); done({ code, err }); });
  });
  // A node started with --tor and nothing at Tor's port does not start either, before it takes its port.
  const nodeNoTor = await new Promise<{ code: number | null; err: string }>((done) => {
    let err = '';
    const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'start', '--config', ironCfgPath, '--tor'], { stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, ORRERY_TOR_PORT: String(deadPort) } });
    pc.stderr!.on('data', (c) => (err += c));
    const stop = setTimeout(() => pc.kill(), 20_000);
    pc.on('exit', (code) => { clearTimeout(stop); done({ code, err }); });
  });
  const rpcPort = Number(new URL(RPC).port);
  const throughTor = { rpc: torAsked.some((a) => a.endsWith(` ${rpcPort}`)), nodes: torAsked.filter((a) => providerSpecs.some((s) => a.endsWith(` ${s.port}`))).length };
  check('orrery router --tor sends the RPC and the nodes through the Tor on this computer, and its status says so',
    torSt?.proxy === `Tor (127.0.0.1:${torPort})` && throughTor.rpc && throughTor.nodes > 0 && (torSt?.providers?.length ?? 0) > 0,
    `status proxy ${(torSt?.proxy ?? 'none').replace(String(torPort), '<port>')} · through the stand-in: RPC ${throughTor.rpc ? 'yes' : 'no'}, node connections ${throughTor.nodes} · providers ${torSt?.providers?.length ?? 0}`);
  check('orrery router --tor with nothing at Tor\u2019s port does not start, and says how to start Tor',
    noTor.code !== null && noTor.code !== 0 && noTor.err.includes(`nothing answers at 127.0.0.1:${deadPort}, where --tor looks for Tor's SOCKS port: start Tor first`),
    `exit ${noTor.code ?? 'killed'} · ${noTor.err.replace(String(deadPort), '<port>').trim().split('\n').pop()?.slice(0, 150) || 'nothing said'}`);
  check('orrery doctor says the running router goes through Tor: the nodes and the RPC see a Tor exit, and Tor resolves their names',
    torDoc === `Tor (127.0.0.1:${torPort}): the nodes and the Solana RPC see a Tor exit, not this computer, and Tor resolves their names`,
    torDoc.replace(String(torPort), '<port>') || 'no proxy line in orrery doctor');
  check('orrery provider start --tor with nothing at Tor\u2019s port does not start, says how to start Tor, and never reaches the RPC around it',
    nodeNoTor.code !== null && nodeNoTor.code !== 0 && nodeNoTor.err.includes(`nothing answers at 127.0.0.1:${deadPort}, where --tor looks for Tor's SOCKS port: start Tor first`) && nodeNoTor.err.includes('The node does not fall back to reaching the RPC directly'),
    `exit ${nodeNoTor.code ?? 'killed'} · ${nodeNoTor.err.replace(String(deadPort), '<port>').trim().split('\n').pop()?.slice(0, 160) || 'nothing said'}`);
  check('the router console, running its own page code on the live status, says the router goes through Tor and what the nodes see',
    torConsole === `your requests reach the nodes and the Solana RPC through Tor (127.0.0.1:${torPort}): they see a Tor exit, not this computer`,
    torConsole.replace(String(torPort), '<port>') || 'no proxy line from the console code');
}
// --proxy-via-peers with a proxy given by hand (--proxy, --tor): the peers' relays stand aside, so no request goes straight
// to a relay that would see this computer, and orrery doctor says so.
{
  const opts = routerOpts as { peers?: string[]; proxyViaPeers?: boolean };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  const { signNotes } = await import('../src/router/notes.ts');
  const { signerOf: signerA } = await import('../src/keys.ts');
  const peerKey = Keypair.generate();
  const offering = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(signNotes({ notes: 1, at: Date.now(), nodes: [] }, peerKey.publicKey.toBase58(), signerA(peerKey)))) : req.url === '/orrery/peers' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ peers: [], relay: { port: 7474, open: 3 } })) : res.writeHead(404).end()));
  await new Promise<void>((done) => offering.listen(0, '127.0.0.1', () => done()));
  opts.peers = [`http://127.0.0.1:${(offering.address() as { port: number }).port}#${peerKey.publicKey.toBase58()}`];
  const { nodeProxy: proxyNow } = await import('../src/proxy.ts');
  const prior = proxyNow();
  setNodeProxy(null);
  opts.proxyViaPeers = true;
  await rp.readPeers?.();
  type AsideSt = { peerRelay?: string | null; peerRelaysAside?: boolean };
  const without = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as AsideSt;
  setNodeProxy(parseProxy(`127.0.0.1:${(recorder.address() as { port: number }).port}`));
  await rp.readPeers?.();
  const withProxy = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as AsideSt;
  const asideDoc = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'nodes via')?.detail ?? '';
  setNodeProxy(prior);
  opts.peers = [];
  opts.proxyViaPeers = false;
  await rp.readPeers?.();
  offering.closeAllConnections();
  await new Promise((done) => offering.close(done));
  check('with --proxy (or --tor) set, --proxy-via-peers stands aside: no request goes straight to a peer\u2019s relay, which would see this computer, and orrery doctor says so',
    without.peerRelay === 'http://127.0.0.1:7474' && withProxy.peerRelay === null && withProxy.peerRelaysAside === true && asideDoc.startsWith('--proxy-via-peers stands aside while '),
    `no proxy: relay ${(without.peerRelay ?? 'none').replace('127.0.0.1', '<host>')} · with a proxy: relay ${withProxy.peerRelay ?? 'none'}, aside ${withProxy.peerRelaysAside ?? false} · doctor: ${asideDoc.replaceAll('127.0.0.1', '<host>').slice(0, 90) || 'no line'}`);
}
// A relay that turns a request away (busy, or not listing that node yet) is not the node: a router whose --proxy is a
// relay counts nothing against the node and cools nothing down, and its error says the relay refused.
{
  const { nodeProxy } = await import('../src/proxy.ts');
  const { Relay } = await import('../src/router/relay.ts');
  const before = nodeProxy();
  const shut = new Relay({ allowed: () => new Set() });
  await new Promise<void>((done) => shut.server.listen(0, '127.0.0.1', () => done()));
  const relayAt = `127.0.0.1:${(shut.server.address() as { port: number }).port}`;
  setNodeProxy(parseProxy(relayAt));
  for (const o of router.stats.all().values()) o.cooldownUntil = 0;
  const failed = () => [...router.stats.all().values()].reduce((sum, o) => sum + o.fail, 0);
  const failsBefore = failed();
  const r = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-patience': '0' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hi.' }] }) });
  const j = (await r.json().catch(() => ({}))) as { error?: { message?: string } };
  const failsAfter = failed();
  const cooling = [...router.stats.all().values()].filter((o) => o.cooldownUntil > Date.now()).length;
  setNodeProxy(before);
  shut.server.closeAllConnections();
  await new Promise((done) => shut.server.close(done));
  const said = j.error?.message ?? '';
  check('a relay that turns a request away is not the node: nothing is counted against the node, nothing cools down, and the error says the relay refused',
    r.status === 502 && said.includes(`the relay at ${relayAt} does not list this node yet (403 relay_refused)`) && failsAfter === failsBefore && cooling === 0 && shut.refused >= 1,
    `${r.status} "${said.replaceAll(relayAt, '<relay>').slice(0, 150)}" · failures counted ${failsBefore} → ${failsAfter} · nodes cooling down ${cooling} · relay refused ${shut.refused}`);
}
// Routers introduce each other: a router started with --meet-peers also reads the routers its peers read (their
// /orrery/peers), each pinned to the key the peer saw sign their notes, so one that signs with another key is refused;
// a router sharing notes says at /orrery/peers which routers it reads and checked.
{
  const opts = routerOpts as { peers?: string[]; shareNotes?: boolean; meetPeers?: boolean };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  const { signNotes: signAs } = await import('../src/router/notes.ts');
  const { signerOf: signerFor } = await import('../src/keys.ts');
  const ourKey = (channels as unknown as { session: Keypair }).session.publicKey.toBase58();
  opts.shareNotes = true;
  const ours = (await (await fetch(`${ROUTER}/orrery/notes`)).json()) as { nodes: never[] };
  const someone = Keypair.generate();
  const impostor = Keypair.generate();
  const serve = (routes: Record<string, unknown>) => createHttpServer((req, res) => (req.url && req.url in routes ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(routes[req.url])) : res.writeHead(404).end()));
  const listen = async (srv: ReturnType<typeof createHttpServer>) => {
    await new Promise<void>((done) => srv.listen(0, '127.0.0.1', () => done()));
    return `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  };
  const b = serve({ '/orrery/notes': signAs({ notes: 1, at: Date.now(), nodes: ours.nodes }, someone.publicKey.toBase58(), signerFor(someone)) });
  const c = serve({ '/orrery/notes': signAs({ notes: 1, at: Date.now(), nodes: ours.nodes }, impostor.publicKey.toBase58(), signerFor(impostor)) });
  const bUrl = await listen(b);
  const cUrl = await listen(c);
  const a = serve({ '/orrery/notes': ours, '/orrery/peers': { peers: [{ url: bUrl, by: someone.publicKey.toBase58() }, { url: cUrl, by: someone.publicKey.toBase58() }, { url: 'http://127.0.0.1:9', by: ourKey }] } });
  const aUrl = await listen(a);
  opts.peers = [`${aUrl}#${ourKey}`];
  await rp.readPeers?.();
  type Peer = { url: string; via?: string | null; pinned: boolean; signed: boolean; by: string | null; nodes: number; refused: string | null };
  const alone = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers?: Peer[] }).peers ?? [];
  opts.meetPeers = true;
  await rp.readPeers?.();
  const peers = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers?: Peer[] }).peers ?? [];
  const introduced = (await (await fetch(`${ROUTER}/orrery/peers`)).json()) as { peers?: { url: string; by: string }[] };
  const lines = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).filter((l) => l.what.trim() === 'peer').map((l) => l.detail);
  const metB = peers.find((p) => p.url === bUrl);
  const metC = peers.find((p) => p.url === cUrl);
  opts.meetPeers = false;
  opts.shareNotes = false;
  opts.peers = [];
  await rp.readPeers?.();
  for (const srv of [a, b, c]) {
    srv.closeAllConnections();
    srv.close();
  }
  const short = (k: string) => `${k.slice(0, 4)}\u2026${k.slice(-4)}`;
  check('routers introduce each other, first-hand only: with --meet-peers a router also reads the routers its peers read, each pinned to the key the peer saw sign their notes, an impostor is refused, and a met router is not passed on',
    alone.length === 1 && peers.length === 3 && metB?.via === aUrl && metB.pinned && metB.signed && metB.by === someone.publicKey.toBase58() && metB.nodes === ours.nodes.length && !metB.refused
    && metC?.via === aUrl && /not the router pinned for this peer$/.test(metC.refused ?? '') && !peers.some((p) => p.url === 'http://127.0.0.1:9')
    && JSON.stringify(introduced.peers?.map((p) => p.url)) === JSON.stringify([aUrl])
    && lines.includes(`${bUrl}: signed by ${short(someone.publicKey.toBase58())} (pinned), notes on ${ours.nodes.length} node${ours.nodes.length === 1 ? '' : 's'}, met through ${aUrl}`),
    `without --meet-peers: ${alone.length} peer · with it: ${peers.length} (${[metB, metC].map((p) => (p ? (p.refused ? 'refused' : `signed, ${p.nodes} nodes`) : 'missing')).join(', ')}; an introduction of this router itself ${peers.some((p) => p.url === 'http://127.0.0.1:9') ? 'read' : 'left out'}) · /orrery/peers names ${introduced.peers?.length ?? '?'} · doctor: ${lines.find((l) => l.startsWith(bUrl))?.replace(bUrl, '<b>').replace(aUrl, '<a>') ?? 'no line'}`);
}
// A peer that keeps not answering is read less often: after three missed reads in a row, a minute before the next try,
// doubling up to ten, so an address that is gone does not cost a timeout on every refresh; doctor says when it is next.
{
  const opts = routerOpts as { peers?: string[] };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  const closed = createHttpServer();
  await new Promise<void>((done) => closed.listen(0, '127.0.0.1', () => done()));
  const goneUrl = `http://127.0.0.1:${(closed.address() as { port: number }).port}`;
  await new Promise((done) => closed.close(done));
  opts.peers = [goneUrl];
  for (let i = 0; i < 5; i++) await rp.readPeers?.();
  type Peer = { url: string; missed?: number; retryAt?: number | null };
  const peer = (((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers?: Peer[] }).peers ?? []).find((p) => p.url === goneUrl);
  const line = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'peer')?.detail ?? '';
  opts.peers = [];
  await rp.readPeers?.();
  check('a peer that keeps not answering is read less often: after three missed reads a minute passes before the next try, and doctor says when',
    peer?.missed === 3 && typeof peer.retryAt === 'number' && peer.retryAt > Date.now() && peer.retryAt <= Date.now() + 60_000 && line === `${goneUrl}: no answer yet (3 reads tried; next read in 1 min)`,
    `after 5 refreshes: ${peer ? `${peer.missed ?? '?'} reads tried, next ${typeof peer.retryAt === 'number' ? `in ${Math.round((peer.retryAt - Date.now()) / 1000)} s` : 'whenever'}` : 'not shown'} · doctor: ${line.replace(goneUrl, '<peer>') || 'no line'}`);
}
// Trust falls off with distance: under --trust-peers a peer this router was given counts in full, and a router met
// through it (--meet-peers) counts half. A node only a met router saw answer 0 of 40 starts at 0.3, halfway between
// the neutral 0.6 and what that router saw; once the given peer says the same, it starts at 0.
{
  const opts = routerOpts as { peers?: string[]; meetPeers?: boolean; trustPeers?: boolean };
  const r = router as unknown as { readPeers?: () => Promise<void>; priorOf?: (e: unknown) => number | null };
  const { signNotes: signAs } = await import('../src/router/notes.ts');
  const { signerOf: signerFor } = await import('../src/keys.ts');
  const ib = nodes[1].pda.toBase58();
  const zeroOf40 = [{ address: ib, checks: 40, up: 40, sent: 40, answered: 0 }];
  const someone = Keypair.generate();
  const givenKey = Keypair.generate();
  const routes: Record<string, unknown> = { '/orrery/notes': signAs({ notes: 1, at: Date.now(), nodes: [] }, givenKey.publicKey.toBase58(), signerFor(givenKey)) };
  const listen = async (srv: ReturnType<typeof createHttpServer>) => {
    await new Promise<void>((done) => srv.listen(0, '127.0.0.1', () => done()));
    return `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  };
  const met = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(signAs({ notes: 1, at: Date.now(), nodes: zeroOf40 }, someone.publicKey.toBase58(), signerFor(someone)))) : res.writeHead(404).end()));
  const metUrl = await listen(met);
  routes['/orrery/peers'] = { peers: [{ url: metUrl, by: someone.publicKey.toBase58() }] };
  const given = createHttpServer((req, res) => (req.url && req.url in routes ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(routes[req.url])) : res.writeHead(404).end()));
  const givenUrl = await listen(given);
  opts.peers = [givenUrl];
  opts.meetPeers = true;
  opts.trustPeers = true;
  await r.readPeers?.();
  const ibEntry = registry.entries.get(ib)!;
  const metOnly = r.priorOf ? r.priorOf(ibEntry) : null;
  routes['/orrery/notes'] = signAs({ notes: 1, at: Date.now(), nodes: zeroOf40 }, givenKey.publicKey.toBase58(), signerFor(givenKey));
  await r.readPeers?.();
  const bothSay = r.priorOf ? r.priorOf(ibEntry) : null;
  opts.trustPeers = false;
  opts.meetPeers = false;
  opts.peers = [];
  await r.readPeers?.();
  for (const srv of [met, given]) {
    srv.closeAllConnections();
    srv.close();
  }
  const near = (a: number | null, b: number) => a !== null && Math.abs(a - b) < 1e-9;
  check('trust falls off with distance: a node only a router met through a peer saw answer 0 of 40 starts at 0.3, halfway to what it saw; once a given peer says so too, at 0',
    near(metOnly, 0.3) && near(bothSay, 0),
    `only the met router saw it: starts at ${metOnly?.toFixed(3) ?? 'none'} · the given peer saw it too: ${bothSay?.toFixed(3) ?? 'none'} (a never-asked node with no notes starts at 0.600)`);
}
// Routers find relays through their peers: a router running a relay says so at /orrery/peers, and a router reading it
// shows which of its peers relay, and on which port, so the operator can use one as --proxy.
{
  const opts = routerOpts as { peers?: string[]; shareNotes?: boolean };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  opts.shareNotes = true;
  const ours = await (await fetch(`${ROUTER}/orrery/notes`)).json();
  const ownPeers = (await (await fetch(`${ROUTER}/orrery/peers`)).json()) as { relay?: { port: number | null } | null };
  opts.shareNotes = false;
  const ownRelay = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { relay?: { port: number | null } | null }).relay;
  const relaying = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(ours)) : req.url === '/orrery/peers' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ peers: [], relay: { port: 7272 } })) : res.writeHead(404).end()));
  await new Promise<void>((done) => relaying.listen(0, '127.0.0.1', () => done()));
  const peerUrl = `http://127.0.0.1:${(relaying.address() as { port: number }).port}`;
  opts.peers = [peerUrl];
  await rp.readPeers?.();
  type Peer = { url: string; relayPort?: number | null };
  const peer = (((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers?: Peer[] }).peers ?? []).find((p) => p.url === peerUrl);
  const line = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'peer')?.detail ?? '';
  opts.peers = [];
  await rp.readPeers?.();
  relaying.closeAllConnections();
  relaying.close();
  check('routers find relays through their peers: a router running a relay says so at /orrery/peers, and a router reading it shows the port to use as --proxy',
    !!ownRelay?.port && ownPeers.relay?.port === ownRelay.port && peer?.relayPort === 7272 && line.endsWith('; relays on port 7272, usable as --proxy http://<its host>:7272'),
    `this router's /orrery/peers: relay ${ownPeers.relay?.port === ownRelay?.port ? 'on its relay port' : JSON.stringify(ownPeers.relay ?? null)} · a peer that relays: ${peer ? `port ${peer.relayPort ?? 'none'}` : 'not shown'} · doctor: ${line.replace(peerUrl, '<peer>') || 'no line'}`);
}
// `orrery peers` shows the P2P side of a running router in one place: a count of its peer routers, a line for each
// (who signed, which relays and on which port), and its own relay. It asks only that router.
{
  const opts = routerOpts as { peers?: string[]; shareNotes?: boolean };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  opts.shareNotes = true;
  const ours = await (await fetch(`${ROUTER}/orrery/notes`)).json();
  opts.shareNotes = false;
  const ourKey = (channels as unknown as { session: Keypair }).session.publicKey.toBase58();
  const relaying = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(ours)) : req.url === '/orrery/peers' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ peers: [], relay: { port: 7272 } })) : res.writeHead(404).end()));
  await new Promise<void>((done) => relaying.listen(0, '127.0.0.1', () => done()));
  const peerUrl = `http://127.0.0.1:${(relaying.address() as { port: number }).port}`;
  opts.peers = [`${peerUrl}#${ourKey}`];
  await rp.readPeers?.();
  const { handle: peersMcpHandle } = await import('../src/mcp.ts');
  const peersMcp = await (peersMcpHandle as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'peers', arguments: {} } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch(() => '');
  const peersCli = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'peers', '--router', ROUTER], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  // --watch draws it again every few seconds until stopped: two frames in a little over a second at --every 1.
  const watched = await new Promise<string>((done) => {
    let out = '';
    const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'peers', '--router', ROUTER, '--watch', '--every', '1'], { stdio: ['ignore', 'pipe', 'ignore'] });
    pc.stdout!.on('data', (c) => (out += c));
    const stop = setInterval(() => {
      if ((out.match(/^1 peer router: /gm) ?? []).length >= 2) pc.kill();
    }, 100);
    const giveUp = setTimeout(() => pc.kill(), 20_000);
    pc.on('exit', () => {
      clearInterval(stop);
      clearTimeout(giveUp);
      done(out);
    });
  });
  const asJson = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'peers', '--router', ROUTER, '--json'], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  const parsedJson = (() => { try { return JSON.parse(asJson) as { summary?: { peers: number; signed: number; met: number; refused: number; relaying: number }; peers?: unknown[] }; } catch { return null; } })();
  const frames = (watched.match(/^1 peer router: /gm) ?? []).length;
  const stamps = (watched.match(/^\d\d:\d\d:\d\d UTC, every 1 s \(Ctrl-C to stop\)$/gm) ?? []).length;
  opts.peers = [];
  await rp.readPeers?.();
  relaying.closeAllConnections();
  relaying.close();
  const lines = peersCli.split('\n');
  check('an agent reads the router\u2019s P2P side through orrery mcp: the peers tool gives the same lines as orrery peers, relay ports included',
    peersMcp !== '' && peersMcp === peersCli && peersMcp.includes('; relays on port 7272, usable as --proxy http://<its host>:7272'),
    peersMcp.replaceAll(peerUrl, '<peer>').replaceAll(ourKey.slice(0, 4), '<key>').split('\n').slice(0, 2).join(' | ').slice(0, 240) || 'no answer from the peers tool');
  check('orrery peers --json gives the counts the list is headed with: peers, signed, met through a peer, refused, relaying',
    JSON.stringify(parsedJson?.summary) === JSON.stringify({ peers: 1, signed: 1, met: 0, refused: 0, relaying: 1 }) && parsedJson?.peers?.length === 1,
    `summary ${JSON.stringify(parsedJson?.summary ?? null)}`);
  check('orrery peers --watch draws the router\u2019s P2P side again every few seconds, each frame under the time it was drawn',
    frames >= 2 && stamps >= 2,
    `${frames} frame${frames === 1 ? '' : 's'}, ${stamps} time line${stamps === 1 ? '' : 's'} before it was stopped`);
  check('orrery peers shows the P2P side of a running router: a count of its peer routers, a line for each with who signed and the relay port, and its own relay',
    lines[0] === '1 peer router: 1 signed, 0 met through a peer, 0 refused, 1 relaying'
    && lines[1] === `  ${peerUrl}: signed by ${ourKey.slice(0, 4)}\u2026${ourKey.slice(-4)} (pinned), notes on ${ours.nodes.length} node${ours.nodes.length === 1 ? '' : 's'}; relays on port 7272, usable as --proxy http://<its host>:7272`
    && /^this router's relay: open on port \d+: carried \d+(?: \([\d.]+ [KMG]?B\))?, refused \d+, \d+ open now \(up to 16 at a time for one address\)(?:, \d+ carried for \$OREY holders past it)? \(listed nodes only\)$/.test(lines[2] ?? ''),
    peersCli.replaceAll(peerUrl, '<peer>').replaceAll(ourKey.slice(0, 4), '<key>').split('\n').join(' | ').slice(0, 300) || 'nothing printed');
}
// A peer cannot add nodes: notes on an address that is not listed on chain are read but never used, and the router
// says how many of a peer's nodes it left out ("1 of them not listed on chain (not used)").
{
  const opts = routerOpts as { peers?: string[]; shareNotes?: boolean };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  const { signNotes: signAs } = await import('../src/router/notes.ts');
  const { signerOf: signerFor } = await import('../src/keys.ts');
  opts.shareNotes = true;
  const ours = (await (await fetch(`${ROUTER}/orrery/notes`)).json()) as { nodes: { address: string; checks: number; up: number; sent: number; answered: number }[] };
  opts.shareNotes = false;
  const stranger = Keypair.generate().publicKey.toBase58();
  const someone = Keypair.generate();
  const padded = signAs({ notes: 1, at: Date.now(), nodes: [...ours.nodes, { address: stranger, checks: 9, up: 9, sent: 9, answered: 9 }] }, someone.publicKey.toBase58(), signerFor(someone));
  const srv = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(padded)) : res.writeHead(404).end()));
  await new Promise<void>((done) => srv.listen(0, '127.0.0.1', () => done()));
  const peerUrl = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  opts.peers = [peerUrl];
  await rp.readPeers?.();
  type Peer = { url: string; nodes: number; unlisted?: number };
  const peer = (((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers?: Peer[] }).peers ?? []).find((p) => p.url === peerUrl);
  const used = registry.entries.has(stranger);
  const line = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'peer')?.detail ?? '';
  opts.peers = [];
  await rp.readPeers?.();
  srv.closeAllConnections();
  srv.close();
  check('a peer cannot add nodes: notes on an address not listed on chain are left out, and the router says how many',
    peer?.nodes === ours.nodes.length + 1 && peer.unlisted === 1 && !used && line.includes(`notes on ${ours.nodes.length + 1} nodes, 1 of them not listed on chain (not used)`),
    `${peer ? `notes on ${peer.nodes} nodes, ${peer.unlisted ?? '?'} not listed` : 'not shown'} · the made-up address ${used ? 'joined the registry' : 'stayed out of the registry'} · doctor: ${line.replace(peerUrl, '<peer>') || 'no line'}`);
}
// orrery peers --check reads a router before it is added: whether its notes are signed (and by the pinned key), how
// fresh, whether it relays and how many routers it introduces, and the --peer line to add it with. A router whose notes
// would be refused, or that does not answer, exits 1.
{
  const { signNotes: signAs } = await import('../src/router/notes.ts');
  const { signerOf: signerFor } = await import('../src/keys.ts');
  const opts = routerOpts as { shareNotes?: boolean };
  opts.shareNotes = true;
  const ours = (await (await fetch(`${ROUTER}/orrery/notes`)).json()) as { nodes: never[] };
  opts.shareNotes = false;
  const key = Keypair.generate();
  const by = key.publicKey.toBase58();
  const cand = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(signAs({ notes: 1, at: Date.now(), nodes: ours.nodes }, by, signerFor(key)))) : req.url === '/orrery/peers' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ peers: [{ url: 'http://127.0.0.1:9', by }], relay: { port: 7272, open: 2 } })) : res.writeHead(404).end()));
  await new Promise<void>((done) => cand.listen(0, '127.0.0.1', () => done()));
  const candUrl = `http://127.0.0.1:${(cand.address() as { port: number }).port}`;
  const runCheck = (target: string) => new Promise<{ code: number | null; out: string }>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'peers', '--check', target, '--router', ROUTER], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', (code) => done({ code, out: out.trim() })); });
  const good = await runCheck(`${candUrl}#${by}`);
  const { handle: checkMcpHandle } = await import('../src/mcp.ts');
  const viaMcp = await (checkMcpHandle as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[]; isError?: boolean } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'peers', arguments: { check: `${candUrl}#${by}` } } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch(() => '');
  const wrongKey = await runCheck(`${candUrl}#${Keypair.generate().publicKey.toBase58()}`);
  cand.closeAllConnections();
  await new Promise((done) => cand.close(done));
  const gone = await runCheck(candUrl);
  const short = `${by.slice(0, 4)}\u2026${by.slice(-4)}`;
  const lines = good.out.split('\n');
  const sameLines = (x: string) => x.split('\n').map((l) => l.replace(/written \d+ s ago$/, 'written <n> s ago')).join('\n');
  check('an agent checks a router before peering through orrery mcp: the peers tool with check gives the same lines as orrery peers --check',
    viaMcp !== '' && sameLines(viaMcp) === sameLines(good.out),
    sameLines(viaMcp).replaceAll(candUrl, '<peer>').replaceAll(by, '<key>').split('\n').slice(0, 2).join(' | ').slice(0, 200) || 'no answer from the peers tool');
  check('orrery peers --check reads a router before it is added: signed and pinned, fresh, relaying, what it introduces, the --peer line; a wrong key or no answer exits 1',
    good.code === 0 && new RegExp(`^${candUrl.replace(/[.]/g, '\\.')}: answers, signed by ${short}, notes on ${ours.nodes.length} nodes?, written \\d+ s ago$`).test(lines[0] ?? '')
    && lines[1] === `pinned to ${short}: its notes are signed by that key` && lines[2] === 'relays on port 7272 (2 open now), usable as --proxy http://<its host>:7272'
    && lines[3] === 'introduces 1 router, read with --meet-peers' && lines[4] === `add it with: --peer ${candUrl}#${by}`
    && wrongKey.code === 1 && /its notes would be refused: signed by \S+, not the router pinned for this peer$/.test(wrongKey.out)
    && gone.code === 1 && gone.out.startsWith(`${candUrl}: no notes (`),
    `${good.out.replaceAll(candUrl, '<peer>').replaceAll(by, '<key>').replaceAll(short, '<k>').split('\n').join(' | ').slice(0, 300)} · wrong key: exit ${wrongKey.code} · gone: exit ${gone.code}`);
}
// A restart does not forget what peers said: the router keeps each peer's notes as they arrived in peer-notes.json, and
// on its first read after a start a peer that does not answer still counts with the notes it signed, checked again;
// notes over an hour old are not picked up.
{
  const { signNotes: signKept } = await import('../src/router/notes.ts');
  const { signerOf: signerKept } = await import('../src/keys.ts');
  const opts = routerOpts as { shareNotes?: boolean; peers?: string[]; peerNotesPath?: string };
  const rp = router as unknown as { readPeers?: () => Promise<void>; peerNotes?: Map<string, unknown>; peerSaid?: Map<string, unknown>; peerTried?: Map<string, unknown>; peerMs?: Map<string, unknown>; peerRaw?: Map<string, unknown>; notesKept?: boolean };
  opts.shareNotes = true;
  const ours = (await (await fetch(`${ROUTER}/orrery/notes`)).json()) as { nodes: never[] };
  opts.shareNotes = false;
  const key = Keypair.generate();
  const by = key.publicKey.toBase58();
  const peerServer = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(signKept({ notes: 1, at: Date.now(), nodes: ours.nodes }, by, signerKept(key)))) : res.writeHead(404).end()));
  await new Promise<void>((done) => peerServer.listen(0, '127.0.0.1', () => done()));
  const peerUrl = `http://127.0.0.1:${(peerServer.address() as { port: number }).port}`;
  const given = `${peerUrl}#${by}`;
  const keptFile = join(WORK, 'home/router/peer-notes.json');
  opts.peerNotesPath = keptFile;
  opts.peers = [given];
  await rp.readPeers?.();
  const saved = existsSync(keptFile) ? ((JSON.parse(readFileSync(keptFile, 'utf8')) as Record<string, { by?: string }>)[given]?.by ?? null) : null;
  peerServer.closeAllConnections();
  await new Promise((done) => peerServer.close(done));
  const restart = async () => {
    for (const m of [rp.peerNotes, rp.peerSaid, rp.peerTried, rp.peerMs, rp.peerRaw]) m?.clear();
    rp.notesKept = false;
    await rp.readPeers?.();
    return (((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers?: { url: string; signed: boolean; nodes: number; missed?: number; at?: number }[] }).peers ?? []).find((p) => p.url === peerUrl);
  };
  const after = await restart();
  writeFileSync(keptFile, JSON.stringify({ [given]: signKept({ notes: 1, at: Date.now() - 2 * 3_600_000, nodes: ours.nodes }, by, signerKept(key)) }));
  const stale = await restart();
  opts.peers = [];
  opts.peerNotesPath = undefined;
  await rp.readPeers?.();
  rmSync(keptFile, { force: true });
  check('after a restart, a peer that does not answer still counts with the notes it signed before (kept in peer-notes.json, checked again); notes over an hour old are not picked up',
    saved === by && after?.signed === true && after.nodes === ours.nodes.length && after.nodes > 0 && after.missed === 1 && stale?.nodes === 0 && stale.at === 0,
    `kept: ${saved ? 'signed notes' : 'nothing'} · after a restart, peer down: ${after ? `${after.signed ? 'signed' : 'unsigned'}, ${after.nodes} nodes, missed ${after.missed}` : 'not shown'} · notes 2 h old: ${stale ? `${stale.nodes} nodes` : 'not shown'}`);
}
// A peer counted with notes kept from before the restart is said to be, in the status and in orrery doctor (with how old
// the notes are), until it answers again.
{
  const { signNotes: signAgain } = await import('../src/router/notes.ts');
  const { signerOf: signerAgain } = await import('../src/keys.ts');
  const opts = routerOpts as { peers?: string[]; peerNotesPath?: string };
  const rp = router as unknown as { readPeers?: () => Promise<void>; peerNotes?: Map<string, unknown>; peerSaid?: Map<string, unknown>; peerTried?: Map<string, unknown>; peerMs?: Map<string, unknown>; peerRaw?: Map<string, unknown>; peerKept?: Set<string>; notesKept?: boolean };
  const key = Keypair.generate();
  const by = key.publicKey.toBase58();
  let down = false;
  const peerServer = createHttpServer((req, res) => {
    if (down) return void req.socket.destroy();
    return req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(signAgain({ notes: 1, at: Date.now(), nodes: [] }, by, signerAgain(key)))) : res.writeHead(404).end();
  });
  await new Promise<void>((done) => peerServer.listen(0, '127.0.0.1', () => done()));
  const peerUrl = `http://127.0.0.1:${(peerServer.address() as { port: number }).port}`;
  const keptFile = join(WORK, 'home/router/peer-notes.json');
  opts.peerNotesPath = keptFile;
  opts.peers = [`${peerUrl}#${by}`];
  await rp.readPeers?.();
  down = true;
  for (const m of [rp.peerNotes, rp.peerSaid, rp.peerTried, rp.peerMs, rp.peerRaw, rp.peerKept]) m?.clear();
  rp.notesKept = false;
  await rp.readPeers?.();
  const shown = async () => (((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers?: { url: string; kept?: boolean }[] }).peers ?? []).find((p) => p.url === peerUrl)?.kept ?? null;
  const keptNow = await shown();
  const line = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'peer' && l.detail.includes(peerUrl))?.detail ?? '';
  down = false;
  await rp.readPeers?.();
  const keptAfter = await shown();
  opts.peers = [];
  opts.peerNotesPath = undefined;
  await rp.readPeers?.();
  peerServer.closeAllConnections();
  await new Promise((done) => peerServer.close(done));
  rmSync(keptFile, { force: true });
  check('a peer counted with notes kept from before the restart is said to be (status, orrery doctor with their age) until it answers again',
    keptNow === true && /, kept from before the restart \(written \d+ min ago\)/.test(line) && keptAfter === false,
    `after the restart: kept ${keptNow} · doctor: ${line.replace(peerUrl, '<peer>').replace(by.slice(0, 4), '<k>').slice(0, 160) || 'no line'} · after it answers: kept ${keptAfter}`);
}
// The router times each peer: how long its notes took to come back the last time it answered, in the status and on
// the console, so a slow peer stands out. A peer that never answered has no time.
{
  const opts = routerOpts as { peers?: string[]; shareNotes?: boolean };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  opts.shareNotes = true;
  const ours = await (await fetch(`${ROUTER}/orrery/notes`)).json();
  opts.shareNotes = false;
  const slow = createHttpServer((req, res) => (req.url === '/orrery/notes' ? void setTimeout(() => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(ours)), 300) : res.writeHead(404).end()));
  await new Promise<void>((done) => slow.listen(0, '127.0.0.1', () => done()));
  const slowUrl = `http://127.0.0.1:${(slow.address() as { port: number }).port}`;
  const closed = createHttpServer();
  await new Promise<void>((done) => closed.listen(0, '127.0.0.1', () => done()));
  const goneUrl = `http://127.0.0.1:${(closed.address() as { port: number }).port}`;
  await new Promise((done) => closed.close(done));
  opts.peers = [slowUrl, goneUrl];
  await rp.readPeers?.();
  type Peer = { url: string; readMs?: number | null };
  const peers = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers?: Peer[] }).peers ?? [];
  const page = await (await fetch(`${ROUTER}/`)).text();
  opts.peers = [];
  await rp.readPeers?.();
  slow.closeAllConnections();
  slow.close();
  const s = peers.find((p) => p.url === slowUrl), g = peers.find((p) => p.url === goneUrl);
  check('the router times each peer: a peer that answered in about 300 ms shows it in the status and on the console; one that never answered has no time',
    typeof s?.readMs === 'number' && s.readMs >= 280 && s.readMs < 3_000 && g?.readMs === null && page.includes("(p.readMs!=null?' <span class=cap>'+p.readMs+' ms</span>':'')"),
    `slow peer ${typeof s?.readMs === 'number' ? `${s.readMs} ms` : String(s?.readMs)} · never answered ${g ? String(g.readMs) : 'not shown'} · console ${page.includes('p.readMs') ? 'shows it' : 'does not'}`);
}
// The router's log says each change in its peers once: a peer that starts answering, one that is refused, a router
// met through a peer, and a peer that goes quiet; a refresh that changes nothing adds no line.
{
  const opts = routerOpts as { peers?: string[]; shareNotes?: boolean; meetPeers?: boolean };
  const rp = router as unknown as { readPeers?: () => Promise<void>; log: (l: string) => void };
  const { signNotes: signAs } = await import('../src/router/notes.ts');
  const { signerOf: signerFor } = await import('../src/keys.ts');
  const ourKey = (channels as unknown as { session: Keypair }).session.publicKey.toBase58();
  opts.shareNotes = true;
  const ours = (await (await fetch(`${ROUTER}/orrery/notes`)).json()) as { nodes: { checks: number }[] };
  opts.shareNotes = false;
  const changed = { ...ours, nodes: ours.nodes.map((n, i) => (i === 0 ? { ...n, checks: n.checks + 1 } : n)) };
  const someone = Keypair.generate();
  const serve = (routes: Record<string, unknown>) => createHttpServer((req, res) => (req.url && req.url in routes ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(typeof routes[req.url] === 'function' ? (routes[req.url] as () => unknown)() : routes[req.url])) : res.writeHead(404).end()));
  const listen = async (srv: ReturnType<typeof createHttpServer>) => {
    await new Promise<void>((done) => srv.listen(0, '127.0.0.1', () => done()));
    return `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  };
  const c = serve({ '/orrery/notes': () => signAs({ notes: 1, at: Date.now(), nodes: ours.nodes as never }, someone.publicKey.toBase58(), signerFor(someone)) });
  const cUrl = await listen(c);
  const a = serve({ '/orrery/notes': ours, '/orrery/peers': { peers: [{ url: cUrl, by: someone.publicKey.toBase58() }] } });
  const b = serve({ '/orrery/notes': changed });
  const aUrl = await listen(a), bUrl = await listen(b);
  const said: string[] = [];
  const keep = rp.log;
  rp.log = (l) => { said.push(l); keep(l); };
  opts.peers = [`${aUrl}#${ourKey}`, bUrl];
  opts.meetPeers = true;
  await rp.readPeers?.();
  await rp.readPeers?.();
  a.closeAllConnections();
  await new Promise((done) => a.close(done));
  await rp.readPeers?.();
  await rp.readPeers?.();
  rp.log = keep;
  opts.meetPeers = false;
  opts.peers = [];
  await rp.readPeers?.();
  for (const srv of [b, c]) {
    srv.closeAllConnections();
    srv.close();
  }
  const short = (k: string) => `${k.slice(0, 4)}\u2026${k.slice(-4)}`;
  const n = ours.nodes.length;
  const once = (line: string) => said.filter((l) => l === line).length === 1;
  const expected = [
    `met ${cUrl} through ${aUrl}, pinned to ${short(someone.publicKey.toBase58())}`,
    `peer ${aUrl} answers: signed by ${short(ourKey)}, notes on ${n} node${n === 1 ? '' : 's'}`,
    `peer ${bUrl} refused: the signature does not match the notes`,
    `peer ${cUrl} (met through ${aUrl}) answers: signed by ${short(someone.publicKey.toBase58())}, notes on ${n} node${n === 1 ? '' : 's'}`,
    `peer ${aUrl} did not answer; its last notes are kept for up to an hour`,
  ];
  const peerLines = said.filter((l) => /^(peer|met) /.test(l));
  check('the router logs each change in its peers once: answering, refused, met through a peer, gone quiet; a refresh that changes nothing adds no line',
    expected.every(once) && peerLines.length === expected.length,
    `${peerLines.length} peer lines over 4 refreshes: ${peerLines.map((l) => l.replaceAll(aUrl, '<a>').replaceAll(bUrl, '<b>').replaceAll(cUrl, '<c>').replace(/[1-9A-HJ-NP-Za-km-z]{4}\u2026[1-9A-HJ-NP-Za-km-z]{4}/g, '<key>')).join(' | ').slice(0, 400)}`);
}
// A relay says how busy it is: a router sharing notes gives its relay's open connections at /orrery/peers, and a router
// reading it shows them beside the port, so an operator picking a peer to --proxy through can see which is quieter.
{
  const opts = routerOpts as { peers?: string[]; shareNotes?: boolean };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  opts.shareNotes = true;
  const ours = await (await fetch(`${ROUTER}/orrery/notes`)).json();
  const ownPeers = (await (await fetch(`${ROUTER}/orrery/peers`)).json()) as { relay?: { port: number | null; open?: number } | null };
  opts.shareNotes = false;
  const busy = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(ours)) : req.url === '/orrery/peers' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ peers: [], relay: { port: 7272, open: 3 } })) : res.writeHead(404).end()));
  await new Promise<void>((done) => busy.listen(0, '127.0.0.1', () => done()));
  const peerUrl = `http://127.0.0.1:${(busy.address() as { port: number }).port}`;
  opts.peers = [peerUrl];
  await rp.readPeers?.();
  type Peer = { url: string; relayPort?: number | null; relayOpen?: number | null };
  const peer = (((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers?: Peer[] }).peers ?? []).find((p) => p.url === peerUrl);
  const doctorLines = await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD });
  const line = doctorLines.find((l) => l.what.trim() === 'peer')?.detail ?? '';
  const summaryLine = doctorLines.find((l) => l.what.trim() === 'peer routers')?.detail ?? '';
  opts.peers = [];
  await rp.readPeers?.();
  busy.closeAllConnections();
  busy.close();
  check('orrery doctor heads its peer lines with one summary line, the same as orrery peers',
    summaryLine === '1 peer router: 1 signed, 0 met through a peer, 0 refused, 1 relaying',
    summaryLine || 'no summary line');
  check('a relay says how busy it is: open connections at /orrery/peers, shown beside the port on the router that reads it',
    typeof ownPeers.relay?.open === 'number' && peer?.relayPort === 7272 && peer.relayOpen === 3 && line.endsWith('; relays on port 7272 (3 open now), usable as --proxy http://<its host>:7272'),
    `this router's own relay says ${typeof ownPeers.relay?.open === 'number' ? `${ownPeers.relay.open} open` : 'nothing of its load'} · the peer: port ${peer?.relayPort ?? 'none'}, ${peer?.relayOpen ?? '?'} open · doctor: ${line.replace(peerUrl, '<peer>') || 'no line'}`);
}
// --meet-max: how many routers --meet-peers may add. A peer introducing two routers adds both by default, one at
// --meet-max 1, none at 0.
{
  const opts = routerOpts as { peers?: string[]; meetPeers?: boolean; meetMax?: number; shareNotes?: boolean };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  const { signNotes: signAs } = await import('../src/router/notes.ts');
  const { signerOf: signerFor } = await import('../src/keys.ts');
  opts.shareNotes = true;
  const ours = (await (await fetch(`${ROUTER}/orrery/notes`)).json()) as { nodes: never[] };
  opts.shareNotes = false;
  const listen = async (srv: ReturnType<typeof createHttpServer>) => {
    await new Promise<void>((done) => srv.listen(0, '127.0.0.1', () => done()));
    return `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  };
  const signer = () => Keypair.generate();
  const k1 = signer(), k2 = signer();
  const notesBy = (k: Keypair) => createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(signAs({ notes: 1, at: Date.now(), nodes: ours.nodes }, k.publicKey.toBase58(), signerFor(k)))) : res.writeHead(404).end()));
  const m1 = notesBy(k1), m2 = notesBy(k2);
  const u1 = await listen(m1), u2 = await listen(m2);
  const intro = createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(ours)) : req.url === '/orrery/peers' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ peers: [{ url: u1, by: k1.publicKey.toBase58() }, { url: u2, by: k2.publicKey.toBase58() }] })) : res.writeHead(404).end()));
  const introUrl = await listen(intro);
  const metCount = async (max: number | undefined) => {
    opts.meetMax = max;
    await rp.readPeers?.();
    return ((((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers?: { via?: string | null }[] }).peers ?? []).filter((p) => p.via)).length;
  };
  opts.peers = [introUrl];
  opts.meetPeers = true;
  const byDefault = await metCount(undefined);
  const capped = await metCount(1);
  const none = await metCount(0);
  opts.meetPeers = false;
  opts.meetMax = undefined;
  opts.peers = [];
  await rp.readPeers?.();
  for (const srv of [m1, m2, intro]) {
    srv.closeAllConnections();
    srv.close();
  }
  check('--meet-max sets how many routers --meet-peers may add: both by default, one at 1, none at 0',
    byDefault === 2 && capped === 1 && none === 0,
    `met by default ${byDefault} · at --meet-max 1: ${capped} · at 0: ${none}`);
}
// --peers-file: the peers in a file, one a line, read again on every refresh, so a peer is added or dropped by editing
// the file and not by restarting the router.
{
  const opts = routerOpts as { peers?: string[]; peersFile?: string; shareNotes?: boolean };
  const rp = router as unknown as { readPeers?: () => Promise<void> };
  opts.shareNotes = true;
  const ours = await (await fetch(`${ROUTER}/orrery/notes`)).json();
  opts.shareNotes = false;
  const serve = () => createHttpServer((req, res) => (req.url === '/orrery/notes' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(ours)) : res.writeHead(404).end()));
  const p1 = serve(), p2 = serve();
  await Promise.all([p1, p2].map((srv) => new Promise<void>((done) => srv.listen(0, '127.0.0.1', () => done()))));
  const u1 = `http://127.0.0.1:${(p1.address() as { port: number }).port}`, u2 = `http://127.0.0.1:${(p2.address() as { port: number }).port}`;
  const file = join(WORK, 'peers.txt');
  writeFileSync(file, `# my peers\n${u1}\n`);
  opts.peersFile = file;
  const urls = async () => ((((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers?: { url: string }[] }).peers ?? []).map((p) => p.url));
  await rp.readPeers?.();
  const first = await urls();
  writeFileSync(file, `# my peers\n${u1}\n${u2}\n`);
  await rp.readPeers?.();
  const added = await urls();
  writeFileSync(file, `# my peers\n${u1}\n${u2}  bob's router\n`);
  await rp.readPeers?.();
  const named = (((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { peers?: { url: string; name?: string | null }[] }).peers ?? []).find((p) => p.url === u2)?.name ?? null;
  const namedLine = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'peer' && l.detail.includes(u2))?.detail ?? '';
  writeFileSync(file, `${u2}\n`);
  await rp.readPeers?.();
  const dropped = await urls();
  opts.peersFile = undefined;
  await rp.readPeers?.();
  for (const srv of [p1, p2]) {
    srv.closeAllConnections();
    srv.close();
  }
  check('a name after a peer\'s address in the peers file is shown before it, in the status and in orrery doctor',
    named === "bob's router" && namedLine.startsWith(`bob's router (${u2}): `),
    `name ${JSON.stringify(named)} · doctor: ${namedLine.replace(u2, '<peer>') || 'no line'}`);
  check('--peers-file: peers in a file are read again on every refresh, so editing it adds or drops a peer without a restart',
    JSON.stringify(first) === JSON.stringify([u1]) && JSON.stringify([...added].sort()) === JSON.stringify([u1, u2].sort()) && JSON.stringify(dropped) === JSON.stringify([u2]),
    `the file with one peer: ${first.length} read · a second line added: ${added.length} · the first taken out: ${dropped.length === 1 && dropped[0] === u2 ? 'only the second left' : JSON.stringify(dropped.length)}`);
}
// The router console says which peers relay: its Peers line tells the operator that a peer offers a relay and that
// pointing --proxy at it means the nodes see that router, not this computer, and how many peers were met through one.
{
  const page = await (await fetch(`${ROUTER}/`)).text();
  check('the router console says which peers relay and how many were met through a peer: point --proxy at one and the nodes see that router',
    page.includes("': point --proxy at '+(rpe.length===1?'it':'one')+' and the nodes see that router, not this computer'") && page.includes("' met through a peer, '") && page.includes('p.relayPort&&!p.refused'),
    page.includes('rpe.length') ? 'the Peers line names relaying peers and met ones' : 'the Peers line says nothing of relays among the peers');
}
// The router console heads its Peers section with the same summary as orrery peers and orrery doctor: how many peer
// routers, how many signed, met through a peer, refused and relaying.
{
  const page = await (await fetch(`${ROUTER}/`)).text();
  check('the router console heads its Peers section with the same summary line as orrery peers and orrery doctor',
    page.includes("bits.unshift(ps.length+' peer router'+(ps.length===1?'':'s')+': '+ps.filter(p=>p.signed&&!p.refused).length+' signed, '"),
    page.includes("bits.unshift(ps.length+' peer router'") ? 'the summary heads the Peers line' : 'no summary on the console');
}
// The console's relay line says when the relay is for peer routers only.
{
  const page = await (await fetch(`${ROUTER}/`)).text();
  check('the router console says when its relay carries traffic for peer routers only',
    page.includes("(rl.peersOnly?', for peer routers only':'')"),
    page.includes('rl.peersOnly') ? 'the relay line says peer routers only' : 'the relay line does not say');
}
// Kept for the media folder: the router's status and spend as its console reads them, with the relay open and three
// peer routers read: one passing on this router's own signed notes (pinned to its key) that also runs a relay, one
// with a number changed, and one met through the first, signed by its own key.
{
  const opts = routerOpts as { shareNotes?: boolean; peers?: string[]; meetPeers?: boolean };
  const ourKey = (channels as unknown as { session: Keypair }).session.publicKey.toBase58();
  const { signNotes: signAs } = await import('../src/router/notes.ts');
  const { signerOf: signerFor } = await import('../src/keys.ts');
  opts.shareNotes = true;
  const genuine = (await (await fetch(`${ROUTER}/orrery/notes`)).json()) as { nodes: { checks: number }[] };
  opts.shareNotes = false;
  const changed = { ...genuine, nodes: genuine.nodes.map((n, i) => (i === 0 ? { ...n, checks: n.checks + 1 } : n)) };
  const other = Keypair.generate();
  const metNotes = signAs({ notes: 1, at: Date.now(), nodes: genuine.nodes as never }, other.publicKey.toBase58(), signerFor(other));
  const serve = (routes: Record<string, unknown>) => createHttpServer((req, res) => (req.url && req.url in routes ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(routes[req.url])) : res.writeHead(404).end()));
  const c = serve({ '/orrery/notes': metNotes });
  await new Promise<void>((done) => c.listen(0, '127.0.0.1', () => done()));
  const cUrl = `http://127.0.0.1:${(c.address() as { port: number }).port}`;
  const a = serve({ '/orrery/notes': genuine, '/orrery/peers': { peers: [{ url: cUrl, by: other.publicKey.toBase58() }], relay: { port: 7272 } } });
  const b = serve({ '/orrery/notes': changed });
  await Promise.all([a, b].map((srv) => new Promise<void>((done) => srv.listen(0, '127.0.0.1', () => done()))));
  const namedFile = join(WORK, 'peers-named.txt');
  writeFileSync(namedFile, `# the routers this one reads\nhttp://127.0.0.1:${(a.address() as { port: number }).port}#${ourKey}  alice\nhttp://127.0.0.1:${(b.address() as { port: number }).port}  bob\n`);
  (opts as { peersFile?: string }).peersFile = namedFile;
  opts.peers = [];
  opts.meetPeers = true;
  (opts as { relayPeersOnly?: boolean }).relayPeersOnly = true;
  await (router as unknown as { readPeers?: () => Promise<void> }).readPeers?.();
  const status = await (await fetch(`${ROUTER}/orrery/status`)).json();
  const spend = await (await fetch(`${ROUTER}/orrery/spend?since=24h&by=model`)).json();
  writeFileSync(join(WORK, 'router-p2p.json'), JSON.stringify({ status, spend }, null, 1));
  for (const srv of [a, b, c]) {
    srv.closeAllConnections();
    srv.close();
  }
  opts.meetPeers = false;
  opts.peers = [];
  (opts as { peersFile?: string }).peersFile = undefined;
  (opts as { relayPeersOnly?: boolean }).relayPeersOnly = false;
  await (router as unknown as { readPeers?: () => Promise<void> }).readPeers?.();
}
// Which channel a request pays from is between the router and the node process: what the proxy carried to the node
// names no channel, in headers, in the request or in the voucher handed over after it.
const ibChannel = channels.get(nodes[1].pda.toBase58())?.channel ?? '';
const toIb = proxied.filter((x) => x.url.startsWith(`http://127.0.0.1:${providerSpecs[1].port}/`));
const askIb = toIb.filter((x) => x.url.includes('/v1/chat/completions')), payIb = toIb.filter((x) => x.url.includes('/orrery/voucher'));
const named = toIb.filter((x) => JSON.stringify(x.headers ?? {}).includes(ibChannel) || x.body.includes(ibChannel));
// A node that has not said it reads payment inside (an older node) still gets it as headers, and still answers.
const ibEntry = registry.entries.get(nodes[1].pda.toBase58()) as unknown as { wireInside?: boolean };
const hadInside = ibEntry.wireInside;
ibEntry.wireInside = false;
const beforeOld = proxied.length;
// What the node writes to its log for each answer, kept to compare below.
const ibLogged = (lines: string[]) => { const was = iron.log; iron.log = (l) => { lines.push(l); was(l); }; return () => { iron.log = was; }; };
const oldLines: string[] = [];
const stopOld = ibLogged(oldLines);
const asOld = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-provider': nodes[1].pda.toBase58() }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hi.' }] }) });
await asOld.text();
await sleep(200);
stopOld();
ibEntry.wireInside = hadInside;
const oldAsk = proxied.slice(beforeOld).find((x) => x.url.includes('/v1/chat/completions'));
// A prompt under the router's floor for Ironbridge's 131,072 tokens but over what its model server counts: the server
// refuses it. The node says why in its own log, without the server's text, and the router hears context_length_exceeded.
{
  const lines: string[] = [];
  const stop = ibLogged(lines);
  const big = `${'Payment channels settle on Solana. '.repeat(17_200)}Done?`;
  const rr = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-provider': iron.pda.toBase58() }, body: JSON.stringify({ model: 'deepseek-v3', max_tokens: 64, messages: [{ role: 'user', content: big }] }) });
  const rrj = await rr.json().catch(() => ({})) as { error?: { message?: string } };
  await sleep(100);
  stop();
  for (const o of router.stats.all().values()) o.cooldownUntil = 0;
  const said = lines.find((l) => l.includes('model server')) ?? '';
  check('a node says in its own log why its model server turned a request away, without the server’s words, and the router hears it as context_length_exceeded', said === 'the model server refused a deepseek-v3 request as longer than it serves (400); provider.json lists 131,072 tokens of context for it: set "context" to what the server serves (orrery provider check compares them)' && /provider answered 400 \(context_length_exceeded\)/.test(rrj.error?.message ?? ''),
    `${said.slice(0, 110) || 'nothing in the node log'} · router: ${(rrj.error?.message ?? '').replace(/^.*?: /, '').slice(0, 90)}`);
  // The node keeps that refusal, and orrery provider status says it, for an operator who is not reading the log.
  const refusedStatus = await cliOut(['status']);
  const refusedLine = refusedStatus.split('\n').find((l) => l.trim().startsWith('model server refused')) ?? '';
  // And provider check, the command an operator runs most, says the same.
  const refusedCheck = await cliOut(['check']);
  const refusedCheckLine = refusedCheck.split('\n').find((l) => /^\S refusals /.test(l)) ?? '';
  check('orrery provider check says what the model server refused in the last 24 hours', /^· refusals +the model server refused \d+ in the last 24 h: \d+ longer than it serves/.test(refusedCheckLine), refusedCheckLine.slice(0, 150) || 'no refusals line in provider check');
  check('orrery provider status counts what the model server refused in the last 24 hours, by kind', /^ {2}model server refused {2}\d+ in the last 24 h: (\d+ longer than it serves)$/.test(refusedLine) && Number(/(\d+) longer/.exec(refusedLine)?.[1]) >= 1, refusedLine.trim() || 'no such line in provider status');
}
// A router that lost its records finds its channel on chain and asks the node where it stands. To a node that reads
// payment inside the seal, that question is sealed as well: nothing reaching the node's front names the channel.
const beforeRecover = proxied.length;
const rebornSealed = new Channels(conn, user, session, usdc, join(WORK, 'home/router/channels-sealed-recover.json'), { deposit: USD, topUpBelow: USD / 5n, dailyCap: 5n * USD });
(rebornSealed as unknown as { wireOf?: (p: string) => { key: Buffer; inside: boolean } | null }).wireOf = (p) => { const e = registry.entries.get(p); return e?.wire ? { key: e.wire, inside: !!e.wireInside } : null; };
const pickedSealed = await rebornSealed.ensure(nodes[1].pda.toBase58(), 1n).then((c) => c.channel, (e: Error) => `refused: ${e.message}`);
const askedAbout = proxied.slice(beforeRecover).filter((x) => x.url.includes('/orrery/channel'));
const askedNaming = askedAbout.filter((x) => x.url.includes(ibChannel) || x.body.includes(ibChannel) || (x.answer ?? '').includes(ibChannel));
check('a router that lost its records asks the node about its channel sealed, so neither the question nor the answer shows the node’s front which channel it picks back up', pickedSealed === ibChannel && askedAbout.length >= 1 && askedNaming.length === 0, `picked back up: ${pickedSealed === ibChannel ? 'the same channel' : pickedSealed} · ${askedAbout.length} question${askedAbout.length === 1 ? '' : 's'} about it through the proxy, ${askedNaming.length} naming it`);
// An older node, one that has not said it reads payment inside, is still asked the old way and still answers.
const beforeOldRecover = proxied.length;
const rebornOld = new Channels(conn, user, session, usdc, join(WORK, 'home/router/channels-old-recover.json'), { deposit: USD, topUpBelow: USD / 5n, dailyCap: 5n * USD });
(rebornOld as unknown as { wireOf?: (p: string) => { key: Buffer; inside: boolean } | null }).wireOf = (p) => { const e = registry.entries.get(p); return e?.wire ? { key: e.wire, inside: false } : null; };
const pickedOld = await rebornOld.ensure(nodes[1].pda.toBase58(), 1n).then((c) => c.channel, (e: Error) => `refused: ${e.message}`);
const askedOld = proxied.slice(beforeOldRecover).filter((x) => x.url.includes('/orrery/channel'));
check('an older node is still asked about a lost channel the old way, and the same channel comes back', pickedOld === ibChannel && askedOld.length >= 1 && askedOld.every((x) => x.url.includes(`address=${ibChannel}`)), `picked back up: ${pickedOld === ibChannel ? 'the same channel' : pickedOld} · ${askedOld.length} question${askedOld.length === 1 ? '' : 's'}, by ${askedOld.map((x) => new URL(x.url).search ? 'GET with the channel in the query' : 'POST').join(', ')}`);
const recoverView = (x: { url: string; body: string; answer?: string } | undefined) => x && ({ method: x.body ? 'POST' : 'GET', path: new URL(x.url).pathname + new URL(x.url).search, bodyBytes: x.body.length, bodyStart: x.body.slice(0, 96), answerBytes: (x.answer ?? '').length, answerStart: (x.answer ?? '').slice(0, 160) });
writeFileSync(join(WORK, 'recover.json'), JSON.stringify({ channel: ibChannel, node: 'Ironbridge Compute', sealed: recoverView(askedAbout.at(-1)), old: recoverView(askedOld.at(-1)) }, null, 1));
// A node's own tally can sit below the latest voucher: the router signed for a little more than the node counted.
// The node is then owed nothing beyond the voucher, and a router that lost its records carries on from it.
const ibLedger = (iron as unknown as { ledger: Map<string, { owed: bigint; best?: { cumulative: bigint } }> }).ledger.get(ibChannel);
const ibOwed = ibLedger?.owed ?? 0n;
if (ibLedger?.best) ibLedger.owed = ibLedger.best.cumulative - 13n;
const rebornUnder = new Channels(conn, user, session, usdc, join(WORK, 'home/router/channels-under-recover.json'), { deposit: USD, topUpBelow: USD / 5n, dailyCap: 5n * USD });
const pickedUnder = await (rebornUnder as unknown as { recover: (p: string) => Promise<{ channel: string; cumulative: bigint } | null> }).recover(nodes[1].pda.toBase58()).then((c) => c?.channel ?? 'nothing', (e: Error) => `refused: ${e.message}`);
if (ibLedger) ibLedger.owed = ibOwed;
check('a router that lost its records carries on from its voucher when the node counts a little less than it signed for, instead of setting the channel aside', !!ibLedger?.best && pickedUnder === ibChannel, `node’s tally 13 units under the voucher · picked back up: ${pickedUnder === ibChannel ? 'the same channel' : pickedUnder}`);
// The flag that says a node reads payment inside counts only with the node key's signature on it: a router meeting
// the node for the first time does not take the platform's word for it.
wireTamper = 'unsigned';
const firstSight = new Registry(conn, { allowDev: true, measurements: [] });
await firstSight.refresh();
wireTamper = null;
const firstIb = firstSight.entries.get(nodes[1].pda.toBase58());
check('a node’s “I read payment inside” counts only with its node key’s signature on it', !!firstIb?.wire && firstIb.wireInside === false, `unsigned flag: ${firstIb?.wire ? (firstIb.wireInside ? 'believed' : 'not believed, payment stays in headers for a node met this way') : 'no wire key read'}`);
// A router that has seen the signed flag keeps to it. A front that then strips the flag gets no headers back.
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
wireTamper = 'strip';
await registry.refreshWire(nodes[1].pda.toBase58());
const beforeStrip = proxied.length;
const afterStrip = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-provider': nodes[1].pda.toBase58() }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hi.' }] }) });
await afterStrip.text();
const stripAsk = proxied.slice(beforeStrip).find((x) => x.url.includes('/v1/chat/completions'));
check('once a router has seen a node’s signed flag, a front that strips it does not get the payment headers back', afterStrip.status === 200 && !!stripAsk && stripAsk.headers?.['x-orrery-channel'] === undefined && !stripAsk.body.includes(ibChannel), `flag stripped from /v1/wire: ${afterStrip.status}, channel header ${stripAsk?.headers?.['x-orrery-channel'] === undefined ? 'not sent' : 'sent'}`);
// Nor does a front that hides the wire key: the router does not send that node the prompt in the clear.
wireTamper = 'gone';
await registry.refreshWire(nodes[1].pda.toBase58());
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
const beforeGone = proxied.length;
const afterGone = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-provider': nodes[1].pda.toBase58(), 'x-orrery-patience': '0' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hi in a plain sentence.' }] }) });
await afterGone.text();
const goneClear = proxied.slice(beforeGone).filter((x) => x.url.startsWith(`http://127.0.0.1:${providerSpecs[1].port}/v1/chat`) && x.body.includes('Say hi in a plain sentence'));
// The same goes for a router that lost its records: it does not ask that node about its channel in the clear.
const beforeGoneRecover = proxied.length;
const rebornGone = new Channels(conn, user, session, usdc, join(WORK, 'home/router/channels-gone-recover.json'), { deposit: USD, topUpBelow: USD / 5n, dailyCap: 5n * USD });
(rebornGone as unknown as { wireOf: unknown }).wireOf = (channels as unknown as { wireOf: unknown }).wireOf;
const goneRecovered = await (rebornGone as unknown as { recover: (p: string) => Promise<{ channel: string } | null> }).recover(nodes[1].pda.toBase58()).then((c) => c?.channel ?? 'nothing', (e: Error) => `refused: ${e.message}`);
const goneAsked = proxied.slice(beforeGoneRecover).filter((x) => x.url.includes('/orrery/channel'));
const goneNamed = goneAsked.filter((x) => x.url.includes(ibChannel) || x.body.includes(ibChannel) || (x.answer ?? '').includes(ibChannel));
check('nor does a router that lost its records ask that node about its channel in the clear, and it opens no second one', goneNamed.length === 0 && goneRecovered !== 'nothing' && goneRecovered !== ibChannel, `${goneAsked.length} question${goneAsked.length === 1 ? '' : 's'} about the channel, ${goneNamed.length} naming it · ${goneRecovered.startsWith('refused') ? 'refused to guess, no second channel' : goneRecovered === ibChannel ? 'picked it back up' : goneRecovered}`);
type Sealing = { providers: { address: string; sealing?: string }[] };
const sealingOf = async () => ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as Sealing).providers.find((p) => p.address === nodes[1].pda.toBase58())?.sealing;
const sealingHidden = await sealingOf();
wireTamper = null;
await registry.refreshWire(nodes[1].pda.toBase58());
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
const backIb = registry.entries.get(nodes[1].pda.toBase58());
const sealingBack = await sealingOf();
check('the router’s status says how each node gets the request and the payment, including a node it is holding back from', sealingHidden === 'withheld' && sealingBack === 'inside', `Ironbridge with its wire key hidden: ${sealingHidden ?? 'not said'} · once it shows again: ${sealingBack ?? 'not said'}`);
check('a front that hides the wire key of a node that showed one does not get the prompt in the clear', goneClear.length === 0 && !!backIb?.wire && backIb.wireInside === true, `wire key hidden: ${goneClear.length} request${goneClear.length === 1 ? '' : 's'} to it in the clear (answer ${afterGone.status}) · once it shows again: ${backIb?.wire ? 'wire key read' : 'no wire key'}, inside ${backIb?.wireInside ? 'yes' : 'no'}`);
// A node owed for an answer it holds no voucher for says so with a 402 and the unpaid records, which the router pays
// before it goes on. To a router that pays inside the seal those details (totals, records) are sealed as well.
const ibAddr = nodes[1].pda.toBase58();
type Settle = (p: string, rec: unknown) => unknown;
const chs = channels as unknown as { settle: Settle };
const settleReal: Settle = chs.settle.bind(channels);
let skipSettle = true;
chs.settle = (p, rec) => {
  if (skipSettle && p === ibAddr) {
    skipSettle = false;
    throw new Error('the router stopped before signing');
  }
  return settleReal(p, rec);
};
const ibAsk = (content: string) => fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-provider': ibAddr, 'x-orrery-patience': '0' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content }] }) }).then(async (r) => { await r.text(); return r.status; });
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
await ibAsk('Say hi.');
// What the node's own book says at each step: what it is owed, and the signed total it holds.
const owedHeld = () => { const l = (iron as unknown as { ledger: Map<string, { owed: bigint; best?: { cumulative: bigint } }> }).ledger.get(ibChannel); return { owed: l?.owed ?? 0n, held: l?.best?.cumulative ?? 0n }; };
const shorted = owedHeld();
chs.settle = settleReal;
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
const beforeOwed = proxied.length;
const afterUnpaid = await ibAsk('Say hi again.');
// The router paid the answer it had skipped before the node served again; the voucher for the new answer follows it.
const paidUp = owedHeld();
for (let i = 0; i < 30 && owedHeld().held < owedHeld().owed; i++) await sleep(100);
const madeWhole = owedHeld();
writeFileSync(join(WORK, 'unpaid-gate.json'), JSON.stringify({ node: 'Ironbridge Compute', model: 'llama-3.3-70b', afterTheUnsignedAnswer: { owed: shorted.owed.toString(), held: shorted.held.toString() }, heldWhenServedAgain: paidUp.held.toString(), afterTheNextRequest: { owed: madeWhole.owed.toString(), held: madeWhole.held.toString(), status: afterUnpaid } }, null, 1));
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
const refusals = proxied.slice(beforeOwed).filter((x) => x.url.includes('/v1/chat/completions') && /payment_required/.test(x.answer ?? ''));
const totalsInClear = refusals.filter((x) => /"(owed|paid|unpaid|deposit)"/.test(x.answer ?? ''));
check('a node’s 402 for an unpaid answer is sealed to a router that pays inside the seal, and the router still pays it and goes on', !skipSettle && refusals.length >= 1 && totalsInClear.length === 0 && afterUnpaid === 200 && shorted.owed > shorted.held && paidUp.held >= shorted.owed && madeWhole.held >= madeWhole.owed, `${refusals.length} payment_required answer${refusals.length === 1 ? '' : 's'} through the proxy, ${totalsInClear.length} with totals in the clear${totalsInClear[0] ? `: ${(totalsInClear[0].answer ?? '').slice(0, 90)}` : ''} · the request after it: ${afterUnpaid} · the node’s book: owed ${shorted.owed} and held a signature for ${shorted.held} after the unsigned answer, held ${paidUp.held} when it served again, owed ${madeWhole.owed} and holds ${madeWhole.held} once that answer was signed for`);
// Each answer tells the client how its payment traveled: inside the seal to a node that reads it there, in headers
// to one that does not.
const insideLines: string[] = [];
const stopInside = ibLogged(insideLines);
const insideAnswer = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-provider': nodes[1].pda.toBase58() }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hi.' }] }) });
await insideAnswer.text();
await sleep(200);
stopInside();
// A node's log goes to whoever hosts it (a platform's log service, the host of an enclave): the party the seal keeps
// the channel from. The line for an answer paid inside the seal names neither the channel nor its running total.
const servedInside = insideLines.find((l) => l.startsWith('served '));
const servedOld = oldLines.find((l) => l.startsWith('served '));
check('a node’s log keeps out what was paid inside the seal: no channel and no running total on that answer’s line, while an answer paid in headers still names its channel', !!servedInside && !!ibChannel && !servedInside.includes(ibChannel.slice(0, 6)) && !/owed/.test(servedInside) && !!servedOld && servedOld.includes(ibChannel.slice(0, 6)), `paid inside: ${servedInside?.replace(ibChannel.slice(0, 6), '<channel>') ?? 'no line'} · in headers: ${servedOld?.replace(ibChannel.slice(0, 6), '<channel>') ?? 'no line'}`);
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
// Every answer names the node that gave it, from its price list, streamed or not.
const streamedIb = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-provider': nodes[1].pda.toBase58() }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, stream: true, messages: [{ role: 'user', content: 'Say hi.' }] }) });
await streamedIb.text();
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
check('every answer names the node that gave it, streamed or not', insideAnswer.headers.get('x-orrery-provider-name') === 'Ironbridge Compute' && streamedIb.status === 200 && streamedIb.headers.get('x-orrery-provider-name') === 'Ironbridge Compute', `as JSON: ${insideAnswer.headers.get('x-orrery-provider-name') ?? 'not named'} · streamed: ${streamedIb.headers.get('x-orrery-provider-name') ?? 'not named'}`);
check('every answer says how its payment traveled: inside the seal, or in headers to an older node', insideAnswer.status === 200 && insideAnswer.headers.get('x-orrery-payment') === 'inside' && asOld.headers.get('x-orrery-payment') === 'headers', `to Ironbridge: ${insideAnswer.headers.get('x-orrery-payment') ?? 'not said'} · as an older node: ${asOld.headers.get('x-orrery-payment') ?? 'not said'}`);
// The operator's side of the same thing: how many answers this node was paid for inside the seal, and how many named
// their channel in headers its host could read (routers before 0.1.16, or this rig posing as one above).
const ibEarned = (await (await fetch(`http://127.0.0.1:${providerSpecs[1].port}/orrery/earnings?since=24h`, { headers: { 'x-orrery-console-key': ibKey } })).json()) as { total: { answers: number }; paidInside?: { answers: number; inside: number }; onChain?: { payouts: number; settled: string } | null };
const ibListing = decodeProvider((await conn.getAccountInfo(nodes[1].pda))!.data);
check('a node tells its operator what has already landed on chain: payouts to its wallet and the total settled, from its listing', !!ibEarned.onChain && ibEarned.onChain.payouts === Number(ibListing.redeems) && ibEarned.onChain.payouts >= 1 && ibEarned.onChain.settled === usd(ibListing.settled), `Ironbridge: ${ibEarned.onChain ? `${ibEarned.onChain.payouts} payout${ibEarned.onChain.payouts === 1 ? '' : 's'}, $${ibEarned.onChain.settled} settled` : 'not said'} · listing on chain: ${String(ibListing.redeems)} redeems, $${usd(ibListing.settled)}`);
check('a node tells its operator how many answers were paid inside the seal and how many named their channel in headers', !!ibEarned.paidInside && ibEarned.paidInside.answers === ibEarned.total.answers && ibEarned.paidInside.inside >= 2 && ibEarned.paidInside.inside < ibEarned.paidInside.answers, `Ironbridge, last 24h: ${ibEarned.paidInside ? `${ibEarned.paidInside.inside} of ${ibEarned.paidInside.answers} answers paid inside the seal` : 'not said'}`);
// A node that put 'payment inside' in its price list, whose hash is on chain, is kept to from a router's first request:
// a front that strips the flag, or hides the wire key, before this router ever reached the node gets nothing more.
wireTamperPort = providerSpecs[3].port;
wireTamper = 'strip';
const listedSight = new Registry(conn, { allowDev: true, measurements: [] });
await listedSight.refresh();
const haloStripped = listedSight.entries.get(nodes[3].pda.toBase58());
const haloStrippedInside = haloStripped?.wireInside === true && !!haloStripped.wire;
wireTamper = 'gone';
await listedSight.refreshWire(nodes[3].pda.toBase58());
const haloGone = { wire: !!listedSight.entries.get(nodes[3].pda.toBase58())?.wire, pinned: listedSight.pinned(nodes[3].pda.toBase58()) };
wireTamper = null;
wireTamperPort = providerSpecs[1].port;
check('a node that lists payment inside in its price list on chain is kept to from the first request: stripping the flag or hiding the key gets its front nothing more', haloStrippedInside && !haloGone.wire && haloGone.pinned, `Halo, met for the first time behind a front that strips the flag: ${haloStrippedInside ? 'payment inside' : 'payment in headers'} · with its key hidden: ${haloGone.pinned && !haloGone.wire ? 'nothing sent in the clear' : 'would go in the clear'}`);
// A node key with no SOL cannot pay a redeem's fee. The node says so, with the address to top up, instead of a bare
// chain error: to its operator it would otherwise look like the payments stopped.
const ironLines: string[] = [];
const ironLogBefore = iron.log;
iron.log = (l) => { ironLines.push(l); ironLogBefore(l); };
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
await (await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-provider': nodes[1].pda.toBase58() }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hi.' }] }) })).text();
await sleep(600);
const ironSol = await conn.getBalance(iron.node.publicKey);
await sendAndConfirmTransaction(conn, new Transaction().add(SystemProgram.transfer({ fromPubkey: iron.node.publicKey, toPubkey: admin.publicKey, lamports: ironSol - 5_000 })), [iron.node]);
// For this part Ironbridge has a notify webhook too: payouts that start failing are told to it once, not every round.
const IRON_HOOK = HOOK.replace('/hooks/kestrel', '/hooks/iron');
(iron as unknown as { notifyTo: string | null }).notifyTo = IRON_HOOK;
const brokeRedeemed = await iron.redeemDue(1n).catch(() => []);
const brokeAgain = await iron.redeemDue(1n).catch(() => []);
await sendAndConfirmTransaction(conn, new Transaction().add(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: iron.node.publicKey, lamports: ironSol })), [admin]);
iron.log = ironLogBefore;
const feeLine = ironLines.find((l) => /redeem failed/.test(l));
check('a node whose key cannot pay redeem fees says so, with the address to send SOL to, and that what was signed is safe', brokeRedeemed.length === 0 && !!feeLine && feeLine.includes(iron.node.publicKey.toBase58()) && /send a little SOL/.test(feeLine) && /safe/.test(feeLine), feeLine ? feeLine.replace(iron.node.publicKey.toBase58(), '<node key>').slice(0, 220) : 'no redeem was attempted');
// The failed round stays on the node's status and console, in the chain's words, until a round goes through.
const brokeStatus = (iron.status() as { payoutFailed?: { at: number; said: string } | null }).payoutFailed ?? null;
const brokeWaiting = iron.status().waiting;
for (let t = 0; t < 20 && !hooked.some((h) => h.path === '/hooks/iron'); t++) await sleep(150);
await sleep(300);
(iron as unknown as { notifyTo: string | null }).notifyTo = null;
const ironNotices = hooked.filter((h) => h.path === '/hooks/iron') as { path: string; body: { text?: string; content?: string; payoutFailed?: { node: string; at: string; said: string } } }[];
const ironConsole = await (await fetch(`http://127.0.0.1:${providerSpecs[1].port}/?key=${(iron as unknown as { consoleKey: () => string }).consoleKey()}`)).text();
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
// Before it runs out: a node whose key is down to its last fees says so once, after a payout that still went
// through, with about how many are left. A second payout under the line does not say it again.
const lowLines: string[] = [];
(iron as unknown as { notifyTo: string | null }).notifyTo = HOOK.replace('/hooks/kestrel', '/hooks/iron-low');
iron.log = (l) => { lowLines.push(l); ironLogBefore(l); };
const ironFull = await conn.getBalance(iron.node.publicKey);
const lowKeep = 1_000_000;
await sendAndConfirmTransaction(conn, new Transaction().add(SystemProgram.transfer({ fromPubkey: iron.node.publicKey, toPubkey: admin.publicKey, lamports: ironFull - lowKeep - 5_000 })), [iron.node]);
const askIron = async () => { await (await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-provider': nodes[1].pda.toBase58() }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hi.' }] }) })).text(); await sleep(600); for (const o of router.stats.all().values()) o.cooldownUntil = 0; };
await askIron();
const lowRedeemed = await iron.redeemDue(1n);
await askIron();
const lowAgain = await iron.redeemDue(1n);
await sendAndConfirmTransaction(conn, new Transaction().add(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: iron.node.publicKey, lamports: ironFull - lowKeep })), [admin]);
iron.log = ironLogBefore;
const lowSaid = lowLines.filter((l) => /running low/.test(l));
for (let t = 0; t < 20 && !hooked.some((h) => h.path === '/hooks/iron-low' && (h.body as { lowFees?: unknown }).lowFees); t++) await sleep(150);
await sleep(300);
(iron as unknown as { notifyTo: string | null }).notifyTo = null;
const lowNotices = hooked.filter((h) => h.path === '/hooks/iron-low' && (h.body as { lowFees?: unknown }).lowFees) as { body: { text?: string; lowFees?: { node: string; sol: string; payoutsLeft: number; nodeKey: string } } }[];
check('a node whose key is running low on SOL for redeem fees says so once, before it runs out, with about how many payouts are left', lowRedeemed.length >= 1 && lowAgain.length >= 1 && lowSaid.length === 1 && lowSaid[0].includes(iron.node.publicKey.toBase58()) && /about \d+ more payouts/.test(lowSaid[0]), `${lowRedeemed.length} + ${lowAgain.length} payouts at ${(lowKeep / 1e9).toFixed(4)} SOL · ${lowSaid.length} heads-up line${lowSaid.length === 1 ? '' : 's'}${lowSaid[0] ? `: ${lowSaid[0].replace(iron.node.publicKey.toBase58(), '<node key>').slice(0, 200)}` : ''}`);
const clearedStatus = (iron.status() as { payoutFailed?: { at: number; said: string } | null }).payoutFailed;
check('a node with a notify webhook is told once that its key is running low on SOL for payout fees, while payouts still go through',
  lowSaid.length === 1 && lowNotices.length === 1 && lowNotices[0].body.text === `${providerSpecs[1].name}: ${lowSaid[0]}` && lowNotices[0].body.lowFees?.nodeKey === iron.node.publicKey.toBase58()
  && (lowNotices[0].body.lowFees?.payoutsLeft ?? -1) > 0 && lowSaid[0].includes(`about ${lowNotices[0].body.lowFees?.payoutsLeft} more payouts`),
  `${lowNotices.length} notice${lowNotices.length === 1 ? '' : 's'} for 2 payouts under the line${lowNotices[0]?.body.lowFees ? `: ${lowNotices[0].body.lowFees.sol} SOL, about ${lowNotices[0].body.lowFees.payoutsLeft} payouts left` : ''}`);
// Kept for the media folder: what Ironbridge's console reads at this point (its status and the two tables it asks for),
// so a picture of the real console page can be drawn from real rehearsal numbers.
{
  const k = { headers: { 'x-orrery-console-key': ibKey } };
  const base = `http://127.0.0.1:${providerSpecs[1].port}`;
  const [earnings, books] = await Promise.all([fetch(`${base}/orrery/earnings?since=24h`, k).then((r) => r.json()).catch(() => null), fetch(`${base}/orrery/books?since=7d`, k).then((r) => r.json()).catch(() => null)]);
  writeFileSync(join(WORK, 'console-iron.json'), JSON.stringify({ status: iron.status(), earnings, books }, (_k, v) => (typeof v === 'bigint' ? v.toString() : v), 1));
}
check('a node whose payout round failed says so on its status and console, in the chain\'s words with what to do, until a round goes through',
  !!brokeStatus && /send a little SOL/.test(brokeStatus.said) && brokeStatus.said.includes(iron.node.publicKey.toBase58()) && Date.now() - brokeStatus.at < 600_000
  && ironConsole.includes('<p class="lede" id="failed" hidden></p>') && ironConsole.includes('const payoutFailedSentence=') && clearedStatus === null,
  brokeStatus ? `${(((await import('../src/provider/payouts.ts')) as unknown as { payoutFailedSentence?: (f: unknown) => string }).payoutFailedSentence?.(brokeStatus) ?? brokeStatus.said).replace(iron.node.publicKey.toBase58(), '<node key>').replace(/at \d\d:\d\d UTC/, 'at hh:mm UTC').slice(0, 150)} … then ${clearedStatus === null ? 'cleared by the next payout' : 'still shown after a payout'}` : 'nothing on the status');
// The notice is sent at the first failed round and says that round's time; the status keeps the latest round's, which
// is a minute later and can fall in the next minute. So the words are compared at the notice's own time.
const noticeAt = ironNotices[0]?.body.payoutFailed?.at ? Date.parse(String(ironNotices[0].body.payoutFailed.at)) : brokeStatus?.at;
const failSaid = ((await import('../src/provider/payouts.ts')) as unknown as { payoutFailedSentence?: (f: unknown) => string }).payoutFailedSentence?.(brokeStatus ? { ...brokeStatus, at: noticeAt } : brokeStatus) ?? '';
check('a node with a notify webhook is told once when payouts start failing, in the console\'s words, not again each round',
  brokeAgain.length === 0 && ironNotices.length === 1 && ironNotices[0].body.text === `${providerSpecs[1].name}: ${failSaid}` && ironNotices[0].body.content === ironNotices[0].body.text
  && ironNotices[0].body.payoutFailed?.node === providerSpecs[1].name && ironNotices[0].body.payoutFailed?.said === brokeStatus?.said,
  `${ironNotices.length} notice${ironNotices.length === 1 ? '' : 's'} for 2 failed rounds${ironNotices[0]?.body.text ? `: ${ironNotices[0].body.text.replace(iron.node.publicKey.toBase58(), '<node key>').slice(0, 110)}…` : ''}`);
// Kept for the media folder: the failed round as the node shows it, then the round after SOL came back. The node key is
// a rehearsal key, shortened anyway.
{
  const k = iron.node.publicKey.toBase58(), short = `${k.slice(0, 4)}…${k.slice(-4)}`;
  const sentence = (((await import('../src/provider/payouts.ts')) as unknown as { payoutFailedSentence?: (f: unknown) => string }).payoutFailedSentence?.(brokeStatus) ?? '');
  writeFileSync(join(WORK, 'payout-failed.json'), JSON.stringify({ node: 'Ironbridge Compute', waiting: brokeWaiting, failed: brokeStatus ? { at: brokeStatus.at, said: brokeStatus.said.replaceAll(k, short) } : null, sentence: sentence.replaceAll(k, short), next: (lowRedeemed as { channel: string; amount: bigint; tx: string }[]).map((r) => ({ channel: `${r.channel.slice(0, 6)}`, amount: r.amount.toString(), tx: r.tx })), cleared: clearedStatus === null }, null, 1));
}
// What the node's front saw, kept for the media folder: one request and its voucher hand-over each way.
const frontOf = (x: { url: string; body: string; headers?: Record<string, unknown> } | undefined) => x && ({ path: new URL(x.url).pathname, headers: Object.fromEntries(Object.entries(x.headers ?? {}).filter(([k]) => !['host', 'connection', 'accept', 'accept-language', 'sec-fetch-mode', 'accept-encoding', 'user-agent'].includes(k))), bodyBytes: x.body.length, bodyStart: x.body.slice(0, 96) });
await sleep(400);
const oldPay = proxied.slice(beforeOld).find((x) => x.url === `http://127.0.0.1:${providerSpecs[1].port}/orrery/voucher` && !x.body.startsWith('{"wire"'));
writeFileSync(join(WORK, 'front.json'), JSON.stringify({ channel: ibChannel, node: 'Ironbridge Compute', inside: { ask: frontOf(askIb.at(-1)), pay: frontOf(payIb.filter((x) => x.body.startsWith('{"wire"')).at(-1)) }, headers: { ask: frontOf(oldAsk), pay: frontOf(oldPay) } }, null, 1));
// The node's answer to a sealed voucher hand-over is sealed too. A running total in the clear would let its front
// chain one wallet's answers together (each total is the one before plus a price) and match them to redemptions on chain.
const sealedPays = payIb.filter((x) => x.body.startsWith('{"wire"'));
const totalsShown = sealedPays.filter((x) => /"(paid|owed)"/.test(x.answer ?? ''));
check('a node answers a sealed voucher hand-over sealed, so its front sees no running total of what the channel has paid', sealedPays.length >= 1 && sealedPays.every((x) => (x.answer ?? '').length > 0) && totalsShown.length === 0, `${sealedPays.length} sealed hand-overs to Ironbridge, ${totalsShown.length} answered with the total in the clear${totalsShown[0] ? `: ${(totalsShown[0].answer ?? '').slice(0, 60)}` : ''}`);
check('to a node that reads payment inside the seal, the proxy and the node’s own front see no channel; an older node still gets it as headers', !!ibChannel && askIb.length >= 2 && payIb.length >= 1 && named.length === 0 && asOld.status === 200 && oldAsk?.headers?.['x-orrery-channel'] === ibChannel, `${askIb.length} requests and ${payIb.length} voucher hand-overs to Ironbridge through the proxy, ${named.length} naming the channel · as an older node: ${asOld.status}, channel header ${oldAsk?.headers?.['x-orrery-channel'] === ibChannel ? 'sent' : 'missing'}`);
check('a request is the same length on the wire whatever the prompt’s length within a size class, so a proxy learns the class and not the prompt’s length', shortSent.length === 1 && longSent.length === 1 && shortSent[0] === longSent[0], `bodies the proxy carried: ${shortSent.join(',')} bytes for 'Say hi.', ${longSent.join(',')} bytes for a prompt of ${28 + 44 * 14} characters`);
// The far side of the proxy: the router asks a node what address it sees, shows it on its status, and stops sending
// when what the node saw is this computer's own public address. Loopback is never public, so the rig says it counts.
type FarSide = { checkProxy?: (own?: string[], counts?: (a: string) => boolean) => Promise<{ line: string; givenAway: string | null } | null> };
const farSide = router as unknown as FarSide;
const farSaid = (await farSide.checkProxy?.()) ?? null;
const farStatus = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { proxySeen?: { node: string | null; address: string | null; givenAway: string | null } | null };
const farLeak = (await farSide.checkProxy?.(['127.0.0.1'], () => true)) ?? null;
const { handle: mcpHandle } = await import('../src/mcp.ts');
const mcpStatusText = async () => ((await mcpHandle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'status', arguments: {} } }, ROUTER, fetch as never, '0')) as { result: { content: { text: string }[] } }).result.content[0].text;
const mcpLeak = await mcpStatusText();
const tripsBeforeLeak = router.trips.length;
const leakAsk = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hello.' }] }) });
const leakSaid = ((await leakAsk.json()) as { error?: { code?: string } }).error?.code;
const leakPaid = router.trips.length - tripsBeforeLeak;
await farSide.checkProxy?.();
const mcpBack = await mcpStatusText();
const afterLeak = await ask('llama-3.3-70b');
check('behind a proxy the router asks a node what address it sees and shows it; when the node saw this computer’s own address the router stops sending, and starts again once it does not', !!farSaid && farSaid.givenAway === null && /sees 127\.0\.0\.1/.test(farSaid.line) && farStatus.proxySeen?.address === '127.0.0.1' && !!farStatus.proxySeen?.node && farLeak?.givenAway === '127.0.0.1' && leakAsk.status === 503 && leakSaid === 'proxy_gives_address_away' && leakPaid === 0 && afterLeak.status === 200, farSaid ? `${farSaid.line} · told the node saw its own address: ${leakAsk.status} ${leakSaid}, ${leakPaid} paid · asked again: ${afterLeak.status}` : 'the router has no far-side check');
const proxyLine = (t: string) => t.split('\n').find((l) => l.startsWith('leaving this computer:')) ?? 'no such line';
check('an agent asking the MCP status tool is told how its requests leave this computer: the proxy, what a node sees, and when the router has stopped', /through the proxy at 127\.0\.0\.1:\d+; \S.* sees 127\.0\.0\.1$/.test(proxyLine(mcpBack)) && /this computer’s own address/.test(proxyLine(mcpLeak)), `${proxyLine(mcpBack)} · while a node saw this computer: ${proxyLine(mcpLeak)}`);
// A node that restarts is away for a second or two. A request that arrives in that gap, and has no other node to go
// to, waits a moment and goes round again; before, it failed at once and the node was then refused for 15 seconds more.
setNodeProxy(null);
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
const restarting = nodes[1] as unknown as { server: { closeAllConnections(): void } | null; close(): Promise<void>; listen(): Promise<unknown> };
restarting.server?.closeAllConnections();
await restarting.close();
setTimeout(() => void restarting.listen(), 1_200);
const tripsBeforeGap = router.trips.length;
const gapAt = Date.now();
const acrossGap = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-provider': nodes[1].pda.toBase58() }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hello.' }] }) });
const acrossBody = await acrossGap.text();
const gapMs = Date.now() - gapAt;
await sleep(1_300);
const afterGap = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-provider': nodes[1].pda.toBase58() }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hello.' }] }) });
await afterGap.text();
check('a node that is away for a second costs the caller a short wait, not an error, and is not refused afterwards', acrossGap.status === 200 && gapMs >= 1_000 && gapMs < 9_000 && afterGap.status === 200 && router.trips.length === tripsBeforeGap + 2, `the only node asked for was away for 1.2 s: ${acrossGap.status} after ${gapMs} ms${acrossGap.status === 200 ? '' : ` (${acrossBody.slice(0, 110)})`} · the next request: ${afterGap.status}`);
// The same gap, but the agent says how long it will wait: 0 fails at once (it has somewhere else to go), and a value
// that is not a number of seconds is refused before anything is sent.
await restarting.close();
setTimeout(() => void restarting.listen(), 1_200);
const quickAt = Date.now();
const quick = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-provider': nodes[1].pda.toBase58(), 'x-orrery-patience': '0' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hello.' }] }) });
await quick.text();
const quickMs = Date.now() - quickAt;
const silly = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-patience': 'forever' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hello.' }] }) });
const sillySaid = ((await silly.json()) as { error?: { code?: string; message?: string } }).error;
await sleep(1_400);
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
check('an agent sets its own patience per request: x-orrery-patience: 0 fails at once, and a value that is not seconds is refused', quick.status === 502 && quickMs < 800 && silly.status === 400 && sillySaid?.code === 'bad_request' && /x-orrery-patience/.test(sillySaid?.message ?? ''), `patience 0 with the node away: ${quick.status} after ${quickMs} ms · 'forever': ${silly.status} ${sillySaid?.code ?? ''}`);
setNodeProxy(parseProxy(`127.0.0.1:${(recorder.address() as { port: number }).port}`));
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
// Stopping cleanly: right after an answer the voucher for it is still on its way. A router told to stop hands it over
// first; one that just went away would leave the node owed for an answer it holds no signature for.
slowVouchers = true;
await ask('llama-3.3-70b');
const lastPaid = router.trips[router.trips.length - 1];
const paidNode = nodes.findIndex((n) => n.pda.toBase58() === lastPaid.provider);
const stands = async () => (await (await fetch(`http://127.0.0.1:${providerSpecs[paidNode].port}/orrery/channel?address=${channels.get(lastPaid.provider)!.channel}`)).json()) as { paid: string; owed: string };
const onItsWay = await stands();
const stillOut = await (router as unknown as { drain?: (ms?: number) => Promise<number> }).drain?.(5_000);
const handedOver = await stands();
slowVouchers = false;
check('a router told to stop first hands over the vouchers still on their way, so no node is left owed for an answer it holds no signature for', stillOut === 0 && BigInt(onItsWay.owed) > BigInt(onItsWay.paid) && BigInt(handedOver.owed) === BigInt(handedOver.paid), `right after the answer ${nameOf(lastPaid.provider)} was owed ${onItsWay.owed} and held a voucher for ${onItsWay.paid}; ${stillOut === undefined ? 'this router cannot drain' : `after draining: owed ${handedOver.owed}, holds ${handedOver.paid}`}`);
await new Promise<void>((done) => { recorder.closeAllConnections(); recorder.close(() => done()); });
const tripsWithProxy = router.trips.length;
const proxyGone = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hi.' }] }) });
await proxyGone.text();
const rpcGone = await proxiedRpc.getSlot().then(() => 'answered', () => 'refused');
setNodeProxy(null);
for (const o of router.stats.all().values()) o.cooldownUntil = 0;
// Every request that no node answered is in the router's own log of them, and orrery spend says how many and that
// nothing was signed or paid for them.
{
  const { readUnanswered } = await import('../src/spend.ts') as unknown as { readUnanswered?: (p: string) => { at: number; model: string; asked: number }[] };
  const unanswered = readUnanswered?.(join(WORK, 'home/router/unanswered.jsonl')) ?? [];
  const asked = unanswered.reduce((a, u) => a + u.asked, 0);
  const unOut = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'spend', '--since', '7d'], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  const unLine = unOut.split('\n').find((l) => /got no answer/.test(l)) ?? '';
  // An agent asking orrery mcp for status is told the same, from a fresh mcp process now that there are some.
  const mcp2 = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'mcp', '--router', ROUTER], { stdio: ['pipe', 'pipe', 'ignore'] });
  const out2: Record<number, { result?: { content?: { text?: string }[] } }> = {};
  let buf2 = '';
  mcp2.stdout!.on('data', (c) => { buf2 += c; let i; while ((i = buf2.indexOf('\n')) >= 0) { const line = buf2.slice(0, i); buf2 = buf2.slice(i + 1); try { const m = JSON.parse(line) as { id?: number }; if (typeof m.id === 'number') out2[m.id] = m as never; } catch { /* not a message */ } } });
  mcp2.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'rehearsal', version: '0' } } })}\n${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'status', arguments: {} } })}\n`);
  for (let i = 0; i < 75 && !out2[2]; i++) await sleep(200);
  mcp2.kill();
  const mcpUnLine = (out2[2]?.result?.content?.[0]?.text ?? '').split('\n').find((l) => /got no answer/.test(l)) ?? '';
  // orrery doctor's paid line says the same, beside what was paid.
  const docUnPaid = (await doctor({ rpc: RPC, mint: usdc, wallet: user.publicKey, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'paid')?.detail ?? '';
  // And what the router keeps on this computer: the counts are the files' own, and none of them holds a prompt.
  const routerDir = join(WORK, 'home/router');
  const keptSaid = (await doctor({ rpc: RPC, mint: usdc, wallet: user.publicKey, router: ROUTER, deposit: USD, routerHome: routerDir } as Parameters<typeof doctor>[0])).find((l) => l.what === 'kept here')?.detail ?? '';
  const keptTrips = readTrips(join(routerDir, 'trips.jsonl')).length;
  check('orrery doctor says what the router keeps on this computer, counted from its own files, and that no prompt or answer is in it', keptSaid.startsWith(`${routerDir}: ${keptTrips.toLocaleString('en-US')} answers, ${unanswered.length} unanswered requests, a record of `) && keptSaid.endsWith(' · models, token counts, prices and timings, never a prompt or an answer'),
    keptSaid.replace(routerDir, '<router home>').slice(0, 170) || 'no such line in doctor');
  // The router's console says the same under its 24-hour spend: the page carries the note, and what it writes there
  // from this router's /orrery/spend ends with that line.
  const consoleNow = await (await fetch(`${ROUTER}/`)).text();
  const spendNow = await (await fetch(`${ROUTER}/orrery/spend?since=24h&by=model`)).json();
  const consoleMod = await import('../src/router/console.ts') as unknown as { spendNotes?: (sp: unknown) => string };
  const consoleNote = consoleMod.spendNotes?.(spendNow) ?? '';
  check('the router console says under its spend how many requests no node answered, and that nothing was paid for them', consoleNow.includes('id="spendnote"') && consoleNow.includes('const spendNotes=') && consoleNote.endsWith(unLine), consoleNote.slice(-140) || 'no note');
  check('orrery doctor’s paid line says how many requests no node answered, and that nothing was paid for them', unLine.length > 0 && docUnPaid.endsWith(` · ${unLine}`), docUnPaid.slice(-150) || 'no paid line');
  check('an agent is told through orrery mcp how many requests no node answered, and that nothing was paid for them', unanswered.length >= 2 && mcpUnLine === unLine,
    mcpUnLine || 'no such line in the status tool');
  check('orrery spend says how many requests no node answered, from the router’s own log of them, and that nothing was paid for them', unanswered.length >= 2 && unLine === `${unanswered.length} requests got no answer from any node asked${asked > unanswered.length ? ` (${asked} nodes asked in all)` : ''}; nothing was signed or paid for them.`,
    `${unanswered.length} logged · ${unLine || 'no line in orrery spend'}`);
}
check('when no node could answer, the refusal tells the client when to ask again, in the header its SDK already reads', proxyGone.status === 502 && proxyGone.headers.get('retry-after') === '3', `${proxyGone.status} with retry-after: ${proxyGone.headers.get('retry-after')}`);
check('with a proxy set the router reaches nodes only through it: the proxy carries a request it cannot read, and with the proxy gone the request fails instead of going out directly',
  throughProxy.status === 200 && throughProxy.content.length > 20 && tripsAfterThrough === tripsBeforeProxy + 1 && proxyCarried.length >= 1 && proxyCarried.every((x) => x.body.length > 100) && !proxyRead
  && proxyGone.status >= 500 && router.trips.length === tripsWithProxy && /^127\.0\.0\.1:\d+$/.test(statusWithProxy.proxy ?? ''),
  `${proxyCarried.length} request${proxyCarried.length === 1 ? '' : 's'} to a node through the proxy, ${proxyCarried[0]?.body.length ?? 0} sealed bytes for the prompt (${nameOf(proxyTrip?.provider ?? null)}); proxy gone → ${proxyGone.status}`);
check('the Solana RPC goes through the same proxy: reads, and a transaction sent and confirmed by asking for its status with no websocket; with the proxy gone the RPC is not reached',
  proxiedAfter === proxiedBalance + 1_000 && !proxiedTransfer.startsWith('failed') && rpcCalls.includes('sendTransaction') && rpcCalls.includes('getSignatureStatuses') && rpcCalls.includes('getBalance') && rpcGone === 'refused',
  `${rpcCalls.length} RPC calls through the proxy (${[...new Set(rpcCalls)].join(', ')}); proxy gone → ${rpcGone}${proxiedTransfer.startsWith('failed') ? ` · ${proxiedTransfer}` : ''}`);

// The whole path of a new operator, with the real CLI in a home folder that has never seen Orrery or the Solana
// tools: a wallet, a config, one transaction, a running node, and a router that never heard of it paying it.
const walkHome = join(WORK, 'walk-in');
mkdirSync(walkHome, { recursive: true });
const walkEnv = Object.fromEntries(Object.entries({ ...process.env, ORRERY_HOME: join(walkHome, '.orrery'), HOME: walkHome }).filter(([k]) => k !== 'ORRERY_WALLET')) as NodeJS.ProcessEnv;
const walkRun = (args: string[], extraEnv: NodeJS.ProcessEnv = {}) => new Promise<{ code: number | null; text: string; ms: number }>((done) => { const t0 = Date.now(); let text = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), ...args], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...walkEnv, ...extraEnv } }); pc.stdout!.on('data', (c) => (text += c)); pc.stderr!.on('data', (c) => (text += c)); pc.on('exit', (code) => done({ code, text: text.split('\n').filter((l) => !l.startsWith('bigint:')).join('\n'), ms: Date.now() - t0 })); });
const walkCfg = join(walkHome, 'provider.json');
let walkKey: string | undefined;
const walkKey0 = () => walkKey;
const walk1 = await walkRun(['wallet', 'new']);
const walkWallet = /address {2}(\S+)/.exec(walk1.text)?.[1];
// The one deposit an operator makes. Here it is an airdrop; on mainnet it is a withdrawal from wherever their SOL is.
if (walkWallet) await fund(new PublicKey(walkWallet), 1);
const walk2 = await walkRun(['provider', 'init', '--offline', '--upstream', 'http://127.0.0.1:19102/v1', '--name', 'Walk-in Node', '--public-url', 'http://127.0.0.1:17288', '--rpc', RPC, '--out', walkCfg]);
// The draft is written for mainnet. The rehearsal points it at its own validator, its own USDC and a free port, and
// edits nothing else: the wallet, the models, the prices and the data folder are as init wrote them.
if (existsSync(walkCfg)) writeFileSync(walkCfg, JSON.stringify({ ...(JSON.parse(readFileSync(walkCfg, 'utf8')) as object), rpcUrl: RPC, settleMint: usdc.toBase58(), listen: 17288 }, null, 2));
const walk3 = await walkRun(['provider', 'register', '--config', walkCfg, '--rpc', RPC, '--fund-key']);
walkKey = /to the node’s key (\S+) /.exec(walk3.text)?.[1];
let walkStarted = '';
const walkT0 = Date.now();
const walkNode = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'start', '--config', walkCfg, '--rpc', RPC], { stdio: ['ignore', 'pipe', 'pipe'], env: walkEnv });
walkNode.stdout!.on('data', (c) => (walkStarted += c));
walkNode.stderr!.on('data', (c) => (walkStarted += c));
for (let i = 0; i < 150 && !/\n(next|ready)[: ]/.test(`\n${walkStarted}`); i++) await sleep(200);
const walkStartMs = Date.now() - walkT0;
const walkSaid = walkStarted.split('\n').find((l) => /^(next|ready)/.test(l)) ?? 'started without a word about what is left';
// A provider command pointed at a file that is not there, or at one a hand edit broke, says so and what to do, not
// Node's ENOENT or the JSON parser on its own, and exits 1.
const brokenCfg = join(walkHome, 'broken-provider.json');
writeFileSync(brokenCfg, readFileSync(walkCfg, 'utf8').replace(/"listen": (\d+)/, '"listen": $1,,'));
const walkNoCfg = await walkRun(['provider', 'status', '--config', join(walkHome, 'no-such-provider.json')]);
const walkBadCfg = await walkRun(['provider', 'status', '--config', brokenCfg]);
check('a provider command with a missing or broken provider.json says which and what to do, and exits 1',
  walkNoCfg.code === 1 && walkNoCfg.text.includes('there is no ') && walkNoCfg.text.includes('Write one with: ') && !walkNoCfg.text.includes('ENOENT')
  && walkBadCfg.code === 1 && walkBadCfg.text.includes('broken-provider.json is not valid JSON: ') && walkBadCfg.text.includes('provider init --force') && !/\n\s+at /.test(walkNoCfg.text + walkBadCfg.text),
  `${walkNoCfg.text.trim().split('\n').at(-1)?.replace(walkHome, '<home>').slice(0, 90) ?? ''} · ${walkBadCfg.text.trim().split('\n').at(-1)?.slice(0, 100) ?? ''}`);
// provider init given a model server's address without /v1 finds it under /v1 and writes that: a server here answers
// only /v1/models, as vLLM and Ollama's OpenAI API do.
{
  const v1Only = createHttpServer((req, res) => (req.url === '/v1/models' ? res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: [{ id: 'llama-3.3-70b' }] })) : res.writeHead(404).end()));
  await new Promise<void>((done) => v1Only.listen(0, '127.0.0.1', () => done()));
  const base = `http://127.0.0.1:${(v1Only.address() as { port: number }).port}`;
  const v1Cfg = join(walkHome, 'no-v1-provider.json');
  const noV1 = await walkRun(['provider', 'init', '--offline', '--upstream', base, '--out', v1Cfg]);
  v1Only.close();
  const wrote = existsSync(v1Cfg) ? (JSON.parse(readFileSync(v1Cfg, 'utf8')) as { upstream?: { baseUrl?: string } }).upstream?.baseUrl : undefined;
  check('provider init given a model server without /v1 finds it under /v1 and writes that address',
    noV1.code === 0 && wrote === `${base}/v1` && noV1.text.includes(`found your server at ${base}/v1 with 1 model`),
    `exit ${noV1.code} · wrote ${wrote?.replace(base, '<server>') ?? 'nothing'} · ${(noV1.text.split('\n').find((l) => l.startsWith('found') || l.startsWith('no model')) ?? '').replace(base, '<server>').slice(0, 90)}`);
}
// A mistyped command is answered with the nearest one and exit 1, not the whole help; a mistyped provider command
// is said before provider.json is read.
{
  const typo = await walkRun(['provder', 'status']);
  const subTypo = await walkRun(['provider', 'strat', '--config', join(walkHome, 'no-such-provider.json')]);
  check('a mistyped command is answered with the nearest command, before anything else, and exits 1',
    typo.code === 1 && typo.text.trim() === 'there is no orrery provder. Did you mean orrery provider? orrery --help lists every command'
    && subTypo.code === 1 && subTypo.text.trim() === 'there is no orrery provider strat. Did you mean orrery provider start? orrery --help lists every command',
    `${typo.code}: ${typo.text.trim().split('\n')[0].slice(0, 70)} · ${subTypo.code}: ${subTypo.text.trim().split('\n')[0].slice(0, 70)}`);
}
// orrery --version prints the release, one line, and nothing else.
{
  const pkgVersion = (JSON.parse(readFileSync(join(ROOT, 'node/package.json'), 'utf8')) as { version: string }).version;
  const asked = await Promise.all([walkRun(['--version']), walkRun(['-v']), walkRun(['version'])]);
  check('orrery --version (and -v, version) prints the release in one line, not the help',
    asked.every((a) => a.code === 0 && a.text.trim() === `orrery-node ${pkgVersion}`),
    asked.map((a) => `${a.code}: ${a.text.trim().split('\n')[0].slice(0, 40)}${a.text.trim().includes('\n') ? ' …' : ''}`).join(' · '));
}
// A wallet file that is not there, or is not a keypair, is said with what to do, and the command exits 1.
const brokenWallet = join(walkHome, 'not-a-wallet.json');
writeFileSync(brokenWallet, JSON.stringify({ secretKey: 'nope' }));
const walkNoWallet = await walkRun(['doctor', '--wallet', join(walkHome, 'no-such-wallet.json'), '--rpc', RPC, '--mint', usdc.toBase58(), '--router', 'http://127.0.0.1:17996']);
const walkBadWallet = await walkRun(['wallet', 'address', '--wallet', brokenWallet]);
check('a missing or malformed wallet file is said with what to do, not ENOENT or a key error, and exits 1',
  walkNoWallet.code === 1 && walkNoWallet.text.includes('there is no keypair file at ') && walkNoWallet.text.includes('wallet new') && !walkNoWallet.text.includes('ENOENT')
  && walkBadWallet.code === 1 && walkBadWallet.text.includes('is not a Solana keypair file: one is a JSON list of 64 numbers'),
  `${walkNoWallet.text.trim().split('\n').at(-1)?.replace(walkHome, '<home>').slice(0, 80) ?? ''} · ${walkBadWallet.text.trim().split('\n').at(-1)?.replace(walkHome, '<home>').slice(0, 80) ?? ''}`);
// Started a second time while the first is still running, the node says the port is taken and what to do, in words
// and not as a stack trace, and exits.
const walkTwice = await walkRun(['provider', 'start', '--config', walkCfg, '--rpc', RPC]);
check('a node started twice says its port is already in use and what to do, not a stack trace, and exits 1',
  walkTwice.code === 1 && walkTwice.text.includes('port 17288 on 0.0.0.0 is already in use, most likely by this node from an earlier start') && !/\n\s+at /.test(walkTwice.text),
  `exit ${walkTwice.code} · ${walkTwice.text.trim().split('\n').at(-1)?.slice(0, 120) ?? 'nothing said'}`);
// A router that has never heard of this node reads the chain again and is asked for a model only this node lists.
await registry.refresh();
const walkListing = walkWallet ? pda.provider(new PublicKey(walkWallet)).toBase58() : '';
const walkAskT0 = Date.now();
const walkAsk = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'llama3.1-8b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hi.' }] }) });
const walkAnswer = await walkAsk.text();
const walkAskMs = Date.now() - walkAskT0;
const walkCost = walkAsk.headers.get('x-orrery-cost');
await sleep(600); // the voucher for that answer follows it
// Before its first payout the node says what that payout costs it: the wallet `orrery wallet new` made has no USDC account.
const walk4 = await walkRun(['provider', 'check', '--json', '--config', walkCfg, '--rpc', RPC]);
const walkKeyLine = ((): { ok: boolean | null; detail: string } | undefined => { try { return (JSON.parse(walk4.text.slice(walk4.text.indexOf('['))) as { what: string; ok: boolean | null; detail: string }[]).find((l) => l.what === 'node key'); } catch { return undefined; } })();
// provider check asks the running node which release it is and sets it beside the newest on npm.
const walkVersionLine = ((): { ok: boolean | null; detail: string } | undefined => { try { return (JSON.parse(walk4.text.slice(walk4.text.indexOf('['))) as { what: string; ok: boolean | null; detail: string }[]).find((l) => l.what === 'version'); } catch { return undefined; } })();
const runningVersion = (JSON.parse(readFileSync(join(ROOT, 'node/package.json'), 'utf8')) as { version: string }).version;
check('provider check says which release the running node is, beside the newest on npm',
  !!walkVersionLine && walkVersionLine.detail.startsWith(`the running node is ${runningVersion}`) && /(the latest on npm|ahead of npm|is on npm: stop it and start it again|npm did not answer)/.test(walkVersionLine.detail),
  walkVersionLine?.detail ?? 'no version line');
const walkUsdcBefore = walkWallet ? await conn.getAccountInfo(pda.ata(new PublicKey(walkWallet), usdc)) : null;
// A key that holds fee money but not the rent of that account: the first payout fails, and the node says why.
const walkNodeKey = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(join(walkHome, '.orrery', 'provider', 'node.json'), 'utf8'))));
const walkKeyHad = await conn.getBalance(walkNodeKey.publicKey);
await sendAndConfirmTransaction(conn, new Transaction().add(SystemProgram.transfer({ fromPubkey: walkNodeKey.publicKey, toPubkey: admin.publicKey, lamports: walkKeyHad - 1_000_000 - 5_000 })), [walkNodeKey]);
const walkShort = await walkRun(['provider', 'redeem', '--config', walkCfg, '--rpc', RPC]);
const walkShortAccount = walkWallet ? await conn.getAccountInfo(pda.ata(new PublicKey(walkWallet), usdc)) : null;
const walkShortLine = walkShort.text.split('\n').find((l) => l.startsWith('redeem failed')) ?? '';
check('a first payout the node key cannot cover, because it also opens the wallet’s USDC account, fails in plain words: what it takes, what the key has, and that what routers signed is safe',
  !walkShortAccount && /the first payout also opens your wallet’s USDC account, which takes about 0\.00\d+ SOL from the node key, and it has 0\.0010 SOL/.test(walkShortLine) && /What routers signed is safe/.test(walkShortLine),
  (walkShortLine || walkShort.text.trim().split('\n').slice(-1)[0] || 'no line').replace(/[1-9A-HJ-NP-Za-km-z]{43,88}/g, '<…>').replace(/^.*?; /, '… ').slice(0, 150));
// orrery provider redeem says the round failed and why, and exits 1: before, it printed 'nothing to redeem'.
const walkShortLast = walkShort.text.trim().split('\n').at(-1) ?? '';
check('orrery provider redeem says a refused payout round failed, and why, with exit code 1, never that there was nothing to redeem',
  walkShort.code === 1 && walkShortLast.startsWith('The last payout round, at ') && /first payout also opens your wallet’s USDC account/.test(walkShortLast) && !/nothing to redeem/.test(walkShort.text),
  `exit ${walkShort.code}: ${walkShortLast.replace(/[1-9A-HJ-NP-Za-km-z]{43,88}/g, '<…>').replace(/at \d\d:\d\d UTC/, 'at hh:mm UTC').slice(0, 120)}`);
// Topped back up to what --fund-key sent, and the payout goes through.
await sendAndConfirmTransaction(conn, new Transaction().add(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: walkNodeKey.publicKey, lamports: walkKeyHad - (await conn.getBalance(walkNodeKey.publicKey)) })), [admin]);
const walkKeyBefore = walkKey0() ? await conn.getBalance(new PublicKey(walkKey0()!)) : 0;
const walkRedeem = await walkRun(['provider', 'redeem', '--config', walkCfg, '--rpc', RPC]);
const walkUsdc = walkWallet ? await conn.getTokenAccountBalance(pda.ata(new PublicKey(walkWallet), usdc)).then((b) => b.value.amount, () => null) : null;
// And once it goes through it says each channel, the total, the wallet it went to and the transaction to check.
const walkRedeemLast = walkRedeem.text.split('\n').find((l) => /^\$\d+\.\d{6} to your wallet /.test(l)) ?? '';
check('orrery provider redeem says what it paid out, to which wallet, in how many transactions, and how to check them against the chain',
  walkRedeem.code === 0 && !!walkWallet && walkUsdc !== null && walkRedeemLast === `$${usd(BigInt(walkUsdc))} to your wallet ${walkWallet} in 1 transaction; orrery provider payouts checks it against the chain`,
  walkRedeemLast.replace(/[1-9A-HJ-NP-Za-km-z]{43,88}/g, '<…>').slice(0, 120) || 'nothing said');
const walkKeyAfter = walkKey0() ? await conn.getBalance(new PublicKey(walkKey0()!)) : 0;
const walk5 = await walkRun(['provider', 'earnings', '--config', walkCfg, '--rpc', RPC]);
walkNode.kill();
// What --fund-key put on the key, read before the first payout spent any of it.
const walkKeyLamports = walkKey ? walkKeyBefore : -1;
const walkMask = (t: string) => t.split(walkHome).join('~').replace(/[1-9A-HJ-NP-Za-km-z]{43,88}/g, '<…>').trim().split('\n');
writeFileSync(join(WORK, 'walk-in.json'), JSON.stringify({
  steps: [
    { typed: 'orrery wallet new', ms: walk1.ms, exit: walk1.code, said: walkMask(walk1.text) },
    { typed: 'orrery provider init', ms: walk2.ms, exit: walk2.code, said: walkMask(walk2.text) },
    { typed: 'orrery provider register --config provider.json --fund-key', ms: walk3.ms, exit: walk3.code, said: walkMask(walk3.text) },
    { typed: 'orrery provider start --config provider.json', ms: walkStartMs, said: walkMask(walkStarted) },
  ],
  firstPaidAnswer: { status: walkAsk.status, ms: walkAskMs, cost: walkCost, node: walkAsk.headers.get('x-orrery-provider-name'), found: walkAsk.headers.get('x-orrery-provider') === walkListing },
  firstPayout: { usdcAccountBefore: !!walkUsdcBefore, walletUsdcUnitsAfter: walkUsdc, nodeKeyPaidLamports: walkKeyBefore - walkKeyAfter, said: walkMask(walkRedeem.text), checkSaid: walkKeyLine?.detail.replace(/[1-9A-HJ-NP-Za-km-z]{43,44}/g, '<…>') ?? null },
  earnings: walkMask(walk5.text), nodeKeyLamports: walkKeyLamports, machineMs: walk1.ms + walk2.ms + walk3.ms + walkStartMs + walkAskMs,
}, null, 1));
check('the first payout lands in a wallet that never made a USDC account: the node’s key opens it, and the node says so before it pays',
  !walkUsdcBefore && walkRedeem.code === 0 && walkUsdc !== null && Number(walkUsdc) === Math.round(Number(walkCost) * 1e6) && walkKeyBefore - walkKeyAfter > 2_000_000 && /first payout also opens your wallet’s USDC account/.test(walkKeyLine?.detail ?? '') && /sent 0\.0100 SOL .*the first also opens your wallet’s USDC account/.test(walk3.text),
  `USDC account before: ${walkUsdcBefore ? 'yes' : 'none'} · redeem ${walkRedeem.code}: ${walkRedeem.text.trim().split('\n')[0]?.replace(/[1-9A-HJ-NP-Za-km-z]{43,44}/g, '<…>').slice(0, 50)} · wallet now holds ${walkUsdc ?? 'nothing'} units · the key paid ${((walkKeyBefore - walkKeyAfter) / 1e9).toFixed(6)} SOL · check said: ${(walkKeyLine?.detail ?? 'no node key line').replace(/[1-9A-HJ-NP-Za-km-z]{43,44}/g, '<…>').slice(0, 90)}`);
check('provider init asks only for what is still missing: the public address given to it is not asked for again', walk2.text.includes('1. check your prices in') && !walk2.text.includes('set publicUrl'), (walk2.text.split('\n').find((l) => /^ {2}1\. /.test(l)) ?? 'no first step').trim().replace(walkHome, '~').slice(0, 120));
// The same operator running the node in Docker: the wallet stays out of the container, its address goes in.
const walkCompose = join(walkHome, 'docker-compose.yml');
const walkComposed = await walkRun(['provider', 'compose', '--config', walkCfg, '--out', walkCompose, '--force']);
const walkComposeText = existsSync(walkCompose) ? readFileSync(walkCompose, 'utf8') : '';
check('provider compose gives a container node its wallet’s address, so a config that names only a wallet file still finds its listing there', walkComposed.code === 0 && walkComposeText.includes(`ORRERY_AUTHORITY=${walkWallet}`) && !walkComposeText.includes('wallet.json:'), `${walkComposeText.includes('ORRERY_AUTHORITY=') ? 'ORRERY_AUTHORITY=<the wallet’s address>' : 'no address for the node'} · wallet file mounted: ${walkComposeText.includes('wallet.json:') ? 'yes' : 'no'}`);
// A node that knows its wallet only by address (a container, a cold wallet) sends the register step to where the wallet is.
const awayCfg = join(walkHome, 'provider-away.json');
writeFileSync(awayCfg, JSON.stringify({ ...(JSON.parse(readFileSync(walkCfg, 'utf8')) as object), wallet: join(walkHome, 'not-here', 'wallet.json'), dataDir: join(walkHome, 'away-data') }, null, 2));
const awayAddress = Keypair.generate().publicKey.toBase58();
const awayCheck = await new Promise<string>((done) => { let text = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'check', '--config', awayCfg, '--rpc', RPC], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...walkEnv, ORRERY_AUTHORITY: awayAddress } }); pc.stdout!.on('data', (c) => (text += c)); pc.stderr!.on('data', (c) => (text += c)); pc.on('exit', () => done(text)); });
const awayNext = awayCheck.split('\n').find((l) => l.startsWith('next:')) ?? '';
// A model server that says how much context it serves (vLLM's max_model_len, here 8,192): init lists that, and a
// provider.json that lists more is caught by provider check before routers send it requests that fail.
const ctxMock = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/devtools/mock-upstream.ts'), '19109', '5', 'served-context'], { stdio: 'ignore', env: { ...process.env, MOCK_MODELS: 'Qwen/Qwen3-32B', MOCK_MAX_MODEL_LEN: '8192' } });
procs.push(ctxMock);
await sleep(1_200);
// provider init takes the payout webhook at the start: it writes notify into provider.json and says where notices go;
// an address that is not http(s) stops it before anything is written.
const hookCfgPath = join(walkHome, 'provider-notify.json'), badHookPath = join(walkHome, 'provider-badhook.json');
const hookInit = await walkRun(['provider', 'init', '--offline', '--upstream', 'http://127.0.0.1:19109/v1', '--out', hookCfgPath, '--notify', 'http://127.0.0.1:9/hooks/init']);
const badHook = await walkRun(['provider', 'init', '--offline', '--upstream', 'http://127.0.0.1:19109/v1', '--out', badHookPath, '--notify', 'ftp://hooks.example.com/x']);
const hookCfg = existsSync(hookCfgPath) ? JSON.parse(readFileSync(hookCfgPath, 'utf8')) as { notify?: { url?: string } } : null;
check('orrery provider init takes a payout webhook with --notify and writes it into provider.json, and refuses one that is not http(s)',
  hookInit.code === 0 && hookCfg?.notify?.url === 'http://127.0.0.1:9/hooks/init' && hookInit.text.includes("payout notices: each payout's arrival") && hookInit.text.includes('go to 127.0.0.1:9;')
  && badHook.code !== 0 && badHook.text.includes('must start with https:// or http://') && !existsSync(badHookPath),
  `${hookCfg?.notify?.url ?? 'no notify written'} · bad address: exit ${badHook.code}, ${existsSync(badHookPath) ? 'file written' : 'nothing written'}`);
// Every node provider init drafts carries holder prices, the seed node's tiers, and init says so; --no-holder-prices
// leaves them out. The tiers pass the same check the node runs on its price list before it lists.
{
  const plainPath = join(walkHome, 'provider-noholder.json');
  const plain = await walkRun(['provider', 'init', '--offline', '--upstream', 'http://127.0.0.1:19109/v1', '--out', plainPath, '--no-holder-prices']);
  const drafted = hookCfg as { holder?: { tiers: { share: number; off: number }[] } } | null;
  const plainCfg = existsSync(plainPath) ? JSON.parse(readFileSync(plainPath, 'utf8')) as { holder?: unknown } : null;
  const { checkTiers } = await import('../src/holder.ts') as { checkTiers: (t: unknown) => unknown };
  const tiersOk = (() => { try { checkTiers(drafted?.holder?.tiers); return true; } catch { return false; } })();
  const said = hookInit.text.split('\n').find((l) => l.startsWith('holder prices: ')) ?? '';
  check('orrery provider init gives a new node holder prices, the seed node’s tiers with a smaller one below them, and --no-holder-prices leaves them out',
    JSON.stringify(drafted?.holder?.tiers) === JSON.stringify([{ share: 1, off: 1_000 }, ...HOLDER_TIERS]) && tiersOk && said.startsWith('holder prices: $OREY holders pay 10% less with 0.01% of its supply, 20% less with 0.1%, 35% less with 1%')
    && plain.code === 0 && !!plainCfg && !('holder' in plainCfg) && !plain.text.includes('holder prices: '),
    said || 'no holder line');
}
const ctxCfgPath = join(walkHome, 'provider-context.json');
const ctxInit = await walkRun(['provider', 'init', '--offline', '--upstream', 'http://127.0.0.1:19109/v1', '--out', ctxCfgPath, '--force']);
const ctxCfg = existsSync(ctxCfgPath) ? JSON.parse(readFileSync(ctxCfgPath, 'utf8')) as { models: { id: string; context: number; maxOutput: number }[] } : null;
check('orrery provider init lists the context the model server says it serves, and leaves room for the answer', ctxInit.code === 0 && ctxCfg?.models.length === 1 && ctxCfg.models[0].id === 'qwen3-32b' && ctxCfg.models[0].context === 8192 && ctxCfg.models[0].maxOutput === 2048, ctxCfg ? ctxCfg.models.map((m) => `${m.id} context ${m.context} · max output ${m.maxOutput}`).join(', ') : ctxInit.text.slice(0, 120));
// A model server with a reranker and an embedding model beside a chat model: provider init lists each for what it is,
// so routers send the reranker /v1/rerank and the embedder /v1/embeddings, and says so. The list it writes is one a
// node starts with and a router accepts.
{
  const kindMock = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/devtools/mock-upstream.ts'), '19111', '5', 'kinds'], { stdio: 'ignore', env: { ...process.env, MOCK_MODELS: 'BAAI/bge-reranker-v2-m3,BAAI/bge-m3,Qwen/Qwen3-32B,hexgrad/Kokoro-82M,black-forest-labs/FLUX.1-schnell' } });
  procs.push(kindMock);
  for (let i = 0; i < 50 && !(await fetch('http://127.0.0.1:19111/v1/models').then((r) => r.ok).catch(() => false)); i++) await sleep(100);
  const kindCfgPath = join(walkHome, 'provider-kinds.json');
  const kindInit = await walkRun(['provider', 'init', '--offline', '--upstream', 'http://127.0.0.1:19111/v1', '--out', kindCfgPath, '--force']);
  const kindCfg = existsSync(kindCfgPath) ? JSON.parse(readFileSync(kindCfgPath, 'utf8')) as { name: string; models: { id: string; upstreamModel?: string; kind?: string; price: { input: number; output: number } }[] } : null;
  // provider check's model test asks each model the way its listing says it works: the reranker for a ranking, the
  // embedding model for an embedding, the chat model for an answer. The stand-in server, like a real one, will not
  // chat with a reranker.
  const { modelTest } = await import('../src/provider/check.ts');
  const probed = kindCfg ? await modelTest('http://127.0.0.1:19111/v1', {}, kindCfg.models.filter((m) => m.kind !== 'speech' && m.kind !== 'image')) : null;
  const probedPainter = kindCfg ? await modelTest('http://127.0.0.1:19111/v1', {}, kindCfg.models.filter((m) => m.kind === 'image')) : null;
  const probedVoice = kindCfg ? await modelTest('http://127.0.0.1:19111/v1', {}, kindCfg.models.filter((m) => m.kind === 'speech')) : null;
  kindMock.kill();
  const kindOfId = (id: string) => kindCfg?.models.find((m) => m.id === id);
  const { checkManifest } = await import('../src/manifest.ts');
  const listable = (() => { try { checkManifest({ v: 1, name: kindCfg!.name, authority: 'a', nodeKey: 'k', models: kindCfg!.models.map(({ upstreamModel: _u, ...m }: Record<string, unknown>) => m) }); return true; } catch { return false; } })();
  check('orrery provider init lists a reranker as "kind": "rerank" and an embedding model as "kind": "embeddings", and says where each is sent',
    kindInit.code === 0 && kindOfId('bge-reranker-v2-m3')?.kind === 'rerank' && kindOfId('bge-reranker-v2-m3')?.price.output === 0 && kindOfId('bge-m3')?.kind === 'embeddings' && kindOfId('qwen3-32b')?.kind === undefined && listable
    && kindInit.text.includes('BAAI/bge-reranker-v2-m3 is a reranker: listed for /v1/rerank') && kindInit.text.includes('BAAI/bge-m3 is an embedding model: listed for /v1/embeddings'),
    kindCfg ? kindCfg.models.map((m) => `${m.id} ${m.kind ?? 'chat'}`).join(', ') : kindInit.text.slice(0, 160));
  check('orrery provider check asks each model the way it is listed: a reranker for a ranking, an embedding model for an embedding, a chat model for an answer',
    !!probed && probed.ok === true && /^BAAI\/bge-reranker-v2-m3 answered a test request in \d+ ms; BAAI\/bge-m3 in \d+ ms; Qwen\/Qwen3-32B in \d+ ms$/.test(probed.detail),
    probed?.detail ?? 'no model test');
  check('orrery provider init lists an image model as "kind": "image", each image billed as 1,000 output tokens, and provider check asks it for one image',
    kindOfId('flux.1-schnell')?.kind === 'image' && kindOfId('flux.1-schnell')?.price.output === 3_000_000 && listable
    && kindInit.text.includes('black-forest-labs/FLUX.1-schnell is an image model: listed for /v1/images/generations, each image billed as 1,000 output tokens')
    && !!probedPainter && probedPainter.ok === true && /^black-forest-labs\/FLUX\.1-schnell answered a test request in \d+ ms$/.test(probedPainter.detail),
    `${kindOfId('flux.1-schnell') ? `flux.1-schnell ${kindOfId('flux.1-schnell')?.kind ?? 'chat'}, $${(kindOfId('flux.1-schnell')!.price.output / 1e6).toFixed(2)}/M out` : 'not listed'} · check: ${probedPainter?.detail ?? 'no model test'}`);
  check('orrery provider init lists a text-to-speech model as "kind": "speech", billed on its text, and provider check asks it to speak',
    kindOfId('kokoro-82m')?.kind === 'speech' && kindOfId('kokoro-82m')?.price.output === 0 && kindOfId('kokoro-82m')?.price.input === 2_000_000 && listable
    && kindInit.text.includes('hexgrad/Kokoro-82M is a speech model: listed for /v1/audio/speech, billed on the text at one input token per 4 characters')
    && !!probedVoice && probedVoice.ok === true && /^hexgrad\/Kokoro-82M answered a test request in \d+ ms$/.test(probedVoice.detail),
    `${kindOfId('kokoro-82m') ? `kokoro-82m ${kindOfId('kokoro-82m')?.kind ?? 'chat'}, $${(kindOfId('kokoro-82m')!.price.input / 1e6).toFixed(2)}/M in` : 'not listed'} · check: ${probedVoice?.detail ?? 'no model test'}`);
}
writeFileSync(ctxCfgPath, JSON.stringify({ ...(ctxCfg as object), rpcUrl: RPC, publicUrl: 'http://127.0.0.1:17991', dataDir: join(walkHome, 'context-data'), models: (ctxCfg?.models ?? []).map((m) => ({ ...m, context: 32_768, maxOutput: 4_096 })) }, null, 2));
const ctxCheck = await walkRun(['provider', 'check', '--config', ctxCfgPath, '--rpc', RPC]);
const ctxLine = ctxCheck.text.split('\n').find((l) => /^\S context /.test(l)) ?? '';
check('orrery provider check says when provider.json lists more context than the model server serves', /^· context +provider\.json lists 32,768 tokens of context for qwen3-32b, but the model server serves 8,192\. Longer requests fail there and count against this node: set "context" to 8,192 or less$/.test(ctxLine), ctxLine.slice(0, 160) || 'no context line');
// The same listing with maxOutput as large as its context: nothing left for a prompt. Check says so, as a failure.
writeFileSync(ctxCfgPath, JSON.stringify({ ...(JSON.parse(readFileSync(ctxCfgPath, 'utf8')) as object), models: (ctxCfg?.models ?? []).map((m) => ({ ...m, context: 8_192, maxOutput: 8_192 })) }, null, 2));
const roomCheck = await walkRun(['provider', 'check', '--config', ctxCfgPath, '--rpc', RPC]);
const roomLine = roomCheck.text.split('\n').find((l) => /^\S max output /.test(l)) ?? '';
check('orrery provider check fails a listing whose maxOutput leaves no room for the prompt, and says what to set', /^✗ max output +qwen3-32b lists a maxOutput of 8,192 in a context of 8,192: nothing is left for the prompt, .* Set maxOutput to a quarter of context or less \(2,048\)$/.test(roomLine), roomLine.slice(0, 150) || 'no max output line');
// And the same listing priced at nothing: it would answer for free. Check says so, as a failure, before anyone is served.
writeFileSync(ctxCfgPath, JSON.stringify({ ...(JSON.parse(readFileSync(ctxCfgPath, 'utf8')) as object), models: (ctxCfg?.models ?? []).map((m) => ({ ...m, context: 8_192, maxOutput: 2_048, price: { input: 0, output: 0 } })) }, null, 2));
const freeCheck = await walkRun(['provider', 'check', '--config', ctxCfgPath, '--rpc', RPC]);
const freeLine = freeCheck.text.split('\n').find((l) => /^\S free work /.test(l)) ?? '';
check('orrery provider check fails a model priced at nothing, which would answer for free, and says where to set the price',
  /^✗ free work +qwen3-32b has neither an input nor an output price, so every answer would be free\. Set the price in provider\.json, then provider register$/.test(freeLine) && freeCheck.code === 1, freeLine || 'no free work line');
ctxMock.kill('SIGTERM');
// A model server that answers /models the way Ollama does (owned_by "library"), given to init with --upstream: init
// knows it for Ollama, lists a context Ollama reads whole, and says how to raise it.
const ollamaLike = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/devtools/mock-upstream.ts'), '19110', '5', 'ollama-like'], { stdio: 'ignore', env: { ...process.env, MOCK_MODELS: 'llama3.1:8b', MOCK_OWNED_BY: 'library' } });
procs.push(ollamaLike);
await sleep(1_200);
const olPath = join(walkHome, 'provider-ollama.json');
const olInit = await walkRun(['provider', 'init', '--offline', '--upstream', 'http://127.0.0.1:19110/v1', '--out', olPath, '--force']);
const olCfg = existsSync(olPath) ? JSON.parse(readFileSync(olPath, 'utf8')) as { models: { id: string; context: number; maxOutput: number }[] } : null;
ollamaLike.kill('SIGTERM');
check('orrery provider init knows Ollama by its answer, lists a context Ollama reads whole, and says how to raise it', /^found Ollama at http:\/\/127\.0\.0\.1:19110\/v1/.test(olInit.text.split('\n').find((l) => l.startsWith('found')) ?? '') && olCfg?.models[0]?.context === 4096 && olCfg.models[0]?.maxOutput === 1024 && olInit.text.includes('drops the rest without an error, so provider.json lists 4,096 tokens'),
  `${(olInit.text.split('\n').find((l) => l.startsWith('found')) ?? 'no found line').slice(0, 60)} · ${olCfg ? olCfg.models.map((m) => `${m.id} context ${m.context} · max output ${m.maxOutput}`).join(', ') : 'no file'} · ${olInit.text.includes('OLLAMA_CONTEXT_LENGTH') ? 'says how to raise it' : 'says nothing about it'}`);
check('a node that knows its wallet only by its address sends the register step to the computer that has the wallet', /^next: list the node on chain, on the computer that has your wallet \(\S+wallet\.json\): \S+ provider register --config /.test(awayNext) && !awayNext.includes('<keypair.json>'), awayNext.split(walkHome).join('~').slice(0, 150) || 'no next line');
// The same home folder, with no router running: doctor says to start one the way it starts now, without --wallet.
const walkDoctor = await walkRun(['doctor', '--rpc', RPC, '--mint', usdc.toBase58(), '--router', 'http://127.0.0.1:17996']);
const walkDoctorRouter = walkDoctor.text.split('\n').find((l) => /\brouter\s+not running/.test(l)) ?? '';
// With ORRERY_NO_UPDATE_CHECK=1, doctor and provider check skip the npm update check and say so on the version line
// (the walk-in node is stopped by now, so provider check goes by the release it would start).
const walkQuietDoctor = await walkRun(['doctor', '--rpc', RPC, '--mint', usdc.toBase58(), '--router', 'http://127.0.0.1:17996'], { ORRERY_NO_UPDATE_CHECK: '1' });
const walkQuietCheck = await walkRun(['provider', 'check', '--json', '--config', walkCfg, '--rpc', RPC], { ORRERY_NO_UPDATE_CHECK: '1' });
const walkQuietDoctorLine = walkQuietDoctor.text.split('\n').find((l) => /\bversion\s/.test(l))?.trim() ?? '';
const walkQuietCheckLine = ((): string => { try { return (JSON.parse(walkQuietCheck.text.slice(walkQuietCheck.text.indexOf('['))) as { what: string; detail: string }[]).find((l) => l.what === 'version')?.detail ?? ''; } catch { return ''; } })();
check('with ORRERY_NO_UPDATE_CHECK=1, doctor and provider check do not ask npm, and their version line says so',
  /; not checked against npm \(ORRERY_NO_UPDATE_CHECK=1\)$/.test(walkQuietDoctorLine) && /^\d+\.\d+\.\d+; not checked against npm \(ORRERY_NO_UPDATE_CHECK=1\)$/.test(walkQuietCheckLine),
  `doctor: ${walkQuietDoctorLine || 'no version line'} · provider check: ${walkQuietCheckLine || 'no version line'}`);
check('orrery doctor, with the wallet orrery wallet new made, says to start the router without --wallet', /start it with \S+ router$/.test(walkDoctorRouter.trim()) && !walkDoctorRouter.includes('<keypair.json>'), walkDoctorRouter.trim().slice(0, 120) || 'no router line');
check('a new node, once it is ready, is told its first payout goes out at the next round after its first answer', /^ready to earn: .*\. Its first payout goes out at the next round after its first answer \(every 5 min\)$/.test(walkSaid), walkSaid.slice(0, 160));
check('orrery wallet new, at the default place, says what comes next without --wallet, since that is the wallet everything uses', /\nthen {2}\S+ router {3}uses this wallet\n/.test(walk1.text) && !/router --wallet|doctor --wallet|init --wallet/.test(walk1.text), (walk1.text.split('\n').find((l) => l.startsWith('then')) ?? 'no then line').trim().slice(0, 100));
check('a new operator with no Solana tools goes from nothing to a paid answer with four commands and one deposit: wallet new, provider init, register --fund-key, provider start',
  walk1.code === 0 && !!walkWallet && walk2.code === 0 && walletOf(walkCfg) === join(walkHome, '.orrery', 'wallet.json') && walk3.code === 0 && walkKeyLamports === 10_000_000
  && /^ready to earn/.test(walkSaid) && walkAsk.status === 200 && walkAsk.headers.get('x-orrery-provider') === walkListing && Number(walkCost) > 0,
  `wallet new ${walk1.code} · init ${walk2.code} · register ${walk3.code}, key ${walkKeyLamports < 0 ? 'unfunded' : `${(walkKeyLamports / 1e9).toFixed(4)} SOL`} · start: ${walkSaid.slice(0, 60)} · a router that had never seen it: ${walkAsk.status}${walkAsk.status === 200 ? ` from ${walkAsk.headers.get('x-orrery-provider-name')}, paid $${walkCost}` : ` ${walkAnswer.slice(0, 120)}`} · ${((walk1.ms + walk2.ms + walk3.ms + walkStartMs + walkAskMs) / 1000).toFixed(1)} s of machine time`);

// Holder roadmap 3: a node with one slot ("slots": 1) behind a model server that takes 1.5 s to start answering. While
// one answer streams, two requests without a holder price queue up, then one from a wallet holding 2% of the network
// token: when the slot frees, the holder's request goes next, and the two that came first follow in order.
{
  const slotUp = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/devtools/mock-upstream.ts'), '19112', '1500', 'one-slot'], { stdio: 'ignore' });
  procs.push(slotUp);
  const slotWallet = Keypair.generate();
  const slotDir = join(WORK, 'providers', 'lantern');
  mkdirSync(slotDir, { recursive: true });
  writeFileSync(join(slotDir, 'wallet.json'), JSON.stringify(Array.from(slotWallet.secretKey)));
  const slotNode = new ProviderNode({
    name: 'Lantern One-Slot', region: 'eu-central', listen: 17293, host: '127.0.0.1', publicUrl: 'http://127.0.0.1:17293', rpcUrl: RPC, settleMint: usdc.toBase58(),
    wallet: join(slotDir, 'wallet.json'), dataDir: slotDir, upstream: { baseUrl: 'http://127.0.0.1:19112/v1' },
    models: [{ id: 'gemma-3-27b', context: 131_072, maxOutput: 4_096, price: { input: 150_000, output: 600_000 } }],
    redeem: { everySecs: 3_600, minUnits: 1 }, holder: { tiers: HOLDER_TIERS }, slots: 1,
  } as ConstructorParameters<typeof ProviderNode>[0]);
  const slotSaid: string[] = [];
  slotNode.log = (l) => { slotSaid.push(l); console.log(`    [Lantern] ${l}`); };
  await fund(slotWallet.publicKey);
  await fund(slotNode.node.publicKey);
  await sendAndConfirmTransaction(conn, new Transaction().add(slotNode.registerInstruction(slotWallet.publicKey)), [slotWallet]);
  await slotNode.listen();
  const plainWallet = Keypair.generate();
  await fund(plainWallet.publicKey, 2);
  const plainAta = await getOrCreateAssociatedTokenAccount(conn, admin, usdc, plainWallet.publicKey);
  await mintTo(conn, admin, usdc, plainAta.address, admin, USD);
  const holderCh = await new Channels(conn, user, Keypair.generate(), usdc, join(WORK, 'home/slots-holder.json'), { deposit: USD / 10n, topUpBelow: 0n, dailyCap: USD }).ensure(slotNode.pda.toBase58(), 1n);
  const plainCh = await new Channels(conn, plainWallet, Keypair.generate(), usdc, join(WORK, 'home/slots-plain.json'), { deposit: USD / 10n, topUpBelow: 0n, dailyCap: USD }).ensure(slotNode.pda.toBase58(), 1n);
  for (let i = 0; i < 20 && !(await fetch('http://127.0.0.1:19112/v1/models').then((r) => r.ok, () => false)); i++) await sleep(250);
  const slotKey = (slotNode as unknown as { consoleKey: () => string }).consoleKey();
  const slotState = async () => ((await (await fetch('http://127.0.0.1:17293/orrery/status', { headers: { 'x-orrery-console-key': slotKey } })).json()) as { slots?: { size: number; busy: number; waiting: number; holdersWaiting: number; holdersAhead: number } }).slots;
  const done: string[] = [];
  const slotAsk = (name: string, channel: string) => fetch('http://127.0.0.1:17293/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-channel': channel }, body: JSON.stringify({ model: 'gemma-3-27b', max_tokens: 16, stream: true, messages: [{ role: 'user', content: 'Say hi.' }] }) })
    .then(async (r) => { const text = await r.text(); done.push(name); return { status: r.status, paidRecord: text.includes('event: orrery') }; });
  const asked = [slotAsk('first, without a holder price', plainCh.channel)];
  await sleep(300);
  const busyNow = await slotState();
  asked.push(slotAsk('second, without', plainCh.channel));
  await sleep(300);
  asked.push(slotAsk('third, without', plainCh.channel));
  await sleep(300);
  asked.push(slotAsk('holder', holderCh.channel));
  await sleep(300);
  const queued = await slotState();
  const answered = await Promise.all(asked);
  const after = await slotState();
  const aheadLine = slotSaid.find((l) => l.startsWith('holder request (−35%) took the next free slot ahead of 2 waiting without a holder price')) ?? '';
  check('a node with every slot answering lets a $OREY holder’s request go next, ahead of requests without a holder price that came first, and says so',
    answered.every((a) => a.status === 200 && a.paidRecord) && JSON.stringify(done) === JSON.stringify(['first, without a holder price', 'holder', 'second, without', 'third, without'])
    && busyNow?.size === 1 && busyNow.busy === 1 && queued?.waiting === 3 && queued.holdersWaiting === 1 && after?.busy === 0 && after.waiting === 0 && after.holdersAhead === 1 && !!aheadLine,
    `finished: ${done.join(' → ')} · queued ${queued?.waiting ?? '?'} (${queued?.holdersWaiting ?? '?'} holder) · ${aheadLine || 'no holder line in the node’s log'}`);
  // The operator sees the same in the two places they look: orrery provider status and the node's console.
  const slotCfgPath = join(slotDir, 'provider.json');
  writeFileSync(slotCfgPath, JSON.stringify(slotNode.cfg));
  const slotStatus = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'status', '--config', slotCfgPath], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  const slotStatusLine = slotStatus.split('\n').find((l) => /^\s+slots\s/.test(l))?.trim().replace(/\s{2,}/g, ' ') ?? '';
  const slotPage = await (await fetch('http://127.0.0.1:17293/', { headers: { 'x-orrery-console-key': slotKey } })).text();
  check('orrery provider status and the node’s console say how many slots are answering and how often holders went ahead',
    slotStatusLine === 'slots 0 of 1 answering, none waiting; holders went ahead once since start' && slotPage.includes('id="slots"') && slotPage.includes('slotsSentence(s.slots)'),
    `${slotStatusLine || 'no slots line in provider status'} · console ${slotPage.includes('id="slots"') ? 'shows it' : 'does not show it'}`);
  const offersState = (await (await fetch('http://127.0.0.1:17293/orrery/status', { headers: { 'x-orrery-console-key': slotKey } })).json()) as { forHolders?: unknown };
  const offersCli = slotStatus.split('\n').find((l) => l.startsWith('  for $OREY holders'))?.replace(/^\s+for \$OREY holders\s+/, '') ?? '';
  const offersAt = slotPage.indexOf('const nodeOffersSentence=');
  const offersPage = offersAt < 0 ? '' : String((await import('node:vm')).runInNewContext(`(${slotPage.slice(offersAt + 'const nodeOffersSentence='.length, slotPage.indexOf(';\nconst ', offersAt + 1))})(f)`, { f: offersState.forHolders }));
  check('orrery provider status and the node console say what the node gives $OREY holders, from its own settings: its holder prices by share of the supply, and that holders go first when every slot is busy',
    offersCli === '\u221220% with 0.1% of $OREY\u2019s supply, \u221235% with 1%; first in line when every slot is busy' && offersPage === offersCli && slotPage.includes('id="offers"'),
    `provider status: ${offersCli || 'no line'} \u00b7 console: ${offersPage ? (offersPage === offersCli ? 'same words' : offersPage) : 'silent'}`);
  // The node's own books say what its holder price gave: the holder's answer in its log of answers, with the list
  // prices for the same tokens less the holder price, and the line provider earnings and the console print from it.
  const slotServed = readTrips(join(slotDir, 'served.jsonl')) as (ReturnType<typeof readTrips>[number] & { off?: number; saved?: string })[];
  const atHolder = slotServed.filter((t) => t.off);
  const lanternPrice = { input: 150_000, output: 600_000 };
  const givenOk = atHolder.length === 1 && atHolder[0].off === 3_500 && atHolder[0].saved === usd(costOf(lanternPrice, atHolder[0].inputTokens, atHolder[0].outputTokens) - costOf(discounted(lanternPrice, 3_500), atHolder[0].inputTokens, atHolder[0].outputTokens));
  const slotEarn = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'earnings', '--config', slotCfgPath, '--since', '24h'], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  const wantGiven = `holder prices: 1 of ${slotServed.length} answers went to $OREY holders at 35% off, $${atHolder[0]?.saved} under your list prices`;
  const slotEarnApi = (await (await fetch('http://127.0.0.1:17293/orrery/earnings?since=24h', { headers: { 'x-orrery-console-key': slotKey } })).json()) as { holders?: { answers: number; usd: string; line: string } };
  check('a node’s books say how many answers went at its holder price and what that came to below its list prices, in its log, provider earnings and its console',
    givenOk && slotServed.length === 4 && slotEarn.split('\n').includes(wantGiven) && slotEarnApi.holders?.answers === 1 && slotEarnApi.holders.line === wantGiven && slotPage.includes('id="holders"'),
    slotEarn.split('\n').find((l) => l.startsWith('holder prices:')) ?? `${atHolder.length} answers at the holder price in the log, no line in provider earnings`);
  // The same books for a script: provider earnings --json, by model and by day, against the node's own log.
  const slotCli = (args: string[]) => new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'earnings', '--config', slotCfgPath, ...args], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  const parse = (s: string) => { try { return JSON.parse(s) as Record<string, unknown>; } catch { return null; } };
  const earnJson = parse(await slotCli(['--since', '24h', '--json'])) as { total?: { answers: number; billed: string }; holders?: { answers: number; underList: string; off: number[] }; paidOut?: { payouts: number }; paidInside?: { answers: number }; onChain?: { payouts: number; settled: string } | null } | null;
  const dayJson = parse(await slotCli(['--by', 'day', '--json'])) as { by?: string; rows?: { day: string; answers: number; billed: string }[] } | null;
  const billedAll = usd(slotServed.reduce((a, t) => a + BigInt(Math.round(Number(t.cost) * 1e6)), 0n));
  const keptPayouts = readPayouts(join(slotDir, 'payouts.jsonl')).length;
  const todayRow = dayJson?.rows?.find((r) => r.day === new Date().toISOString().slice(0, 10));
  check('orrery provider earnings --json gives a script the same books: rows, holder answers, payouts, how routers paid and what the chain has, by model and by day',
    !!earnJson && earnJson.total?.answers === slotServed.length && earnJson.total.billed === billedAll && earnJson.holders?.answers === 1 && earnJson.holders.underList === atHolder[0]?.saved && JSON.stringify(earnJson.holders.off) === '[3500]'
    && earnJson.paidOut?.payouts === keptPayouts && earnJson.paidInside?.answers === slotServed.length && !!earnJson.onChain && typeof earnJson.onChain.payouts === 'number'
    && dayJson?.by === 'day' && todayRow?.answers === slotServed.length && todayRow.billed === billedAll,
    earnJson ? `${earnJson.total?.answers} answers, $${earnJson.total?.billed} billed, ${earnJson.holders?.answers} at the holder price, ${earnJson.paidOut?.payouts} payouts, on chain ${earnJson.onChain ? `${earnJson.onChain.payouts} payouts` : 'unread'} · by day: ${todayRow ? `${todayRow.answers} today` : 'no row'}` : 'not JSON');
  // The line the node closes the UTC day with, in its log and to its notify webhook, says the same.
  const slotDayLine = slotNode.booksLine(new Date().toISOString().slice(0, 10)) ?? '';
  check('the node’s close-of-day line, for its log and its webhook, says how many answers went at its holder price and how far under list',
    slotDayLine.includes(` billed (1 at your holder price, $${atHolder[0]?.saved} under list); `), slotDayLine || 'no line for today');
  // A router meets the full node. The node turns a request away after 1 s in its queue here (30 s by default), the
  // router asks the next node, counts nothing against the full one, and asks it after the others for a while.
  const { Slots: SlotsQueue } = await import('../src/provider/slots.ts');
  (slotNode as unknown as { slots: unknown }).slots = new SlotsQueue(1, 1_000);
  // A second gemma node, dearer and with no slots, for the router to fall through to.
  const backupWallet = Keypair.generate();
  const backupDir = join(WORK, 'providers', 'ember');
  mkdirSync(backupDir, { recursive: true });
  writeFileSync(join(backupDir, 'wallet.json'), JSON.stringify(Array.from(backupWallet.secretKey)));
  const backupNode = new ProviderNode({
    name: 'Ember Backup', region: 'eu-central', listen: 17294, host: '127.0.0.1', publicUrl: 'http://127.0.0.1:17294', rpcUrl: RPC, settleMint: usdc.toBase58(),
    wallet: join(backupDir, 'wallet.json'), dataDir: backupDir, upstream: { baseUrl: 'http://127.0.0.1:19112/v1' },
    models: [{ id: 'gemma-3-27b', context: 131_072, maxOutput: 4_096, price: { input: 250_000, output: 1_000_000 } }],
    redeem: { everySecs: 3_600, minUnits: 1 },
  });
  backupNode.log = (l) => console.log(`    [Ember] ${l}`);
  await fund(backupWallet.publicKey);
  await fund(backupNode.node.publicKey);
  await sendAndConfirmTransaction(conn, new Transaction().add(backupNode.registerInstruction(backupWallet.publicKey)), [backupWallet]);
  await backupNode.listen();
  await registry.refresh();
  const lanternAddr = slotNode.pda.toBase58();
  const routerSaid: string[] = [];
  const routerLog = (router as unknown as { log: (l: string) => void }).log;
  (router as unknown as { log: (l: string) => void }).log = (l) => { routerSaid.push(l); routerLog(l); };
  const gemmaCheap = async () => {
    const r = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-route': 'cheap' }, body: JSON.stringify({ model: 'gemma-3-27b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hi.' }] }) });
    const text = await r.text();
    return { status: r.status, name: r.headers.get('x-orrery-provider-name'), skipped: r.headers.get('x-orrery-skipped'), said: r.ok ? '' : text.slice(0, 240) };
  };
  const occupyCh = await new Channels(conn, plainWallet, Keypair.generate(), usdc, join(WORK, 'home/slots-occupy.json'), { deposit: USD / 10n, topUpBelow: 0n, dailyCap: USD }).ensure(lanternAddr, 1n);
  const warm = await gemmaCheap();
  const occupying = slotAsk('occupying the one slot', occupyCh.channel);
  await sleep(200);
  const turnedAway = await gemmaCheap();
  const right = await gemmaCheap();
  await occupying;
  const lanternStats = router.stats.all().get(lanternAddr) as { fail?: number; cooldownUntil?: number } | undefined;
  const fullLine = routerSaid.find((l) => l.startsWith('Lantern One-Slot said every slot was answering; asking the next node, nothing counted against it')) ?? '';
  check('a router meets a node whose every slot is answering: it asks the next node, counts nothing against the full one, and asks it after the others for a while',
    warm.status === 200 && warm.name === 'Lantern One-Slot' && turnedAway.status === 200 && turnedAway.name === 'Ember Backup' && turnedAway.skipped === '1'
    && right.status === 200 && right.name === 'Ember Backup' && !right.skipped && (lanternStats?.fail ?? 0) === 0 && (lanternStats?.cooldownUntil ?? 0) <= Date.now() && !!fullLine,
    `first: ${warm.name} · while full: ${turnedAway.status} ${turnedAway.name ?? turnedAway.said} (skipped ${turnedAway.skipped ?? 0}) · next: ${right.name} · counted against Lantern: ${lanternStats?.fail ?? 0} · ${fullLine.slice(0, 90) || 'no router line'}`);
  // The router says so where its user looks: /orrery/status and its console, with the seconds left.
  const fullSeen = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers: { address: string; full?: number | null }[] }).providers.find((p) => p.address === lanternAddr)?.full ?? null;
  const routerPageNow = await (await fetch(`${ROUTER}/`)).text();
  // The router console's header names the release the router runs, from its status, as the node's console does.
  {
    const pkgVersion = (JSON.parse(readFileSync(join(ROOT, 'node/package.json'), 'utf8')) as { version: string }).version;
    const routerVersion = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { version?: string | null }).version;
    check('the router console’s header names the release the router runs, from its status',
      routerVersion === pkgVersion && routerPageNow.includes("hv.textContent='Router console · orrery-node '+s.version"),
      `status says ${routerVersion ?? 'no version'}; package ${pkgVersion}`);
  }
  check('the router’s status and console say which node said it was full and for how many seconds more it is asked after the others',
    typeof fullSeen === 'number' && fullSeen > 0 && fullSeen <= 30 && routerPageNow.includes("'<span class=sig>full · asked after the others for '+p.full+' s</span>'"),
    `Lantern One-Slot: ${fullSeen === null ? 'not shown as full' : `full, ${fullSeen} s left`}`);
  (router as unknown as { log: (l: string) => void }).log = routerLog;
  await slotNode.close();
  await backupNode.close();
  registry.entries.delete(lanternAddr);
  registry.entries.delete(backupNode.pda.toBase58());
  slotUp.kill('SIGTERM');
}

// Holder lanes: a node with two slots, one of them kept for holders ("holderSlots": 1), behind a model server that
// takes 1.5 s. One request without a holder price takes the open slot, a second has to wait (the other slot is the
// holder lane), and a holder arriving after both goes straight in.
{
  const laneUp = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/devtools/mock-upstream.ts'), '19113', '1500', 'lanes'], { stdio: 'ignore' });
  procs.push(laneUp);
  const laneWallet = Keypair.generate();
  const laneDir = join(WORK, 'providers', 'beacon');
  mkdirSync(laneDir, { recursive: true });
  writeFileSync(join(laneDir, 'wallet.json'), JSON.stringify(Array.from(laneWallet.secretKey)));
  const laneNode = new ProviderNode({
    name: 'Beacon Lanes', region: 'eu-central', listen: 17295, host: '127.0.0.1', publicUrl: 'http://127.0.0.1:17295', rpcUrl: RPC, settleMint: usdc.toBase58(),
    wallet: join(laneDir, 'wallet.json'), dataDir: laneDir, upstream: { baseUrl: 'http://127.0.0.1:19113/v1' },
    models: [{ id: 'gemma-3-27b', context: 131_072, maxOutput: 4_096, price: { input: 150_000, output: 600_000 } }, { id: 'gemma-3-27b-early', context: 131_072, maxOutput: 4_096, price: { input: 150_000, output: 600_000 }, holdersOnly: true }],
    redeem: { everySecs: 3_600, minUnits: 1 }, holder: { tiers: HOLDER_TIERS }, slots: 2, holderSlots: 1,
  } as ConstructorParameters<typeof ProviderNode>[0]);
  const laneSaid: string[] = [];
  laneNode.log = (l) => { laneSaid.push(l); console.log(`    [Beacon] ${l}`); };
  await fund(laneWallet.publicKey);
  await fund(laneNode.node.publicKey);
  await sendAndConfirmTransaction(conn, new Transaction().add(laneNode.registerInstruction(laneWallet.publicKey)), [laneWallet]);
  await laneNode.listen();
  const laneAddr = laneNode.pda.toBase58();
  const plainLaneWallet = Keypair.generate();
  await fund(plainLaneWallet.publicKey, 2);
  const plainLaneAta = await getOrCreateAssociatedTokenAccount(conn, admin, usdc, plainLaneWallet.publicKey);
  await mintTo(conn, admin, usdc, plainLaneAta.address, admin, USD);
  const open = (w: Keypair | null, file: string) => new Channels(conn, w ?? user, Keypair.generate(), usdc, join(WORK, `home/${file}.json`), { deposit: USD / 10n, topUpBelow: 0n, dailyCap: USD }).ensure(laneAddr, 1n);
  const plainA = await open(plainLaneWallet, 'lanes-plain-a');
  const plainB = await open(plainLaneWallet, 'lanes-plain-b');
  const holderLane = await open(null, 'lanes-holder');
  for (let i = 0; i < 20 && !(await fetch('http://127.0.0.1:19113/v1/models').then((r) => r.ok, () => false)); i++) await sleep(250);
  const laneKey = (laneNode as unknown as { consoleKey: () => string }).consoleKey();
  const laneState = async () => ((await (await fetch('http://127.0.0.1:17295/orrery/status', { headers: { 'x-orrery-console-key': laneKey } })).json()) as { slots?: { size: number; busy: number; waiting: number; holderSlots: number } }).slots;
  const finished: string[] = [];
  const keptSaid: Record<string, string | null> = {};
  const laneAsk = (name: string, channel: string) => fetch('http://127.0.0.1:17295/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-channel': channel }, body: JSON.stringify({ model: 'gemma-3-27b', max_tokens: 16, stream: true, messages: [{ role: 'user', content: 'Say hi.' }] }) })
    .then(async (r) => { keptSaid[name] = r.headers.get('x-orrery-kept-slot'); await r.text(); finished.push(name); return r.status; });
  const asked = [laneAsk('first, without a holder price', plainA.channel)];
  await sleep(300);
  asked.push(laneAsk('second, without', plainB.channel));
  await sleep(300);
  asked.push(laneAsk('holder', holderLane.channel));
  await sleep(300);
  const during = await laneState();
  const statuses = await Promise.all(asked);
  const laneLine = laneSaid.find((l) => l.startsWith('holder request (−35%) went straight into a holder lane while 1 waited without a holder price')) ?? '';
  check('a node with a holder lane keeps it for holders: the second request without a holder price waits, a holder arriving after it goes straight in',
    statuses.every((s) => s === 200) && JSON.stringify(finished) === JSON.stringify(['first, without a holder price', 'holder', 'second, without'])
    && during?.size === 2 && during.busy === 2 && during.waiting === 1 && during.holderSlots === 1 && !!laneLine,
    `finished: ${finished.join(' → ')} · while full: ${during ? `${during.busy} of ${during.size} answering, ${during.waiting} waiting, ${during.holderSlots} kept for holders` : 'no status'} · ${laneLine || 'no lane line in the node’s log'}`);
  const keptAfter = ((await (await fetch('http://127.0.0.1:17295/orrery/status', { headers: { 'x-orrery-console-key': laneKey } })).json()) as { slots?: { holdersKept?: number } }).slots;
  const { slotsLine: keptSlotsLine } = await import('../src/provider/slots.ts');
  const keptStatusLine = keptAfter ? keptSlotsLine(keptAfter as Parameters<typeof keptSlotsLine>[0]) : '';
  check('a node marks the answer it gave a holder from the slot it keeps for $OREY holders while full for everyone else, and its status counts it',
    keptSaid['holder'] === '1' && keptSaid['first, without a holder price'] === null && keptSaid['second, without'] === null && keptAfter?.holdersKept === 1
    && keptStatusLine.endsWith('; the kept slots answered holders once while full for everyone else'),
    `x-orrery-kept-slot: holder ${keptSaid['holder'] ?? 'none'}, without ${keptSaid['first, without a holder price'] ?? 'none'}/${keptSaid['second, without'] ?? 'none'} · status ${keptAfter?.holdersKept ?? 'no count'} · ${keptStatusLine.trim().split('; ').slice(-1)[0] || 'no line'}`);
  // Turned away beside a free holder lane: a request without a holder price that waits the full 30 s while the open slot
  // streams a slow answer is refused as busy, and the refusal says the slot kept for $OREY holders stood free. Fresh
  // channels: the ones above still owe for their answers, and a node asks for that before anything else.
  const slowLane = await open(plainLaneWallet, 'lanes-plain-slow');
  const awayLane = await open(plainLaneWallet, 'lanes-plain-away');
  const slowAt = Date.now();
  let slowDoneAt = 0;
  const slowAsk = fetch('http://127.0.0.1:17295/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-channel': slowLane.channel }, body: JSON.stringify({ model: 'gemma-3-27b', max_tokens: 16, stream: true, messages: [{ role: 'user', content: 'Say hi. [slow]' }] }) })
    .then(async (r) => { await r.text(); slowDoneAt = Date.now(); return r.status; });
  await sleep(300);
  const awayAt = Date.now();
  const away = await fetch('http://127.0.0.1:17295/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-channel': awayLane.channel }, body: JSON.stringify({ model: 'gemma-3-27b', max_tokens: 16, stream: true, messages: [{ role: 'user', content: 'Say hi.' }] }) })
    .then(async (r) => ({ status: r.status, free: r.headers.get('x-orrery-holder-slot-free'), j: (await r.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null }));
  const awayDoneAt = Date.now();
  const awaySecs = (awayDoneAt - awayAt) / 1000;
  const awayState = ((await (await fetch('http://127.0.0.1:17295/orrery/status', { headers: { 'x-orrery-console-key': laneKey } })).json()) as { slots?: { turnedAwayKeptFree?: number } }).slots;
  const awayLine = awayState ? keptSlotsLine(awayState as Parameters<typeof keptSlotsLine>[0]) : '';
  const slowStatus = await slowAsk;
  writeFileSync(join(WORK, 'kept-free.json'), JSON.stringify({ at: new Date().toISOString(), node: 'Beacon Lanes', slots: 2, holderSlots: 1, slow: { status: slowStatus, doneAfterMs: slowDoneAt - slowAt }, away: { askedAfterMs: awayAt - slowAt, refusedAfterMs: awayDoneAt - slowAt, status: away.status, code: away.j?.error?.code ?? null, message: away.j?.error?.message ?? null, holderSlotFree: away.free }, statusLine: awayLine.trim() }, null, 1));
  check('a node that turns a request without a holder price away as busy while a slot kept for $OREY holders stood free says so, and its status counts it',
    away.status === 503 && away.j?.error?.code === 'busy' && away.j.error.message === "this node's one slot open to every wallet was answering for 30 s, while a slot kept for $OREY holders stood free; ask another node"
    && away.free === '1' && awaySecs >= 29 && awayState?.turnedAwayKeptFree === 1
    && awayLine.endsWith('; one request without a holder price turned away as busy while a slot kept for holders stood free') && slowStatus === 200,
    `${away.status} ${away.j?.error?.code ?? ''} after ${awaySecs.toFixed(1)} s: ${away.j?.error?.message ?? 'no message'} · x-orrery-holder-slot-free ${away.free ?? 'none'} · status ${awayState?.turnedAwayKeptFree ?? 'no count'} · ${awayLine.trim().split('; ').slice(-1)[0] || 'no line'} · the slow answer: ${slowStatus}`);
  // A router whose wallet holds no $OREY meets the same node full for everyone else: its refusal names the node that kept
  // a slot free for holders, from the node's own refusal. The node turns a request away after 1 s in its queue here.
  {
    const { Slots: LaneSlots } = await import('../src/provider/slots.ts');
    const laneSlotsBefore = (laneNode as unknown as { slots: unknown }).slots;
    (laneNode as unknown as { slots: unknown }).slots = new LaneSlots(2, 1_000, 1);
    const plainRouterCh = new Channels(conn, plainLaneWallet, Keypair.generate(), usdc, join(WORK, 'home/lanes-plain-router.json'), { deposit: USD / 10n, topUpBelow: 0n, dailyCap: USD });
    const plainSaid: string[] = [];
    const plainRouter = new Router({ port: 17173, route: 'auto', minReputation: 0, registry, channels: plainRouterCh, conn, refreshSecs: 3_600, log: (l) => plainSaid.push(l) });
    await plainRouter.start();
    const plainAsk = (task?: string) => fetch('http://127.0.0.1:17173/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', ...(task ? { 'x-orrery-task': task, 'x-orrery-task-budget': '0.05' } : {}) }, body: JSON.stringify({ model: 'gemma-3-27b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hi.' }] }) })
      .then(async (r) => {
        const text = await r.text();
        let j: { error?: { code?: string; message?: string } } | null = null;
        try { j = JSON.parse(text); } catch { j = null; }
        return { status: r.status, name: r.headers.get('x-orrery-provider-name'), free: r.headers.get('x-orrery-holder-slot-free'), couldOff: r.headers.get('x-orrery-holder-could-off'), couldSave: r.headers.get('x-orrery-holder-could-save'), couldSaid: ((await import('../src/mcp.ts')) as { holderCouldText?: (h: Headers) => string }).holderCouldText?.(r.headers) ?? '', message: r.ok ? '' : j?.error?.message ?? text.slice(0, 200) };
      });
    const warmPlain = await plainAsk('rehearsal-plain-job');
    const holdLane = await open(plainLaneWallet, 'lanes-plain-hold');
    const holding = fetch('http://127.0.0.1:17295/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-channel': holdLane.channel }, body: JSON.stringify({ model: 'gemma-3-27b', max_tokens: 16, stream: true, messages: [{ role: 'user', content: 'Say hi. [slow:4000]' }] }) })
      .then(async (r) => { await r.text(); return r.status; });
    await sleep(300);
    const fullPlain = await plainAsk();
    const heldStatus = await holding;
    const couldSpend = (await fetch('http://127.0.0.1:17173/orrery/spend?since=24h').then((r) => r.json()).catch(() => null)) as { holderCould?: { answers: number; usd: string; off: number; line: string } } | null;
    const { readBill: plainBillOf, renderBill: plainBillText } = await import('../src/run.ts');
    const plainBill = plainBillText(await plainBillOf('http://127.0.0.1:17173', 'rehearsal-plain-job'), 'rehearsal-plain-job');
    (plainRouter as unknown as { speedKept: unknown }).speedKept = null;
    const couldStatus = (await fetch('http://127.0.0.1:17173/orrery/status').then((r) => r.json()).catch(() => null)) as { trips?: { providerName?: string; off?: number; couldOff?: number; couldSave?: string }[]; heldToday?: { answers: number; usd: string }; couldToday?: { answers: number; usd: string; off: number } } | null;
    const couldStatusTrip = (couldStatus?.trips ?? []).find((t) => t.providerName === 'Beacon Lanes' && typeof t.couldSave === 'string');
    const couldHtml = await (await fetch('http://127.0.0.1:17173/')).text();
    const { handle: couldMcp } = await import('../src/mcp.ts');
    const couldMcpText = await (couldMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'status', arguments: {} } }, 'http://127.0.0.1:17173', fetch, 'rehearsal').then((x) => x?.result?.content?.[0]?.text ?? '').catch((err) => String(err));
    const listedRows = ((await fetch('http://127.0.0.1:17173/v1/models').then((r) => r.json()).catch(() => null)) as { data?: { id: string; holder_price?: unknown; holder_listed?: { nodes: number; best_off: number } }[] } | null)?.data ?? [];
    const listedMcpText = await (couldMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'models', arguments: {} } }, 'http://127.0.0.1:17173', fetch, 'rehearsal').then((x) => x?.result?.content?.[0]?.text ?? '').catch((err) => String(err));
    const listedCli = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'models', '--router', 'http://127.0.0.1:17173', '--rpc', 'http://127.0.0.1:9'], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
    await plainRouter.close();
    (laneNode as unknown as { slots: unknown }).slots = laneSlotsBefore;
    const roomLine = plainSaid.find((l) => l.startsWith('Beacon Lanes said every slot open to every wallet was answering while a slot kept for $OREY holders stood free; asking the next node')) ?? '';
    check('a router whose wallet holds no $OREY, turned away by every node, names the ones that kept a slot free for $OREY holders, from the node’s own refusal',
      warmPlain.status === 200 && warmPlain.name === 'Beacon Lanes' && fullPlain.status === 502 && fullPlain.free === '1'
      && fullPlain.message.includes('Beacon Lanes: provider answered 503 (busy): every slot open to every wallet was answering, while a slot kept for $OREY holders stood free')
      && fullPlain.message.endsWith('; Beacon Lanes kept a slot free for wallets that get its $OREY holder price') && !!roomLine && heldStatus === 200,
      `first: ${warmPlain.status} ${warmPlain.name ?? warmPlain.message} · while the open slot was taken: ${fullPlain.status} ${fullPlain.message} · x-orrery-holder-slot-free ${fullPlain.free ?? 'none'} · ${roomLine.slice(0, 110) || 'no router line'}`);
    // The answer it paid in full at Beacon Lanes, which lists a holder price: the router logs what 35% would have taken off.
    const couldTrip = readTrips(join(WORK, 'home/router/trips.jsonl')).filter((t) => t.providerName === 'Beacon Lanes' && typeof t.couldSave === 'string').pop();
    const couldLine = couldSpend?.holderCould?.line ?? '';
    writeFileSync(join(WORK, 'could-save.json'), JSON.stringify({ at: new Date().toISOString(), node: 'Beacon Lanes', trip: couldTrip ?? null, spend: couldSpend?.holderCould ?? null }, null, 1));
    writeFileSync(join(WORK, 'router-couldtoday.json'), JSON.stringify({ at: new Date().toISOString(), status: couldStatus, spend: couldSpend }, null, 1));
    check('a router whose wallet holds no $OREY says what the holder price would have taken off the answers it paid in full at nodes that list one, from those nodes’ own prices',
      couldTrip?.couldOff === 3_500 && !couldTrip.saved && Math.abs(Number(couldTrip.couldSave) - Number(couldTrip.listed) * 0.35) < 0.000002 && Number(couldTrip.couldSave) > 0
      && (couldSpend?.holderCould?.answers ?? 0) >= 1 && couldSpend?.holderCould?.off === 3_500
      && /^(One of these answers was paid in full at a node that charges|[\d,]+ of these answers were paid in full at nodes that charge) \$OREY holders up to 35% less: up to \$[0-9.]+ off at (its|their) holder prices?\.$/.test(couldLine),
      `${couldTrip ? `logged couldOff ${couldTrip.couldOff}, couldSave $${couldTrip.couldSave} of $${couldTrip.listed} listed` : 'nothing logged'} · ${couldLine || 'no holderCould'}`);
    check('the bill orrery run prints when a job ends says what the $OREY holder price would have taken off the job\u2019s answers paid in full at nodes that list one',
      plainBill.split('\n')[0].endsWith('rehearsal-plain-job') && plainBill.split('\n').some((l) => /^  One of these answers was paid in full at a node that charges \$OREY holders up to 35% less: up to \$[0-9.]+ off at its holder price\.$/.test(l)),
      plainBill.replace(/\n/g, ' / ').slice(0, 260));
    const couldTileAt = couldHtml.indexOf('const couldTodayTile=');
    const couldTileOf = async (s: unknown) => couldTileAt < 0 ? undefined : (await import('node:vm')).runInNewContext(`(${couldHtml.slice(couldTileAt + 'const couldTodayTile='.length, couldHtml.indexOf(';\nconst ', couldTileAt + 1))})(s)`, { s }) as [string, string] | null;
    const couldToday = couldStatus?.couldToday;
    const couldTile = couldToday ? await couldTileOf({ couldToday }) : undefined;
    const couldLive = couldStatus ? await couldTileOf(couldStatus) : undefined;
    check('a router without the $OREY holder price sees in its console\u2019s summary what holder prices would have taken off today, running its own page code on its live status',
      !!couldToday && couldToday.answers >= 1 && couldToday.off === 3500 && couldToday.usd === couldSpend?.holderCould?.usd
        && (couldStatus?.heldToday?.answers ? couldLive === null : JSON.stringify(couldLive) === JSON.stringify(couldTile))
        && !!couldTile && couldTile[0] === `up to $${couldToday.usd}` && couldTile[1] === (couldToday.answers === 1 ? 'off one answer today at its $OREY holder price' : `off ${couldToday.answers.toLocaleString('en-US')} answers today at their $OREY holder prices`)
        && couldHtml.includes("ct=couldTodayTile(s)"),
      `status couldToday ${couldToday ? `${couldToday.answers} answers, $${couldToday.usd}, \u2212${couldToday.off / 100}%` : 'none'} \u00b7 spend 24h ${couldSpend?.holderCould?.usd ?? 'none'} \u00b7 tile: ${couldTile ? couldTile.join(' / ') : (couldTileAt < 0 ? 'no such tile' : 'silent')} \u00b7 on the live status${couldStatus?.heldToday?.answers ? ` (where the holder price also took $${couldStatus.heldToday.usd} off today)` : ''}: ${couldLive ? couldLive.join(' / ') : couldLive === null ? 'gives way' : 'none'}`);
    const couldTextOf = ((await import('../src/mcp.ts')) as { couldTodayText?: (held: unknown, c: unknown) => string }).couldTodayText;
    const couldTextWant = couldToday ? `holder price today: up to $${couldToday.usd} would have come off ${couldToday.answers === 1 ? "one of today's answers (UTC), at its node's $OREY holder price" : `${couldToday.answers.toLocaleString('en-US')} of today's answers (UTC), at their nodes' $OREY holder prices`}` : '';
    const couldTextSaid = couldToday ? (couldTextOf?.(undefined, couldToday) ?? '') : '';
    const couldMcpLine = couldMcpText.split('\n').find((l) => l.startsWith('holder price today: ')) ?? '';
    check('an agent on a router without the $OREY holder price reads through the status tool of orrery mcp what holder prices would have taken off today, in its console\u2019s numbers',
      !!couldToday && !!couldTextWant && couldTextSaid === couldTextWant
        && (couldStatus?.heldToday?.answers ? couldMcpLine === '' && couldMcpText.includes('\nheld today: ') : couldMcpLine === couldTextWant),
      `${couldTextSaid || (couldTextOf ? 'silent' : 'no such line')} \u00b7 on the live status${couldStatus?.heldToday?.answers ? ` (where the holder price also took $${couldStatus.heldToday.usd} off today)` : ''}: ${couldMcpLine || (couldMcpText.includes('\nheld today: ') ? 'gives way to held today' : couldMcpText.split('\n')[0].slice(0, 80))}`);
    const couldDoctor = await walkRun(['doctor', '--rpc', RPC, '--mint', usdc.toBase58(), '--router', 'http://127.0.0.1:17173'], { ORRERY_NO_UPDATE_CHECK: '1' });
    const couldDoctorLine = couldDoctor.text.split('\n').find((l) => l.includes('holder price today')) ?? '';
    const couldDoctorWant = couldTextWant.slice('holder price today: '.length);
    const couldDoctorOf = ((await import('../src/doctor.ts')) as { couldTodayDoctorLine?: (s: unknown) => { what: string; detail: string } | null }).couldTodayDoctorLine;
    const couldDoctorSaid = couldToday ? couldDoctorOf?.({ couldToday }) ?? null : null;
    check('orrery doctor on a router without the $OREY holder price says, under where the wallet stands, what holder prices would have taken off today, in its console\u2019s numbers',
      !!couldDoctorWant && couldDoctorSaid?.what.trim() === 'holder price today' && couldDoctorSaid.detail === couldDoctorWant
        && (couldStatus?.heldToday?.answers ? couldDoctorLine === '' : couldDoctorLine.trimEnd().endsWith(couldDoctorWant)),
      `${couldDoctorSaid ? couldDoctorSaid.detail : (couldDoctorOf ? 'silent' : 'no such line')} \u00b7 on the live status: ${couldDoctorLine.replace(/\s+/g, ' ').trim().slice(0, 150) || (couldStatus?.heldToday?.answers ? 'gives way to held today' : 'no holder price today line')}`);
    const listedGemma = listedRows.find((m) => m.id === 'gemma-3-27b');
    const listedGemmaLine = listedMcpText.split('\n').find((l) => l.startsWith('gemma-3-27b  \u00b7')) ?? '';
    const listedWant = listedGemma?.holder_listed ? `  \u00b7  $OREY holders: up to \u2212${listedGemma.holder_listed.best_off / 100}% at ${listedGemma.holder_listed.nodes} node${listedGemma.holder_listed.nodes === 1 ? '' : 's'}` : '';
    check('a wallet without the $OREY holder price sees in its router\u2019s model list, and through the models tool of orrery mcp, what holders get on each model and at how many nodes, from the price lists the router holds',
      !!listedGemma && !listedGemma.holder_price && (listedGemma.holder_listed?.nodes ?? 0) >= 1 && listedGemma.holder_listed?.best_off === 3_500
        && !listedRows.some((m) => m.holder_price && m.holder_listed) && !!listedWant && listedGemmaLine.includes(listedWant),
      `/v1/models gemma-3-27b: ${listedGemma?.holder_listed ? `${listedGemma.holder_listed.nodes} node(s), up to \u2212${listedGemma.holder_listed.best_off / 100}%` : 'no holder_listed'} \u00b7 models tool: ${listedGemmaLine.slice(listedGemmaLine.indexOf('$OREY holders') < 0 ? 0 : listedGemmaLine.indexOf('$OREY holders') - 5).slice(0, 90) || 'no gemma-3-27b row'}`);
    const listedCliGemma = listedCli.split('\n').find((l) => l.startsWith('gemma-3-27b ')) ?? '';
    const listedCliWant = listedGemma?.holder_listed ? `  \u00b7 $OREY holders: up to \u2212${listedGemma.holder_listed.best_off / 100}% at ${listedGemma.holder_listed.nodes} node${listedGemma.holder_listed.nodes === 1 ? '' : 's'}` : '';
    check('orrery models on a router whose wallet gets no $OREY holder price on a model says what holders get there, from the router\u2019s list with nothing read from the chain',
      !!listedCliWant && listedCliGemma.endsWith(listedCliWant) && !listedCliGemma.includes('your $OREY holder price') && listedCli.endsWith('asked the router running at http://127.0.0.1:17173: its price lists, with nothing read from the chain (--chain reads them instead)'),
      `${listedCliGemma.replace(/\s+/g, ' ').slice(0, 160) || 'no gemma-3-27b row'}`);
    const couldCapAt = couldHtml.indexOf('const tripCouldCap=');
    const couldCap = couldCapAt < 0 || !couldStatusTrip ? '' : String((await import('node:vm')).runInNewContext(`(${couldHtml.slice(couldCapAt + 'const tripCouldCap='.length, couldHtml.indexOf(';\nconst ', couldCapAt + 1))})(t)`, { t: couldStatusTrip }));
    check('the router console\u2019s list of requests says beside one paid at list price at a node that lists a $OREY holder price what that price would have taken off it, running its own page code',
      !!couldTrip && couldStatusTrip?.couldOff === 3500 && couldCap === ` <span class=dim>holder price here \u221235%: up to $${couldTrip.couldSave} off</span>` && couldHtml.includes('+tripCouldCap(t)+'),
      `request: ${couldStatusTrip ? `could \u2212${(couldStatusTrip.couldOff ?? 0) / 100}%, ${couldStatusTrip.couldSave}` : 'not listed'} \u00b7 console: ${couldCap.replace(/<[^>]+>/g, '').trim() || (couldCapAt < 0 ? 'no such note' : 'silent')}`);
    const couldLogLine = plainSaid.find((l) => l.includes('→ Beacon Lanes') && l.includes('holder price here')) ?? '';
    check('the line the router prints for an answer paid at list price at a node that lists a $OREY holder price ends with what that price would have taken off it',
      !!couldTrip && couldLogLine.includes(`  holder price here −35%: up to $${couldTrip.couldSave} off`) && !couldLogLine.includes('holder −'),
      couldLogLine.trim().slice(0, 200) || `no such line among ${plainSaid.filter((l) => l.includes('→ Beacon Lanes')).length} Beacon Lanes lines: ${plainSaid.filter((l) => l.includes('→ Beacon Lanes'))[0]?.trim().slice(0, 160) ?? ''}`);
    check('an answer paid in full at a node that lists a $OREY holder price says what that price would have taken off it: the router sends x-orrery-holder-could-save and x-orrery-holder-could-off with the answer, and the ask tool of orrery mcp says it',
      warmPlain.couldOff === '3500' && !!couldTrip && warmPlain.couldSave === couldTrip.couldSave && warmPlain.couldSaid === `; this node charges $OREY holders up to 35% less: up to $${couldTrip.couldSave} off this answer`,
      `x-orrery-holder-could-off ${warmPlain.couldOff ?? 'none'} \u00b7 x-orrery-holder-could-save ${warmPlain.couldSave ?? 'none'} \u00b7 ask tool:${warmPlain.couldSaid || ' nothing'}`);
  }
  // A holder-first model on the same node: a wallet without the holder price asking the node is refused before anything
  // is owed; the rehearsal's router, whose wallet holds 2%, is answered.
  const refused = await fetch('http://127.0.0.1:17295/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-channel': plainA.channel }, body: JSON.stringify({ model: 'gemma-3-27b-early', max_tokens: 16, stream: true, messages: [{ role: 'user', content: 'Say hi.' }] }) })
    .then(async (r) => ({ status: r.status, j: (await r.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null }));
  const newsHeard: string[] = [];
  const newsLog = (router as unknown as { log: (l: string) => void }).log;
  (router as unknown as { log: (l: string) => void }).log = (l) => { newsHeard.push(l); newsLog(l); };
  await registry.refresh();
  const viaRouter = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'gemma-3-27b-early', max_tokens: 16, messages: [{ role: 'user', content: 'Say hi.' }] }) })
    .then(async (r) => ({ status: r.status, name: r.headers.get('x-orrery-provider-name'), text: (await r.text()).slice(0, 160) }));
  check('a holder-first model answers only wallets that get the holder price: anyone else is refused before anything is owed, a holder’s router is answered',
    refused.status === 403 && refused.j?.error?.code === 'holders_only' && refused.j.error.message === 'gemma-3-27b-early on this node is open to $OREY holders only, from 0.1% of the supply'
    && viaRouter.status === 200 && viaRouter.name === 'Beacon Lanes',
    `without a holder price: ${refused.status} ${refused.j?.error?.code ?? ''} ${refused.j?.error?.message ?? ''} · the router (2%): ${viaRouter.status} ${viaRouter.name ?? viaRouter.text}`);
  // The router says so when a node starts giving this wallet its $OREY holder price: Beacon Lanes just came onto its map.
  const newsStatus = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { holderNews?: { at: number; line: string }[] };
  await fetch(`${ROUTER}/orrery/quote?model=gemma-3-27b-early`).then((r) => r.text());
  (router as unknown as { log: (l: string) => void }).log = newsLog;
  const newsWant = 'Beacon Lanes now gives this wallet its $OREY holder price: −35% on gemma-3-27b and gemma-3-27b-early';
  const newsBeacon = newsHeard.filter((l) => l.startsWith('Beacon Lanes now'));
  const newsHtml = await (await fetch(`${ROUTER}/`)).text();
  const newsAt = newsHtml.indexOf('const holderNewsSentence=');
  const { runInNewContext: runNews } = await import('node:vm');
  const newsSaid = newsAt < 0 ? null : String(runNews(`(${newsHtml.slice(newsAt + 'const holderNewsSentence='.length, newsHtml.indexOf(';\nconst ', newsAt + 1))})(s)`, { s: newsStatus }));
  check('the router says when a node starts giving this wallet its $OREY holder price: once in its log, newest first in /orrery/status, and in the console',
    newsBeacon.length === 1 && newsBeacon[0].startsWith(newsWant) && newsStatus.holderNews?.[0]?.line === newsBeacon[0] && newsHtml.includes("+(holderNewsSentence(s)?' '+holderNewsSentence(s):'')+")
      && !!newsSaid && newsSaid.startsWith(`${newsBeacon[0]} (`) && / UTC[,)]/.test(newsSaid),
    `log: ${newsBeacon.join(' | ') || 'silent'} · status: ${newsStatus.holderNews?.[0]?.line ?? 'none'} · console: ${newsSaid ?? 'no sentence'}`);
  const newsInto = `${newsWant}; with it, this wallet gets into gemma-3-27b-early, which it keeps for $OREY holders only`;
  const newsPlain = (newsStatus.holderNews ?? []).filter((n) => !n.line.startsWith('Beacon Lanes'));
  check('the router’s line on a new $OREY holder price names the models it lets this wallet into, the ones the node keeps for holders only',
    newsBeacon[0] === newsInto && newsStatus.holderNews?.[0]?.line === newsInto && newsPlain.length > 0 && newsPlain.every((n) => !n.line.includes('; with it,')),
    `${newsBeacon[0] ?? 'silent'} · the rest: ${newsPlain.map((n) => n.line.split(':')[0]).join(', ') || 'none'}`);
  const { handle: newsMcp } = await import('../src/mcp.ts');
  const newsTool = await (newsMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'status', arguments: {} } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch((e) => String(e));
  const newsToolLines = newsTool.split('\n');
  const newsHead = newsToolLines.indexOf('new holder prices since the router started (newest first, UTC):');
  const newsAtSeen = newsStatus.holderNews?.[0] ? new Date(newsStatus.holderNews[0].at).toISOString().slice(11, 16) : '';
  check('the status tool of orrery mcp lists the nodes that started giving this wallet its $OREY holder price, newest first with the time seen',
    newsHead > 0 && newsToolLines[newsHead + 1] === `  ${newsAtSeen}  ${newsBeacon[0]}` && newsToolLines.slice(newsHead + 1).filter((l) => l.startsWith('  ') && l.includes(' now gives this wallet its $OREY holder price')).length === (newsStatus.holderNews ?? []).length,
    newsHead < 0 ? 'no such lines' : newsToolLines.slice(newsHead, newsHead + 4).join(' | '));
  // The same node busy again: one request without a holder price answering, a second waiting; the router's request,
  // at its holder price, goes into the holder lane, and the answer says how many it went ahead of, through the router to
  // the client, on the request in /orrery/status and the console.
  const plainC = await open(plainLaneWallet, 'lanes-plain-c');
  const plainD = await open(plainLaneWallet, 'lanes-plain-d');
  const aheadAsked = [laneAsk('again, without a holder price', plainC.channel)];
  await sleep(300);
  aheadAsked.push(laneAsk('again, second without', plainD.channel));
  await sleep(300);
  const aheadVia = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'gemma-3-27b-early', max_tokens: 16, messages: [{ role: 'user', content: 'Say hi.' }] }) })
    .then(async (r) => { await r.text(); return { status: r.status, ahead: r.headers.get('x-orrery-ahead'), kept: r.headers.get('x-orrery-kept-slot') }; });
  await Promise.all(aheadAsked);
  const aheadTrip = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { trips: { model: string; providerName: string; ahead?: number }[] }).trips.find((t) => t.model === 'gemma-3-27b-early' && t.providerName === 'Beacon Lanes');
  const aheadHtml = await (await fetch(`${ROUTER}/`)).text();
  const aheadAt = aheadHtml.indexOf('const tripAheadCap=');
  const { runInNewContext: runAheadPage } = await import('node:vm');
  const aheadCap = aheadAt < 0 || !aheadTrip ? '' : String(runAheadPage(`(${aheadHtml.slice(aheadAt + 'const tripAheadCap='.length, aheadHtml.indexOf(';\nconst ', aheadAt + 1))})(t)`, { t: aheadTrip }));
  check('a busy node tells a holder how many it went ahead of: the answer says so through the router, and the request in its status and console shows it',
    aheadVia.status === 200 && aheadVia.ahead === '1' && aheadTrip?.ahead === 1 && aheadCap === ' <span class=go>ahead of 1 in line</span>' && aheadHtml.includes('+tripKeptCap(t)+tripAheadCap(t)+'),
    `answer ${aheadVia.status}, x-orrery-ahead ${aheadVia.ahead ?? 'none'} · request: ${aheadTrip ? `ahead ${aheadTrip.ahead ?? 'not kept'}` : 'not listed'} · console: ${aheadCap.replace(/<[^>]+>/g, '').trim() || (aheadAt < 0 ? 'no such note' : 'silent')}`);
  const slotTrip = aheadTrip as { keptSlot?: boolean } | undefined;
  const slotCapAt = aheadHtml.indexOf('const tripHolderSlotCap=');
  const slotCap = slotCapAt < 0 || !slotTrip ? '' : String(runAheadPage(`(${aheadHtml.slice(slotCapAt + 'const tripHolderSlotCap='.length, aheadHtml.indexOf(';\nconst ', slotCapAt + 1))})(t)`, { t: slotTrip }));
  check('a node that answers a holder in the slot it keeps for $OREY holders while full for everyone else says so through the router, and the router console marks that request',
    aheadVia.status === 200 && aheadVia.kept === '1' && slotTrip?.keptSlot === true && slotCap === ' <span class=go>in a slot kept for $OREY holders, the rest full</span>' && aheadHtml.includes('+tripHolderSlotCap(t)+'),
    `x-orrery-kept-slot ${aheadVia.kept ?? 'none'} · request: ${slotTrip ? (slotTrip.keptSlot ? 'kept slot' : 'not marked') : 'not listed'} · console: ${slotCap.replace(/<[^>]+>/g, '').trim() || (slotCapAt < 0 ? 'no such note' : 'silent')}`);
  // And an agent asking through orrery mcp at the same busy node is told so under the answer.
  const plainE = await open(plainLaneWallet, 'lanes-plain-e');
  const plainF = await open(plainLaneWallet, 'lanes-plain-f');
  const agentAsked = [laneAsk('agent round, without a holder price', plainE.channel)];
  await sleep(300);
  agentAsked.push(laneAsk('agent round, second without', plainF.channel));
  await sleep(300);
  const { handle: aheadAskMcp } = await import('../src/mcp.ts');
  const aheadAsk = await (aheadAskMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ask', arguments: { model: 'gemma-3-27b-early', prompt: 'Say hi.', max_tokens: 16 } } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch((e) => String(e));
  await Promise.all(agentAsked);
  const aheadFooter = aheadAsk.split('\n').find((l) => l.startsWith('\u2014 answered by ')) ?? '';
  check('an agent asking through orrery mcp is told under the answer when a busy node let it in ahead of the line for holding $OREY',
    aheadFooter.includes(', ahead of 1 in line at a busy node'),
    aheadFooter.replace(/\$[0-9.]+/g, '$\u2026').slice(0, 220) || aheadAsk.slice(0, 160) || 'no answer');
  check('an agent asking through orrery mcp is told under the answer when it came from the slot a busy node keeps for $OREY holders',
    aheadFooter.includes(', ahead of 1 in line at a busy node, in a slot this node keeps for $OREY holders while every other slot was busy'),
    aheadFooter.replace(/\$[0-9.]+/g, '$\u2026').split(' for this answer')[1]?.slice(0, 200) || aheadAsk.slice(0, 160) || 'no answer');
  // What the router's console reads now, kept for pictures of it: each node's holder prices, where this wallet stands, and
  // the requests that went ahead of the line.
  writeFileSync(join(WORK, 'router-holder.json'), JSON.stringify({ status: await (await fetch(`${ROUTER}/orrery/status`)).json(), spend: await (await fetch(`${ROUTER}/orrery/spend?since=24h&by=model`)).json() }, null, 1));
  // The node says on /health how many slots it keeps for holders; the router reads it at its health check and its console
  // names it beside the node.
  await registry.checkHealth();
  const slotsRow = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers: { name: string | null; holderSlots?: { kept: number; of: number } }[] }).providers.find((x) => x.name === 'Beacon Lanes');
  const slotsHtml = await (await fetch(`${ROUTER}/`)).text();
  const slotsAt = slotsHtml.indexOf('const holderSlotsCap=');
  const { runInNewContext: runSlotsPage } = await import('node:vm');
  const slotsCap = slotsAt < 0 || !slotsRow ? '' : String(runSlotsPage(`(${slotsHtml.slice(slotsAt + 'const holderSlotsCap='.length, slotsHtml.indexOf(';\nconst ', slotsAt + 1))})(p)`, { p: slotsRow }));
  const slotsHealth = (await (await fetch('http://127.0.0.1:17295/health')).json()) as { slots?: number; holderSlots?: number };
  check('a node says on /health how many slots it keeps for $OREY holders, and the router console names it beside the node',
    slotsHealth.slots === 2 && slotsHealth.holderSlots === 1 && slotsRow?.holderSlots?.kept === 1 && slotsRow.holderSlots.of === 2 && slotsCap === ' <span class=cap>keeps 1 of 2 slots for $OREY holders</span>' && slotsHtml.includes('+holderSlotsCap(p)+'),
    `/health: ${slotsHealth.holderSlots ?? 'none'} of ${slotsHealth.slots ?? '?'} · router row: ${slotsRow?.holderSlots ? `${slotsRow.holderSlots.kept} of ${slotsRow.holderSlots.of}` : 'none'} · console: ${slotsCap.replace(/<[^>]+>/g, '').trim() || (slotsAt < 0 ? 'no such note' : 'silent')}`);
  const provSlotsOut = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'providers', '--rpc', RPC], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  const provSlotsLine = provSlotsOut.split('\n').find((l) => l.includes('Beacon Lanes')) ?? '';
  check('orrery providers says beside a node how many of its slots it keeps for $OREY holders',
    provSlotsLine.includes('keeps 1 of 2 slots for $OREY holders'),
    provSlotsLine.replace(/[1-9A-HJ-NP-Za-km-z]{32,44}/g, '<address>').replace(/\s+/g, ' ').slice(0, 200) || 'no Beacon Lanes line');
  const slotsQuote = (await (await fetch(`${ROUTER}/orrery/quote?model=gemma-3-27b-early`)).json()) as { rows?: { name: string; holderSlots?: { kept: number; of: number } }[]; text?: string };
  const slotsQuoteRow = (slotsQuote.rows ?? []).find((r) => r.name === 'Beacon Lanes');
  check('a quote names a node that keeps slots for $OREY holders and says this wallet can take them, on the row and in its words',
    slotsQuoteRow?.holderSlots?.kept === 1 && slotsQuoteRow.holderSlots.of === 2 && (slotsQuote.text ?? '').split('\n').includes('Beacon Lanes keeps 1 of 2 slots for $OREY holders: your wallet can take them when the rest are busy'),
    `row: ${slotsQuoteRow?.holderSlots ? `${slotsQuoteRow.holderSlots.kept} of ${slotsQuoteRow.holderSlots.of}` : 'none'} · ${(slotsQuote.text ?? '').split('\n').find((l) => l.includes('slots for $OREY holders')) ?? 'no line'}`);
  // provider check on Beacon Lanes' own provider.json: the slots it keeps for holders, against what its /health says.
  const beaconCfgPath = join(WORK, 'beacon-provider.json');
  writeFileSync(beaconCfgPath, JSON.stringify({ name: 'Beacon Lanes', region: 'eu-central', listen: 17295, host: '127.0.0.1', publicUrl: 'http://127.0.0.1:17295', rpcUrl: RPC, settleMint: usdc.toBase58(), wallet: join(laneDir, 'wallet.json'), dataDir: laneDir, upstream: { baseUrl: 'http://127.0.0.1:19113/v1' }, models: [{ id: 'gemma-3-27b', context: 131_072, maxOutput: 4_096, price: { input: 150_000, output: 600_000 } }, { id: 'gemma-3-27b-early', context: 131_072, maxOutput: 4_096, price: { input: 150_000, output: 600_000 }, holdersOnly: true }], redeem: { everySecs: 3_600, minUnits: 1 }, holder: { tiers: HOLDER_TIERS }, slots: 2, holderSlots: 1 }, null, 2));
  const beaconCheck = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'check', '--config', beaconCfgPath], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  const slotsCheckLine = beaconCheck.split('\n').find((l) => l.includes('holder slots')) ?? '';
  check('orrery provider check reads the slots a node keeps for $OREY holders from its /health and finds them as provider.json sets them',
    /✓\s+holder slots\s+1 of 2 kept for \$OREY holders, as \/health says/.test(slotsCheckLine),
    slotsCheckLine.replace(/\s+/g, ' ').slice(0, 160) || 'no holder slots line');
  const slotsModels = ((await (await fetch(`${ROUTER}/v1/models`)).json()) as { data: { id: string; holder_slots?: { nodes: number; open_to_you: number } }[] }).data.find((m) => m.id === 'gemma-3-27b-early');
  const { handle: slotsModelsMcp } = await import('../src/mcp.ts');
  const slotsModelsTool = await (slotsModelsMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'models', arguments: {} } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch((e) => String(e));
  const slotsModelsLine = slotsModelsTool.split('\n').find((l) => l.startsWith('gemma-3-27b-early ')) ?? '';
  check('/v1/models and the orrery mcp models tool count the nodes serving a model that keep slots for $OREY holders, and where this wallet takes them',
    slotsModels?.holder_slots?.nodes === 1 && slotsModels.holder_slots.open_to_you === 1 && slotsModelsLine.includes('1 node keeps slots for $OREY holders: your wallet takes them'),
    `/v1/models: ${slotsModels?.holder_slots ? `${slotsModels.holder_slots.nodes} node(s), ${slotsModels.holder_slots.open_to_you} open` : 'none'} · tool: ${slotsModelsLine.split('\u00b7').map((x) => x.trim()).find((x) => x.includes('slots for')) ?? 'silent'}`);
  const priceModels = ((await (await fetch(`${ROUTER}/v1/models`)).json()) as { data: { id: string; holder_price?: { nodes: number; best_off: number } }[] }).data.find((m) => m.id === 'gemma-3-27b-early');
  const priceServing = (((await (await fetch(`${ROUTER}/orrery/quote?model=gemma-3-27b-early`)).json()) as { rows?: { address: string }[] }).rows ?? []).map((r) => r.address);
  const priceOffs = (((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers: { address: string; yourOff?: number }[] }).providers).filter((p) => priceServing.includes(p.address) && (p.yourOff ?? 0) > 0).map((p) => p.yourOff ?? 0);
  const priceLine = slotsModelsTool.split('\n').find((l) => l.startsWith('gemma-3-27b-early ')) ?? '';
  const priceWant = priceOffs.length ? `your $OREY holder price at ${priceOffs.length} node${priceOffs.length === 1 ? '' : 's'}, ${priceOffs.length === 1 ? '' : 'up to '}\u2212${Math.max(...priceOffs) / 100}%` : '';
  check('/v1/models and the orrery mcp models tool say at how many nodes serving a model this wallet gets its $OREY holder price, and the most any of them takes off',
    priceOffs.length > 0 && priceModels?.holder_price?.nodes === priceOffs.length && priceModels.holder_price.best_off === Math.max(...priceOffs) && priceLine.includes(priceWant),
    `/v1/models: ${priceModels?.holder_price ? `${priceModels.holder_price.nodes} node(s), best \u2212${priceModels.holder_price.best_off / 100}%` : 'none'} · the router's rows: ${priceOffs.length} node(s) at ${priceOffs.map((o) => `\u2212${o / 100}%`).join(', ') || 'none'} · tool: ${priceLine.split('\u00b7').map((x) => x.trim()).find((x) => x.includes('holder price at')) ?? 'silent'}`);
  const perksAll = ((await (await fetch(`${ROUTER}/v1/models`)).json()) as { data: { id: string; holders_only?: { nodes: number; open_to_you: number }; holder_slots?: { nodes: number; open_to_you: number }; holder_price?: { nodes: number; best_off: number } }[] }).data;
  const perksWant = perksAll.filter((m) => ((m.holder_price?.nodes ?? 0) > 0 && (m.holder_price?.best_off ?? 0) > 0) || (m.holders_only?.open_to_you ?? 0) > 0 || (m.holder_slots?.open_to_you ?? 0) > 0).map((m) => m.id);
  const perksTool = await (slotsModelsMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'models', arguments: { holder_perks: true } } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch((e) => String(e));
  const perksLines = perksTool.split('\n');
  const perksIds = perksLines.slice(1).filter((l) => l && !l.startsWith(':private')).map((l) => l.split('  \u00b7  ')[0]);
  check('the orrery mcp models tool, asked for holder_perks, lists only the models where this wallet gets something for holding $OREY, under how many of the network\u2019s models they are',
    perksWant.length > 0 && perksWant.length < perksAll.length && perksLines[0] === `${perksWant.length} of ${perksAll.length} models give${perksWant.length === 1 ? 's' : ''} this wallet something for holding $OREY:` && perksIds.length === perksWant.length && perksWant.every((id) => perksIds.includes(id)) && perksIds.includes('gemma-3-27b-early'),
    `/v1/models: ${perksWant.length} of ${perksAll.length} with a perk (${perksWant.join(', ') || 'none'}) \u00b7 tool: ${perksLines[0] || 'silent'} \u00b7 rows ${perksIds.join(', ') || 'none'}`);
  const perksApi = (await (await fetch(`${ROUTER}/v1/models?holder_perks=1`)).json()) as { data: { id: string }[]; holder_perks?: { models: number; of: number } };
  const perksApiIds = perksApi.data.map((m) => m.id).filter((id) => !id.endsWith(':lan'));
  const perksPlain = ((await (await fetch(`${ROUTER}/v1/models`)).json()) as { data: { id: string }[]; holder_perks?: unknown });
  check('/v1/models?holder_perks=1 lists only the models where this wallet gets something for holding $OREY, for any OpenAI client, and says how many of the network\u2019s; without it the list is whole',
    perksWant.length > 0 && perksApiIds.length === perksWant.length && perksWant.every((id) => perksApiIds.includes(id)) && perksApi.holder_perks?.models === perksWant.length && perksApi.holder_perks?.of === perksAll.length && perksPlain.data.length === perksAll.length && perksPlain.holder_perks === undefined,
    `holder_perks=1: ${perksApiIds.join(', ') || 'none'} (${perksApi.holder_perks ? `${perksApi.holder_perks.models} of ${perksApi.holder_perks.of}` : 'no count'}) \u00b7 want ${perksWant.length} of ${perksAll.length} \u00b7 plain list ${perksPlain.data.length}`);
  const holderOnlyAsk = (model: string) => fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-holder-only': '1' }, body: JSON.stringify({ model, max_tokens: 8, messages: [{ role: 'user', content: 'Repeat: a lamp in a window' }] }) }).then(async (r) => ({ status: r.status, j: (await r.json()) as { error?: { code?: string; message?: string }; choices?: unknown[] } }));
  const holderOnlyModel = 'llama-3.3-70b';
  const holderOnlyAtList = (((await (await fetch(`${ROUTER}/orrery/quote?model=${holderOnlyModel}`)).json()) as { rows?: unknown[] }).rows ?? []).length;
  const tripsBeforeHolderOnly = router.trips.length;
  const holderOnlyNo = await holderOnlyAsk(holderOnlyModel);
  const { handle: holderOnlyMcp } = await import('../src/mcp.ts');
  const holderOnlyTool = await (holderOnlyMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[]; isError?: boolean } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ask', arguments: { model: holderOnlyModel, prompt: 'Repeat: a lamp in a window', holder_only: true, patience: 0 } } }, ROUTER, fetch, 'rehearsal').then((r) => ({ text: r?.result?.content?.[0]?.text ?? '', isError: !!r?.result?.isError })).catch((e) => ({ text: String(e), isError: true }));
  const tripsAfterHolderOnly = router.trips.length;
  const holderOnlyYes = await holderOnlyAsk('gemma-3-27b-early');
  const holderOnlyElse = (perksAll as { id: string; kind?: string; holder_price?: { nodes: number; best_off: number } }[]).filter((m) => !m.kind && (m.holder_price?.nodes ?? 0) > 0 && (m.holder_price?.best_off ?? 0) > 0).map((m) => m.id).sort();
  const holderOnlyElseSaid = holderOnlyElse.length > 1 ? `${holderOnlyElse.slice(0, -1).join(', ')} and ${holderOnlyElse[holderOnlyElse.length - 1]}` : holderOnlyElse.join('');
  const holderOnlyWant = `no node serving ${holderOnlyModel} gives this router's wallet its $OREY holder price, and a holder-only request asks only nodes that do: the ${holderOnlyAtList === 1 ? 'node' : `${holderOnlyAtList} nodes`} serving it at the list price ${holderOnlyAtList === 1 ? 'was' : 'were'} not asked; this wallet gets its holder price on ${holderOnlyElseSaid}`;
  check('x-orrery-holder-only (and holder_only on the ask tool in orrery mcp) sends one request only to nodes that give this wallet its $OREY holder price: a model with none is refused before any node is asked, naming the models this wallet does get its holder price on; a model with one is answered',
    !perksWant.includes(holderOnlyModel) && holderOnlyAtList > 0 && holderOnlyElse.length > 0 && holderOnlyElse.length <= 5 && holderOnlyNo.status === 403 && holderOnlyNo.j.error?.code === 'holder_only' && holderOnlyNo.j.error?.message === holderOnlyWant
      && holderOnlyTool.isError && holderOnlyTool.text.includes(holderOnlyWant) && tripsAfterHolderOnly === tripsBeforeHolderOnly && holderOnlyYes.status === 200 && (holderOnlyYes.j.choices?.length ?? 0) > 0,
    `${holderOnlyModel}: ${holderOnlyNo.status} ${holderOnlyNo.j.error?.code ?? ''} (${(holderOnlyNo.j.error?.message ?? '').slice(0, 90)}) \u00b7 tool ${holderOnlyTool.isError ? 'refused' : 'answered'} \u00b7 trips ${tripsAfterHolderOnly - tripsBeforeHolderOnly} \u00b7 gemma-3-27b-early: ${holderOnlyYes.status}`);
  const holderSuffixAsk = (model: string) => fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, max_tokens: 8, messages: [{ role: 'user', content: 'Repeat: a coin in a jar' }] }) }).then(async (r) => ({ status: r.status, j: (await r.json()) as { error?: { code?: string; message?: string }; choices?: unknown[] } }));
  const tripsBeforeHolderSuffix = router.trips.length;
  const holderSuffixNo = await holderSuffixAsk(`${holderOnlyModel}:holder`);
  const holderSuffixNoCheap = await holderSuffixAsk(`${holderOnlyModel}:holder:cheap`);
  const tripsAfterHolderSuffix = router.trips.length;
  const holderSuffixYes = await holderSuffixAsk('gemma-3-27b-early:holder');
  check('any OpenAI client can ask the same by the model name alone: :holder (also beside :cheap) goes only to nodes that give this wallet its $OREY holder price, refusing a model with none before any node is asked',
    holderSuffixNo.status === 403 && holderSuffixNo.j.error?.code === 'holder_only' && holderSuffixNo.j.error?.message === holderOnlyWant
      && holderSuffixNoCheap.status === 403 && holderSuffixNoCheap.j.error?.code === 'holder_only' && tripsAfterHolderSuffix === tripsBeforeHolderSuffix
      && holderSuffixYes.status === 200 && (holderSuffixYes.j.choices?.length ?? 0) > 0,
    `${holderOnlyModel}:holder: ${holderSuffixNo.status} ${holderSuffixNo.j.error?.code ?? ''} \u00b7 :holder:cheap: ${holderSuffixNoCheap.status} ${holderSuffixNoCheap.j.error?.code ?? ''} \u00b7 trips ${tripsAfterHolderSuffix - tripsBeforeHolderSuffix} \u00b7 gemma-3-27b-early:holder: ${holderSuffixYes.status}`);
  type HolderQuote = { rows: { name: string; address: string; full: string }[]; holderOnly?: { nodes: number; of: number }; text: string };
  const holderQuoteYes = (await (await fetch(`${ROUTER}/orrery/quote?model=gemma-3-27b-early:holder`)).json()) as HolderQuote;
  const holderQuoteAll = (await (await fetch(`${ROUTER}/orrery/quote?model=gemma-3-27b-early`)).json()) as HolderQuote;
  const holderQuoteNo = (await (await fetch(`${ROUTER}/orrery/quote?model=${holderOnlyModel}&holder_only=1`)).json()) as HolderQuote;
  const holderQuoteLineYes = holderQuoteYes.text.split('\n').find((l) => l.startsWith('with :holder: ')) ?? '';
  const holderQuotePaid = [...holderQuoteLineYes.matchAll(/\$([0-9.]+) instead of \$([0-9.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  const { handle: holderQuoteMcp } = await import('../src/mcp.ts');
  const holderQuoteTool = await (holderQuoteMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'quote', arguments: { model: 'gemma-3-27b-early', holder_only: true } } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch(() => '');
  check('a quote asked with :holder (or holder_only) prices only the nodes a holder-only request would ask, at this wallet\u2019s $OREY holder price beside the list price, or says none would be asked',
    holderQuoteYes.holderOnly?.nodes === priceOffs.length && holderQuoteYes.holderOnly.of === holderQuoteAll.rows.length && holderQuoteYes.rows.length === priceOffs.length
      && holderQuotePaid.length === priceOffs.length && holderQuotePaid.every(([paid, full]) => paid < full)
      && holderQuoteNo.rows.length === 0 && holderQuoteNo.holderOnly?.nodes === 0 && holderQuoteNo.text === `with :holder: no node serving ${holderOnlyModel} gives this wallet its $OREY holder price, so a holder-only request is refused; ${holderOnlyAtList === 1 ? 'the node' : `the ${holderOnlyAtList} nodes`} serving it at the list price ${holderOnlyAtList === 1 ? 'is' : 'are'} not asked`
      && holderQuoteTool.split('\n').includes(holderQuoteLineYes),
    `gemma-3-27b-early:holder: ${holderQuoteLineYes || 'no line'} \u00b7 ${holderQuoteYes.holderOnly ? `${holderQuoteYes.holderOnly.nodes} of ${holderQuoteYes.holderOnly.of}` : 'no count'} \u00b7 ${holderOnlyModel}: ${holderQuoteNo.text.slice(0, 80)} \u00b7 tool ${holderQuoteTool.split('\n').includes(holderQuoteLineYes) ? 'same line' : 'differs'}`);
  const holderModelsOn = router as unknown as { o: { holderModels?: boolean } };
  type HolderModelRow = { id: string; providers: number; kind?: string; holder_only?: boolean; lan_providers?: number; pricing: { prompt_per_million: number; completion_per_million: number }; holder_price?: { nodes: number; best_off: number } };
  const holderListedOff = ((await (await fetch(`${ROUTER}/v1/models`)).json()) as { data: HolderModelRow[] }).data;
  holderModelsOn.o.holderModels = true;
  const holderListedOn = ((await (await fetch(`${ROUTER}/v1/models`)).json()) as { data: HolderModelRow[] }).data;
  holderModelsOn.o.holderModels = false;
  const holderRowsOn = holderListedOn.filter((m) => m.id.endsWith(':holder'));
  const holderRowsWant = holderListedOff.filter((m) => !m.kind && (m.holder_price?.nodes ?? 0) > 0 && (m.holder_price?.best_off ?? 0) > 0).map((m) => `${m.id}:holder`);
  const gemmaHeld = holderRowsOn.find((m) => m.id === 'gemma-3-27b-early:holder');
  const gemmaBase = holderListedOff.find((m) => m.id === 'gemma-3-27b-early');
  check('with --holder-models, /v1/models also lists <model>:holder for each model where this wallet gets its $OREY holder price, counting only those nodes and priced at it, so a client that picks from the list can choose it',
    !holderListedOff.some((m) => m.id.endsWith(':holder')) && holderRowsOn.length === holderRowsWant.length && holderRowsWant.every((id) => holderRowsOn.some((m) => m.id === id))
      && !!gemmaHeld && !!gemmaBase && gemmaHeld.providers === priceOffs.length && gemmaHeld.holder_only === true && gemmaHeld.lan_providers === undefined
      && gemmaHeld.pricing.prompt_per_million < gemmaBase.pricing.prompt_per_million && gemmaHeld.pricing.completion_per_million < gemmaBase.pricing.completion_per_million
      && !holderRowsOn.some((m) => m.id === `${holderOnlyModel}:holder`) && holderListedOn.length === holderListedOff.length + holderRowsOn.length,
    `without it: ${holderListedOff.filter((m) => m.id.endsWith(':holder')).length} :holder rows \u00b7 with it: ${holderRowsOn.map((m) => `${m.id} (${m.providers})`).join(', ') || 'none'} \u00b7 gemma-3-27b-early per million ${gemmaBase ? `${gemmaBase.pricing.prompt_per_million}/${gemmaBase.pricing.completion_per_million}` : '?'} \u2192 ${gemmaHeld ? `${gemmaHeld.pricing.prompt_per_million}/${gemmaHeld.pricing.completion_per_million}` : 'not listed'}`);
  const tagStatus = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { holderPriceModels?: string[] };
  const tagWant = ((await (await fetch(`${ROUTER}/v1/models`)).json()) as { data: { id: string; holder_price?: { nodes: number; best_off: number } }[] }).data.filter((m) => (m.holder_price?.nodes ?? 0) > 0 && (m.holder_price?.best_off ?? 0) > 0).map((m) => m.id).sort();
  const tagAt = slotsHtml.indexOf('const holderTagSentence=');
  const { runInNewContext: runTag } = await import('node:vm');
  const tagLine = tagAt < 0 ? '' : String(runTag(`(${slotsHtml.slice(tagAt + 'const holderTagSentence='.length, slotsHtml.indexOf(';\nconst ', tagAt + 1))})(s)`, { s: tagStatus }));
  const tagList = tagWant.length > 5 ? `${tagWant.slice(0, 5).join(', ')} and ${tagWant.length - 5} more` : tagWant.length > 1 ? `${tagWant.slice(0, -1).join(', ')} and ${tagWant[tagWant.length - 1]}` : tagWant.join('');
  check('the router console says which models this wallet gets its $OREY holder price on, and that :holder on the model name asks only the nodes that give it',
    tagWant.length > 0 && JSON.stringify(tagStatus.holderPriceModels) === JSON.stringify(tagWant) && tagLine === `This wallet gets its holder price on ${tagList}: add :holder to the model name (${tagWant[0]}:holder) to ask only the nodes that give it.`
      && slotsHtml.includes("(holderTagSentence(s)?' '+holderTagSentence(s):'')"),
    tagLine || (tagAt < 0 ? 'no such sentence on the console' : 'silent'));
  // --holder-only: every request asks only the nodes at this wallet's holder price, as if each named :holder; the console and
  // the status say so, and x-orrery-holder-only: 0 sends one request past it.
  const wideOn = router as unknown as { o: { holderOnly?: boolean } };
  const wideAsk = (model: string, h: Record<string, string> = {}) => fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify({ model, max_tokens: 8, messages: [{ role: 'user', content: 'Repeat: a key on a hook' }] }) }).then(async (r) => ({ status: r.status, j: (await r.json()) as { error?: { code?: string; message?: string }; choices?: unknown[] } }));
  const wideQuoteRows = async (q: string) => (((await (await fetch(`${ROUTER}/orrery/quote?model=${q}`)).json()) as { rows?: unknown[] }).rows ?? []).length;
  const wideStatusOff = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { holderOnly?: boolean; holderPriceModels?: string[] };
  wideOn.o.holderOnly = true;
  let wideNo: Awaited<ReturnType<typeof wideAsk>>, widePast: Awaited<ReturnType<typeof wideAsk>>, wideYes: Awaited<ReturnType<typeof wideAsk>>, wideStatus: { holderOnly?: boolean; holderPriceModels?: string[] };
  let wideQuoteNo = -1, wideQuotePast = -1, wideTripsNo = -1;
  try {
    const before = router.trips.length;
    wideNo = await wideAsk(holderOnlyModel);
    wideTripsNo = router.trips.length - before;
    widePast = await wideAsk(holderOnlyModel, { 'x-orrery-holder-only': '0' });
    wideYes = await wideAsk('gemma-3-27b-early');
    wideQuoteNo = await wideQuoteRows(holderOnlyModel);
    wideQuotePast = await wideQuoteRows(`${holderOnlyModel}&holder_only=0`);
    wideStatus = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { holderOnly?: boolean; holderPriceModels?: string[] };
  } finally {
    wideOn.o.holderOnly = false;
  }
  const wideStatusAfter = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { holderOnly?: boolean };
  const wideYesTrip = router.trips[router.trips.length - 1] as { model: string; holderAsked?: boolean; off: number };
  const wideLine = tagAt < 0 ? '' : String(runTag(`(${slotsHtml.slice(tagAt + 'const holderTagSentence='.length, slotsHtml.indexOf(';\nconst ', tagAt + 1))})(s)`, { s: wideStatus }));
  const wideTail = '; this router asks only those nodes for every request (--holder-only), and x-orrery-holder-only: 0 sends one past it';
  check('orrery router --holder-only asks only the nodes that give this wallet its $OREY holder price for every request, as if each named :holder, and the quote prices the same nodes; x-orrery-holder-only: 0 sends one past it, and the console and the status say it is on',
    wideStatusOff.holderOnly === false && wideStatus.holderOnly === true && wideStatusAfter.holderOnly === false
      && wideNo.status === 403 && wideNo.j.error?.code === 'holder_only' && (wideNo.j.error?.message ?? '').startsWith(`no node serving ${holderOnlyModel} gives this router's wallet its $OREY holder price`) && (wideNo.j.error?.message ?? '').endsWith(wideTail) && wideTripsNo === 0
      && widePast.status === 200 && (widePast.j.choices?.length ?? 0) > 0 && wideYes.status === 200 && wideYesTrip.model === 'gemma-3-27b-early' && wideYesTrip.holderAsked === true && wideYesTrip.off > 0
      && wideQuoteNo === 0 && wideQuotePast > 0
      && wideLine === `This router asks only the nodes that give this wallet its holder price, for every request (--holder-only): it gets one on ${tagList}; x-orrery-holder-only: 0 sends a request past it.`,
    `${holderOnlyModel}: ${wideNo.status} ${wideNo.j.error?.code ?? ''} (…${(wideNo.j.error?.message ?? '').slice(-70)}) · with x-orrery-holder-only: 0 ${widePast.status} · gemma-3-27b-early ${wideYes.status} (${wideYesTrip.holderAsked ? 'asked as :holder' : 'not as :holder'}) · quote rows ${wideQuoteNo} / ${wideQuotePast} past it · status ${wideStatus.holderOnly} → ${wideStatusAfter.holderOnly} · console: ${wideLine || 'silent'}`);
  // Under --holder-only, /v1/models and the models tool of orrery mcp list only what the router would ask, at the holder price.
  type WideRow = { id: string; providers: number; pricing: { prompt_per_million: number; completion_per_million: number }; holder_price?: { nodes: number; best_off: number }; private_providers?: number; lan_providers?: number };
  const widePlain = (await (await fetch(`${ROUTER}/v1/models`)).json()) as { data: WideRow[]; holder_only?: unknown };
  const widePlainOwn = widePlain.data.filter((m) => !/:(lan|holder)$/.test(m.id));
  const wideWant = widePlainOwn.filter((m) => (m.holder_price?.nodes ?? 0) > 0 && (m.holder_price?.best_off ?? 0) > 0).map((m) => m.id).sort();
  wideOn.o.holderOnly = true;
  let wideList: { data: WideRow[]; holder_only?: { models: number; of: number } } = { data: [] }, wideWhole: { data: WideRow[]; holder_only?: unknown } = { data: [] }, wideToolText = '';
  try {
    wideList = (await (await fetch(`${ROUTER}/v1/models`)).json()) as typeof wideList;
    wideWhole = (await (await fetch(`${ROUTER}/v1/models?holder_only=0`)).json()) as typeof wideWhole;
    wideToolText = await (holderOnlyMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'models', arguments: {} } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch((e) => String(e));
  } finally {
    wideOn.o.holderOnly = false;
  }
  const wideIds = wideList.data.map((m) => m.id).sort();
  const wideGemma = wideList.data.find((m) => m.id === 'gemma-3-27b-early');
  const widePlainGemma = widePlainOwn.find((m) => m.id === 'gemma-3-27b-early');
  const wideHeadWant = `this router asks only the nodes that give this wallet its $OREY holder price (--holder-only): ${wideWant.length} of the network's ${widePlainOwn.length} models have one for it, priced at it:`;
  check('with orrery router --holder-only, /v1/models and the models tool of orrery mcp list only the models this wallet gets its $OREY holder price on, each counting only those nodes and priced at it, and say how many of the network’s; holder_only=0 lists them all',
    widePlain.holder_only === undefined && wideWant.length > 0 && JSON.stringify(wideIds) === JSON.stringify(wideWant) && !wideIds.includes(holderOnlyModel)
      && wideList.data.every((m) => m.providers === widePlainOwn.find((p) => p.id === m.id)?.holder_price?.nodes && m.private_providers === undefined && m.lan_providers === undefined)
      && !!wideGemma && !!widePlainGemma && wideGemma.pricing.prompt_per_million < widePlainGemma.pricing.prompt_per_million && wideGemma.pricing.completion_per_million < widePlainGemma.pricing.completion_per_million
      && wideList.holder_only?.models === wideWant.length && wideList.holder_only?.of === widePlainOwn.length
      && wideWhole.data.length === widePlain.data.length && wideWhole.holder_only === undefined
      && wideToolText.split('\n')[0] === wideHeadWant && wideToolText.includes('\ngemma-3-27b-early  ·  ') && !wideToolText.includes(`\n${holderOnlyModel}  ·  `),
    `listed ${wideIds.join(', ') || 'none'} (${wideList.holder_only ? `${wideList.holder_only.models} of ${wideList.holder_only.of}` : 'no count'}) · want ${wideWant.join(', ')} of ${widePlainOwn.length} · gemma-3-27b-early per million ${widePlainGemma ? `${widePlainGemma.pricing.prompt_per_million}/${widePlainGemma.pricing.completion_per_million}` : '?'} → ${wideGemma ? `${wideGemma.pricing.prompt_per_million}/${wideGemma.pricing.completion_per_million}` : '?'} · holder_only=0: ${wideWhole.data.length} rows · tool: ${wideToolText.split('\n')[0] || 'silent'}`);
  // The top of the router console: what holding $OREY took off today's answers beside what was spent, and "holder only".
  (router as unknown as { speedKept: unknown }).speedKept = null;
  const todayStatus = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { route?: string; holderOnly?: boolean; privateOnly?: boolean; heldToday?: { answers: number; usd: string } };
  const todaySpend = (await (await fetch(`${ROUTER}/orrery/spend?since=24h`)).json()) as { held?: { answers: number; usd: string } };
  const runTile = (fn: string, s: unknown) => {
    const at = slotsHtml.indexOf(`const ${fn}=`);
    return at < 0 ? null : runTag(`(${slotsHtml.slice(at + `const ${fn}=`.length, slotsHtml.indexOf(';\nconst ', at + 1))})(s)`, { s }) as [string, string] | null;
  };
  const todayTile = runTile('heldTodayTile', todayStatus);
  const todayRoute = runTile('routeTile', todayStatus);
  const todayWide = runTile('routeTile', { ...todayStatus, holderOnly: true });
  check('the top of the router console says what holding $OREY took off today’s answers, beside what was spent, and reads "holder only" under --holder-only',
    (todayStatus.heldToday?.answers ?? 0) > 0 && todayStatus.heldToday?.answers === todaySpend.held?.answers && todayStatus.heldToday?.usd === todaySpend.held?.usd
      && JSON.stringify(todayTile) === JSON.stringify([`$${todaySpend.held?.usd}`, `off ${todaySpend.held?.answers} answers today, for holding $OREY`])
      && JSON.stringify(todayRoute) === JSON.stringify([todayStatus.route, 'default route']) && JSON.stringify(todayWide) === JSON.stringify(['holder only', 'every request at your $OREY holder price'])
      && slotsHtml.includes("document.getElementById('sum').classList.toggle('five',!!ht)"),
    `heldToday ${todayStatus.heldToday ? `${todayStatus.heldToday.answers} answers, $${todayStatus.heldToday.usd}` : 'none'} · /orrery/spend 24h held ${todaySpend.held ? `${todaySpend.held.answers}, $${todaySpend.held.usd}` : 'none'} · tile: ${todayTile ? todayTile.join(' / ') : 'none'} · route tile ${todayRoute ? todayRoute.join(' / ') : 'none'} → ${todayWide ? todayWide.join(' / ') : 'none'}`);
  // Kept for a picture of the console's top while the router runs with --holder-only.
  wideOn.o.holderOnly = true;
  let todayShot: unknown = null;
  try { todayShot = await (await fetch(`${ROUTER}/orrery/status`)).json(); } finally { wideOn.o.holderOnly = false; }
  writeFileSync(join(WORK, 'router-heldtoday.json'), JSON.stringify({ status: todayShot, spend: await (await fetch(`${ROUTER}/orrery/spend?since=24h&by=model`)).json() }));
  // The status tool of orrery mcp says the same under what was spent today.
  const todayToolStatus = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { spentToday?: string; heldToday?: { answers: number; usd: string } };
  const todayTool = await (holderOnlyMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'status', arguments: {} } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch((e) => String(e));
  const todayToolLines = todayTool.split('\n');
  check('the status tool of orrery mcp says what holding $OREY took off today’s answers, under what was spent today',
    (todayToolStatus.heldToday?.answers ?? 0) > 1 && todayToolLines[0] === `spent today: $${todayToolStatus.spentToday}` && todayToolLines[1] === `held today: holding $OREY took $${todayToolStatus.heldToday?.usd} off ${todayToolStatus.heldToday?.answers} of today's answers (UTC)`,
    todayToolLines.slice(0, 2).join(' · ') || 'silent');
  // orrery doctor on the running router: with --holder-only it names the models the wallet gets its holder price on.
  const docPlain = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).filter((l) => l.what.trim() === 'holder only');
  wideOn.o.holderOnly = true;
  let docWide: { ok: boolean | null; what: string; detail: string }[] = [];
  try { docWide = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).filter((l) => l.what.trim() === 'holder only'); } finally { wideOn.o.holderOnly = false; }
  check('orrery doctor says when the running router asks only nodes at the wallet’s $OREY holder price, and which models it gets one on',
    docPlain.length === 0 && docWide.length === 1 && docWide[0].ok === true && docWide[0].detail === `every request asks only the nodes that give this wallet its $OREY holder price; it gets one on ${tagList}`,
    `without --holder-only: ${docPlain.length} line · with it: ${docWide.map((l) => `${l.ok ? '✓' : '✗'} ${l.detail}`).join(' | ') || 'silent'}`);
  // orrery doctor and /orrery/status say when the router asks busy nodes to keep its place (--keep-place).
  const keepDocPlain = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).filter((l) => l.what.trim() === 'keep your place');
  const { handle: keepMcp } = await import('../src/mcp.ts');
  const keepMcpText = () => (keepMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'status', arguments: {} } }, ROUTER, fetch, 'rehearsal').then((x) => x?.result?.content?.[0]?.text ?? '').catch((e) => String(e));
  const keepMcpPlain = (await keepMcpText()).split('\n').filter((l) => l.startsWith('keep your place:'));
  const keepOn = wideOn.o as { keepPlace?: boolean };
  keepOn.keepPlace = true;
  let keepDoc: { ok: boolean | null; what: string; detail: string }[] = [];
  let keepStatus: { keepPlace?: boolean } = {};
  let keepMcpOn: string[] = [];
  try {
    keepDoc = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).filter((l) => l.what.trim() === 'keep your place');
    keepStatus = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { keepPlace?: boolean };
    keepMcpOn = (await keepMcpText()).split('\n').filter((l) => l.startsWith('keep your place:'));
  } finally {
    keepOn.keepPlace = false;
  }
  check('orrery doctor and /orrery/status say when the running router asks busy nodes to keep its place, and which models its wallet gets the $OREY holder price on, where places are kept',
    keepDocPlain.length === 0 && keepDoc.length === 1 && keepDoc[0].ok === true && keepStatus.keepPlace === true
      && keepDoc[0].detail === `every request asks a busy node to hold this wallet's slot for its next step; nodes keep places for wallets at their $OREY holder price, which this wallet gets on ${tagList}`,
    `without --keep-place: ${keepDocPlain.length} line · with it: ${keepDoc.map((l) => `${l.ok ? '✓' : '✗'} ${l.detail}`).join(' | ') || 'silent'} · /orrery/status keepPlace ${keepStatus.keepPlace ?? 'not said'}`);
  check('the status tool of orrery mcp tells an agent when its router asks busy nodes to keep its place, in the line orrery doctor shows',
    keepMcpPlain.length === 0 && keepMcpOn.length === 1 && keepDoc.length === 1 && keepMcpOn[0] === `keep your place: ${keepDoc[0].detail}`,
    `without --keep-place: ${keepMcpPlain.length} line · with it: ${keepMcpOn.join(' | ') || 'silent'}`);
  type AskedSpend = { holderAsked?: { answers: number; usd: string; line: string }; held?: { answers: number; line: string }; total: { answers: number; usd: string; key: string; inputTokens: number; outputTokens: number }; rows: { key: string; answers: number; usd: string; inputTokens: number; outputTokens: number }[]; since: string; by: string };
  const askedSpend = (await (await fetch(`${ROUTER}/orrery/spend?since=7d`)).json()) as AskedSpend;
  const askedTrips = (router as unknown as { trips: { holderAsked?: boolean; off: number; saved?: string }[] }).trips.filter((t) => t.holderAsked);
  const askedSaved = askedTrips.reduce((n, t) => n + (typeof t.saved === 'string' ? Math.round(Number(t.saved) * 1e6) : 0), 0);
  const askedWantUsd = (askedSaved / 1e6).toFixed(6);
  const askedWantLine = askedTrips.length === 1 ? `One of these answers was asked for with :holder, so only nodes at your $OREY holder price could take it: $${askedWantUsd} off.` : `${askedTrips.length} of these answers were asked for with :holder, so only nodes at your $OREY holder price could take them: $${askedWantUsd} off.`;
  const { spendText: askedSpendText } = await import('../src/mcp.ts');
  const { heldNote: askedHeldNote } = await import('../src/router/console.ts');
  check('orrery spend, the spend tool in orrery mcp and the router console count the answers asked for with :holder (or x-orrery-holder-only), every one at this wallet\u2019s $OREY holder price, and what that took off them',
    askedTrips.length >= 2 && askedTrips.every((t) => t.off > 0) && askedSaved > 0 && askedSpend.holderAsked?.answers === askedTrips.length && askedSpend.holderAsked?.usd === askedWantUsd && askedSpend.holderAsked?.line === askedWantLine
      && askedSpendText(askedSpend as never).includes(askedWantLine) && askedHeldNote(askedSpend as never).includes(askedWantLine),
    askedSpend.holderAsked?.line ?? `nothing in /orrery/spend (${askedTrips.length} :holder answers on the router)`);
  const wonTrips = (router as unknown as { trips: { holderAsked?: boolean; provider: string; providerName: string }[] }).trips.filter((t) => t.holderAsked);
  const wonEarn = await Promise.all([...providerSpecs.map((p, i) => ({ port: p.port, key: (nodes[i] as unknown as { consoleKey?: () => string }).consoleKey?.() ?? '' })), { port: 17295, key: laneKey }].map((p) => fetch(`http://127.0.0.1:${p.port}/orrery/earnings?since=24h`, { headers: { 'x-orrery-console-key': p.key } }).then((r) => r.json() as Promise<{ holderAsked?: { answers: number; line: string } }>).catch(() => ({} as { holderAsked?: { answers: number; line: string } }))));
  const wonCount = wonEarn.reduce((n, x) => n + (x.holderAsked?.answers ?? 0), 0);
  const wonLines = wonEarn.filter((x) => x.holderAsked?.answers).map((x) => x.holderAsked!.line);
  const wonWant = (n: number) => n === 1 ? "One of these answers went to a router that asked only nodes giving it its $OREY holder price: without this node's holder price, it would not have been asked." : `${n} of these answers went to routers that asked only nodes giving them their $OREY holder price: without this node's holder price, it would not have been asked.`;
  const { nodeHeldNote: wonHeldNote } = await import('../src/provider/console.ts');
  check('a node counts in orrery provider earnings and its console the answers that went to routers asking only nodes at their $OREY holder price (:holder, passed on as x-orrery-holder-only): the requests its holder price won',
    wonTrips.length >= 2 && wonCount === wonTrips.length && wonEarn.filter((x) => x.holderAsked?.answers).every((x) => x.holderAsked!.line === wonWant(x.holderAsked!.answers) && wonHeldNote(x as never).includes(wonWant(x.holderAsked!.answers))),
    wonLines.join(' | ') || `no node counted any (${wonTrips.length} :holder answers on the router)`);
  const beaconEarn = (await (await fetch('http://127.0.0.1:17295/orrery/earnings?since=7d', { headers: { 'x-orrery-console-key': laneKey } })).json()) as { holders?: { line: string }; holdersOnly?: { line: string }; ahead?: { line: string }; keptSlot?: { line: string }; holderAsked?: { line: string }; tiebreak?: { line: string } };
  const beaconHolder = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'earnings', '--holder', '--config', beaconCfgPath], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('close', () => done(out.trim())); });
  const beaconWant = [beaconEarn.holders?.line, beaconEarn.holdersOnly?.line, beaconEarn.ahead?.line, beaconEarn.keptSlot?.line, beaconEarn.holderAsked?.line, beaconEarn.tiebreak?.line].filter((l): l is string => !!l);
  const beaconLines = beaconHolder.split('\n');
  writeFileSync(join(WORK, 'node-earnings-holder.json'), JSON.stringify({ at: new Date().toISOString(), command: 'orrery provider earnings --holder', out: beaconHolder }, null, 2));
  check('orrery provider earnings --holder puts everything holding $OREY did on a node in one place, a week of it, line for line as the running node counts it',
    /^What holding \$OREY did on Beacon Lanes in the last 7d, across its [\d,]+ answers?:$/.test(beaconLines[0] ?? '') && beaconWant.length >= 2 && JSON.stringify(beaconLines.slice(1)) === JSON.stringify(beaconWant),
    `${beaconHolder.split('\n').map((l) => l.slice(0, 90)).join(' / ').slice(0, 480)} · node counts ${beaconWant.length} line${beaconWant.length === 1 ? '' : 's'}`);
  // What Beacon Lanes' node console reads once it has answered :holder requests, kept for a picture of the node's books.
  writeFileSync(join(WORK, 'node-holderwon.json'), JSON.stringify(Object.fromEntries(await Promise.all(['/orrery/status', '/orrery/earnings?since=24h', '/orrery/books?since=7d'].map(async (p) => [p.split('?')[0], await (await fetch(`http://127.0.0.1:17295${p}`, { headers: { 'x-orrery-console-key': laneKey } })).json()])))));
  // What the router console reads once :holder requests have gone out, kept for a picture of the console's holder lines.
  writeFileSync(join(WORK, 'router-holdertag.json'), JSON.stringify({ status: await (await fetch(`${ROUTER}/orrery/status`)).json(), spend: await (await fetch(`${ROUTER}/orrery/spend?since=7d&by=day`)).json() }));
  const standSlotsStatus = await (await fetch(`${ROUTER}/orrery/status`)).json();
  const standSlotsAt = slotsHtml.indexOf('const holderSlotsSentence=');
  const { runInNewContext: runStandSlots } = await import('node:vm');
  const standSlots = standSlotsAt < 0 ? '' : String(runStandSlots(`(${slotsHtml.slice(standSlotsAt + 'const holderSlotsSentence='.length, slotsHtml.indexOf(';\nconst ', standSlotsAt + 1))})(s)`, { s: standSlotsStatus }));
  check('the router console says beside where its wallet stands how many nodes on the map keep slots for $OREY holders and where this wallet takes them',
    /^Slots kept for \$OREY holders on the map: at \d+ nodes?; this wallet takes them (there|at all of them|at \d+ of them)\.$/.test(standSlots) && slotsHtml.includes("(holderSlotsSentence(s)?' '+holderSlotsSentence(s):'')"),
    standSlots || (standSlotsAt < 0 ? 'no such sentence' : 'silent'));
  const slotsDoc = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'holder slots')?.detail ?? '';
  const { handle: slotsMcp } = await import('../src/mcp.ts');
  const slotsTool = await (slotsMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'status', arguments: {} } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch((e) => String(e));
  check('orrery doctor and the orrery mcp status tool name the nodes that keep slots for $OREY holders',
    /Beacon Lanes( keeps 1 of 2 slots for \$OREY holders| \(1 of 2\))/.test(slotsDoc) && slotsTool.split('\n').includes(`slots kept for $OREY holders: ${slotsDoc}`),
    `doctor: ${slotsDoc || 'silent'} · status tool ${slotsTool.split('\n').some((l) => l.startsWith('slots kept for $OREY holders: ')) ? 'says it' : 'silent'}`);
  // What the router's console reads now that Beacon Lanes says it keeps slots for holders, kept for pictures of it.
  writeFileSync(join(WORK, 'router-slots.json'), JSON.stringify({ status: await (await fetch(`${ROUTER}/orrery/status`)).json(), spend: await (await fetch(`${ROUTER}/orrery/spend?since=24h&by=model`)).json() }, null, 1));
  const aheadSpend = ((await (await fetch(`${ROUTER}/orrery/spend?since=24h`)).json()) as { ahead?: { answers: number; places: number; line: string } }).ahead;
  const { handle: aheadSpendMcp } = await import('../src/mcp.ts');
  const aheadSpendTool = await (aheadSpendMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'spend', arguments: {} } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch((e) => String(e));
  check('orrery spend and the orrery mcp spend tool count the answers that went ahead of the line at busy nodes for holding $OREY, and the places skipped',
    !!aheadSpend && aheadSpend.answers >= 1 && aheadSpend.places >= aheadSpend.answers && /^(One of these answers went ahead of \d+ requests? in line at a busy node|\d+ of these answers went ahead of \d+ requests in line at busy nodes), for holding \$OREY\.$/.test(aheadSpend.line)
    && aheadSpendTool.split('\n').includes(aheadSpend.line),
    aheadSpend ? `${aheadSpend.answers} answers, ${aheadSpend.places} places · ${aheadSpend.line} · tool ${aheadSpendTool.split('\n').includes(aheadSpend.line) ? 'says it' : 'silent'}` : 'spend says nothing of it');
  const aheadAtSpend = ((await (await fetch(`${ROUTER}/orrery/spend?since=24h`)).json()) as { ahead?: { at?: { name: string; answers: number; places: number }[]; atLine?: string } }).ahead;
  const aheadAtBeacon = (aheadAtSpend?.at ?? []).find((x) => x.name === 'Beacon Lanes');
  check('orrery spend and the orrery mcp spend tool name the busy nodes that let this wallet ahead of the line, with answers and places at each',
    !!aheadAtBeacon && aheadAtBeacon.answers >= 1 && aheadAtBeacon.places >= aheadAtBeacon.answers
    && /^Where: .*Beacon Lanes \(\d+ answers?, ahead of \d+ requests?\)/.test(aheadAtSpend?.atLine ?? '') && aheadSpendTool.split('\n').includes(aheadAtSpend?.atLine ?? '\u0000'),
    `${aheadAtSpend?.atLine || 'spend names no node'} · tool ${aheadSpendTool.split('\n').includes(aheadAtSpend?.atLine ?? '\u0000') ? 'says it' : 'silent'}`);
  const aheadAtNote = await consoleHeldNote(`${ROUTER}/orrery/spend?since=24h`);
  check('the router console names under the 7-day spend the busy nodes that let this wallet ahead of the line for holding $OREY',
    !!aheadAtSpend?.atLine && aheadAtNote.includes(aheadAtSpend.atLine),
    aheadAtNote ? aheadAtNote.slice(-140) : 'the console says nothing under the spend');
  const keptSpend = ((await (await fetch(`${ROUTER}/orrery/spend?since=24h`)).json()) as { keptSlot?: { answers: number; line: string } }).keptSlot;
  check('orrery spend, the orrery mcp spend tool and the router console count the answers busy nodes gave from slots kept for $OREY holders',
    !!keptSpend && keptSpend.answers >= 2 && keptSpend.line === `${keptSpend.answers} of these answers came from slots busy nodes keep for $OREY holders, with every other slot taken.`
    && aheadSpendTool.split('\n').includes(keptSpend.line) && aheadAtNote.includes(keptSpend.line),
    keptSpend ? `${keptSpend.line} · tool ${aheadSpendTool.split('\n').includes(keptSpend.line) ? 'says it' : 'silent'} · console ${aheadAtNote.includes(keptSpend.line) ? 'says it' : 'silent'}` : 'spend says nothing of it');
  const keptWhere = ((await (await fetch(`${ROUTER}/orrery/spend?since=24h`)).json()) as { keptSlot?: { answers: number; at?: { name: string; answers: number }[]; atLine?: string } }).keptSlot;
  const keptWhereTool = await (aheadSpendMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'spend', arguments: {} } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch((e) => String(e));
  const keptWhereNote = await consoleHeldNote(`${ROUTER}/orrery/spend?since=24h`);
  const keptWhereSum = (keptWhere?.at ?? []).reduce((n, r) => n + r.answers, 0);
  check('under the count of answers from slots kept for $OREY holders, orrery spend, the spend tool and the router console name the busy nodes that gave them',
    !!keptWhere?.atLine && keptWhere.atLine.startsWith('Where: Beacon Lanes (') && keptWhere.atLine.endsWith('.') && (keptWhere.at!.length > 3 || keptWhereSum === keptWhere.answers)
      && keptWhereTool.split('\n').includes(keptWhere.atLine) && keptWhereNote.includes(keptWhere.atLine),
    keptWhere ? `${keptWhere.atLine ?? 'no where line'} · tool ${keptWhere.atLine && keptWhereTool.split('\n').includes(keptWhere.atLine) ? 'says it' : 'silent'} · console ${keptWhere.atLine && keptWhereNote.includes(keptWhere.atLine) ? 'says it' : 'silent'}` : 'spend says nothing of kept slots');
  const { handle: refusedAskMcp, HOLDERS_ONLY_ASK_HINT: askHint } = await import('../src/mcp.ts');
  const asNonHolder = ((u: string, init?: RequestInit) => fetch(u, { ...init, headers: { ...((init?.headers ?? {}) as Record<string, string>), 'x-orrery-channel': plainA.channel } })) as typeof fetch;
  const refusedAsk = await (refusedAskMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ask', arguments: { model: 'gemma-3-27b-early', prompt: 'Say hi.', patience: 0 } } }, 'http://127.0.0.1:17295', asNonHolder, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch((e) => String(e));
  check('an agent turned away from a model kept for $OREY holders is told where to look: the ask tool gives the node\u2019s reason and points it at the models tool, which marks the ones its wallet gets into',
    refusedAsk.startsWith('the router could not answer: gemma-3-27b-early on this node is open to $OREY holders only') && refusedAsk.includes(`\n${askHint}`),
    refusedAsk.split('\n').map((l) => l.slice(0, 90)).join(' | ').slice(0, 220) || 'nothing');
  const spendHeld = ((await (await fetch(`${ROUTER}/orrery/spend?since=24h`)).json()) as { holdersOnly?: { answers: number; line: string } }).holdersOnly;
  check('orrery spend counts the answers that came from models kept for $OREY holders and says so under the total',
    !!spendHeld && spendHeld.answers >= 1 && /^(One of these answers came from a model its node keeps|\d+ of these answers came from models their nodes keep) for \$OREY holders\.$/.test(spendHeld.line),
    spendHeld ? `${spendHeld.answers} · ${spendHeld.line}` : 'spend says nothing of them');
  const keptDocH = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'holder models')?.detail ?? '';
  check('orrery doctor names the models nodes on the map keep for $OREY holders and where this router\u2019s wallet gets in',
    keptDocH.startsWith('gemma-3-27b-early at ') && keptDocH.includes('; your wallet gets in at '),
    keptDocH || 'doctor silent');
  const { handle: spendMcpH } = await import('../src/mcp.ts');
  const spendToolH = await (spendMcpH as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'spend', arguments: { since: '24h' } } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch(() => '');
  check('an agent reads through the orrery mcp spend tool how many of its answers came from models kept for $OREY holders',
    spendToolH.split('\n').some((l) => /^(One of these answers came from a model its node keeps|\d+ of these answers came from models their nodes keep) for \$OREY holders\.$/.test(l)),
    spendToolH.split('\n').slice(-2).join(' | ').slice(0, 200) || 'spend tool silent');
  const weekSpend = await (await fetch(`${ROUTER}/orrery/spend?since=7d&by=day`)).json();
  const weekHtml = await (await fetch(`${ROUTER}/`)).text();
  const heldAt = weekHtml.indexOf('const heldNote=');
  const { runInNewContext: runWeekPage } = await import('node:vm');
  const weekNote = heldAt < 0 ? '' : String(runWeekPage(`(${weekHtml.slice(heldAt + 'const heldNote='.length, weekHtml.indexOf(';\nconst ', heldAt + 1))})(sd)`, { sd: weekSpend }));
  check('the router console, running its own page code on the router\u2019s 7-day spend, says under it how many answers came from models kept for $OREY holders',
    / came from (a model its node keeps|models their nodes keep) for \$OREY holders\.$/.test(weekNote) && weekHtml.includes('hn=heldNote(sd)'),
    weekNote.slice(-110) || (heldAt < 0 ? 'the page has no such note' : 'silent'));
  // Answers the plain-wallet router paid in full at Beacon Lanes: every view of the spend says what 35% would have taken off.
  const couldRe = /(One of these answers was paid in full at a node that charges|[\d,]+ of these answers were paid in full at nodes that charge) \$OREY holders up to 35% less: up to \$[0-9.]+ off at (its|their) holder prices?\./;
  const spendPlainCli = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'spend', '--since', '7d'], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('close', () => done(out.trim())); });
  const couldCliLine = spendPlainCli.split('\n').find((l) => couldRe.test(l)) ?? '';
  const couldToolLine = spendToolH.split('\n').find((l) => couldRe.test(l)) ?? '';
  check('orrery spend, the spend tool of orrery mcp and the router console\u2019s 7-day spend each say what the $OREY holder price would have taken off the answers paid in full at nodes that list one',
    /^(One|[\d,]+) of these answers (was|were) paid in full/.test(couldCliLine) && couldCliLine.endsWith('.') && /^(One|[\d,]+) of these answers (was|were) paid in full/.test(couldToolLine) && couldRe.test(weekNote) && !!weekSpend.holderCould?.answers,
    `cli: ${couldCliLine.slice(0, 120) || 'none'} \u00b7 tool: ${couldToolLine ? 'same kind of line' : 'none'} \u00b7 console: ${(couldRe.exec(weekNote)?.[0] ?? 'none').slice(0, 80)}`);
  check('the router console says under the 7-day spend how many answers went ahead of the line at busy nodes for holding $OREY, from its own page code',
    / went ahead of \d+ requests? in line at (a busy node|busy nodes), for holding \$OREY\./.test(weekNote),
    weekNote.split('. ').filter((x) => x.includes('ahead')).join('. ').slice(0, 110) || 'nothing about the line');
  const { handle: holderStatusMcp } = await import('../src/mcp.ts');
  const holderStatusTool = await (holderStatusMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'status', arguments: {} } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch(() => '');
  const keptLine = holderStatusTool.split('\n').find((l) => l.startsWith('kept for $OREY holders: ')) ?? '';
  check('an agent reads through the orrery mcp status tool which models nodes keep for $OREY holders and where its wallet gets in',
    keptLine.startsWith('kept for $OREY holders: ') && keptLine.includes('gemma-3-27b-early') && keptLine.includes('; your wallet gets in at '),
    keptLine || 'status tool silent');
  const { holderFirstLine: holderFirstLineOf } = await import('../src/holder.ts');
  const laneEarn = ((await (await fetch('http://127.0.0.1:17295/orrery/earnings?since=24h', { headers: { 'x-orrery-console-key': laneKey } })).json()) as { holdersOnly?: { answers: number; line: string } }).holdersOnly;
  check('a node\u2019s earnings count the answers from models it keeps for $OREY holders and say so under the total',
    !!laneEarn && laneEarn.answers >= 1 && / came from (a model|models) this node keeps for \$OREY holders\.$/.test(laneEarn.line),
    laneEarn ? `${laneEarn.answers} · ${laneEarn.line}` : 'earnings say nothing of them');
  const laneAhead = ((await (await fetch('http://127.0.0.1:17295/orrery/earnings?since=24h', { headers: { 'x-orrery-console-key': laneKey } })).json()) as { ahead?: { answers: number; places: number; line: string } }).ahead;
  check('a node\u2019s earnings count the answers it gave $OREY holders ahead of the line, and the places they skipped',
    !!laneAhead && laneAhead.answers >= 1 && laneAhead.places >= laneAhead.answers && /^(One of these answers went to a \$OREY holder|\d+ of these answers went to \$OREY holders) ahead of \d+ requests? in line\.$/.test(laneAhead.line),
    laneAhead ? `${laneAhead.answers} answers, ${laneAhead.places} places · ${laneAhead.line}` : 'earnings say nothing of it');
  const laneFirst = ((await (await fetch('http://127.0.0.1:17295/orrery/status', { headers: { 'x-orrery-console-key': laneKey } })).json()) as { holdersOnly?: { model: string; answered: number; refused: number }[] }).holdersOnly ?? [];
  const laneFirstRow = laneFirst.find((r) => r.model === 'gemma-3-27b-early');
  const lanePage = await (await fetch(`http://127.0.0.1:17295/?key=${laneKey}`)).text();
  const laneEarnAll = await (await fetch('http://127.0.0.1:17295/orrery/earnings?since=24h', { headers: { 'x-orrery-console-key': laneKey } })).json();
  const laneRecent = ((await (await fetch('http://127.0.0.1:17295/orrery/status', { headers: { 'x-orrery-console-key': laneKey } })).json()) as { recent?: { ahead?: number }[] }).recent ?? [];
  const aheadRow = laneRecent.find((r) => (r.ahead ?? 0) > 0);
  const nodeAheadAt = lanePage.indexOf('const nodeAheadCap=');
  const { runInNewContext: runNodeAhead } = await import('node:vm');
  const nodeAheadNote = nodeAheadAt < 0 || !aheadRow ? '' : String(runNodeAhead(`(${lanePage.slice(nodeAheadAt + 'const nodeAheadCap='.length, lanePage.indexOf(';\nconst ', nodeAheadAt + 1))})(r)`, { r: aheadRow }));
  check('the node console marks an answer it gave a $OREY holder ahead of the line, from its own page code',
    !!aheadRow && /^ <span class=go>ahead of \d+ in line<\/span>$/.test(nodeAheadNote) && lanePage.includes("+nodeAheadCap(r)+'</td></tr>'"),
    nodeAheadNote.replace(/<[^>]+>/g, '').trim() || (aheadRow ? (nodeAheadAt < 0 ? 'no such note' : 'silent') : 'no answer kept its place in line'));
  const keptRows = (laneRecent as { keptSlot?: boolean }[]).filter((r) => r.keptSlot === true);
  const nodeKeptAt = lanePage.indexOf('const nodeKeptSlotCap=');
  const nodeKeptNote = nodeKeptAt < 0 || !keptRows.length ? '' : String(runNodeAhead(`(${lanePage.slice(nodeKeptAt + 'const nodeKeptSlotCap='.length, lanePage.indexOf(';\nconst ', nodeKeptAt + 1))})(r)`, { r: keptRows[0] }));
  check('the node console tags the answers it gave $OREY holders from the slot it keeps for them while every other slot was answering',
    keptRows.length >= 2 && nodeKeptNote === ' <span class=go>kept slot, the rest full</span>' && lanePage.includes('+nodeKeptSlotCap(r)+nodeAheadCap(r)+'),
    `${keptRows.length} answers marked in the node's list · ${nodeKeptNote.replace(/<[^>]+>/g, '').trim() || (nodeKeptAt < 0 ? 'no such note' : 'silent')}`);
  const heldNoteAt = lanePage.indexOf('const nodeHeldNote=');
  const { runInNewContext: runHeldNote } = await import('node:vm');
  const laneHeldNote = heldNoteAt < 0 ? '' : String(runHeldNote(`(${lanePage.slice(heldNoteAt + 'const nodeHeldNote='.length, lanePage.indexOf(';\nconst ', heldNoteAt + 1))})(e)`, { e: laneEarnAll }));
  check('the node console, running its own page code on the node\u2019s earnings, says under them how many answers came from models it keeps for $OREY holders',
    / came from (a model|models) this node keeps for \$OREY holders\.$/.test(laneHeldNote) && lanePage.includes('hl=nodeHeldNote(e)'),
    laneHeldNote.slice(-120) || (heldNoteAt < 0 ? 'the page has no such note' : 'silent'));
  const laneKeptEarn = (laneEarnAll as { keptSlot?: { answers: number; line: string } }).keptSlot;
  check('a node\u2019s earnings count the answers it gave $OREY holders from the slots it keeps for them, and its console says it under them',
    !!laneKeptEarn && laneKeptEarn.answers >= 2 && laneKeptEarn.line === `${laneKeptEarn.answers} of these answers went to $OREY holders from the slots this node keeps for them, the rest full.` && laneHeldNote.includes(laneKeptEarn.line),
    laneKeptEarn ? `${laneKeptEarn.line} · console ${laneHeldNote.includes(laneKeptEarn.line) ? 'says it' : 'silent'}` : 'earnings say nothing of it');
  const hfAt = lanePage.indexOf('const holderFirstSentence=');
  const { runInNewContext: runLanePage } = await import('node:vm');
  const laneConsoleFirst = hfAt < 0 ? '' : String(runLanePage(`(${lanePage.slice(hfAt + 'const holderFirstSentence='.length, lanePage.indexOf(';\nconst ', hfAt + 1))})(s.holdersOnly)`, { s: { holdersOnly: laneFirst } }));
  check('the node console, running its own page code on the node\u2019s live status, says what the model kept for $OREY holders answered for them and turned away',
    laneConsoleFirst.startsWith('Kept for $OREY holders: gemma-3-27b-early answered ') && laneConsoleFirst.endsWith(' without the holder price, since the node started.') && lanePage.includes('id="holderfirst"'),
    laneConsoleFirst || (hfAt < 0 ? 'the page has no such sentence' : 'silent'));
  check('a node keeping a model for $OREY holders counts it: its status says what that model answered for holders and turned away, and orrery provider status prints it',
    !!laneFirstRow && laneFirstRow.answered >= 1 && laneFirstRow.refused >= 1 && (holderFirstLineOf(laneFirst) ?? '').startsWith('kept for holders: gemma-3-27b-early answered '),
    holderFirstLineOf(laneFirst) ?? 'status says nothing of it');
  const modelsCliH = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'models', '--rpc', RPC], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out)); });
  const earlyCli = modelsCliH.split('\n').find((l) => l.startsWith('gemma-3-27b-early ')) ?? '';
  check('orrery models says which models nodes keep for $OREY holders: the holder-first model read from chain is marked on its line',
    earlyCli.includes('  \u00b7 for $OREY holders only (its node keeps it for them)'),
    earlyCli.replace(/\s+/g, ' ').slice(0, 160) || 'no gemma-3-27b-early line');
  const { handle: heldAskMcp } = await import('../src/mcp.ts');
  const heldAsk = await (heldAskMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ask', arguments: { model: 'gemma-3-27b-early', prompt: 'Say hi.', max_tokens: 16, patience: 0 } } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch((e) => String(e));
  const heldFooter = heldAsk.split('\n').find((l) => l.startsWith('\u2014 answered by')) ?? '';
  check('an agent asking a model kept for $OREY holders is told in the ask tool what holding did for that answer: the holder price and that the node keeps the model for holders',
    / at your \$OREY holder price \(\u221235%(, \$[0-9.]+ off)?\), from a model this node keeps for \$OREY holders/.test(heldFooter),
    heldFooter.replace(/\(.{6}\u2026\)/, '').slice(0, 200) || heldAsk.slice(0, 160));
  const tripStatus = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { trips: { model: string; holdersOnly?: boolean }[] };
  const heldTrip = tripStatus.trips.find((t) => t.model === 'gemma-3-27b-early');
  const tripHtml = await (await fetch(`${ROUTER}/`)).text();
  const tripCapAt = tripHtml.indexOf('const tripKeptCap=');
  const { runInNewContext: runTripPage } = await import('node:vm');
  const tripCap = tripCapAt < 0 || !heldTrip ? '' : String(runTripPage(`(${tripHtml.slice(tripCapAt + 'const tripKeptCap='.length, tripHtml.indexOf(';\nconst ', tripCapAt + 1))})(t)`, { t: heldTrip }));
  check('the router console marks a request that went to a model its node keeps for $OREY holders (holdersOnly on the request in /orrery/status)',
    heldTrip?.holdersOnly === true && tripCap === ' <span class=cap>a model kept for holders</span>' && tripHtml.includes('+tripKeptCap(t)+'),
    `request ${heldTrip ? (heldTrip.holdersOnly ? 'marked' : 'not marked') : 'not found'} · console ${tripCap.replace(/<[^>]+>/g, '').trim() || (tripCapAt < 0 ? 'no such note' : 'silent')}`);
  const heldQuote = (await (await fetch(`${ROUTER}/orrery/quote?model=gemma-3-27b-early`)).json()) as { rows?: { name: string; holdersOnly?: boolean; youGetIn?: boolean }[]; text?: string };
  const heldRow = (heldQuote.rows ?? []).find((r) => r.name === 'Beacon Lanes');
  check('a quote for a model a node keeps for $OREY holders marks that node and says under the prices that this wallet gets in there',
    heldRow?.holdersOnly === true && heldRow.youGetIn === true && (heldQuote.text ?? '').includes('\nBeacon Lanes keeps gemma-3-27b-early for $OREY holders: your wallet gets in'),
    `row ${heldRow ? `${heldRow.holdersOnly ? 'holders only' : 'open'}${heldRow.youGetIn ? ', gets in' : ''}` : 'none'} · ${(heldQuote.text ?? '').split('\n').find((l) => l.includes('keeps gemma')) ?? 'no line'}`);
  const laneProvRow = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers: { name: string | null; holdersOnly?: { models: string[]; youGetIn: boolean } }[] }).providers.find((x) => x.name === 'Beacon Lanes');
  const consoleHtmlH = await (await fetch(`${ROUTER}/`)).text();
  const capAtH = consoleHtmlH.indexOf('const holderModelsCap=');
  const { runInNewContext: runPageH } = await import('node:vm');
  const haloTierRow = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers: { name: string | null; holderTiers?: { share: number; off: number }[]; yourOff?: number }[] }).providers.find((x) => x.name === 'Halo Compute');
  const tiersAt = consoleHtmlH.indexOf('const holderTiersCap=');
  const { runInNewContext: runTiersPage } = await import('node:vm');
  const haloTiersCap = tiersAt < 0 || !haloTierRow ? '' : String(runTiersPage(`(${consoleHtmlH.slice(tiersAt + 'const holderTiersCap='.length, consoleHtmlH.indexOf(';\nconst ', tiersAt + 1))})(p)`, { p: haloTierRow }));
  check('the router console lists beside a node the holder prices it offers and the one this wallet gets there',
    (haloTierRow?.holderTiers?.length ?? 0) > 0 && haloTierRow?.yourOff === 3_500 && haloTiersCap.startsWith(' <span class=cap>$OREY holders \u2212') && haloTiersCap.endsWith(', yours \u221235%</span>') && consoleHtmlH.includes('+holderTiersCap(p)+'),
    haloTiersCap.replace(/<[^>]+>/g, '').trim() || (tiersAt < 0 ? 'no such note' : 'silent'));
  const laneCap = capAtH < 0 || !laneProvRow ? '' : String(runPageH(`(${consoleHtmlH.slice(capAtH + 'const holderModelsCap='.length, consoleHtmlH.indexOf(';\nconst ', capAtH + 1))})(p)`, { p: laneProvRow }));
  const standAt = consoleHtmlH.indexOf('const holderModelsSentence=');
  const laneStatusAll = await (await fetch(`${ROUTER}/orrery/status`)).json();
  const standSentence = standAt < 0 ? '' : String(runPageH(`(${consoleHtmlH.slice(standAt + 'const holderModelsSentence='.length, consoleHtmlH.indexOf(';\nconst ', standAt + 1))})(s)`, { s: laneStatusAll }));
  check('the router console says beside where the wallet stands how many models nodes on the map keep for $OREY holders and where this wallet gets in',
    /^Kept for \$OREY holders on the map: \d+ models? at \d+ nodes?; this wallet gets in at /.test(standSentence) && consoleHtmlH.includes("holderModelsSentence(s)?' '+holderModelsSentence(s)"),
    standSentence || (standAt < 0 ? 'the page has no such sentence' : 'silent'));
  check('the router console, running its own page code on the router\u2019s live status, names the models a node keeps for $OREY holders beside its model count, and says this wallet gets in',
    laneProvRow?.holdersOnly?.models.includes('gemma-3-27b-early') === true && laneProvRow.holdersOnly.youGetIn === true && laneCap === ' <span class=cap>gemma-3-27b-early: $OREY holders only, your wallet gets in</span>' && consoleHtmlH.includes("p.models+holderModelsCap(p)"),
    `row ${laneProvRow?.holdersOnly ? `${laneProvRow.holdersOnly.models.join(', ')} · ${laneProvRow.holdersOnly.youGetIn ? 'gets in' : 'not in'}` : 'nothing'} · console ${laneCap.replace(/<[^>]+>/g, '').trim() || (capAtH < 0 ? 'no such note' : 'silent')}`);
  const holderModelRow = ((await (await fetch(`${ROUTER}/v1/models`)).json()) as { data: { id: string; holders_only?: { nodes: number; open_to_you: number } }[] }).data.find((m) => m.id === 'gemma-3-27b-early');
  const { handle: holderModelsMcp } = await import('../src/mcp.ts');
  const holderModelsTool = await (holderModelsMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'models', arguments: {} } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch(() => '');
  const earlyLine = holderModelsTool.split('\n').find((l) => l.startsWith('gemma-3-27b-early  \u00b7')) ?? '';
  check('an agent sees the models kept for $OREY holders: /v1/models counts the nodes that keep one for holders and how many let this wallet in, and the MCP models tool says so on that model\u2019s line',
    holderModelRow?.holders_only?.nodes === 1 && holderModelRow.holders_only.open_to_you === 1 && earlyLine.includes('  \u00b7  open to $OREY holders only at 1 node: your wallet gets in'),
    `/v1/models ${holderModelRow?.holders_only ? `${holderModelRow.holders_only.nodes} node, ${holderModelRow.holders_only.open_to_you} open to this wallet` : 'nothing'} · mcp ${earlyLine || 'silent'}`);
  await laneNode.close();
  registry.entries.delete(laneAddr);
  laneUp.kill('SIGTERM');
}

// Holders first on a new node: "holdersFirstUntil" 40 s ahead puts that time in Dawn Works' price list, pinned on chain
// with the rest. Until then every model it serves answers only wallets that get its holder price; a wallet without one is
// told until when before anything is owed, routers count its models as kept for holders, and the rehearsal's router (2%)
// is answered. When the window ends, the router opens it to every wallet at its next health check, from the list it
// already holds, and its console says so.
{
  const dawnUp = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/devtools/mock-upstream.ts'), '19114', '0', 'dawn'], { stdio: 'ignore' });
  procs.push(dawnUp);
  const dawnWallet = Keypair.generate();
  const dawnDir = join(WORK, 'providers', 'dawn');
  mkdirSync(dawnDir, { recursive: true });
  writeFileSync(join(dawnDir, 'wallet.json'), JSON.stringify(Array.from(dawnWallet.secretKey)));
  const dawnUntil = new Date(Date.now() + 50_000).toISOString();
  const dawnNode = new ProviderNode({
    name: 'Dawn Works', region: 'eu-west', listen: 17296, host: '127.0.0.1', publicUrl: 'http://127.0.0.1:17296', rpcUrl: RPC, settleMint: usdc.toBase58(),
    wallet: join(dawnDir, 'wallet.json'), dataDir: dawnDir, upstream: { baseUrl: 'http://127.0.0.1:19114/v1' },
    models: [{ id: 'qwen3-8b-dawn', context: 32_768, maxOutput: 2_048, price: { input: 80_000, output: 320_000 } }],
    redeem: { everySecs: 3_600, minUnits: 1 }, holder: { tiers: HOLDER_TIERS }, holdersFirstUntil: dawnUntil,
  } as ConstructorParameters<typeof ProviderNode>[0]);
  dawnNode.log = (l) => console.log(`    [Dawn] ${l}`);
  await fund(dawnWallet.publicKey);
  await fund(dawnNode.node.publicKey);
  await sendAndConfirmTransaction(conn, new Transaction().add(dawnNode.registerInstruction(dawnWallet.publicKey)), [dawnWallet]);
  await dawnNode.listen();
  const dawnAddr = dawnNode.pda.toBase58();
  for (let i = 0; i < 20 && !(await fetch('http://127.0.0.1:19114/v1/models').then((r) => r.ok, () => false)); i++) await sleep(250);
  const dawnPlainWallet = Keypair.generate();
  await fund(dawnPlainWallet.publicKey, 2);
  const dawnPlainAta = await getOrCreateAssociatedTokenAccount(conn, admin, usdc, dawnPlainWallet.publicKey);
  await mintTo(conn, admin, usdc, dawnPlainAta.address, admin, USD);
  const dawnPlain = await new Channels(conn, dawnPlainWallet, Keypair.generate(), usdc, join(WORK, 'home/dawn-plain.json'), { deposit: USD / 10n, topUpBelow: 0n, dailyCap: USD }).ensure(dawnAddr, 1n);
  const dawnList = (await (await fetch('http://127.0.0.1:17296/v1/manifest')).json()) as { holdersFirstUntil?: string; models: { id: string; holdersOnly?: boolean }[] };
  const dawnRefused = await fetch('http://127.0.0.1:17296/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-channel': dawnPlain.channel }, body: JSON.stringify({ model: 'qwen3-8b-dawn', max_tokens: 16, messages: [{ role: 'user', content: 'Say hi.' }] }) })
    .then(async (r) => ({ status: r.status, j: (await r.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null }));
  const dawnAt = new Date(dawnUntil);
  const dawnWant = `this node is open to $OREY holders first, from 0.1% of the supply, until ${dawnAt.getUTCDate()} ${dawnAt.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })} ${dawnUntil.slice(11, 16)} UTC`;
  await registry.refresh();
  const dawnRow = ((await (await fetch(`${ROUTER}/v1/models`)).json()) as { data: { id: string; holders_only?: { nodes: number; open_to_you: number } }[] }).data.find((m) => m.id === 'qwen3-8b-dawn');
  const dawnVia = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'qwen3-8b-dawn', max_tokens: 16, messages: [{ role: 'user', content: 'Say hi.' }] }) })
    .then(async (r) => ({ status: r.status, name: r.headers.get('x-orrery-provider-name'), first: r.headers.get('x-orrery-holders-first-until'), said: (await import('../src/mcp.ts')).holderAnswerText(r.headers), text: (await r.text()).slice(0, 160) }));
  check('a new node can open to $OREY holders first: its price list names until when, a wallet without the holder price is told so before anything is owed, routers count its models as kept for holders, and a holder’s router is answered',
    dawnList.holdersFirstUntil === dawnUntil && dawnList.models.every((m) => !m.holdersOnly)
      && dawnRefused.status === 403 && dawnRefused.j?.error?.code === 'holders_only' && dawnRefused.j.error.message === dawnWant
      && dawnRow?.holders_only?.nodes === 1 && dawnRow.holders_only.open_to_you === 1
      && dawnVia.status === 200 && dawnVia.name === 'Dawn Works',
    `list: until ${dawnList.holdersFirstUntil ?? 'none'} · without a holder price: ${dawnRefused.status} ${dawnRefused.j?.error?.message ?? dawnRefused.j?.error?.code ?? ''} · /v1/models: ${dawnRow?.holders_only ? `${dawnRow.holders_only.nodes} node, ${dawnRow.holders_only.open_to_you} open to this wallet` : 'not kept'} · the router (2%): ${dawnVia.status} ${dawnVia.name ?? dawnVia.text}`);
  // The holder's answer from Dawn Works, in its holders-first window, says in the router console's list until when the
  // holder got in early, from the list the router already holds.
  const dawnTrip = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { trips: { providerName: string; model: string; holdersOnly?: boolean; firstUntil?: string }[] }).trips.find((t) => t.providerName === 'Dawn Works' && t.model === 'qwen3-8b-dawn');
  const earlyHtml = await (await fetch(`${ROUTER}/`)).text();
  const earlyFnAt = earlyHtml.indexOf('const tripKeptCap=');
  const { runInNewContext: runEarlyPage } = await import('node:vm');
  const earlyCap = earlyFnAt < 0 || !dawnTrip ? '' : String(runEarlyPage(`(${earlyHtml.slice(earlyFnAt + 'const tripKeptCap='.length, earlyHtml.indexOf(';\nconst ', earlyFnAt + 1))})(t)`, { t: dawnTrip }));
  const earlyWant = ` <span class=cap>in early: holders first here until ${dawnAt.getUTCDate()} ${dawnAt.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })} ${dawnUntil.slice(11, 16)} UTC</span>`;
  check('an answer from a node in its holders-first window says until when the holder got in early: firstUntil on the request in /orrery/status, and the router console\'s list says "in early: holders first here until …"',
    dawnTrip?.holdersOnly === true && dawnTrip.firstUntil === new Date(dawnUntil).toISOString() && earlyCap === earlyWant,
    `request: ${dawnTrip ? `firstUntil ${dawnTrip.firstUntil ?? 'none'}` : 'not found'} · console: ${earlyCap.replace(/<[^>]+>/g, '').trim() || 'nothing said'}`);
  // The router's status, orrery doctor and its console name Dawn Works as open to holders first, until when, and that this
  // wallet gets in, apart from the models nodes keep for holders.
  const mapFirst = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers: { name?: string | null; address?: string; holdersOnly?: { models: string[] }; holdersFirst?: { until: string; youGetIn: boolean } }[] };
  const dawnRowMap = mapFirst.providers.find((p) => p.name === 'Dawn Works');
  const firstOpenNow = mapFirst.providers.filter((p) => p.holdersFirst);
  const mapWhen = `${dawnAt.getUTCDate()} ${dawnAt.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })} ${dawnUntil.slice(11, 16)} UTC`;
  const mapDoc = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'holders first')?.detail ?? '';
  const mapHtml = await (await fetch(`${ROUTER}/`)).text();
  const mapFnAt = mapHtml.indexOf('const holdersFirstMapSentence=');
  const mapSaid = mapFnAt < 0 ? '' : String((await import('node:vm')).runInNewContext(`(${mapHtml.slice(mapFnAt + 'const holdersFirstMapSentence='.length, mapHtml.indexOf(';\nconst ', mapFnAt + 1))})(s)`, { s: mapFirst }));
  check('orrery doctor and the router console name a node open to $OREY holders first on the map, until when, and that this wallet gets in, apart from the models nodes keep for holders: holdersFirst on its row in /orrery/status',
    firstOpenNow.length === 1 && dawnRowMap?.holdersFirst?.until === new Date(dawnUntil).toISOString() && dawnRowMap.holdersFirst.youGetIn === true
      && !(dawnRowMap.holdersOnly?.models ?? []).includes('qwen3-8b-dawn')
      && mapDoc === `Dawn Works until ${mapWhen}; your wallet gets in at it`
      && mapSaid === `Open to $OREY holders first on the map: Dawn Works until ${mapWhen}; this wallet gets in at it.`,
    `row: ${dawnRowMap?.holdersFirst ? `until ${dawnRowMap.holdersFirst.until}, ${dawnRowMap.holdersFirst.youGetIn ? 'gets in' : 'not in'}` : 'no holdersFirst'}${(dawnRowMap?.holdersOnly?.models ?? []).length ? ` · holdersOnly ${dawnRowMap!.holdersOnly!.models.join(',')}` : ''} · doctor: ${mapDoc || 'silent'} · console: ${mapSaid || 'silent'}`);
  // The console's list of nodes marks Dawn Works on its own row, beside its name.
  const rowFnAt = mapHtml.indexOf('const holdersFirstCap=');
  const rowCaps = rowFnAt < 0 ? [] : mapFirst.providers.map((p) => String((runEarlyPage)(`(${mapHtml.slice(rowFnAt + 'const holdersFirstCap='.length, mapHtml.indexOf(';\nconst ', rowFnAt + 1))})(p)`, { p })));
  const dawnRowCap = rowCaps[mapFirst.providers.findIndex((p) => p.name === 'Dawn Works')] ?? '';
  check('the router console\'s list of nodes marks a node open to $OREY holders first on its own row: until when, and that this wallet gets in',
    dawnRowCap === ` <span class=cap>open to $OREY holders first until ${mapWhen}, your wallet gets in</span>` && rowCaps.filter(Boolean).length === 1 && mapHtml.includes('holderSlotsCap(p)+holdersFirstCap(p)'),
    `row: ${dawnRowCap.replace(/<[^>]+>/g, '').trim() || 'nothing said'} · marked rows ${rowCaps.filter(Boolean).length}`);
  // orrery providers, from the same running router, says it beside Dawn Works.
  const provFirstOut = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'providers', '--router', ROUTER, '--rpc', 'http://127.0.0.1:9'], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  const provFirstLines = provFirstOut.split('\n').filter((l) => l.includes('open to $OREY holders first until'));
  check('orrery providers says beside a node open to $OREY holders first until when, and that this wallet gets in, from the running router',
    provFirstLines.length === 1 && provFirstLines[0].includes('Dawn Works') && provFirstLines[0].includes(`open to $OREY holders first until ${mapWhen}, your wallet gets in`),
    provFirstLines.map((l) => l.replace(/[1-9A-HJ-NP-Za-km-z]{32,44}/g, '<address>').replace(/\s+/g, ' ').slice(0, 220)).join(' | ') || 'no node said it');
  // An agent reads the same through the status tool of orrery mcp, from the router's status.
  const mapMcp = (await mcpStatusText()).split('\n').find((l) => l.startsWith('open to $OREY holders first: ')) ?? '';
  check('the status tool of orrery mcp names a node open to $OREY holders first on the map, until when, and that this wallet gets in',
    mapMcp === `open to $OREY holders first: Dawn Works until ${mapWhen}; your wallet gets in at it`,
    `mcp: ${mapMcp || 'silent'}`);
  check('an answer from a node open to $OREY holders first says until when: x-orrery-holders-first-until on it, and the ask tool of orrery mcp says the agent got in early',
    dawnVia.first === new Date(dawnUntil).toISOString() && dawnVia.said.includes(` in early, while this node is open to $OREY holders first until ${mapWhen}`) && !dawnVia.said.includes('keeps for $OREY holders'),
    `header: ${dawnVia.first ?? 'none'} · ask: ${dawnVia.said.trim() || 'silent'}`);
  // orrery spend, the spend tool and the console count that answer apart from the models nodes keep for holders, from
  // the router's own log, which keeps until when on it.
  const firstSpend = (await (await fetch(`${ROUTER}/orrery/spend?since=24h`)).json()) as { firstOpen?: { answers: number; line: string }; holdersOnly?: { answers: number; line: string } };
  const firstLogged = readTrips(join(WORK, 'home/router/trips.jsonl')).filter((t) => Date.now() - t.at <= 86_400_000 && t.holdersOnly === true);
  const firstN = firstLogged.filter((t) => t.firstUntil).length;
  const firstWant = firstN === 1 ? 'One of these answers came from a node while it was open to $OREY holders first.' : `${firstN} of these answers came from nodes while they were open to $OREY holders first.`;
  const { handle: firstMcp } = await import('../src/mcp.ts');
  const firstTool = await (firstMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'spend', arguments: { since: '24h' } } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch(() => '');
  const firstHtml = await (await fetch(`${ROUTER}/`)).text();
  const firstNoteAt = firstHtml.indexOf('const heldNote=');
  const firstNote = firstNoteAt < 0 ? '' : String((await import('node:vm')).runInNewContext(`(${firstHtml.slice(firstNoteAt + 'const heldNote='.length, firstHtml.indexOf(';\nconst ', firstNoteAt + 1))})(sd)`, { sd: firstSpend }));
  check('orrery spend counts an answer from a node in its holders-first window apart from the models nodes keep for $OREY holders, from the router\u2019s own log, which keeps until when on it; the spend tool and the console say the same',
    firstN >= 1 && firstLogged.find((t) => t.firstUntil)?.firstUntil === new Date(dawnUntil).toISOString()
      && firstSpend.firstOpen?.answers === firstN && firstSpend.firstOpen.line === firstWant
      && (firstSpend.holdersOnly?.answers ?? 0) === firstLogged.length - firstN
      && firstTool.split('\n').includes(firstWant) && firstNote.includes(firstWant),
    `${firstSpend.firstOpen ? `${firstSpend.firstOpen.answers} · ${firstSpend.firstOpen.line}` : 'spend says nothing of it'} · kept for holders ${firstSpend.holdersOnly?.answers ?? 0} of ${firstLogged.length} logged · tool ${firstTool.split('\n').includes(firstWant) ? 'says it' : 'silent'} · console ${firstNote.includes(firstWant) ? 'says it' : 'silent'}`);
  const dawnOpensRow = ((await (await fetch(`${ROUTER}/v1/models`)).json()) as { data: { id: string; holders_only?: { opens_at?: string } }[] }).data.find((m) => m.id === 'qwen3-8b-dawn');
  const dawnModels = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'models', '--router', ROUTER, '--rpc', 'http://127.0.0.1:9'], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('close', () => done(out)); });
  const dawnModelsLine = dawnModels.split('\n').find((l) => l.startsWith('qwen3-8b-dawn ')) ?? '';
  const dawnWhen = `${dawnAt.getUTCDate()} ${dawnAt.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })} ${dawnUntil.slice(11, 16)} UTC`;
  check('a model kept for $OREY holders only because its node opens to holders first says until when: /v1/models gives opens_at and orrery models prints it, from the list the router already holds',
    dawnOpensRow?.holders_only?.opens_at === dawnUntil && dawnModelsLine.includes(`  \u00b7 for $OREY holders only until ${dawnWhen} (its node keeps it for them)`),
    `opens_at: ${dawnOpensRow?.holders_only?.opens_at ?? 'none'} \u00b7 orrery models: ${dawnModelsLine.replace(/\s+/g, ' ').slice(0, 170) || 'no qwen3-8b-dawn row'}`);
  const dawnCfgPath = join(dawnDir, 'provider.json');
  writeFileSync(dawnCfgPath, JSON.stringify(dawnNode.cfg));
  const dawnStatus = () => new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'status', '--config', dawnCfgPath], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('close', () => done(out.split('\n').find((l) => l.startsWith('  for $OREY holders'))?.replace(/^\s+for \$OREY holders\s+/, '') ?? '')); });
  const dawnKey = (dawnNode as unknown as { consoleKey: () => string }).consoleKey();
  const dawnConsoleSays = async () => {
    const page = await (await fetch('http://127.0.0.1:17296/', { headers: { 'x-orrery-console-key': dawnKey } })).text();
    const state = (await (await fetch('http://127.0.0.1:17296/orrery/status', { headers: { 'x-orrery-console-key': dawnKey } })).json()) as { forHolders?: unknown };
    const at = page.indexOf('const nodeOffersSentence=');
    return at < 0 ? '' : String((await import('node:vm')).runInNewContext(`(${page.slice(at + 'const nodeOffersSentence='.length, page.indexOf(';\nconst ', at + 1))})(f)`, { f: state.forHolders }));
  };
  const dawnStatusOpen = await dawnStatus();
  const dawnConsoleOpen = await dawnConsoleSays();
  // What the window has done, in the node's console and in orrery provider status: one holder answered (the rehearsal's
  // router) and one wallet turned away without the holder price.
  const dawnWindowSays = async () => {
    const page = await (await fetch('http://127.0.0.1:17296/', { headers: { 'x-orrery-console-key': dawnKey } })).text();
    const state = (await (await fetch('http://127.0.0.1:17296/orrery/status', { headers: { 'x-orrery-console-key': dawnKey } })).json()) as { holdersFirst?: { until: string; answered: number; refused: number } };
    const at = page.indexOf('const holdersFirstWindowSentence=');
    const said = at < 0 ? '' : String((await import('node:vm')).runInNewContext(`(${page.slice(at + 'const holdersFirstWindowSentence='.length, page.indexOf(';\nconst ', at + 1))})(w, n)`, { w: state.holdersFirst, n: Date.now() }));
    const cli = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'status', '--config', dawnCfgPath], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('close', () => done(out.split('\n').find((l) => l.startsWith('  holders first '))?.replace(/^\s+holders first\s+/, '') ?? '')); });
    return { state: state.holdersFirst, said, cli };
  };
  const dawnWindowOpen = await dawnWindowSays();
  const dawnHeard: string[] = [];
  const dawnLogWas = (router as unknown as { log: (l: string) => void }).log;
  (router as unknown as { log: (l: string) => void }).log = (l) => { dawnHeard.push(l); dawnLogWas(l); };
  const dawnCheckedAt = registry.entries.get(dawnAddr)?.checkedAt;
  await sleep(Math.max(0, Date.parse(dawnUntil) - Date.now()) + 300);
  await registry.checkHealth();
  (router as unknown as { log: (l: string) => void }).log = dawnLogWas;
  const dawnAfter = ((await (await fetch(`${ROUTER}/v1/models`)).json()) as { data: { id: string; holders_only?: unknown }[] }).data.find((m) => m.id === 'qwen3-8b-dawn');
  const dawnOpenLine = `Dawn Works is open to every wallet now: it kept its models for $OREY holders first until ${dawnAt.getUTCDate()} ${dawnAt.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })} ${dawnUntil.slice(11, 16)} UTC`;
  check('when a node\u2019s holders-first window ends, the router opens it to every wallet at its next health check, from the list it already holds, and says so',
    !!dawnAfter && dawnAfter.holders_only === undefined && registry.entries.get(dawnAddr)?.checkedAt === dawnCheckedAt && dawnHeard.includes(dawnOpenLine),
    `/v1/models: ${dawnAfter ? (dawnAfter.holders_only === undefined ? 'open to every wallet' : 'still kept for holders') : 'missing'} · list read again: ${registry.entries.get(dawnAddr)?.checkedAt === dawnCheckedAt ? 'no' : 'yes'} · router: ${dawnHeard.find((l) => l.includes('open to every wallet')) ?? 'said nothing'}`);
  const dawnStatusAfter = await dawnStatus();
  const dawnConsoleAfter = await dawnConsoleSays();
  const dawnWindowAfter = await dawnWindowSays();
  // The same answer, in the node's own log of answers, so a restart does not lose it: provider earnings, its --holder
  // view and the console's day of earnings.
  const dawnEarned = (await (await fetch('http://127.0.0.1:17296/orrery/earnings?since=24h', { headers: { 'x-orrery-console-key': dawnKey } })).json()) as { firstWindow?: { answers: number; line: string } };
  const dawnEarnPage = await (await fetch('http://127.0.0.1:17296/', { headers: { 'x-orrery-console-key': dawnKey } })).text();
  const dawnNoteAt = dawnEarnPage.indexOf('const nodeHeldNote=');
  const dawnNote = dawnNoteAt < 0 ? '' : String((await import('node:vm')).runInNewContext(`(${dawnEarnPage.slice(dawnNoteAt + 'const nodeHeldNote='.length, dawnEarnPage.indexOf(';\nconst ', dawnNoteAt + 1))})(e)`, { e: dawnEarned }));
  const dawnCli = (args: string[]) => new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'earnings', ...args, '--config', dawnCfgPath], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('close', () => done(out)); });
  const dawnEarnHolder = await dawnCli(['--holder']);
  const dawnFirstLine = 'One of these answers went to a $OREY holder while this node was open to holders first.';
  check('the answers a node gives $OREY holders while it is open to them first are in its own log: /orrery/earnings, the console\'s day of earnings and orrery provider earnings --holder count them',
    dawnEarned.firstWindow?.answers === 1 && dawnEarned.firstWindow.line === dawnFirstLine && dawnNote.includes(dawnFirstLine) && dawnEarnHolder.split('\n').includes(dawnFirstLine),
    `earnings: ${dawnEarned.firstWindow ? `${dawnEarned.firstWindow.answers} \u00b7 ${dawnEarned.firstWindow.line}` : 'no firstWindow'} \u00b7 console: ${dawnNote.includes(dawnFirstLine) ? 'says it' : dawnNote || 'silent'} \u00b7 earnings --holder: ${dawnEarnHolder.split('\n').includes(dawnFirstLine) ? 'says it' : dawnEarnHolder.replace(/\s+/g, ' ').slice(0, 160)}`);
  const dawnWhenAt = `${dawnAt.getUTCDate()} ${dawnAt.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })} ${dawnUntil.slice(11, 16)} UTC`;
  const dawnWindowWant = `Open to $OREY holders first until ${dawnWhenAt}: answered 1 for holders and turned away 1 without the holder price, since the node started.`;
  const dawnWindowDone = `Open to every wallet since ${dawnWhenAt}; while $OREY holders came first it answered 1 for holders and turned away 1 without the holder price.`;
  check('a node open to $OREY holders first says what the window did: its console and orrery provider status count the holders it answered and the wallets it turned away, and after the window say it opened to every wallet with those counts',
    dawnWindowOpen.state?.until === dawnUntil && dawnWindowOpen.state.answered === 1 && dawnWindowOpen.state.refused === 1
      && dawnWindowOpen.said === dawnWindowWant && dawnWindowOpen.cli === dawnWindowWant && dawnWindowAfter.said === dawnWindowDone && dawnWindowAfter.cli === dawnWindowDone,
    `status: ${dawnWindowOpen.state ? `answered ${dawnWindowOpen.state.answered}, turned away ${dawnWindowOpen.state.refused}` : 'no holdersFirst'} · while open: ${dawnWindowOpen.said || 'console silent'}${dawnWindowOpen.cli === dawnWindowOpen.said ? ' (status: same words)' : ` (status: ${dawnWindowOpen.cli || 'no line'})`} · after: ${dawnWindowAfter.said || 'console silent'}${dawnWindowAfter.cli === dawnWindowAfter.said ? ' (status: same words)' : ` (status: ${dawnWindowAfter.cli || 'no line'})`}`);
  const dawnDaily = '\u221220% with 0.1% of $OREY\u2019s supply, \u221235% with 1%';
  const dawnWindow = `${dawnDaily}; every model for them alone until ${dawnAt.getUTCDate()} ${dawnAt.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })} ${dawnUntil.slice(11, 16)} UTC`;
  check('orrery provider status and the node\u2019s console say until when a node is open to $OREY holders first, next to what it gives them, and go back to what it gives every day when the window ends',
    dawnStatusOpen === dawnWindow && dawnConsoleOpen === dawnWindow && dawnStatusAfter === dawnDaily && dawnConsoleAfter === dawnDaily,
    `while open: ${dawnStatusOpen || 'no line'}${dawnConsoleOpen === dawnStatusOpen ? ' (console: same words)' : ` (console: ${dawnConsoleOpen || 'silent'})`} · after: ${dawnStatusAfter || 'no line'}${dawnConsoleAfter === dawnStatusAfter ? ' (console: same words)' : ` (console: ${dawnConsoleAfter || 'silent'})`}`);
  await dawnNode.close();
  registry.entries.delete(dawnAddr);
  dawnUp.kill('SIGTERM');
}

// A new model, holders first: Fresh Works serves two models and opens one of them, kimi-k2-fresh, to $OREY holders first
// until 40 s from now ("holdersFirstUntil" on that model in its price list), while qwen3-8b-fresh stays open to every
// wallet. A wallet without the holder price is turned away from the new model before anything is owed and told until
// when, but not from the other; routers count only the new model as kept for holders, with when it opens; the
// rehearsal's router (2%) is answered on it. When the time passes, the router opens that model at its next health check,
// from the list it already holds, and says which model.
{
  const freshUp = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/devtools/mock-upstream.ts'), '19123', '0', 'fresh'], { stdio: 'ignore' });
  procs.push(freshUp);
  const freshWallet = Keypair.generate();
  const freshDir = join(WORK, 'providers', 'fresh');
  mkdirSync(freshDir, { recursive: true });
  writeFileSync(join(freshDir, 'wallet.json'), JSON.stringify(Array.from(freshWallet.secretKey)));
  const freshUntil = new Date(Date.now() + 40_000).toISOString();
  const freshNode = new ProviderNode({
    name: 'Fresh Works', region: 'eu-west', listen: 17307, host: '127.0.0.1', publicUrl: 'http://127.0.0.1:17307', rpcUrl: RPC, settleMint: usdc.toBase58(),
    wallet: join(freshDir, 'wallet.json'), dataDir: freshDir, upstream: { baseUrl: 'http://127.0.0.1:19123/v1' },
    models: [
      { id: 'kimi-k2-fresh', context: 32_768, maxOutput: 2_048, price: { input: 80_000, output: 320_000 }, holdersFirstUntil: freshUntil },
      { id: 'qwen3-8b-fresh', context: 32_768, maxOutput: 2_048, price: { input: 80_000, output: 320_000 } },
    ],
    redeem: { everySecs: 3_600, minUnits: 1 }, holder: { tiers: HOLDER_TIERS },
  } as ConstructorParameters<typeof ProviderNode>[0]);
  freshNode.log = (l) => console.log(`    [Fresh] ${l}`);
  await fund(freshWallet.publicKey);
  await fund(freshNode.node.publicKey);
  await sendAndConfirmTransaction(conn, new Transaction().add(freshNode.registerInstruction(freshWallet.publicKey)), [freshWallet]);
  await freshNode.listen();
  const freshAddr = freshNode.pda.toBase58();
  for (let i = 0; i < 20 && !(await fetch('http://127.0.0.1:19123/v1/models').then((r) => r.ok, () => false)); i++) await sleep(250);
  const freshPlainWallet = Keypair.generate();
  await fund(freshPlainWallet.publicKey, 2);
  const freshPlainAta = await getOrCreateAssociatedTokenAccount(conn, admin, usdc, freshPlainWallet.publicKey);
  await mintTo(conn, admin, usdc, freshPlainAta.address, admin, USD);
  const freshPlain = await new Channels(conn, freshPlainWallet, Keypair.generate(), usdc, join(WORK, 'home/fresh-plain.json'), { deposit: USD / 10n, topUpBelow: 0n, dailyCap: USD }).ensure(freshAddr, 1n);
  const askFresh = (model: string) => fetch('http://127.0.0.1:17307/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-channel': freshPlain.channel }, body: JSON.stringify({ model, max_tokens: 16, messages: [{ role: 'user', content: 'Say hi.' }] }) })
    .then(async (r) => ({ status: r.status, j: (await r.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null }));
  const freshList = (await (await fetch('http://127.0.0.1:17307/v1/manifest')).json()) as { holdersFirstUntil?: string; models: { id: string; holdersOnly?: boolean; holdersFirstUntil?: string }[] };
  const freshNew = await askFresh('kimi-k2-fresh');
  const freshOld = await askFresh('qwen3-8b-fresh');
  const freshAt = new Date(freshUntil);
  const freshWhen = `${freshAt.getUTCDate()} ${freshAt.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })} ${freshUntil.slice(11, 16)} UTC`;
  const freshWant = `kimi-k2-fresh on this node is open to $OREY holders first, from 0.1% of the supply, until ${freshWhen}`;
  const keptFor = (j: { error?: { code?: string } } | null) => j?.error?.code === 'holders_only';
  check('a node can open one new model to $OREY holders first: its price list puts the time on that model alone, a wallet without the holder price is turned away from it before anything is owed and told until when, and is not turned away from the node’s other model',
    freshList.holdersFirstUntil === undefined && freshList.models.find((m) => m.id === 'kimi-k2-fresh')?.holdersFirstUntil === freshUntil && !freshList.models.find((m) => m.id === 'qwen3-8b-fresh')?.holdersFirstUntil
      && freshNew.status === 403 && keptFor(freshNew.j) && freshNew.j?.error?.message === freshWant
      && !keptFor(freshOld.j),
    `list: ${freshList.models.map((m) => `${m.id}${m.holdersFirstUntil ? ` until ${m.holdersFirstUntil}` : ''}`).join(', ')}${freshList.holdersFirstUntil ? ` · node window ${freshList.holdersFirstUntil}` : ''} · new model without a holder price: ${freshNew.status} ${freshNew.j?.error?.message ?? freshNew.j?.error?.code ?? ''} · other model: ${freshOld.status} ${freshOld.j?.error?.code ?? 'not turned away for holders'}`);
  await registry.refresh();
  const freshRows = ((await (await fetch(`${ROUTER}/v1/models`)).json()) as { data: { id: string; holders_only?: { nodes: number; open_to_you: number; opens_at?: string } }[] }).data;
  const freshNewRow = freshRows.find((m) => m.id === 'kimi-k2-fresh');
  const freshOldRow = freshRows.find((m) => m.id === 'qwen3-8b-fresh');
  const freshVia = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'kimi-k2-fresh', max_tokens: 16, messages: [{ role: 'user', content: 'Say hi.' }] }) })
    .then(async (r) => ({ status: r.status, name: r.headers.get('x-orrery-provider-name'), kept: r.headers.get('x-orrery-holders-only'), first: r.headers.get('x-orrery-holders-first-until'), text: (await r.text()).slice(0, 160) }));
  check('routers count only the new model as kept for $OREY holders, and say when it opens to every wallet: /v1/models gives holders_only with opens_at on it and nothing on the node’s other model; a holder’s router is answered on it',
    freshNewRow?.holders_only?.nodes === 1 && freshNewRow.holders_only.open_to_you === 1 && freshNewRow.holders_only.opens_at === freshUntil
      && !!freshOldRow && freshOldRow.holders_only === undefined
      && freshVia.status === 200 && freshVia.name === 'Fresh Works' && freshVia.kept === '1' && freshVia.first === null,
    `/v1/models: kimi-k2-fresh ${freshNewRow?.holders_only ? `${freshNewRow.holders_only.nodes} node, ${freshNewRow.holders_only.open_to_you} open to this wallet, opens ${freshNewRow.holders_only.opens_at ?? 'never said'}` : 'not kept'} · qwen3-8b-fresh ${freshOldRow ? (freshOldRow.holders_only ? 'kept for holders' : 'open to every wallet') : 'missing'} · the router (2%): ${freshVia.status} ${freshVia.name ?? freshVia.text}${freshVia.first ? ` · says the node is open to holders first until ${freshVia.first}` : ''}`);
  const freshHeard: string[] = [];
  const freshLogWas = (router as unknown as { log: (l: string) => void }).log;
  (router as unknown as { log: (l: string) => void }).log = (l) => { freshHeard.push(l); freshLogWas(l); };
  const freshCheckedAt = registry.entries.get(freshAddr)?.checkedAt;
  await sleep(Math.max(0, Date.parse(freshUntil) - Date.now()) + 300);
  await registry.checkHealth();
  await registry.checkHealth();
  (router as unknown as { log: (l: string) => void }).log = freshLogWas;
  const freshAfter = ((await (await fetch(`${ROUTER}/v1/models`)).json()) as { data: { id: string; holders_only?: unknown }[] }).data.find((m) => m.id === 'kimi-k2-fresh');
  const freshNewAfter = await askFresh('kimi-k2-fresh');
  const freshOpenLine = `Fresh Works opens kimi-k2-fresh to every wallet now: it kept it for $OREY holders first until ${freshWhen}`;
  check('when a new model’s holders-first time passes, the node answers every wallet on it, and the router opens it at its next health check, from the list it already holds, and says which model, once',
    !keptFor(freshNewAfter.j) && !!freshAfter && freshAfter.holders_only === undefined && registry.entries.get(freshAddr)?.checkedAt === freshCheckedAt
      && freshHeard.filter((l) => l === freshOpenLine).length === 1 && !freshHeard.some((l) => l.startsWith('Fresh Works is open to every wallet')),
    `node: ${freshNewAfter.status} ${freshNewAfter.j?.error?.code ?? 'not turned away for holders'} · /v1/models: ${freshAfter ? (freshAfter.holders_only === undefined ? 'open to every wallet' : 'still kept for holders') : 'missing'} · list read again: ${registry.entries.get(freshAddr)?.checkedAt === freshCheckedAt ? 'no' : 'yes'} · router: ${freshHeard.filter((l) => l.includes('Fresh Works')).join(' | ') || 'said nothing'}`);
  await freshNode.close();
  registry.entries.delete(freshAddr);
  freshUp.kill('SIGTERM');
}

// Keep your place: Long Haul has one slot and keeps a holder's place for 10 s between the steps of a long job. The
// rehearsal's router (2%) sends step one with x-orrery-keep-place: 1; a request without a holder price arrives while it
// answers and waits; step two, a moment after step one ends, goes straight back in ahead of it.
{
  const haulUp = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/devtools/mock-upstream.ts'), '19115', '1200', 'haul'], { stdio: 'ignore' });
  procs.push(haulUp);
  const haulWallet = Keypair.generate();
  const haulDir = join(WORK, 'providers', 'haul');
  mkdirSync(haulDir, { recursive: true });
  writeFileSync(join(haulDir, 'wallet.json'), JSON.stringify(Array.from(haulWallet.secretKey)));
  const haulNode = new ProviderNode({
    name: 'Long Haul', region: 'us-west', listen: 17299, host: '127.0.0.1', publicUrl: 'http://127.0.0.1:17299', rpcUrl: RPC, settleMint: usdc.toBase58(),
    wallet: join(haulDir, 'wallet.json'), dataDir: haulDir, upstream: { baseUrl: 'http://127.0.0.1:19115/v1' },
    models: [{ id: 'mistral-small-steps', context: 32_768, maxOutput: 2_048, price: { input: 90_000, output: 360_000 } }],
    redeem: { everySecs: 3_600, minUnits: 1 }, holder: { tiers: HOLDER_TIERS }, slots: 1, keepPlaceSecs: 10,
  } as ConstructorParameters<typeof ProviderNode>[0]);
  const haulSaid: string[] = [];
  haulNode.log = (l) => { haulSaid.push(l); console.log(`    [Haul] ${l}`); };
  await fund(haulWallet.publicKey);
  await fund(haulNode.node.publicKey);
  await sendAndConfirmTransaction(conn, new Transaction().add(haulNode.registerInstruction(haulWallet.publicKey)), [haulWallet]);
  await haulNode.listen();
  const haulAddr = haulNode.pda.toBase58();
  for (let i = 0; i < 20 && !(await fetch('http://127.0.0.1:19115/v1/models').then((r) => r.ok, () => false)); i++) await sleep(250);
  const haulPlainWallet = Keypair.generate();
  await fund(haulPlainWallet.publicKey, 2);
  const haulPlainAta = await getOrCreateAssociatedTokenAccount(conn, admin, usdc, haulPlainWallet.publicKey);
  await mintTo(conn, admin, usdc, haulPlainAta.address, admin, USD);
  const haulPlain = await new Channels(conn, haulPlainWallet, Keypair.generate(), usdc, join(WORK, 'home/haul-plain.json'), { deposit: USD / 10n, topUpBelow: 0n, dailyCap: USD }).ensure(haulAddr, 1n);
  await registry.refresh();
  const haulKey = (haulNode as unknown as { consoleKey: () => string }).consoleKey();
  const haulSlots = async () => ((await (await fetch('http://127.0.0.1:17299/orrery/status', { headers: { 'x-orrery-console-key': haulKey } })).json()) as { slots?: { busy: number; waiting: number; placesHeld?: number; placesResumed?: number } }).slots;
  const haulStep = (keep: boolean) => fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', ...(keep ? { 'x-orrery-keep-place': '1' } : {}) }, body: JSON.stringify({ model: 'mistral-small-steps', max_tokens: 16, messages: [{ role: 'user', content: 'Next step.' }] }) })
    .then(async (r) => { await r.text(); return { status: r.status, held: r.headers.get('x-orrery-place-held'), resumed: r.headers.get('x-orrery-place-resumed') }; });
  await haulStep(false);
  const haulDone: string[] = [];
  const step1 = haulStep(true).then((x) => { haulDone.push('step 1'); return x; });
  for (let i = 0; i < 40 && (await haulSlots())?.busy !== 1; i++) await sleep(50);
  const haulPlainAsk = fetch('http://127.0.0.1:17299/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-channel': haulPlain.channel }, body: JSON.stringify({ model: 'mistral-small-steps', max_tokens: 16, stream: true, messages: [{ role: 'user', content: 'Say hi.' }] }) })
    .then(async (r) => { await r.text(); haulDone.push('without a holder price'); return r.status; });
  const first = await step1;
  await sleep(300);
  const between = await haulSlots();
  const second = await haulStep(false).then((x) => { haulDone.push('step 2'); return x; });
  const plainStatus = await haulPlainAsk;
  const after = await haulSlots();
  const backLine = haulSaid.find((l) => l.startsWith('holder request (−35%) went straight back into the place kept for it since its last step')) ?? '';
  check('a busy node keeps a $OREY holder’s place between the steps of a long job: the next step goes straight back in, ahead of a request that arrived meanwhile, and both answers say so through the router',
    first.status === 200 && first.held === '10' && second.status === 200 && second.resumed === '1' && second.held === null && plainStatus === 200
      && JSON.stringify(haulDone) === JSON.stringify(['step 1', 'step 2', 'without a holder price'])
      && between?.busy === 1 && between.waiting === 1 && between.placesHeld === 1 && after?.placesResumed === 1 && /, ahead of 1 waiting without a holder price$/.test(backLine),
    `finished: ${haulDone.join(' → ')} · step 1 x-orrery-place-held ${first.held ?? 'none'}, step 2 x-orrery-place-resumed ${second.resumed ?? 'none'} · between steps: ${between ? `${between.busy} busy, ${between.waiting} waiting, ${between.placesHeld ?? 0} held` : 'no status'} · ${backLine.replace(/\d+\.\d s later/, '… s later') || 'no line in the node’s log'}`);
  const { slotsSentence: haulSentence } = await import('../src/provider/slots.ts');
  const haulConsolePage = await (await fetch('http://127.0.0.1:17299/', { headers: { 'x-orrery-console-key': haulKey } })).text().catch(() => '');
  const haulHeldSaid = between ? haulSentence(between as Parameters<typeof haulSentence>[0]) : '';
  const haulBackSaid = after ? haulSentence(after as Parameters<typeof haulSentence>[0]) : '';
  check('orrery provider status and the node’s console say when a $OREY holder’s place is kept for the next step, and how often holders came back to one',
    haulHeldSaid.includes("; 1 place held for a holder's next step") && haulBackSaid.endsWith('; holders came back to a place kept for them once between the steps of a job') && !haulBackSaid.includes('place held') && haulConsolePage.includes('slotsSentence(s.slots)'),
    `between steps: ${haulHeldSaid || 'no status'} · after: ${haulBackSaid || 'no status'}`);
  const haulEarn = (await (await fetch('http://127.0.0.1:17299/orrery/earnings?since=24h', { headers: { 'x-orrery-console-key': haulKey } })).json()) as { placeResumed?: { answers: number; line: string } };
  const haulRecent = ((await (await fetch('http://127.0.0.1:17299/orrery/status', { headers: { 'x-orrery-console-key': haulKey } })).json()) as { recent?: { placeResumed?: boolean }[] }).recent ?? [];
  const haulBackRow = haulRecent.find((r) => r.placeResumed === true);
  const haulCapAt = haulConsolePage.indexOf('const nodePlaceCap=');
  const { runInNewContext: runHaulPage } = await import('node:vm');
  const haulCap = haulCapAt < 0 || !haulBackRow ? '' : String(runHaulPage(`(${haulConsolePage.slice(haulCapAt + 'const nodePlaceCap='.length, haulConsolePage.indexOf(';\nconst ', haulCapAt + 1))})(r)`, { r: haulBackRow }));
  const { nodeHeldNote: haulHeldNote } = await import('../src/provider/console.ts');
  const haulNote = haulHeldNote(haulEarn as Parameters<typeof haulHeldNote>[0]);
  check('a node that kept a $OREY holder\u2019s place counts the answer that went back into it under its earnings, and its console marks that answer',
    haulEarn.placeResumed?.answers === 1 && haulEarn.placeResumed.line === 'One of these answers went to a $OREY holder back in a place this node kept for them between the steps of a job.'
      && haulNote.includes(haulEarn.placeResumed.line) && haulCap === ' <span class=go>back in its kept place</span>' && haulConsolePage.includes('+nodePlaceCap(r)+nodeTiebreakCap(r)+'),
    `/orrery/earnings: ${haulEarn.placeResumed ? `${haulEarn.placeResumed.answers} · ${haulEarn.placeResumed.line}` : 'no placeResumed'} · console: ${haulCap.replace(/<[^>]+>/g, '').trim() || (haulBackRow ? (haulCapAt < 0 ? 'no such note' : 'silent') : 'answer not marked')}`);
  // Book the GPU before the job: the rehearsal's router (a holder) books Long Haul's one slot with its channel's session
  // key before a job starts. A wallet without the holder price is told booking is for holders, and its request waits;
  // the job's first request, through the router, goes straight into the booked slot ahead of it. A booking sent twice
  // is refused the second time.
  {
    const { signBooking } = await import('../src/provider/booking.ts');
    const { signerOf: bookSigner } = await import('../src/keys.ts');
    const bookPlainWallet = Keypair.generate();
    const bookPlainSession = Keypair.generate();
    await fund(bookPlainWallet.publicKey, 2);
    const bookPlainAta = await getOrCreateAssociatedTokenAccount(conn, admin, usdc, bookPlainWallet.publicKey);
    await mintTo(conn, admin, usdc, bookPlainAta.address, admin, USD);
    const bookPlain = await new Channels(conn, bookPlainWallet, bookPlainSession, usdc, join(WORK, 'home/book-plain.json'), { deposit: USD / 10n, topUpBelow: 0n, dailyCap: USD }).ensure(haulAddr, 1n);
    const haulCh = channels.get(haulAddr)?.channel ?? '';
    const postBook = (b: unknown) => fetch('http://127.0.0.1:17299/orrery/book', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })
      .then(async (r) => ({ status: r.status, j: (await r.json()) as { booked?: boolean; holdSecs?: number; error?: { code?: string; message?: string } } }));
    const plainTry = await postBook(signBooking(bookSigner(bookPlainSession), new PublicKey(bookPlain.channel), haulNode.pda));
    const mine = signBooking(bookSigner(session), new PublicKey(haulCh), haulNode.pda);
    const booked = await postBook(mine);
    const whileBooked = await haulSlots() as { busy: number; waiting: number; placesBooked?: number; bookSecs?: number; bookCap?: number } | undefined;
    const sentTwice = await postBook(mine);
    const bookDone: string[] = [];
    const bookPlainAsk = fetch('http://127.0.0.1:17299/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-channel': bookPlain.channel }, body: JSON.stringify({ model: 'mistral-small-steps', max_tokens: 16, stream: true, messages: [{ role: 'user', content: 'Say hi.' }] }) })
      .then(async (r) => { await r.text(); bookDone.push('without a holder price'); return r.status; });
    for (let i = 0; i < 40 && (await haulSlots())?.waiting !== 1; i++) await sleep(50);
    const job = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'mistral-small-steps', max_tokens: 16, messages: [{ role: 'user', content: 'First step of the job.' }] }) })
      .then(async (r) => { await r.text(); bookDone.push('the job'); return { status: r.status, booked: r.headers.get('x-orrery-booked'), name: r.headers.get('x-orrery-provider-name') }; });
    const bookPlainStatus = await bookPlainAsk;
    const afterBook = await haulSlots() as { bookingsUsed?: number; placesBooked?: number } | undefined;
    const intoLine = haulSaid.find((l) => l.startsWith('holder request (−35%) went straight into the slot it booked ')) ?? '';
    check('a $OREY holder books a busy node’s slot before its job starts: the node holds it, and the job’s first request goes straight in ahead of a request that arrived meanwhile, its answer saying so through the router',
      booked.status === 200 && booked.j.booked === true && (booked.j.holdSecs ?? 0) >= 9 && whileBooked?.busy === 1 && whileBooked.placesBooked === 1 && whileBooked.bookSecs === 10 && whileBooked.bookCap === 1
        && job.status === 200 && job.booked === '1' && job.name === 'Long Haul' && bookPlainStatus === 200 && JSON.stringify(bookDone) === JSON.stringify(['the job', 'without a holder price'])
        && /^holder request \(−35%\) went straight into the slot it booked \d+\.\d s before, ahead of 1 waiting without a holder price$/.test(intoLine) && afterBook?.bookingsUsed === 1 && afterBook.placesBooked === undefined,
      `booking: ${booked.status} ${booked.j.booked ? `held ${booked.j.holdSecs} s` : booked.j.error?.message ?? 'refused'} · while booked: ${whileBooked ? `${whileBooked.busy} busy, ${whileBooked.placesBooked ?? 0} booked` : 'no status'} · finished: ${bookDone.join(' → ')} · job x-orrery-booked ${job.booked ?? 'none'} · ${intoLine.replace(/\d+\.\d s before/, '… s before') || 'no line in the node’s log'}`);
    const { slotsSentence: bookSentence } = await import('../src/provider/slots.ts');
    const bookSaid = afterBook ? bookSentence(afterBook as Parameters<typeof bookSentence>[0]) : '';
    const bookedSaid = whileBooked ? bookSentence(whileBooked as Parameters<typeof bookSentence>[0]) : '';
    check('a node turns away a booking from a wallet without its $OREY holder price, and the same booking sent twice; orrery provider status and the node console say a slot is booked, and that a holder started a job in it',
      plainTry.status === 403 && plainTry.j.error?.code === 'holders_only' && plainTry.j.error.message === 'booking a slot ahead of a job on this node is for $OREY holders, from 0.1% of the supply; send the request when the job starts'
        && sentTwice.status === 401 && sentTwice.j.error?.message === 'this booking was already taken; sign a new one'
        && bookedSaid.includes('; 1 slot booked by a holder ahead of a job') && bookSaid.includes('; holders started a job in a slot they booked'),
      `without the holder price: ${plainTry.status} ${plainTry.j.error?.message?.slice(0, 70) ?? 'booked'} · sent twice: ${sentTwice.status} ${sentTwice.j.error?.message ?? 'booked again'} · while booked: ${bookedSaid.split('; ').slice(1).join('; ') || bookedSaid} · after: ${bookSaid.split('; ').slice(1).join('; ') || bookSaid}`);
  }

  // The router goes back to the node keeping its place: Quick Step serves the same model at a tenth of the price, so the
  // cheapest-first route asks it first. A step asked through orrery mcp with keep_place (and pinned to Long Haul) leaves
  // the place held; the next step on the price route still goes back to Long Haul, and the one after, with no place
  // held any more, goes to Quick Step.
  const quickUp = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/devtools/mock-upstream.ts'), '19116', '0', 'quick'], { stdio: 'ignore' });
  procs.push(quickUp);
  const quickWallet = Keypair.generate();
  const quickDir = join(WORK, 'providers', 'quick');
  mkdirSync(quickDir, { recursive: true });
  writeFileSync(join(quickDir, 'wallet.json'), JSON.stringify(Array.from(quickWallet.secretKey)));
  const quickNode = new ProviderNode({
    name: 'Quick Step', region: 'us-west', listen: 17300, host: '127.0.0.1', publicUrl: 'http://127.0.0.1:17300', rpcUrl: RPC, settleMint: usdc.toBase58(),
    wallet: join(quickDir, 'wallet.json'), dataDir: quickDir, upstream: { baseUrl: 'http://127.0.0.1:19116/v1' },
    models: [{ id: 'mistral-small-steps', context: 32_768, maxOutput: 2_048, price: { input: 9_000, output: 36_000 } }],
    redeem: { everySecs: 3_600, minUnits: 1 },
  } as ConstructorParameters<typeof ProviderNode>[0]);
  quickNode.log = (l) => console.log(`    [Quick] ${l}`);
  await fund(quickWallet.publicKey);
  await fund(quickNode.node.publicKey);
  await sendAndConfirmTransaction(conn, new Transaction().add(quickNode.registerInstruction(quickWallet.publicKey)), [quickWallet]);
  await quickNode.listen();
  const quickAddr = quickNode.pda.toBase58();
  for (let i = 0; i < 20 && !(await fetch('http://127.0.0.1:19116/v1/models').then((r) => r.ok, () => false)); i++) await sleep(250);
  await registry.refresh();
  const placeHeard: string[] = [];
  const placeLog = (router as unknown as { log: (l: string) => void }).log;
  (router as unknown as { log: (l: string) => void }).log = (l) => { placeHeard.push(l); placeLog(l); };
  const { handle: placeMcp } = await import('../src/mcp.ts');
  const placeAsk = await (placeMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ask', arguments: { model: 'mistral-small-steps', prompt: 'Step one.', max_tokens: 16, node: 'Long Haul', keep_place: true, task: 'rehearsal-steps', task_budget: 0.05 } } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch((e) => String(e));
  const placeFooter = placeAsk.split('\n').find((l) => l.startsWith('— answered by ')) ?? '';
  const priceStep = () => fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-route': 'price', 'x-orrery-task': 'rehearsal-steps', 'x-orrery-task-budget': '0.05' }, body: JSON.stringify({ model: 'mistral-small-steps', max_tokens: 16, messages: [{ role: 'user', content: 'Next step.' }] }) })
    .then(async (r) => { await r.text(); return { status: r.status, name: r.headers.get('x-orrery-provider-name'), resumed: r.headers.get('x-orrery-place-resumed') }; });
  const stepBack = await priceStep();
  const stepAfter = await priceStep();
  (router as unknown as { log: (l: string) => void }).log = placeLog;
  const backSaid = placeHeard.filter((l) => l.startsWith('mistral-small-steps: back to Long Haul, which kept this wallet’s place for its next step, '.replace('’', "'")));
  check('the router sends the next step back to the node keeping this wallet’s place, past a cheaper node the price route would ask first, and once the place is used the cheaper node again; orrery mcp asks for it with keep_place and says the place is kept',
    placeFooter.includes(' with its place kept 10 s for the next step') && stepBack.status === 200 && stepBack.name === 'Long Haul' && stepBack.resumed === '1'
      && backSaid.length === 1 && / \d+\.\d s left$/.test(backSaid[0]) && stepAfter.status === 200 && stepAfter.name === 'Quick Step',
    `mcp: ${placeFooter.replace(/\$[0-9.]+/g, '$…').split(' for this answer')[1]?.slice(0, 160) ?? placeAsk.slice(0, 160)} · next step on the price route: ${stepBack.status} ${stepBack.name ?? 'nobody'}${stepBack.resumed ? ' (back in its place)' : ''} · router: ${backSaid[0]?.replace(/\d+\.\d s left$/, '… s left') ?? 'silent'} · the step after: ${stepAfter.status} ${stepAfter.name ?? 'nobody'}`);
  const placeTrips = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { trips: { model: string; providerName: string; placeHeld?: number; placeResumed?: boolean }[] }).trips.filter((t) => t.model === 'mistral-small-steps' && t.providerName === 'Long Haul');
  const placeHtml = await (await fetch(`${ROUTER}/`)).text();
  const placeCapAt = placeHtml.indexOf('const tripPlaceCap=');
  const { runInNewContext: runPlacePage } = await import('node:vm');
  const placeCapOf = (t: unknown) => placeCapAt < 0 ? '' : String(runPlacePage(`(${placeHtml.slice(placeCapAt + 'const tripPlaceCap='.length, placeHtml.indexOf(';\nconst ', placeCapAt + 1))})(t)`, { t }));
  const heldTrip = placeTrips.find((t) => (t.placeHeld ?? 0) > 0);
  const backTrip = placeTrips.find((t) => t.placeResumed === true);
  const heldCap = heldTrip ? placeCapOf(heldTrip) : '';
  const backCap = backTrip ? placeCapOf(backTrip) : '';
  check('the router console marks the step whose node kept this wallet\u2019s place for the next one, and the step that went back into it',
    heldTrip?.placeHeld === 10 && heldCap === ' <span class=cap>place kept 10 s for the next step</span>' && backTrip !== undefined && backCap.startsWith(' <span class=go>back in the place kept since its last step</span>')
      && heldTrip !== backTrip && placeHtml.includes('+tripHolderSlotCap(t)+tripPlaceCap(t)+'),
    `Long Haul requests in /orrery/status: ${placeTrips.length} · held: ${heldTrip ? `${heldTrip.placeHeld} s` : 'not kept'} · console: ${[heldCap, backCap].map((x) => x.replace(/<[^>]+>/g, '').trim()).filter((x) => x).join(' | ') || (placeCapAt < 0 ? 'no such note' : 'silent')}`);
  const backSpend = (await (await fetch(`${ROUTER}/orrery/spend?since=24h`)).json()) as { since: string; by: string; rows: never[]; total: { key: string; answers: number; inputTokens: number; outputTokens: number; usd: string; cacheKept: number }; placeResumed?: { answers: number; line: string } };
  const { spendText: backSpendText } = await import('../src/mcp.ts');
  const backSpendSaid = backSpendText(backSpend);
  check('orrery spend, the spend tool of orrery mcp and the router console count the answers that went back to a place a busy node kept for this wallet between the steps of a job',
    backSpend.placeResumed?.answers === 2 && backSpend.placeResumed.line === '2 of these answers went back to places busy nodes kept for you between the steps of a job, for holding $OREY.' && backSpendSaid.split('\n').includes(backSpend.placeResumed.line),
    `/orrery/spend: ${backSpend.placeResumed ? `${backSpend.placeResumed.answers} · ${backSpend.placeResumed.line}` : 'no placeResumed'} · spend tool: ${backSpendSaid.split('\n').find((l) => l.includes('went back to')) ?? 'no such line'}`);
  const backWhere = ((await (await fetch(`${ROUTER}/orrery/spend?since=24h`)).json()) as { placeResumed?: { answers: number; at?: { name: string; answers: number }[]; atLine?: string } }).placeResumed;
  const backWhereSaid = backSpendText((await (await fetch(`${ROUTER}/orrery/spend?since=24h`)).json()) as Parameters<typeof backSpendText>[0]).split('\n');
  const backWhereNote = await consoleHeldNote(`${ROUTER}/orrery/spend?since=24h`);
  const backWhereSum = (backWhere?.at ?? []).reduce((n, r) => n + r.answers, 0);
  check('under the count of answers that went back to a kept place, orrery spend, the spend tool and the router console name the busy nodes that kept it',
    !!backWhere?.atLine && backWhere.atLine.startsWith('Where: Long Haul (') && backWhere.atLine.endsWith('.') && (backWhere.at!.length > 3 || backWhereSum === backWhere.answers)
      && backWhereSaid.includes(backWhere.atLine) && backWhereNote.includes(backWhere.atLine),
    backWhere ? `${backWhere.atLine ?? 'no where line'} · tool ${backWhere.atLine && backWhereSaid.includes(backWhere.atLine) ? 'says it' : 'silent'} · console ${backWhere.atLine && backWhereNote.includes(backWhere.atLine) ? 'says it' : 'silent'}` : 'spend says nothing of kept places');
  writeFileSync(join(WORK, 'router-steps.json'), JSON.stringify({ at: new Date().toISOString(), status: await (await fetch(`${ROUTER}/orrery/status`)).json(), spend: await (await fetch(`${ROUTER}/orrery/spend?since=24h&by=model`)).json() }, null, 1));
  writeFileSync(join(WORK, 'node-steps.json'), JSON.stringify(Object.fromEntries(await Promise.all(['/orrery/status', '/orrery/earnings?since=24h', '/orrery/books?since=7d'].map(async (p) => [p.split('?')[0], await (await fetch(`http://127.0.0.1:17299${p}`, { headers: { 'x-orrery-console-key': haulKey } })).json()])))));
  // Book the GPU before the job, from the router: orrery mcp's book tool asks the router, which books Long Haul's one
  // slot with this wallet's channel key (Quick Step, cheaper, gives no holder price and is not asked). A wallet without
  // the holder price that asks Long Haul meanwhile waits; the job's first request, on the price route, goes to Long Haul
  // past the cheaper Quick Step and straight into the booked slot, and the request after it goes to Quick Step again.
  // A model whose holder-price nodes take no bookings, and a model nobody serves, are not booked.
  {
    const { handle: bookMcp } = await import('../src/mcp.ts');
    const mcpCall = async (name: string, args: Record<string, unknown>) =>
      ((await (bookMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[]; isError?: boolean } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, ROUTER, fetch, '0'))?.result ?? {});
    const rbHeard: string[] = [];
    const rbLog = (router as unknown as { log: (l: string) => void }).log;
    (router as unknown as { log: (l: string) => void }).log = (l) => { rbHeard.push(l); rbLog(l); };
    const rbWallet = Keypair.generate();
    const rbSession = Keypair.generate();
    await fund(rbWallet.publicKey, 2);
    const rbAta = await getOrCreateAssociatedTokenAccount(conn, admin, usdc, rbWallet.publicKey);
    await mintTo(conn, admin, usdc, rbAta.address, admin, USD);
    const rbPlain = await new Channels(conn, rbWallet, rbSession, usdc, join(WORK, 'home/book-plain-router.json'), { deposit: USD / 10n, topUpBelow: 0n, dailyCap: USD }).ensure(haulAddr, 1n);
    const rbUsed = async () => ((await haulSlots()) as { bookingsUsed?: number } | undefined)?.bookingsUsed ?? 0;
    const usedBefore = await rbUsed();
    const booked = await mcpCall('book', { model: 'mistral-small-steps' });
    const bookedSaid = booked.content?.[0]?.text ?? '';
    const whileBooked = (await haulSlots()) as { busy: number; placesBooked?: number } | undefined;
    const rbDone: string[] = [];
    const rbPlainAsk = fetch('http://127.0.0.1:17299/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-channel': rbPlain.channel }, body: JSON.stringify({ model: 'mistral-small-steps', max_tokens: 16, stream: true, messages: [{ role: 'user', content: 'Say hi.' }] }) })
      .then(async (r) => { await r.text(); rbDone.push('without a holder price'); return r.status; });
    for (let i = 0; i < 40 && (await haulSlots())?.waiting !== 1; i++) await sleep(50);
    const priceAsk = (content: string) => fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-route': 'price' }, body: JSON.stringify({ model: 'mistral-small-steps', max_tokens: 16, messages: [{ role: 'user', content }] }) })
      .then(async (r) => { await r.text(); return { status: r.status, booked: r.headers.get('x-orrery-booked'), name: r.headers.get('x-orrery-provider-name') }; });
    const rbJob = await priceAsk('First step of the booked job.').then((j) => { rbDone.push('the job'); return j; });
    const rbPlainStatus = await rbPlainAsk;
    const usedAfter = await rbUsed();
    const rbNext = await priceAsk('Second step, no booking left.');
    const bookLine = rbHeard.find((l) => l.startsWith('mistral-small-steps: booked a slot on Long Haul ahead of a job, held ')) ?? '';
    const toLine = rbHeard.find((l) => l.startsWith('mistral-small-steps: to Long Haul, where this wallet booked a slot ahead of its job, ')) ?? '';
    check('orrery mcp books a GPU before a job through the router: the router books Long Haul’s slot with this wallet’s channel key, the job’s first request on the price route goes there past the cheaper Quick Step and straight in ahead of a request that waited, and the next request goes to Quick Step again',
      !booked.isError && bookedSaid.startsWith('booked: Long Haul holds a slot for your next mistral-small-steps request for ') && bookedSaid.includes(' s (−35% for holding $OREY). ') && whileBooked?.placesBooked === 1
        && /^mistral-small-steps: booked a slot on Long Haul ahead of a job, held \d+ s \(−35% for holding \$OREY\)$/.test(bookLine)
        && /^mistral-small-steps: to Long Haul, where this wallet booked a slot ahead of its job, \d+\.\d s left$/.test(toLine)
        && rbJob.status === 200 && rbJob.name === 'Long Haul' && rbJob.booked === '1' && rbPlainStatus === 200 && JSON.stringify(rbDone) === JSON.stringify(['the job', 'without a holder price'])
        && usedAfter === usedBefore + 1 && rbNext.status === 200 && rbNext.name === 'Quick Step',
      `mcp: ${bookedSaid.split('. Send')[0] || 'nothing'} · router: ${bookLine || 'no booking line'} · ${toLine.replace(/\d+\.\d s left$/, '… s left') || 'no line sending the job there'} · job: ${rbJob.status} ${rbJob.name ?? 'nobody'}${rbJob.booked ? ' (booked)' : ''} · finished: ${rbDone.join(' → ')} · bookings used ${usedBefore} → ${usedAfter} · next: ${rbNext.name ?? rbNext.status}`);
    const rbStatus = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { holderPriceModels?: string[] };
    const unbookable = (rbStatus.holderPriceModels ?? []).find((m) => !m.includes(':') && registry.offers(m).length > 0 && registry.offers(m).every((o) => o.entry.address !== haulAddr)) ?? '';
    const noBook = await fetch(`${ROUTER}/orrery/book`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: unbookable }) })
      .then(async (r) => ({ status: r.status, j: (await r.json()) as { booked?: boolean; error?: { code?: string; message?: string } } }));
    const noModel = await mcpCall('book', { model: 'no-such-model-anywhere' });
    (router as unknown as { log: (l: string) => void }).log = rbLog;
    check('a router does not book when no node serving the model at this wallet’s holder price takes bookings, naming the nodes it asked and what each said, and orrery mcp says a model nobody serves is not booked',
      !!unbookable && noBook.status === 503 && noBook.j.error?.code === 'no_booking' && !!noBook.j.error.message?.startsWith(`no node serving ${unbookable} at this wallet's holder price could book a slot now (`)
        && noBook.j.error.message.endsWith('); send the request when the job starts') && noBook.j.error.message.includes(': this node does not book slots ahead of a job')
        && noModel.isError === true && noModel.content?.[0]?.text === 'not booked: no provider on the network serves no-such-model-anywhere',
      `${unbookable || 'no holder-price model away from Long Haul'}: ${noBook.status} ${noBook.j.error?.message ?? (noBook.j.booked ? 'booked' : '')} · unknown model: ${noModel.content?.[0]?.text ?? 'nothing'}`);
  }

  // Every answer, a card, from your own router: a request sent with x-orrery-card: 1 comes back with a card the router
  // built from its own record of that answer and signed with the wallet that pays its channels, in the site's format
  // (the site's own reader checks it here). orrery mcp's ask with card: true gives its link. A streamed answer, and a
  // router with no wallet of its own, say why there is none; a request that did not ask gets nothing extra.
  {
    const { readCard: siteReadCard, clip: siteClip } = await import('../../web/src/lib/card.ts');
    const { handle: cardMcp } = await import('../src/mcp.ts');
    const cardQ = 'One line: what is a payment channel?';
    const carded = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-card': '1' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 48, messages: [{ role: 'system', content: 'Be brief.' }, { role: 'user', content: cardQ }] }) });
    const cardedJ = (await carded.json()) as { choices?: { message?: { content?: string } }[] };
    const cardToken = carded.headers.get('x-orrery-card') ?? '';
    const read = siteReadCard(cardToken);
    const c = read?.card;
    const cardAnswer = cardedJ.choices?.[0]?.message?.content ?? '';
    const cardOk = carded.status === 200 && !!read && read.signed && c!.payer === user.publicKey.toBase58() && c!.q === cardQ && !!cardAnswer && c!.a === siteClip(cardAnswer, 480)
      && c!.model === 'llama-3.3-70b' && c!.gpu === carded.headers.get('x-orrery-provider-name') && c!.node === carded.headers.get('x-orrery-provider') && c!.paid === carded.headers.get('x-orrery-cost')
      && typeof c!.ch === 'string' && c!.ch.length >= 32 && Math.abs(c!.at * 1000 - Date.now()) < 120_000;
    const viaMcp = (await (cardMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[]; isError?: boolean } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ask', arguments: { model: 'llama-3.3-70b', prompt: 'One line: who is paid for an answer?', max_tokens: 48, card: true } } }, ROUTER, fetch, '0'))?.result;
    const mcpText = viaMcp?.content?.[0]?.text ?? '';
    const mcpLink = /\n— this answer as a card, signed by the wallet that paid for it: https:\/\/orrerynode\.com\/a\/([\w-]+\.[\w-]+)$/.exec(mcpText);
    const mcpCard = mcpLink ? siteReadCard(mcpLink[1]) : null;
    check('a router signs an answer card for a request that asks with x-orrery-card: 1, built from its own record of the answer (the question, the answer, the GPU, the model, the USDC paid and the channel) and signed with the wallet that paid, which the site reads as signed; orrery mcp ask with card: true gives its link',
      cardOk && !viaMcp?.isError && !!mcpCard?.signed && mcpCard.card.q === 'One line: who is paid for an answer?' && mcpCard.card.payer === user.publicKey.toBase58(),
      `${carded.status} ${read ? `${read.signed ? 'signed' : 'NOT signed'} by ${c!.payer.slice(0, 6)}… · ${c!.gpu} · ${c!.model} · $${c!.paid} · ${cardToken.length} chars` : `no card (${carded.headers.get('x-orrery-card-none') ?? 'nothing said'})`} · mcp: ${mcpLink ? `link, ${mcpCard?.signed ? 'signed' : 'not signed'}` : mcpText.split('\n').at(-1)}`);
    const streamed = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-card': '1' }, body: JSON.stringify({ model: 'llama-3.3-70b', stream: true, max_tokens: 16, messages: [{ role: 'user', content: 'Say hi.' }] }) });
    await streamed.text();
    const unasked = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hi.' }] }) });
    await unasked.text();
    const walletless = typeof (rekeyed as { cardFor?: unknown }).cardFor === 'function' ? rekeyed.cardFor({ q: 'q', a: 'a', model: 'llama-3.3-70b', gpu: 'x', paid: '0.000001', off: 0, at: 1 }) : 'no cardFor';
    check('a streamed answer says there is no card for it, a request that did not ask for one gets no card, and a router with no wallet of its own signs none',
      streamed.status === 200 && streamed.headers.get('x-orrery-card-none') === 'streamed' && !streamed.headers.get('x-orrery-card')
        && unasked.status === 200 && !unasked.headers.get('x-orrery-card') && !unasked.headers.get('x-orrery-card-none') && walletless === null,
      `streamed: ${streamed.headers.get('x-orrery-card-none') ?? 'nothing said'} · not asked: ${unasked.headers.get('x-orrery-card') ? 'a card anyway' : 'none'} · no wallet: ${walletless === null ? 'none' : 'signed one'}`);
  }

  // Asking from any Solana wallet with nothing installed: the page's own code, with a wallet that answers the Wallet
  // Standard handshake (here a test wallet that signs with its key and sends to this chain). The site puts together the
  // one transaction that opens a channel to Long Haul, the wallet signs and sends it, and from then on the page pays
  // each answer with a session key made in its own crypto, never exported. Long Haul answers, takes the page's voucher
  // as it takes a router's, and answers again: nothing is owed after either.
  {
    const wpName = 'a wallet found by the Wallet Standard handshake opens a channel to a node in one transaction the site put together, and the page pays answer after answer with a session key made in its own crypto: the node takes each voucher as it takes a router’s and nothing is owed';
    try {
      const wp = await import('../../web/src/lib/walletpay.ts');
      const { openChannelTx } = await import('../../web/src/lib/openchannel.ts');
      const { webcrypto, randomBytes: wpRandom } = await import('node:crypto');
      const wpSubtle = webcrypto.subtle as unknown as SubtleCrypto;
      const wpKp = Keypair.generate();
      await fund(wpKp.publicKey, 1);
      const wpAta = await getOrCreateAssociatedTokenAccount(conn, admin, usdc, wpKp.publicKey);
      await mintTo(conn, admin, usdc, wpAta.address, admin, USD);
      const wpAccount = { address: wpKp.publicKey.toBase58(), publicKey: wpKp.publicKey.toBytes(), chains: ['solana:mainnet'] };
      const wpWallet = {
        name: 'Test Wallet', icon: 'data:image/svg+xml;base64,', chains: ['solana:mainnet'], accounts: [],
        features: {
          'standard:connect': { connect: async () => ({ accounts: [wpAccount] }) },
          'solana:signAndSendTransaction': {
            signAndSendTransaction: async (...inputs: { transaction: Uint8Array }[]) => Promise.all(inputs.map(async ({ transaction }) => {
              const tx = Transaction.from(Buffer.from(transaction));
              tx.partialSign(wpKp);
              const sig = await conn.sendRawTransaction(tx.serialize());
              await conn.confirmTransaction(sig, 'confirmed');
              return { signature: wp.fromBase58(sig) };
            })),
          },
        },
      };
      const wpWindow = new EventTarget();
      wpWindow.addEventListener('wallet-standard:app-ready', (e) => (e as CustomEvent<{ register(...w: unknown[]): unknown }>).detail.register(wpWallet));
      let wpFound: { name: string }[] = [];
      wp.discoverWallets(wpWindow, (ws) => (wpFound = ws));
      const wpChosen = wpFound[0] as Parameters<typeof wp.connectWallet>[0] | undefined;
      const wpAcct = wpChosen ? await wp.connectWallet(wpChosen) : null;
      const wpSession = await wp.newSessionKey(wpSubtle);
      const wpOpen = openChannelTx({ payer: wpAcct?.address ?? wpKp.publicKey.toBase58(), provider: haulAddr, mint: usdc.toBase58(), deposit: USD / 2n, session: wpSession.address, blockhash: (await conn.getLatestBlockhash()).blockhash, id: wpRandom(8).readBigUInt64LE() });
      const wpSent = wpChosen && wpAcct ? await wp.signAndSend(wpChosen, wpAcct, Uint8Array.from(Buffer.from(wpOpen.transaction, 'base64'))) : '';
      let wpPage = wp.newPageChannel(wpOpen.channel, haulAddr, USD / 2n);
      const wpAsk = async (content: string) => {
        const r = await fetch('http://127.0.0.1:17299/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-channel': wpOpen.channel }, body: JSON.stringify({ model: 'mistral-small-steps', max_tokens: 16, stream: true, messages: [{ role: 'user', content }] }) });
        const text = await r.text();
        const usage = /event: orrery\ndata: (\{.*\})/.exec(text)?.[1];
        const y = usage ? (JSON.parse(usage) as { requestId: string; model: string; inputTokens: number; outputTokens: number; cost: string }) : null;
        return { status: r.status, words: /"content":"[^"]+"/.test(text), record: y ? { requestId: y.requestId, model: y.model, inputTokens: y.inputTokens, outputTokens: y.outputTokens, cost: BigInt(y.cost) } : null, error: r.status === 200 ? '' : text.slice(0, 160) };
      };
      const wpPay = async (rec: Parameters<typeof wp.settle>[2]) => {
        wpPage = await wp.settle(wpPage, wpSession.privateKey, rec, wpSubtle);
        const r = await fetch('http://127.0.0.1:17299/orrery/voucher', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ channel: wpPage.channel, voucher: wpPage.voucher }) });
        return { status: r.status, j: (await r.json()) as { paid?: string; owed?: string } };
      };
      const wpFirst = await wpAsk('First question from a page.');
      const wpPaid1 = wpFirst.record ? await wpPay(wpFirst.record) : null;
      const wpSecond = await wpAsk('Second question from the same page.');
      const wpPaid2 = wpSecond.record ? await wpPay(wpSecond.record) : null;
      const wpChannel = await conn.getAccountInfo(new PublicKey(wpOpen.channel));
      check(wpName,
        wpFound.length === 1 && wpFound[0].name === 'Test Wallet' && wpAcct?.address === wpKp.publicKey.toBase58() && wpSent.length >= 80 && !!wpChannel
          && wpFirst.status === 200 && wpFirst.words && !!wpFirst.record && wpPaid1?.status === 200 && String(wpPaid1.j.paid) === String(wpPaid1.j.owed) && String(wpPaid1.j.paid) === wpFirst.record.cost.toString()
          && wpSecond.status === 200 && wpSecond.words && !!wpSecond.record && wpPaid2?.status === 200 && String(wpPaid2.j.paid) === String(wpPaid2.j.owed) && BigInt(String(wpPaid2.j.paid)) === wpFirst.record.cost + wpSecond.record.cost
          && wpPage.cumulative === wpFirst.record.cost + wpSecond.record.cost,
        `${wpFound.map((w) => w.name).join(', ') || 'no wallet found'} · channel ${wpChannel ? 'open' : 'not on chain'} · first ${wpFirst.status}${wpFirst.error ? ` ${wpFirst.error}` : ''}, paid ${wpPaid1?.j.paid ?? '-'}/${wpPaid1?.j.owed ?? '-'} · second ${wpSecond.status}${wpSecond.error ? ` ${wpSecond.error}` : ''}, paid ${wpPaid2?.j.paid ?? '-'}/${wpPaid2?.j.owed ?? '-'}`);
    } catch (e) {
      check(wpName, false, `the page could not pay: ${(e as Error).message.slice(0, 200)}`);
    }
  }

  // The site's side of asking from any wallet: it picks the node for a model from the node list it keeps (here the
  // rehearsal router's), carries the page's questions there and the page's signed payments back, and passes on what the
  // node says when a payment is late, so the page can send it and ask again.
  {
    const wrName = 'the site picks the cheapest node serving a model from the list it keeps, carries the page’s questions to it and the page’s signed payments back, and passes on the node’s refusal when a payment is late, after which the page pays and is answered';
    try {
      const wp = await import('../../web/src/lib/walletpay.ts');
      const { openChannelTx } = await import('../../web/src/lib/openchannel.ts');
      const wr = await import('../../web/src/lib/walletrelay.ts');
      const { webcrypto, randomBytes: wrRandom } = await import('node:crypto');
      const wrSubtle = webcrypto.subtle as unknown as SubtleCrypto;
      const usable = registry.usable() as unknown as Parameters<typeof wr.pickNode>[0];
      const picked = wr.pickNode(usable, 'mistral-small-steps');
      const cheapest = usable.flatMap((e) => (e.manifest?.models ?? []).filter((m) => m.id === 'mistral-small-steps').map((m) => m.price.input + m.price.output)).sort((a, b) => a - b)[0];
      const wrKp = Keypair.generate();
      await fund(wrKp.publicKey, 1);
      const wrAta = await getOrCreateAssociatedTokenAccount(conn, admin, usdc, wrKp.publicKey);
      await mintTo(conn, admin, usdc, wrAta.address, admin, USD);
      const wrSession = await wp.newSessionKey(wrSubtle);
      const hashes = new wr.Blockhashes(async () => (await conn.getLatestBlockhash()).blockhash);
      const wrOpen = openChannelTx({ payer: wrKp.publicKey.toBase58(), provider: picked!.address, mint: usdc.toBase58(), deposit: USD / 2n, session: wrSession.address, blockhash: await hashes.get(), id: wrRandom(8).readBigUInt64LE() });
      const wrTx = Transaction.from(Buffer.from(wrOpen.transaction, 'base64'));
      wrTx.partialSign(wrKp);
      await conn.confirmTransaction(await conn.sendRawTransaction(wrTx.serialize()), 'confirmed');
      const node = wr.listed(usable, picked!.address)!;
      let page = wp.newPageChannel(wrOpen.channel, picked!.address, USD / 2n);
      const asked = (q: string) => wr.relayAsk(fetch as never, node.account.endpoint, wrOpen.channel, 'mistral-small-steps', q, 16);
      const pay = async (rec: { requestId: string; model: string; inputTokens: number; outputTokens: number; cost: string }) => {
        page = await wp.settle(page, wrSession.privateKey, { ...rec, cost: BigInt(rec.cost) }, wrSubtle);
        return wr.relayVoucher(fetch as never, node.account.endpoint, wrOpen.channel, page.voucher!);
      };
      const first = await asked('First question through the site.');
      const early = await asked('Asked before the first was paid for.');
      const paid1 = first.ok ? await pay(first.record) : null;
      const second = await asked('Asked after paying.');
      const paid2 = second.ok ? await pay(second.record) : null;
      const firstCost = first.ok ? BigInt(first.record.cost) : -1n;
      const secondCost = second.ok ? BigInt(second.record.cost) : -1n;
      check(wrName,
        !!picked && picked.price.input + picked.price.output === cheapest && !!node && first.ok && first.answer.length > 0
          && !early.ok && early.status === 402 && early.code === 'payment_required' && early.owed === first.record.cost && (early.paid ?? '0') === '0'
          && paid1?.status === 200 && paid1.paid === first.record.cost && second.ok && second.answer.length > 0 && paid2?.status === 200
          && paid2.paid === (firstCost + secondCost).toString() && paid2.owed === paid2.paid && !wr.listed(usable, wrKp.publicKey.toBase58()),
        `picked ${picked?.name ?? 'nobody'}${picked && picked.price.input + picked.price.output === cheapest ? ' (cheapest)' : ''} · first ${first.ok ? `answered, $${first.record.cost} units` : `${first.status} ${first.message}`} · early ${early.ok ? 'answered without paying' : `${early.status} ${early.code} owed ${early.owed ?? '-'} paid ${early.paid ?? '-'}`} · paid ${paid1?.paid ?? '-'} · second ${second.ok ? 'answered' : `${second.status} ${second.message}`} · paid ${paid2?.paid ?? '-'}/${paid2?.owed ?? '-'}`);
    } catch (e) {
      check(wrName, false, `the site could not carry it: ${(e as Error).message.slice(0, 200)}`);
    }
  }

  // A node prices requests that arrive together on one read of the paying wallet's $OREY: five standings asked at once
  // of a fresh node-side holder cache, against this chain, read the balance and the supply once each. Long Haul,
  // which has priced holders' steps above, says what it has read under holderReads.
  const togetherBook = new HolderBook(conn, 60_000);
  const together = await Promise.all([0, 1, 2, 3, 4].map(() => togetherBook.standing(user.publicKey)));
  const togetherReads = (togetherBook as unknown as { reads?: { supply: number; wallets: number } }).reads;
  const haulReads = ((await (await fetch('http://127.0.0.1:17299/orrery/status', { headers: { 'x-orrery-console-key': haulKey } })).json()) as { holderReads?: { supply: number; wallets: number } }).holderReads;
  check('requests that reach a fresh node together all get the paying wallet\'s $OREY standing, on one read of its balance and the supply, and the node counts its holder reads in /orrery/status',
    together.every((x) => !!x && x.balance === together[0]!.balance && x.balance > 0n) && JSON.stringify(togetherReads) === JSON.stringify({ supply: 1, wallets: 1 })
      && !!haulReads && haulReads.wallets >= 1 && haulReads.supply >= 1,
    `five at once: ${together.filter(Boolean).length}/5 got a standing, ${togetherReads ? `${togetherReads.wallets} wallet read, ${togetherReads.supply} supply read` : 'not counted'} · Long Haul: ${haulReads ? `${haulReads.wallets} wallet reads, ${haulReads.supply} supply reads` : 'no holderReads'}`);
  const { readBill: stepsBillOf, renderBill: stepsBillText } = await import('../src/run.ts');
  const stepsBill = stepsBillText(await stepsBillOf(ROUTER, 'rehearsal-steps'), 'rehearsal-steps');
  const stepsLines = stepsBill.split('\n');
  writeFileSync(join(WORK, 'run-bill-steps.json'), JSON.stringify({ at: new Date().toISOString(), task: 'rehearsal-steps', bill: stepsBill }, null, 2));
  check('the bill orrery run prints for a job lists everything holding $OREY did for it: what the holder price took off, and the step that went back to the place a busy node kept for it',
    stepsLines[0] === 'orrery · rehearsal-steps' && stepsLines.some((l) => /^  Holding \$OREY took \$[0-9.]+ off (one|[\d,]+) of these answers/.test(l)) && stepsLines.includes('  One of these answers went back to a place a busy node kept for you between the steps of a job, for holding $OREY.'),
    stepsBill.replace(/\n/g, ' / ').slice(0, 420));
  const holderView = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'spend', '--holder'], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('close', () => done(out.trim())); });
  const holderViewLines = holderView.split('\n');
  check('orrery spend --holder puts everything holding $OREY did for this router in one place: the holder price, the slots kept for holders and the places kept between the steps of a job, a week of them',
    /^What holding \$OREY did for this router in the last 7d, across its [\d,]+ answers:$/.test(holderViewLines[0] ?? '') && holderViewLines.some((l) => /^Holding \$OREY took \$[0-9.]+ off [\d,]+ of these answers/.test(l))
      && holderViewLines.some((l) => / went back to places? busy nodes? kept for you between the steps of a job, for holding \$OREY\.$/.test(l)) && holderViewLines.some((l) => / came from (a slot|slots) busy nodes? keeps? for \$OREY holders, with every other slot taken\.$/.test(l)),
    holderView.split('\n').map((l) => l.slice(0, 90)).join(' / ').slice(0, 520));
  writeFileSync(join(WORK, 'spend-holder.json'), JSON.stringify({ at: new Date().toISOString(), command: 'orrery spend --holder', out: holderView }, null, 2));
  const { handle: holderMcp } = await import('../src/mcp.ts');
  const holderToolSaid = await (holderMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'spend', arguments: { holder: true } } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch((e) => String(e));
  check('the spend tool of orrery mcp gives an agent what holding $OREY did for this router with holder: true, word for word as orrery spend --holder prints it',
    holderView.startsWith('What holding $OREY did for this router') && holderToolSaid === holderView,
    holderToolSaid === holderView ? `same ${holderToolSaid.split('\n').length} lines: ${holderToolSaid.split('\n')[0]}` : `tool: ${holderToolSaid.slice(0, 160)} · cli: ${holderView.slice(0, 160)}`);
  check('orrery spend --holder ends on what the $OREY holder price would have taken off the answers paid in full at nodes that list one',
    /^([\d,]+ of these answers were paid in full at nodes that charge|One of these answers was paid in full at a node that charges) \$OREY holders up to 35% less: up to \$[0-9.]+ off at (their|its) holder prices?\.$/.test(holderViewLines[holderViewLines.length - 1] ?? ''),
    (holderViewLines[holderViewLines.length - 1] ?? '').slice(0, 200));
  await quickNode.close();
  registry.entries.delete(quickAddr);
  quickUp.kill('SIGTERM');
  // orrery run claude asks for the place on every step: a stand-in client sends one step to Long Haul through the CLI and
  // reports what the answer said; the next session, with --no-keep-place, goes back into that place and keeps none.
  const keepStubDir = join(WORK, 'bin-keep');
  mkdirSync(keepStubDir, { recursive: true });
  writeFileSync(join(keepStubDir, 'claude'), `#!/usr/bin/env node
(async () => {
  const headers = { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY ?? '' };
  for (const l of (process.env.ANTHROPIC_CUSTOM_HEADERS ?? '').split('\\n')) { const i = l.indexOf(':'); if (i > 0) headers[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }
  const model = process.argv[process.argv.indexOf('--model') + 1];
  const r = await fetch(process.env.ANTHROPIC_BASE_URL + '/v1/messages', { method: 'POST', headers, body: JSON.stringify({ model, max_tokens: 16, messages: [{ role: 'user', content: 'Next step.' }] }) });
  await r.text();
  console.log(JSON.stringify({ status: r.status, held: r.headers.get('x-orrery-place-held'), resumed: r.headers.get('x-orrery-place-resumed'), name: r.headers.get('x-orrery-provider-name') }));
  process.exit(r.status === 200 ? 0 : 1);
})();
`, { mode: 0o755 });
  const runStep = (extra: string[]) => new Promise<{ status?: number; held?: string | null; resumed?: string | null; name?: string | null }>((done) => {
    let out = '';
    const pr = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'run', 'claude', '--router', ROUTER, '--model', 'mistral-small-steps', '--budget', '0.05', ...extra, '--', '-p', 'step'],
      { cwd: join(ROOT, 'node'), stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, PATH: `${keepStubDir}:${process.env.PATH}` } });
    pr.stdout!.on('data', (d) => (out += d));
    const timer = setTimeout(() => pr.kill('SIGTERM'), 60_000);
    pr.on('exit', () => { clearTimeout(timer); try { done(JSON.parse(out.trim().split('\n').pop() ?? '{}')); } catch { done({}); } });
  });
  const runKept = await runStep(['--task', 'rehearsal-keep-1']);
  const runBack = await runStep(['--task', 'rehearsal-keep-2', '--no-keep-place']);
  check('orrery run claude asks busy nodes to keep its place between the steps of a session, and with --no-keep-place it does not',
    runKept.status === 200 && runKept.name === 'Long Haul' && runKept.held === '10' && runBack.status === 200 && runBack.name === 'Long Haul' && runBack.resumed === '1' && runBack.held === null,
    `orrery run claude: ${runKept.status ?? 'no answer'} from ${runKept.name ?? 'nobody'}, place held ${runKept.held ?? 'no'} · next session with --no-keep-place: ${runBack.status ?? 'no answer'}, back in its place ${runBack.resumed ? 'yes' : 'no'}, held ${runBack.held ?? 'none'}`);
  // orrery router --keep-place: an app that sets no header of its own keeps its place too; one request that says 0 does not.
  {
    const keepOpts = (router as unknown as { o: { keepPlace?: boolean } }).o;
    const ask = async (headers: Record<string, string>) => {
      const r = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ model: 'mistral-small-steps', max_tokens: 16, messages: [{ role: 'user', content: 'Next step.' }] }) });
      await r.text();
      return { status: r.status, held: r.headers.get('x-orrery-place-held'), resumed: r.headers.get('x-orrery-place-resumed'), name: r.headers.get('x-orrery-provider-name') };
    };
    keepOpts.keepPlace = true;
    let wideKept: Awaited<ReturnType<typeof ask>> | null = null;
    let wideOff: Awaited<ReturnType<typeof ask>> | null = null;
    try {
      wideKept = await ask({});
      wideOff = await ask({ 'x-orrery-keep-place': '0' });
    } finally {
      keepOpts.keepPlace = false;
    }
    writeFileSync(join(WORK, 'router-keep.json'), JSON.stringify({ at: new Date().toISOString(), kept: wideKept, off: wideOff }, null, 2));
    check('orrery router --keep-place asks busy nodes to keep its place on every request, for apps that set no header; a request that says x-orrery-keep-place: 0 goes without',
      wideKept?.status === 200 && wideKept.name === 'Long Haul' && wideKept.held === '10' && wideOff?.status === 200 && wideOff.name === 'Long Haul' && wideOff.resumed === '1' && wideOff.held === null,
      `a request with no header: ${wideKept?.status ?? 'no answer'} from ${wideKept?.name ?? 'nobody'}, place held ${wideKept?.held ?? 'no'} · the next, saying 0: ${wideOff?.status ?? 'no answer'}, back in its place ${wideOff?.resumed ? 'yes' : 'no'}, held ${wideOff?.held ?? 'none'}`);
  }
  await haulNode.close();
  registry.entries.delete(haulAddr);
  haulUp.kill('SIGTERM');
}

// The operator tiebreak: two new nodes serve the same model at the same price, and neither has answered yet, so the
// price route cannot tell them apart. Plain Rack was listed first and would be asked first; Holder Rack's operator
// holds $OREY, so the router asks Holder Rack first, says why once, and the answer says so.
{
  const twinNode = async (name: string, port: number, mock: number, oreyHeld: bigint) => {
    const up = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/devtools/mock-upstream.ts'), String(mock), '0', name.toLowerCase().replace(' ', '-')], { stdio: 'ignore' });
    procs.push(up);
    const wallet = Keypair.generate();
    const dir = join(WORK, 'providers', name.toLowerCase().replace(' ', '-'));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'wallet.json'), JSON.stringify(Array.from(wallet.secretKey)));
    if (oreyHeld > 0n) {
      const ata = await getOrCreateAssociatedTokenAccount(conn, admin, orey, wallet.publicKey);
      await mintTo(conn, admin, orey, ata.address, admin, oreyHeld);
    }
    const node = new ProviderNode({
      name, region: 'us-east', listen: port, host: '127.0.0.1', publicUrl: `http://127.0.0.1:${port}`, rpcUrl: RPC, settleMint: usdc.toBase58(),
      wallet: join(dir, 'wallet.json'), dataDir: dir, upstream: { baseUrl: `http://127.0.0.1:${mock}/v1` },
      models: [{ id: 'mistral-small-twin', context: 32_768, maxOutput: 2_048, price: { input: 90_000, output: 360_000 } }],
      redeem: { everySecs: 3_600, minUnits: 1 },
    } as ConstructorParameters<typeof ProviderNode>[0]);
    node.log = (l) => console.log(`    [${name}] ${l}`);
    await fund(wallet.publicKey);
    await fund(node.node.publicKey);
    await sendAndConfirmTransaction(conn, new Transaction().add(node.registerInstruction(wallet.publicKey)), [wallet]);
    await node.listen();
    for (let i = 0; i < 20 && !(await fetch(`http://127.0.0.1:${mock}/v1/models`).then((r) => r.ok, () => false)); i++) await sleep(250);
    return { node, up, address: node.pda.toBase58() };
  };
  const plain = await twinNode('Plain Rack', 17301, 19117, 0n);
  const holderRack = await twinNode('Holder Rack', 17302, 19118, 1_000_000n * TOKEN);
  await registry.refresh();
  const tieHeard: string[] = [];
  const tieLog = (router as unknown as { log: (l: string) => void }).log;
  (router as unknown as { log: (l: string) => void }).log = (l) => { tieHeard.push(l); tieLog(l); };
  const twinAsk = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-route': 'price' }, body: JSON.stringify({ model: 'mistral-small-twin', max_tokens: 16, messages: [{ role: 'user', content: 'Which of you?' }] }) })
    .then(async (r) => { await r.text(); return { status: r.status, name: r.headers.get('x-orrery-provider-name'), tiebreak: r.headers.get('x-orrery-operator-tiebreak'), said: (await import('../src/mcp.ts')).holderAnswerText(r.headers) }; });
  (router as unknown as { log: (l: string) => void }).log = tieLog;
  const tieSaid = tieHeard.filter((l) => l === 'mistral-small-twin: Holder Rack and Plain Rack match on price and speed; Holder Rack first, its operator holds $OREY');
  const tieKey = (holderRack.node as unknown as { consoleKey?: () => string }).consoleKey?.() ?? '';
  const tieEarn = (await (await fetch(`http://127.0.0.1:17302/orrery/earnings?since=24h`, { headers: { 'x-orrery-console-key': tieKey } })).json()) as { total?: { answers?: number }; tiebreak?: { answers: number; line: string } };
  const plainKey = (plain.node as unknown as { consoleKey?: () => string }).consoleKey?.() ?? '';
  const plainEarn = (await (await fetch(`http://127.0.0.1:17301/orrery/earnings?since=24h`, { headers: { 'x-orrery-console-key': plainKey } })).json()) as { tiebreak?: { answers: number } };
  const { nodeHeldNote: tieNote } = await import('../src/provider/console.ts');
  check('orrery provider earnings and the node console count the answers a router sent to this node first because it tied at the top of a route and its operator holds $OREY',
    tieEarn.tiebreak?.answers === 1 && tieEarn.tiebreak.line === 'One of these answers came here first because this node tied at the top of a route and you hold $OREY.' && tieNote(tieEarn).includes(tieEarn.tiebreak.line) && !plainEarn.tiebreak,
    `Holder Rack /orrery/earnings: ${tieEarn.tiebreak ? `${tieEarn.tiebreak.answers} · ${tieEarn.tiebreak.line}` : 'no tiebreak'} (of ${tieEarn.total?.answers ?? 0}) · Plain Rack: ${plainEarn.tiebreak ? 'counted one' : 'none'}`);
  check('the ask tool of orrery mcp says an answer came from a node asked first because it tied at the top of the route and its operator holds $OREY',
    twinAsk.tiebreak === '1' && twinAsk.said.split(',').map((x) => x.trim()).includes('from a node asked first because it tied at the top of the route and its operator holds $OREY'),
    `header: ${twinAsk.tiebreak ?? 'none'} · ask: ${twinAsk.said.trim() || 'silent'}`);
  const tieRecent = ((await (await fetch('http://127.0.0.1:17302/orrery/status', { headers: { 'x-orrery-console-key': tieKey } })).json()) as { recent?: { model: string; tiebreak?: boolean }[] }).recent ?? [];
  const tieRow = tieRecent.find((r) => r.model === 'mistral-small-twin' && r.tiebreak === true);
  const tiePage = await (await fetch(`http://127.0.0.1:17302/?key=${tieKey}`)).text();
  const tieCapAt = tiePage.indexOf('const nodeTiebreakCap=');
  const { runInNewContext: runTieCap } = await import('node:vm');
  const tieCap = tieCapAt < 0 || !tieRow ? '' : String(runTieCap(`(${tiePage.slice(tieCapAt + 'const nodeTiebreakCap='.length, tiePage.indexOf(';\nconst ', tieCapAt + 1))})(r)`, { r: tieRow }));
  check('the node console marks the answer a router sent it first because it tied at the top of a route and its operator holds $OREY, from its own page code',
    tieCap === ' <span class=go>won a tie on your $OREY</span>' && tiePage.includes('+nodeTiebreakCap(r)+nodeKeptSlotCap(r)+'),
    `${tieRow ? 'the answer is marked in the list' : 'no answer marked in the list'} · ${tieCap.replace(/<[^>]+>/g, '').trim() || (tieCapAt < 0 ? 'no such note' : 'silent')}`);
  const tieTrip = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { trips: { model: string; provider?: string; operatorTiebreak?: boolean }[] }).trips.find((t) => t.model === 'mistral-small-twin');
  check('the operator tiebreak: two nodes at the same price that the route cannot tell apart, and the one whose operator holds $OREY is asked first, past the one listed first; the router says why once and the answer says so',
    twinAsk.status === 200 && twinAsk.name === 'Holder Rack' && twinAsk.tiebreak === '1' && tieSaid.length === 1 && tieTrip?.operatorTiebreak === true,
    `asked first: ${twinAsk.status} ${twinAsk.name ?? 'nobody'}${twinAsk.tiebreak ? ' (won the tie on its operator’s $OREY)' : ''} · router: ${tieSaid[0] ?? 'silent'} · trip: ${tieTrip?.operatorTiebreak ? 'operatorTiebreak' : 'no flag'}`);
  const tieHtml = await (await fetch(`${ROUTER}/`)).text();
  const tieRowAt = tieHtml.indexOf('const tripTiebreakCap=');
  const { runInNewContext: runTiePage } = await import('node:vm');
  const tieRowCap = tieRowAt < 0 || !tieTrip ? '' : String(runTiePage(`(${tieHtml.slice(tieRowAt + 'const tripTiebreakCap='.length, tieHtml.indexOf(';\nconst ', tieRowAt + 1))})(t)`, { t: tieTrip }));
  check('the router console marks the request whose node it asked first because its operator holds $OREY and it tied at the top of the route',
    tieTrip?.operatorTiebreak === true && tieRowCap === ' <span class=cap>won the tie on its operator\u2019s $OREY</span>' && tieHtml.includes('+tripPlaceCap(t)+tripTiebreakCap(t)+'),
    `request: ${tieTrip ? (tieTrip.operatorTiebreak ? 'won the tie' : 'not marked') : 'not listed'} · console: ${tieRowCap.replace(/<[^>]+>/g, '').trim() || (tieRowAt < 0 ? 'no such note' : 'silent')}`);
  // The router's list of nodes says whose operator it read to hold $OREY for that tie, from that read: nothing new read.
  const tieMap = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers: { name?: string | null; operatorHolds?: { holds: boolean; readAt: string } }[] };
  const holderRow = tieMap.providers.find((p) => p.name === 'Holder Rack');
  const plainRow = tieMap.providers.find((p) => p.name === 'Plain Rack');
  const opCapAt = tieHtml.indexOf('const operatorTieCap=');
  const tieCapOf = (p: unknown) => (opCapAt < 0 ? '' : String(runTiePage(`(${tieHtml.slice(opCapAt + 'const operatorTieCap='.length, tieHtml.indexOf(';\nconst ', opCapAt + 1))})(p)`, { p })));
  const holderCap = holderRow ? tieCapOf(holderRow) : '';
  const plainCap = plainRow ? tieCapOf(plainRow) : '';
  const holderReadAgo = holderRow?.operatorHolds ? Date.now() - Date.parse(holderRow.operatorHolds.readAt) : NaN;
  check('the router console\'s list of nodes marks a node whose operator this router read to hold $OREY, asked first on a tie, from the read the tie made',
    holderRow?.operatorHolds?.holds === true && holderReadAgo >= 0 && holderReadAgo < 600_000 && plainRow?.operatorHolds?.holds === false
      && holderCap === ' <span class=cap>its operator holds $OREY, asked first on a tie</span>' && plainCap === '' && tieHtml.includes('holdersFirstCap(p)+operatorTieCap(p)+'),
    `Holder Rack: ${holderRow?.operatorHolds ? `holds ${holderRow.operatorHolds.holds}` : 'not read'} · Plain Rack: ${plainRow?.operatorHolds ? `holds ${plainRow.operatorHolds.holds}` : 'not read'} · row: ${holderCap.replace(/<[^>]+>/g, '').trim() || 'nothing said'}`);
  // orrery providers, from the same running router, says it beside Holder Rack and not beside Plain Rack.
  const tieProvOut = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'providers', '--router', ROUTER, '--rpc', 'http://127.0.0.1:9'], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  const tieProvHolder = tieProvOut.split('\n').find((l) => l.includes('Holder Rack')) ?? '';
  const tieProvPlain = tieProvOut.split('\n').find((l) => l.includes('Plain Rack')) ?? '';
  check('orrery providers says beside a node whose operator holds $OREY that it is asked first on a tie, and when the router read it, from the running router',
    !!holderRow?.operatorHolds && tieProvHolder.includes(`its operator holds $OREY, asked first on a tie (read ${holderRow.operatorHolds.readAt.slice(11, 16)} UTC)`) && !!tieProvPlain && !tieProvPlain.includes('its operator holds'),
    [tieProvHolder, tieProvPlain].map((l) => l.replace(/[1-9A-HJ-NP-Za-km-z]{32,44}/g, '<address>').replace(/\s+/g, ' ').slice(0, 220)).join(' | ') || 'neither node listed');
  for (const t of [plain, holderRack]) {
    await t.node.close();
    registry.entries.delete(t.address);
    t.up.kill('SIGTERM');
  }
}

// Longer answers for $OREY holders: Long Bench lists qwen3-long at 2,048 tokens out for everyone and up to 8,192 for
// wallets that get its holder price. The rehearsal's router (2% of the supply) asks for 3,000 and gets all of them.
{
  const longUp = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/devtools/mock-upstream.ts'), '19119', '0', 'long-bench'], { stdio: 'ignore', env: { ...process.env, MOCK_LONG: '1' } });
  procs.push(longUp);
  const longWallet = Keypair.generate();
  const longDir = join(WORK, 'providers', 'long-bench');
  mkdirSync(longDir, { recursive: true });
  writeFileSync(join(longDir, 'wallet.json'), JSON.stringify(Array.from(longWallet.secretKey)));
  const longNode = new ProviderNode({
    name: 'Long Bench', region: 'us-east', listen: 17303, host: '127.0.0.1', publicUrl: 'http://127.0.0.1:17303', rpcUrl: RPC, settleMint: usdc.toBase58(),
    wallet: join(longDir, 'wallet.json'), dataDir: longDir, upstream: { baseUrl: 'http://127.0.0.1:19119/v1' },
    models: [{ id: 'qwen3-long', context: 32_768, maxOutput: 2_048, holderMaxOutput: 8_192, price: { input: 90_000, output: 360_000 } },
      { id: 'qwen3-roomy', context: 1_024, holderContext: 4_096, maxOutput: 256, price: { input: 90_000, output: 360_000 } }],
    redeem: { everySecs: 3_600, minUnits: 1 }, holder: { tiers: HOLDER_TIERS },
  } as ConstructorParameters<typeof ProviderNode>[0]);
  longNode.log = (l) => console.log(`    [Long Bench] ${l}`);
  await fund(longWallet.publicKey);
  await fund(longNode.node.publicKey);
  await sendAndConfirmTransaction(conn, new Transaction().add(longNode.registerInstruction(longWallet.publicKey)), [longWallet]);
  await longNode.listen();
  for (let i = 0; i < 20 && !(await fetch('http://127.0.0.1:19119/v1/models').then((r) => r.ok, () => false)); i++) await sleep(250);
  await registry.refresh();
  const longAsk = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'qwen3-long', max_tokens: 3_000, messages: [{ role: 'user', content: 'Write it all out.' }] }) })
    .then(async (r) => ({ status: r.status, name: r.headers.get('x-orrery-provider-name'), j: (await r.json().catch(() => ({}))) as { usage?: { completion_tokens?: number }; error?: { message?: string } } }));
  check('a node gives $OREY holders longer answers: a wallet with its holder price asks for 3,000 tokens out on a model listed at 2,048 for everyone and up to 8,192 for holders, and gets all 3,000, paid by the router',
    longAsk.status === 200 && longAsk.name === 'Long Bench' && longAsk.j.usage?.completion_tokens === 3_000,
    `${longAsk.status} ${longAsk.name ?? 'nobody'} · ${longAsk.j.usage?.completion_tokens ?? 0} tokens out${longAsk.j.error?.message ? ` · ${longAsk.j.error.message.slice(0, 160)}` : ''}`);
  // An agent sees it before it asks: /v1/models gives qwen3-long holder_max_output, and orrery models says it.
  const longModels = ((await (await fetch(`${ROUTER}/v1/models`)).json()) as { data?: { id: string; holder_max_output?: { nodes: number; up_to: number; others: number; open_to_you: number } }[] }).data ?? [];
  const longModel = longModels.find((m) => m.id === 'qwen3-long');
  const longModelsOut = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'models', '--router', ROUTER, '--rpc', 'http://127.0.0.1:9'], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  const longModelsLine = longModelsOut.split('\n').find((l) => l.startsWith('qwen3-long ')) ?? '';
  check('/v1/models gives a model on which a node gives $OREY holders longer answers holder_max_output (up to 8,192 tokens out at 1 node, 2,048 for others, this wallet gets them), and orrery models says it',
    JSON.stringify(longModel?.holder_max_output) === JSON.stringify({ nodes: 1, up_to: 8_192, others: 2_048, open_to_you: 1 })
      && longModelsLine.endsWith(' \u00b7 $OREY holders get up to 8,192 tokens out at 1 node (2,048 for others), your wallet gets them'),
    `${longModel?.holder_max_output ? JSON.stringify(longModel.holder_max_output) : 'no holder_max_output'} · models: ${longModelsLine.replace(/\s+/g, ' ').slice(0, 220) || 'not listed'}`);
  const longMap = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers: { name?: string | null; holderLonger?: { models: { model: string; upTo: number; others: number }[]; youGetIt: boolean } }[] };
  const longRow = longMap.providers.find((p) => p.name === 'Long Bench');
  const longHtml = await (await fetch(`${ROUTER}/`)).text();
  const longCapAt = longHtml.indexOf('const holderLongerCap=');
  const longCap = longCapAt < 0 || !longRow ? '' : String((await import('node:vm')).runInNewContext(`(${longHtml.slice(longCapAt + 'const holderLongerCap='.length, longHtml.indexOf(';\nconst ', longCapAt + 1))})(p)`, { p: longRow }));
  check('the router console\'s list of nodes marks a node that gives $OREY holders longer answers: up to how many tokens out, what others get, and that this wallet gets them',
    longRow?.holderLonger?.youGetIt === true && longRow.holderLonger.models.length === 1 && longRow.holderLonger.models[0].upTo === 8_192 && longRow.holderLonger.models[0].others === 2_048
      && longCap === ' <span class=cap>longer answers for $OREY holders: up to 8,192 tokens out on qwen3-long (2,048 for others), your wallet gets them</span>' && longHtml.includes('operatorTieCap(p)+holderLongerCap(p)+'),
    `row: ${longRow?.holderLonger ? JSON.stringify(longRow.holderLonger) : 'no holderLonger'} · console: ${longCap.replace(/<[^>]+>/g, '').trim() || 'silent'}`);
  const longKey = (longNode as unknown as { consoleKey?: () => string }).consoleKey?.() ?? '';
  const longOwn = (await (await fetch('http://127.0.0.1:17303/orrery/status', { headers: { 'x-orrery-console-key': longKey } })).json()) as { forHolders?: Parameters<typeof import('../src/provider/console.ts').nodeOffersSentence>[0] };
  const longSaid = (await import('../src/provider/console.ts')).nodeOffersSentence(longOwn.forHolders);
  check('the node console and orrery provider status say the node gives $OREY holders up to 8,192 tokens out on qwen3-long, 2,048 for others',
    longSaid.endsWith('; up to 8,192 tokens out on qwen3-long (2,048 for others)'),
    longSaid || 'nothing said');
  check('the node console and orrery provider status say the node takes prompts of up to 4,096 tokens in on qwen3-roomy from $OREY holders, 1,024 from others',
    longSaid.includes('; prompts of up to 4,096 tokens in on qwen3-roomy (1,024 for others); up to 8,192 tokens out on qwen3-long'),
    longSaid || 'nothing said');
  // The node console's list of answers marks the one it let the holder run past the 2,048 tokens out everyone else gets,
  // running its own page code on the row.
  const longRecent = ((await (await fetch('http://127.0.0.1:17303/orrery/status', { headers: { 'x-orrery-console-key': longKey } })).json()) as { recent?: { model: string; outputTokens: number; longerThan?: number }[] }).recent ?? [];
  const longServed = longRecent.find((r) => r.model === 'qwen3-long' && r.longerThan === 2_048);
  const longPage = await (await fetch(`http://127.0.0.1:17303/?key=${longKey}`)).text();
  const longNoteAt = longPage.indexOf('const nodeLongerCap=');
  const longNote = longNoteAt < 0 || !longServed ? '' : String((await import('node:vm')).runInNewContext(`(${longPage.slice(longNoteAt + 'const nodeLongerCap='.length, longPage.indexOf(';\nconst ', longNoteAt + 1))})(r)`, { r: longServed }));
  check('the node console marks the answer it let a $OREY holder run past the tokens out everyone else gets on the model: 3,000 tokens out for a holder, 2,048 for others, from its own page code',
    longServed?.outputTokens === 3_000 && longNote === ' <span class=go>3,000 tokens out for a holder, 2,048 for others</span>' && longPage.includes('+nodeLongerCap(r)+nodePlaceCap(r)+'),
    `${longServed ? `the answer is marked in the list (${longServed.outputTokens} out)` : 'no answer marked in the list'} \u00b7 ${longNote.replace(/<[^>]+>/g, '').trim() || (longNoteAt < 0 ? 'no such note' : 'silent')}`);
  // Longer prompts for $OREY holders: Long Bench also lists qwen3-roomy at 1,024 tokens in for everyone and up to 4,096
  // for wallets that get its holder price. The rehearsal's router sends it a long document; a router whose wallet holds
  // no $OREY asks no node with it and is told how much holders can send.
  const roomyText = 'Read this whole document. '.repeat(400);
  const roomyFloor = Math.floor(roomyText.length / 5);
  const roomyAsk = (base: string) => fetch(`${base}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'qwen3-roomy', max_tokens: 16, messages: [{ role: 'user', content: roomyText }] }) })
    .then(async (r) => ({ status: r.status, name: r.headers.get('x-orrery-provider-name'), j: (await r.json().catch(() => ({}))) as { error?: { message?: string } } }));
  const roomyHolder = await roomyAsk(ROUTER);
  check(`longer prompts for $OREY holders: a node lists qwen3-roomy at 1,024 tokens in for everyone and up to 4,096 for holders, and a prompt of at least ${roomyFloor.toLocaleString('en-US')} tokens from the rehearsal's router (2% of the supply) is answered there`,
    roomyHolder.status === 200 && roomyHolder.name === 'Long Bench',
    `${roomyHolder.status} ${roomyHolder.name ?? 'nobody'}${roomyHolder.j.error?.message ? ` \u00b7 ${roomyHolder.j.error.message.slice(0, 200)}` : ''}`);
  // The node console's list of answers marks the one it took past the 1,024 tokens in everyone else gets, running its
  // own page code on the row.
  const roomyRecent = ((await (await fetch('http://127.0.0.1:17303/orrery/status', { headers: { 'x-orrery-console-key': longKey } })).json()) as { recent?: { model: string; inputTokens: number; roomierThan?: number }[] }).recent ?? [];
  const roomyServed = roomyRecent.find((r) => r.model === 'qwen3-roomy' && r.roomierThan === 1_024);
  const roomyNoteAt = longPage.indexOf('const nodeRoomierCap=');
  const roomyNote = roomyNoteAt < 0 || !roomyServed ? '' : String((await import('node:vm')).runInNewContext(`(${longPage.slice(roomyNoteAt + 'const nodeRoomierCap='.length, longPage.indexOf(';\nconst ', roomyNoteAt + 1))})(r)`, { r: roomyServed }));
  check('the node console marks the answer where it took a $OREY holder\'s prompt past the 1,024 tokens in everyone else gets on qwen3-roomy, from its own page code',
    !!roomyServed && roomyServed.inputTokens >= roomyFloor && roomyNote === ` <span class=go>${roomyServed.inputTokens.toLocaleString('en-US')} tokens in for a holder, 1,024 for others</span>` && longPage.includes('+nodeRoomierCap(r)+nodeLongerCap(r)+'),
    `${roomyServed ? `the answer is marked in the list (${roomyServed.inputTokens} in)` : 'no answer marked in the list'} \u00b7 ${roomyNote.replace(/<[^>]+>/g, '').trim() || (roomyNoteAt < 0 ? 'no such note' : 'silent')}`);
  // Long Bench's earnings count both: the prompt it took past 1,024 tokens in and the answer it ran past 2,048 tokens
  // out, each for a holder, and the node console's note says them, running its own page code.
  const pastEarn = (await (await fetch('http://127.0.0.1:17303/orrery/earnings?since=24h', { headers: { 'x-orrery-console-key': longKey } })).json()) as Parameters<typeof import('../src/provider/console.ts').nodeHeldNote>[0];
  const pastNoteAt = longPage.indexOf('const nodeHeldNote=');
  const pastNote = pastNoteAt < 0 ? '' : String((await import('node:vm')).runInNewContext(`(${longPage.slice(pastNoteAt + 'const nodeHeldNote='.length, longPage.indexOf(';\nconst ', pastNoteAt + 1))})(e)`, { e: pastEarn }));
  check('orrery provider earnings and the node console count the answers a node gave $OREY holders past what other wallets get: one prompt past the context, one answer past the tokens out',
    pastEarn.roomier?.answers === 1 && pastEarn.roomier.line === 'One of these answers took a prompt longer than other wallets can send, because the wallet holds $OREY.'
      && pastEarn.longer?.answers === 1 && pastEarn.longer.line === 'One of these answers ran past the tokens out other wallets get, because the wallet holds $OREY.'
      && pastNote.endsWith(pastEarn.roomier.line + ' ' + pastEarn.longer.line),
    `roomier: ${pastEarn.roomier ? `${pastEarn.roomier.answers} \u00b7 ${pastEarn.roomier.line}` : 'none'} \u00b7 longer: ${pastEarn.longer ? pastEarn.longer.answers : 'none'} \u00b7 console: ${pastNote.slice(-160) || 'silent'}`);
  // And the rehearsal's router counts the same two from its own side: /orrery/spend gives each among its holder
  // lines, the ones orrery spend --holder prints, as many as its list of answers marks.
  const pastRouterTrips = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { trips?: { roomierThan?: number; longerThan?: number }[] }).trips ?? [];
  const pastRoomier = pastRouterTrips.filter((t) => t.roomierThan).length, pastLonger = pastRouterTrips.filter((t) => t.longerThan).length;
  const pastRouterLines = ((await (await fetch(`${ROUTER}/orrery/spend?since=24h`)).json()) as { holder?: { lines?: string[] } }).holder?.lines ?? [];
  check('orrery spend counts the answers the router got past what other wallets get at a node, for holding $OREY: prompts longer than others can send, answers past their tokens out',
    pastRoomier >= 1 && pastLonger >= 1
      && pastRouterLines.includes(pastRoomier === 1 ? 'One of these answers came from a node that took a prompt longer than other wallets can send, for holding $OREY.' : `${pastRoomier} of these answers came from nodes that took prompts longer than other wallets can send, for holding $OREY.`)
      && pastRouterLines.includes(pastLonger === 1 ? 'One of these answers ran past the tokens out its node gives other wallets, for holding $OREY.' : `${pastLonger} of these answers ran past the tokens out their nodes give other wallets, for holding $OREY.`),
    `marked ${pastRoomier} roomier, ${pastLonger} longer \u00b7 spend: ${pastRouterLines.filter((l) => /longer than other wallets|ran past the tokens out/.test(l)).join(' | ') || 'silent'}`);
  // The router console's list of requests marks both, running its own page code on the router's rows.
  const limitTrips = (((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { trips?: { model: string; inputTokens: number; outputTokens: number; roomierThan?: number; longerThan?: number }[] }).trips ?? []);
  const limitRoomy = limitTrips.find((t) => t.model === 'qwen3-roomy' && t.roomierThan === 1_024), limitLong = limitTrips.find((t) => t.model === 'qwen3-long' && t.longerThan === 2_048);
  const limitVm = (await import('node:vm')).runInNewContext;
  const limitAt = longHtml.indexOf('const tripPastLimitsCap=');
  const limitRun = (t: object | undefined) => limitAt < 0 || !t ? '' : String(limitVm(`(${longHtml.slice(limitAt + 'const tripPastLimitsCap='.length, longHtml.indexOf(';\nconst ', limitAt + 1))})(t)`, { t }));
  const limitRoomySaid = limitRun(limitRoomy), limitLongSaid = limitRun(limitLong);
  check('the router console\'s list of requests marks the prompt a node took past what other wallets can send and the answer it ran past what they get, for holding $OREY',
    !!limitRoomy && !!limitLong && limitRoomySaid === ` <span class=go>${limitRoomy.inputTokens.toLocaleString('en-US')} tokens in, past the 1,024 other wallets can send, for holding $OREY</span>`
      && limitLongSaid === ` <span class=go>${limitLong.outputTokens.toLocaleString('en-US')} tokens out, past the 2,048 other wallets get, for holding $OREY</span>` && longHtml.includes('tripPastCapCap(t)+tripPastLimitsCap(t)+'),
    `${limitRoomySaid.replace(/<[^>]+>/g, '').trim() || (limitRoomy ? 'silent' : 'no roomy row')} \u00b7 ${limitLongSaid.replace(/<[^>]+>/g, '').trim() || (limitLong ? 'silent' : 'no long row')}`);
  // orrery doctor and the status tool of orrery mcp name the nodes on the map that take longer prompts or give longer
  // answers to holders, from the router's status: Long Bench, and this wallet gets both there.
  const reachDoc = await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD });
  const reachDocRoom = reachDoc.find((l) => l.what.trim() === 'holder prompts')?.detail ?? '', reachDocLonger = reachDoc.find((l) => l.what.trim() === 'holder answers')?.detail ?? '';
  const reachMcp = (await mcpStatusText()).split('\n');
  const reachMcpRoom = reachMcp.find((l) => l.startsWith('longer prompts for $OREY holders: ')) ?? '', reachMcpLonger = reachMcp.find((l) => l.startsWith('longer answers for $OREY holders: ')) ?? '';
  check('orrery doctor and the status tool of orrery mcp name the nodes on the map that take longer prompts and give longer answers to $OREY holders, and that this wallet gets them',
    reachDocRoom === 'Long Bench takes up to 4,096 tokens in on qwen3-roomy (1,024 from others); your wallet can send that many at it'
      && reachDocLonger === 'Long Bench gives up to 8,192 tokens out on qwen3-long (2,048 to others); your wallet gets that many at it'
      && reachMcpRoom === `longer prompts for $OREY holders: ${reachDocRoom}` && reachMcpLonger === `longer answers for $OREY holders: ${reachDocLonger}`,
    `doctor: ${reachDocRoom || 'silent'} | ${reachDocLonger || 'silent'} \u00b7 mcp: ${[reachMcpRoom, reachMcpLonger].filter(Boolean).join(' | ') || 'silent'}`);
  const roomyWallet = Keypair.generate();
  await fund(roomyWallet.publicKey, 2);
  const roomyAta = await getOrCreateAssociatedTokenAccount(conn, admin, usdc, roomyWallet.publicKey);
  await mintTo(conn, admin, usdc, roomyAta.address, admin, USD);
  const roomyPlainSaid: string[] = [];
  const roomyPlain = new Router({ port: 17176, route: 'auto', minReputation: 0, registry, channels: new Channels(conn, roomyWallet, Keypair.generate(), usdc, join(WORK, 'home/roomy-plain-router.json'), { deposit: USD / 10n, topUpBelow: 0n, dailyCap: USD }), conn, refreshSecs: 3_600, log: (l) => roomyPlainSaid.push(l) });
  await roomyPlain.start();
  const roomyOther = await roomyAsk('http://127.0.0.1:17176');
  await roomyPlain.close();
  check('a router whose wallet holds no $OREY asks no node with that prompt, and its error says how many tokens holders can send to the model and at how many nodes',
    roomyOther.status === 400 && roomyOther.j.error?.message === `This model's maximum context length is 1024 tokens. However, your messages resulted in at least ${roomyFloor} tokens. Please reduce the length of the messages. A wallet that gets the $OREY holder price can send up to 4,096 tokens to this model at 1 node on the map.`,
    `${roomyOther.status} ${roomyOther.j.error?.message?.slice(0, 280) ?? 'no message'}`);
  // An agent sees it before it sends one: /v1/models gives qwen3-roomy holder_context, and orrery models says it.
  const roomyModel = ((await (await fetch(`${ROUTER}/v1/models`)).json()) as { data?: { id: string; holder_context?: { nodes: number; up_to: number; others: number; open_to_you: number } }[] }).data?.find((m) => m.id === 'qwen3-roomy');
  const roomyModelsLine = longModelsOut.split('\n').find((l) => l.startsWith('qwen3-roomy ')) ?? '';
  check('/v1/models gives a model on which a node takes longer prompts from $OREY holders holder_context (up to 4,096 tokens in at 1 node, 1,024 for others, this wallet can), and orrery models says it',
    JSON.stringify(roomyModel?.holder_context) === JSON.stringify({ nodes: 1, up_to: 4_096, others: 1_024, open_to_you: 1 })
      && roomyModelsLine.endsWith(' \u00b7 $OREY holders can send prompts of up to 4,096 tokens at 1 node (1,024 for others), your wallet can'),
    `${roomyModel?.holder_context ? JSON.stringify(roomyModel.holder_context) : 'no holder_context'} \u00b7 models: ${roomyModelsLine.replace(/\s+/g, ' ').slice(0, 240) || 'not listed'}`);
  // The router console's list of nodes marks Long Bench as taking longer prompts from holders, running its own page code.
  const roomyRow = (longMap.providers as { name?: string | null; holderRoom?: { models: { model: string; upTo: number; others: number }[]; youGetIt: boolean } }[]).find((p) => p.name === 'Long Bench');
  const roomyCapAt = longHtml.indexOf('const holderRoomCap=');
  const roomyCap = roomyCapAt < 0 || !roomyRow ? '' : String((await import('node:vm')).runInNewContext(`(${longHtml.slice(roomyCapAt + 'const holderRoomCap='.length, longHtml.indexOf(';\nconst ', roomyCapAt + 1))})(p)`, { p: roomyRow }));
  check('the router console\'s list of nodes marks a node that takes longer prompts from $OREY holders: up to how many tokens in, what others send, and that this wallet can send them',
    roomyRow?.holderRoom?.youGetIt === true && roomyCap === ' <span class=cap>longer prompts for $OREY holders: up to 4,096 tokens in on qwen3-roomy (1,024 for others), your wallet can send them</span>' && longHtml.includes('holderHoursCap(p)+holderRoomCap(p)+'),
    `row: ${roomyRow?.holderRoom ? JSON.stringify(roomyRow.holderRoom) : 'no holderRoom'} \u00b7 console: ${roomyCap.replace(/<[^>]+>/g, '').trim() || 'silent'}`);
  writeFileSync(join(WORK, 'router-longer.json'), JSON.stringify({ status: longMap, spend: await (await fetch(`${ROUTER}/orrery/spend?since=24h&by=model`)).json() }, null, 1));
  await longNode.close();
  registry.entries.delete(longNode.pda.toBase58());
  longUp.kill('SIGTERM');
}

// Holder hours: Hour Glass keeps every model for wallets that get its holder price at set hours of every day (UTC),
// here from the hour before this run to the hour after it. The rehearsal's router (2% of the supply) gets its answer
// in those hours; a router whose wallet holds no $OREY is turned away by the node before anything is owed.
{
  const glassUp = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/devtools/mock-upstream.ts'), '19122', '0', 'hour-glass'], { stdio: 'ignore' });
  procs.push(glassUp);
  const glassWallet = Keypair.generate();
  const glassDir = join(WORK, 'providers', 'hour-glass');
  mkdirSync(glassDir, { recursive: true });
  writeFileSync(join(glassDir, 'wallet.json'), JSON.stringify(Array.from(glassWallet.secretKey)));
  const glassH = new Date().getUTCHours();
  const glassHours = { from: `${String((glassH + 23) % 24).padStart(2, '0')}:00`, to: `${String((glassH + 1) % 24).padStart(2, '0')}:00` };
  const glassNode = new ProviderNode({
    name: 'Hour Glass', region: 'eu-west', listen: 17306, host: '127.0.0.1', publicUrl: 'http://127.0.0.1:17306', rpcUrl: RPC, settleMint: usdc.toBase58(),
    wallet: join(glassDir, 'wallet.json'), dataDir: glassDir, upstream: { baseUrl: 'http://127.0.0.1:19122/v1' },
    models: [{ id: 'phi-4-glass', context: 16_384, maxOutput: 1_024, price: { input: 50_000, output: 200_000 } }],
    redeem: { everySecs: 3_600, minUnits: 1 }, holder: { tiers: HOLDER_TIERS }, holderHours: glassHours,
  } as ConstructorParameters<typeof ProviderNode>[0]);
  glassNode.log = (l) => console.log(`    [Hour Glass] ${l}`);
  await fund(glassWallet.publicKey);
  await fund(glassNode.node.publicKey);
  await sendAndConfirmTransaction(conn, new Transaction().add(glassNode.registerInstruction(glassWallet.publicKey)), [glassWallet]);
  await glassNode.listen();
  for (let i = 0; i < 20 && !(await fetch('http://127.0.0.1:19122/v1/models').then((r) => r.ok, () => false)); i++) await sleep(250);
  await registry.refresh();
  const glassAsk = (base: string) => fetch(`${base}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'phi-4-glass', max_tokens: 16, messages: [{ role: 'user', content: 'Say hi.' }] }) })
    .then(async (r) => {
      const text = await r.text();
      let j: { error?: { message?: string } } | null = null;
      try { j = JSON.parse(text); } catch { j = null; }
      return { status: r.status, name: r.headers.get('x-orrery-provider-name'), message: r.ok ? '' : j?.error?.message ?? text.slice(0, 300), code: (j?.error as { code?: string; type?: string } | undefined)?.code ?? (j?.error as { type?: string } | undefined)?.type ?? '' };
    });
  const glassListed = [...registry.entries.values()].find((e) => e.manifest?.name === 'Hour Glass');
  const glassHolder = await glassAsk(ROUTER);
  const plainGlassWallet = Keypair.generate();
  await fund(plainGlassWallet.publicKey, 2);
  const plainGlassAta = await getOrCreateAssociatedTokenAccount(conn, admin, usdc, plainGlassWallet.publicKey);
  await mintTo(conn, admin, usdc, plainGlassAta.address, admin, USD);
  const plainGlassSaid: string[] = [];
  const plainGlass = new Router({ port: 17175, route: 'auto', minReputation: 0, registry, channels: new Channels(conn, plainGlassWallet, Keypair.generate(), usdc, join(WORK, 'home/glass-plain-router.json'), { deposit: USD / 10n, topUpBelow: 0n, dailyCap: USD }), conn, refreshSecs: 3_600, log: (l) => plainGlassSaid.push(l) });
  await plainGlass.start();
  const glassPlain = await glassAsk('http://127.0.0.1:17175');
  await plainGlass.close();
  check(`holder hours: a node lists them on its price list pinned on chain (${glassHours.from} to ${glassHours.to} UTC every day), and in them answers the rehearsal's router (2% of the supply) while a router whose wallet holds no $OREY is turned away by the node before anything is owed`,
    JSON.stringify(glassListed?.manifest?.holderHours) === JSON.stringify(glassHours) && glassHolder.status === 200 && glassHolder.name === 'Hour Glass' && glassPlain.status !== 200 && /holders_only|holders only/.test(`${glassPlain.code} ${glassPlain.message} ${plainGlassSaid.join(' ')}`),
    `listed: ${glassListed?.manifest?.holderHours ? JSON.stringify(glassListed.manifest.holderHours) : 'no hours'} \u00b7 holder: ${glassHolder.status} ${glassHolder.name ?? 'nobody'} \u00b7 no $OREY: ${glassPlain.status} ${glassPlain.message.slice(0, 160)}`);
  // The router knows the hours from the node's price list: in them it sends no wallet without the holder price there
  // and says when the node opens to every wallet, instead of asking the node to be turned away.
  const glassEnd = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate(), (glassH + 1) % 24) + (glassH === 23 ? 86_400_000 : 0));
  const glassOpensAt = `${glassEnd.getUTCDate()} ${glassEnd.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })} ${glassHours.to} UTC`;
  check(`holder hours on the router: a router whose wallet holds no $OREY reads them off the node's price list, does not ask the node in them, and says it opens to every wallet at ${glassOpensAt}`,
    glassPlain.status === 403 && glassPlain.code === 'holders_only' && glassPlain.message === `phi-4-glass is open to $OREY holders only at the node that serves it, and this router's wallet does not get a holder price there yet; it opens to every wallet at ${glassOpensAt}`,
    `no $OREY: ${glassPlain.status} ${glassPlain.code} ${glassPlain.message.slice(0, 220)}`);
  // The rehearsal's router console marks Hour Glass's hours on its row in the list of nodes, running its own page code.
  const glassVm = await import('node:vm');
  const glassStatus = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers: { name?: string | null; holderHours?: { from: string; to: string; youGetIn: boolean } }[] };
  const glassHtml = await (await fetch(`${ROUTER}/`)).text();
  const glassCapAt = glassHtml.indexOf('const holderHoursCap=');
  const glassCaps = glassCapAt < 0 ? [] : glassStatus.providers.map((p) => String(glassVm.runInNewContext(`(${glassHtml.slice(glassCapAt + 'const holderHoursCap='.length, glassHtml.indexOf(';\nconst ', glassCapAt + 1))})(p)`, { p })));
  const glassRow = glassCaps[glassStatus.providers.findIndex((p) => p.name === 'Hour Glass')] ?? '';
  const glassStatusHours = glassStatus.providers.find((p) => p.name === 'Hour Glass')?.holderHours;
  check(`the router console's list of nodes marks a node's holder hours on its own row: ${glassHours.from} to ${glassHours.to} UTC every day, and that this wallet gets in`,
    glassRow === ` <span class=cap>keeps every model for $OREY holders from ${glassHours.from} to ${glassHours.to} UTC every day, your wallet gets in</span>` && glassCaps.filter(Boolean).length === 1 && glassHtml.includes('walletCapNodeCap(p)+holderHoursCap(p)+'),
    `row: ${glassRow.replace(/<[^>]+>/g, '').trim() || 'nothing said'} \u00b7 marked rows ${glassCaps.filter(Boolean).length} \u00b7 status: ${glassStatusHours ? JSON.stringify(glassStatusHours) : 'no hours'}`);
  // The console's line on what this wallet's $OREY gets it on the map right now counts Hour Glass, in its hours now and
  // open to this wallet, running its own page code on the router's live status.
  const glassPerksAt = glassHtml.indexOf('const perksOnMapSentence=');
  const glassPerks = glassPerksAt < 0 ? '' : String(glassVm.runInNewContext(`(${glassHtml.slice(glassPerksAt + 'const perksOnMapSentence='.length, glassHtml.indexOf(';\nconst ', glassPerksAt + 1))})(s)`, { s: glassStatus }));
  check('the router console\'s line on what this wallet\'s $OREY gets it on the map right now counts a node in its holder hours that lets this wallet in',
    glassPerks.startsWith('What this wallet\u2019s $OREY gets it on the map right now: ') && glassPerks.includes(' \u00b7 every model in holder hours at 1 node'),
    glassPerks || 'silent');
  // An answer Hour Glass gives in its holder hours says so, apart from a node open to holders first: the router marks it
  // x-orrery-holder-hours-until with when the hours end, logs the same on the trip, and the ask tool of orrery mcp says it.
  const glassAns = await fetch(`${ROUTER}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'phi-4-glass', max_tokens: 16, messages: [{ role: 'user', content: 'Say hi.' }] }) });
  await glassAns.text();
  await sleep(150);
  const glassHoursHeader = glassAns.headers.get('x-orrery-holder-hours-until');
  const glassFirstHeader = glassAns.headers.get('x-orrery-holders-first-until');
  const glassAnswerSaid = (await import('../src/mcp.ts')).holderAnswerText(glassAns.headers).trim();
  const glassTrip = readTrips(join(WORK, 'home/router/trips.jsonl')).filter((t) => t.model === 'phi-4-glass').at(-1) as { hoursUntil?: string; firstUntil?: string } | undefined;
  const glassEndIso = glassEnd.toISOString();
  check(`an answer a node gives in its holder hours says so: x-orrery-holder-hours-until (${glassHours.to} UTC), not the holders-first header, the same on the router's log of trips, and the ask tool of orrery mcp says it came in the node's holder hours`,
    glassAns.status === 200 && glassHoursHeader === glassEndIso && glassFirstHeader === null && glassTrip?.hoursUntil === glassEndIso && !glassTrip.firstUntil
      && glassAnswerSaid.includes(`in this node's holder hours, kept for $OREY holders until ${glassOpensAt}`) && !glassAnswerSaid.includes('in early'),
    `${glassAns.status} · header: ${glassHoursHeader ?? 'none'}${glassFirstHeader ? ` · holders-first: ${glassFirstHeader}` : ''} · trip: ${glassTrip ? JSON.stringify({ hoursUntil: glassTrip.hoursUntil, firstUntil: glassTrip.firstUntil }) : 'none'} · ask: ${glassAnswerSaid || 'silent'}`);
  // orrery doctor and the status tool of orrery mcp name the node's holder hours too, that it is in them now, and that
  // this router's wallet gets in then.
  const glassDoc = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'holder hours')?.detail ?? '';
  const glassMcp = (await mcpStatusText()).split('\n').find((l) => l.startsWith('holder hours: ')) ?? '';
  const glassDocWant = `Hour Glass keeps every model for $OREY holders from ${glassHours.from} to ${glassHours.to} UTC every day (in them now); your wallet gets in then`;
  check(`orrery doctor and the mcp status tool name a node's holder hours, ${glassHours.from} to ${glassHours.to} UTC, that it is in them now, and that this wallet gets in then`,
    glassDoc === glassDocWant && glassMcp === `holder hours: ${glassDocWant}`,
    `doctor: ${glassDoc || 'silent'} \u00b7 mcp: ${glassMcp || 'silent'}`);
  // An agent sees the hours before it asks: /v1/models gives phi-4-glass holder_hours, and orrery models and the models
  // tool of orrery mcp say it.
  const glassModel = ((await (await fetch(`${ROUTER}/v1/models`)).json()) as { data?: { id: string; holder_hours?: unknown }[] }).data?.find((m) => m.id === 'phi-4-glass');
  const glassModelsOut = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'models', '--router', ROUTER, '--rpc', 'http://127.0.0.1:9'], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  const glassModelsLine = glassModelsOut.split('\n').find((l) => l.startsWith('phi-4-glass ')) ?? '';
  const { handle: glassMcpHandle } = await import('../src/mcp.ts');
  const glassToolLine = ((await (glassMcpHandle as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'models', arguments: {} } }, ROUTER, fetch, 'rehearsal'))?.result?.content?.[0]?.text ?? '').split('\n').find((l) => l.startsWith('phi-4-glass ')) ?? '';
  const glassNote = `$OREY holders only from ${glassHours.from} to ${glassHours.to} UTC every day at 1 node (in them now), your wallet gets in`;
  check(`/v1/models gives a model at a node with holder hours holder_hours (${glassHours.from} to ${glassHours.to} UTC at 1 node, in them now, this wallet gets in), and orrery models and the mcp models tool say it`,
    JSON.stringify(glassModel?.holder_hours) === JSON.stringify({ nodes: 1, hours: [glassHours], in_now: 1, open_to_you: 1 })
      && glassModelsLine.endsWith(` \u00b7 ${glassNote}`) && glassToolLine.endsWith(`  \u00b7  ${glassNote}`),
    `${glassModel?.holder_hours ? JSON.stringify(glassModel.holder_hours) : 'no holder_hours'} \u00b7 models: ${glassModelsLine.replace(/\s+/g, ' ').slice(-160) || 'not listed'} \u00b7 mcp: ${glassToolLine.slice(-160) || 'not listed'}`);
  const glassKey = (glassNode as unknown as { consoleKey: () => string }).consoleKey();
  const glassOwn = (await (await fetch('http://127.0.0.1:17306/orrery/status', { headers: { 'x-orrery-console-key': glassKey } })).json()) as { forHolders?: Parameters<typeof import('../src/provider/console.ts').nodeOffersSentence>[0] };
  const glassSaid = (await import('../src/provider/console.ts')).nodeOffersSentence(glassOwn.forHolders);
  check('the node console and orrery provider status say a node keeps every model for $OREY holders at its holder hours',
    glassSaid.endsWith(`; every model for them alone from ${glassHours.from} to ${glassHours.to} UTC every day`),
    glassSaid || 'nothing said');
  // The node counts what its hours did: the rehearsal's router answered in them, and a wallet without the holder price
  // that asks the node itself is turned away before anything is owed. The node console and orrery provider status say it.
  const glassDirect = await new Channels(conn, plainGlassWallet, Keypair.generate(), usdc, join(WORK, 'home/glass-plain-direct.json'), { deposit: USD / 10n, topUpBelow: 0n, dailyCap: USD }).ensure(glassNode.pda.toBase58(), 1n);
  const glassTurned = await fetch('http://127.0.0.1:17306/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', 'x-orrery-channel': glassDirect.channel }, body: JSON.stringify({ model: 'phi-4-glass', max_tokens: 16, messages: [{ role: 'user', content: 'Say hi.' }] }) }).then((r) => r.status);
  const glassCount = ((await (await fetch('http://127.0.0.1:17306/orrery/status', { headers: { 'x-orrery-console-key': glassKey } })).json()) as { holderHours?: { from: string; to: string; answered: number; refused: number } }).holderHours;
  const glassPage = await (await fetch('http://127.0.0.1:17306/', { headers: { 'x-orrery-console-key': glassKey } })).text();
  const glassCountAt = glassPage.indexOf('const holderHoursCountSentence=');
  const glassCountSaid = glassCountAt < 0 ? '' : String(glassVm.runInNewContext(`(${glassPage.slice(glassCountAt + 'const holderHoursCountSentence='.length, glassPage.indexOf(';\nconst ', glassCountAt + 1))})(h)`, { h: glassCount }));
  const glassCfgPath = join(glassDir, 'provider.json');
  writeFileSync(glassCfgPath, JSON.stringify(glassNode.cfg));
  const glassCli = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'status', '--config', glassCfgPath], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('close', () => done(out.split('\n').find((l) => l.startsWith('  holder hours '))?.replace(/^\s+holder hours\s+/, '') ?? '')); });
  const glassCountWant = `Kept for $OREY holders from ${glassHours.from} to ${glassHours.to} UTC every day: answered ${glassCount?.answered ?? 0} for holders and turned away 1 without the holder price in those hours, since the node started.`;
  check('a node counts what its holder hours did since it started: the answers it gave $OREY holders in them and the wallets it turned away without the holder price, and the node console and orrery provider status say so',
    glassTurned === 403 && (glassCount?.answered ?? 0) >= 1 && glassCount?.refused === 1 && glassCount.from === glassHours.from && glassCountSaid === glassCountWant && glassCli === glassCountWant,
    `asked the node without $OREY: ${glassTurned} \u00b7 status: ${glassCount ? `answered ${glassCount.answered}, turned away ${glassCount.refused}` : 'no holderHours'} \u00b7 console: ${glassCountSaid || 'silent'}${glassCli === glassCountSaid ? ' (status: same words)' : ` (status: ${glassCli || 'silent'})`}`);
  await glassNode.close();
  registry.entries.delete(glassNode.pda.toBase58());
  glassUp.kill('SIGTERM');
}

// A cap on what one wallet sends a node a minute, higher for $OREY holders: Rate Lab takes 2 requests a minute from one
// wallet and 5 from a wallet that gets its holder price. The rehearsal's router (2% of the supply) asks 4 times and gets
// 4 answers; a router whose wallet holds no $OREY gets 2, and its third is turned away as busy before anything is owed.
{
  const rateUp = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/devtools/mock-upstream.ts'), '19121', '0', 'rate-lab'], { stdio: 'ignore' });
  procs.push(rateUp);
  const rateWallet = Keypair.generate();
  const rateDir = join(WORK, 'providers', 'rate-lab');
  mkdirSync(rateDir, { recursive: true });
  writeFileSync(join(rateDir, 'wallet.json'), JSON.stringify(Array.from(rateWallet.secretKey)));
  const rateNode = new ProviderNode({
    name: 'Rate Lab', region: 'us-west', listen: 17305, host: '127.0.0.1', publicUrl: 'http://127.0.0.1:17305', rpcUrl: RPC, settleMint: usdc.toBase58(),
    wallet: join(rateDir, 'wallet.json'), dataDir: rateDir, upstream: { baseUrl: 'http://127.0.0.1:19121/v1' },
    models: [{ id: 'llama-rate-8b', context: 8_192, maxOutput: 512, price: { input: 40_000, output: 160_000 } }],
    redeem: { everySecs: 3_600, minUnits: 1 }, holder: { tiers: HOLDER_TIERS }, perWalletPerMinute: 2, holderPerWalletPerMinute: 5,
  } as ConstructorParameters<typeof ProviderNode>[0]);
  rateNode.log = (l) => console.log(`    [Rate Lab] ${l}`);
  await fund(rateWallet.publicKey);
  await fund(rateNode.node.publicKey);
  await sendAndConfirmTransaction(conn, new Transaction().add(rateNode.registerInstruction(rateWallet.publicKey)), [rateWallet]);
  await rateNode.listen();
  for (let i = 0; i < 20 && !(await fetch('http://127.0.0.1:19121/v1/models').then((r) => r.ok, () => false)); i++) await sleep(250);
  await registry.refresh();
  const rateAsk = (base: string) => fetch(`${base}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'llama-rate-8b', max_tokens: 16, messages: [{ role: 'user', content: 'Say hi.' }] }) })
    .then(async (r) => {
      const text = await r.text();
      let j: { error?: { message?: string } } | null = null;
      try { j = JSON.parse(text); } catch { j = null; }
      return { status: r.status, name: r.headers.get('x-orrery-provider-name'), past: r.headers.get('x-orrery-past-wallet-cap'), message: r.ok ? '' : j?.error?.message ?? text.slice(0, 200) };
    });
  const holderRate: Awaited<ReturnType<typeof rateAsk>>[] = [];
  for (let i = 0; i < 4; i++) holderRate.push(await rateAsk(ROUTER));
  const plainRateWallet = Keypair.generate();
  await fund(plainRateWallet.publicKey, 2);
  const plainRateAta = await getOrCreateAssociatedTokenAccount(conn, admin, usdc, plainRateWallet.publicKey);
  await mintTo(conn, admin, usdc, plainRateAta.address, admin, USD);
  const plainRateSaid: string[] = [];
  const plainRate = new Router({ port: 17174, route: 'auto', minReputation: 0, registry, channels: new Channels(conn, plainRateWallet, Keypair.generate(), usdc, join(WORK, 'home/rate-plain-router.json'), { deposit: USD / 10n, topUpBelow: 0n, dailyCap: USD }), conn, refreshSecs: 3_600, log: (l) => plainRateSaid.push(l) });
  await plainRate.start();
  const plainRateRuns: Awaited<ReturnType<typeof rateAsk>>[] = [];
  for (let i = 0; i < 3; i++) plainRateRuns.push(await rateAsk('http://127.0.0.1:17174'));
  type RateRow = { name?: string; walletCap?: { perMinute: number; holders?: number; yours: number; lastMinute: number } };
  const plainRateRow = (((await (await fetch('http://127.0.0.1:17174/orrery/status')).json()) as { providers?: RateRow[] }).providers ?? []).find((p) => p.name === 'Rate Lab');
  await plainRate.close();
  const rateKey = (rateNode as unknown as { consoleKey: () => string }).consoleKey();
  const rateOwn = (await (await fetch('http://127.0.0.1:17305/orrery/status', { headers: { 'x-orrery-console-key': rateKey } })).json()) as { walletCap?: { perMinute: number; holders: number; turnedAway: number; holdersPast: number } | null; forHolders?: Parameters<typeof import('../src/provider/console.ts').nodeOffersSentence>[0] };
  const rateCapMod = (await import('../src/provider/wallet-cap.ts').catch(() => null)) as { walletCapLine?: (s: unknown) => string } | null;
  const rateLine = rateCapMod?.walletCapLine && rateOwn.walletCap ? rateCapMod.walletCapLine(rateOwn.walletCap) : '';
  const rateOffers = (await import('../src/provider/console.ts')).nodeOffersSentence(rateOwn.forHolders);
  const rateRefusal = plainRateRuns[2]?.message ?? '';
  const rateLog = plainRateSaid.find((l) => l.startsWith('Rate Lab said this wallet reached the 2 requests a minute the node takes from one wallet (5 from a wallet that gets its $OREY holder price); asking the next node')) ?? '';
  check('a node that caps what one wallet sends it a minute takes more from $OREY holders: the rehearsal\'s router asks Rate Lab 4 times and gets 4 answers; a router whose wallet holds none gets 2, and its third is turned away as busy before anything is owed, saying holders get 5',
    holderRate.every((x) => x.status === 200 && x.name === 'Rate Lab') && plainRateRuns[0]?.status === 200 && plainRateRuns[1]?.status === 200 && plainRateRuns[2]?.status === 502
      && rateRefusal.includes('Rate Lab: provider answered 503 (busy): this wallet reached the 2 requests a minute the node takes from one wallet (5 from a wallet that gets its $OREY holder price)') && !!rateLog,
    `holder: ${holderRate.map((x) => x.status).join(' ')} · no $OREY: ${plainRateRuns.map((x) => x.status).join(' ')} · ${rateRefusal.slice(0, 240) || 'no refusal'}${rateLog ? '' : ' · no log line'}`);
  check('Rate Lab\'s console and orrery provider status say it: up to 2 requests a minute from one wallet, 5 for holders, 2 answered for holders past the 2, 1 turned away',
    rateOwn.walletCap?.holdersPast === 2 && rateOwn.walletCap.turnedAway === 1
      && rateLine === '  per wallet            up to 2 requests a minute from one wallet, 5 from a wallet that gets the $OREY holder price; answered 2 from holders past the 2 everyone else gets; turned away 1 over the cap'
      && rateOffers.endsWith('; up to 5 requests a minute from one wallet (2 for others)'),
    `${rateLine.trim() || 'no line'} · offers: ${rateOffers.slice(-80) || 'nothing'}`);
  // The answers past the 2 a minute say so, the router keeps it on each, and its console marks them.
  const rateStatus = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { trips?: { model?: string; pastCap?: number }[] };
  const rateTrips = (rateStatus.trips ?? []).filter((t) => t.model === 'llama-rate-8b');
  const rateHtml = await (await fetch(`${ROUTER}/`)).text();
  const pastCapAt = rateHtml.indexOf('const tripPastCapCap=');
  const pastTrip = rateTrips.find((t) => t.pastCap);
  const pastCapSaid = pastCapAt < 0 || !pastTrip ? '' : String((await import('node:vm')).runInNewContext(`(${rateHtml.slice(pastCapAt + 'const tripPastCapCap='.length, rateHtml.indexOf(';\nconst ', pastCapAt + 1))})(t)`, { t: pastTrip }));
  check('an answer Rate Lab let the rehearsal\'s router in for past the 2 a minute it takes from other wallets says so (x-orrery-past-wallet-cap), and the router console marks it in its list of requests',
    JSON.stringify(holderRate.map((x) => x.past)) === JSON.stringify([null, null, '2', '2']) && rateTrips.filter((t) => t.pastCap === 2).length === 2
      && pastCapSaid === ' <span class=go>past the 2 a minute it takes from other wallets, for holding $OREY</span>' && rateHtml.includes('tripTiebreakCap(t)+tripPastCapCap(t)+'),
    `headers: ${holderRate.map((x) => x.past ?? '-').join(' ')} · trips marked ${rateTrips.filter((t) => t.pastCap).length} of ${rateTrips.length} · console: ${pastCapSaid.replace(/<[^>]+>/g, '').trim() || 'silent'}`);
  // Rate Lab lists its cap on its price list: each router knows the number its wallet gets before it asks, counts its
  // answers from the node, and asks it after the others once it has had that many in the last minute.
  const holderRateRow = ((rateStatus as { providers?: RateRow[] }).providers ?? []).find((p) => p.name === 'Rate Lab');
  const rateNodeCapAt = rateHtml.indexOf('const walletCapNodeCap=');
  const rateNodeCapSaid = rateNodeCapAt < 0 || !holderRateRow ? '' : String((await import('node:vm')).runInNewContext(`(${rateHtml.slice(rateNodeCapAt + 'const walletCapNodeCap='.length, rateHtml.indexOf(';\nconst ', rateNodeCapAt + 1))})(p)`, { p: holderRateRow }));
  const rateAfterLog = plainRateSaid.find((l) => l === 'Rate Lab takes 2 requests a minute from this wallet and answered 2 in the last minute: asked after the others') ?? '';
  check('Rate Lab lists its cap on its price list, so each router knows the number its wallet gets before it asks: 5 a minute for the rehearsal\'s router, which holds $OREY, 2 for a router with none, which asks Rate Lab after the others once it has had 2 answers, and the router console says it beside the node',
    rateNode.manifest.perWallet?.perMinute === 2 && rateNode.manifest.perWallet?.holders === 5
      && JSON.stringify(holderRateRow?.walletCap) === JSON.stringify({ perMinute: 2, holders: 5, yours: 5, lastMinute: 4 })
      && JSON.stringify(plainRateRow?.walletCap) === JSON.stringify({ perMinute: 2, holders: 5, yours: 2, lastMinute: 2 }) && !!rateAfterLog
      && rateNodeCapSaid === ' <span class=cap>takes 5 requests a minute from your wallet, for holding $OREY (2 for others), answered 4 in the last minute</span>' && rateHtml.includes('holderLongerCap(p)+walletCapNodeCap(p)+'),
    `list: ${JSON.stringify(rateNode.manifest.perWallet ?? null)} · holder router: ${JSON.stringify(holderRateRow?.walletCap ?? null)} · plain router: ${JSON.stringify(plainRateRow?.walletCap ?? null)}${rateAfterLog ? '' : ' · no log line'} · console: ${rateNodeCapSaid.replace(/<[^>]+>/g, '').trim() || 'silent'}`);
  // An agent sees it before it asks: /v1/models gives llama-rate-8b holder_wallet_cap, and orrery models and the models
  // tool of orrery mcp say it.
  const capModel = (((await (await fetch(`${ROUTER}/v1/models`)).json()) as { data?: { id: string; holder_wallet_cap?: { nodes: number; up_to: number; others: number; open_to_you: number } }[] }).data ?? []).find((m) => m.id === 'llama-rate-8b');
  const capModelsOut = await new Promise<string>((done) => { let out = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'models', '--router', ROUTER, '--rpc', 'http://127.0.0.1:9'], { stdio: ['ignore', 'pipe', 'ignore'] }); pc.stdout!.on('data', (c) => (out += c)); pc.on('exit', () => done(out.trim())); });
  const capModelsLine = capModelsOut.split('\n').find((l) => l.startsWith('llama-rate-8b ')) ?? '';
  const { handle: capMcp } = await import('../src/mcp.ts');
  const capTool = await (capMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'models', arguments: {} } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch(() => '');
  const capToolLine = capTool.split('\n').find((l) => l.startsWith('llama-rate-8b ')) ?? '';
  check('/v1/models gives a model at a node that takes more requests a minute from $OREY holders holder_wallet_cap (up to 5 at 1 node, 2 for others, this wallet can), and orrery models and the models tool of orrery mcp say it',
    JSON.stringify(capModel?.holder_wallet_cap) === JSON.stringify({ nodes: 1, up_to: 5, others: 2, open_to_you: 1 })
      && capModelsLine.endsWith(' \u00b7 $OREY holders can send up to 5 requests a minute at 1 node (2 for others), your wallet can')
      && capToolLine.includes('  \u00b7  $OREY holders can send up to 5 requests a minute at 1 node (2 for others), your wallet can'),
    `${capModel?.holder_wallet_cap ? JSON.stringify(capModel.holder_wallet_cap) : 'no holder_wallet_cap'} \u00b7 models: ${capModelsLine.replace(/\s+/g, ' ').slice(-120) || 'not listed'} \u00b7 mcp: ${capToolLine.replace(/\s+/g, ' ').slice(-120) || 'not listed'}`);
  // The ask tool of orrery mcp tells an agent when the answer got in past the node's per-wallet cap for holding $OREY:
  // the rehearsal's router has had 4 answers from Rate Lab this minute, so a fifth is past the 2 it takes from others.
  const { handle: pastMcp } = await import('../src/mcp.ts');
  const pastAsk = await (pastMcp as unknown as (msg: unknown, router: string, f: typeof fetch, v: string) => Promise<{ result?: { content?: { text?: string }[] } } | null>)({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ask', arguments: { model: 'llama-rate-8b', prompt: 'Say hi.', max_tokens: 16 } } }, ROUTER, fetch, 'rehearsal').then((r) => r?.result?.content?.[0]?.text ?? '').catch((e) => String(e));
  const pastSaid = pastAsk.split('\n').find((l) => l.startsWith('\u2014 answered by ')) ?? '';
  check('the ask tool of orrery mcp tells an agent when a node let the answer in past the requests a minute it takes from other wallets, for holding $OREY: past the 2 Rate Lab takes from others',
    pastSaid.startsWith('\u2014 answered by Rate Lab') && pastSaid.includes(' at your $OREY holder price (\u221235%') && pastSaid.includes(', past the 2 requests a minute this node takes from other wallets'),
    pastSaid.replace(/\s+/g, ' ').slice(0, 300) || `no answer line: ${pastAsk.replace(/\s+/g, ' ').slice(0, 200)}`);
  // orrery doctor and the status tool of orrery mcp name the nodes on the map that take more requests a minute from
  // holders, from the router's status: Rate Lab, 5 from holders and 2 from others, and this wallet gets the higher cap.
  const capDoc = (await doctor({ rpc: RPC, mint: usdc, router: ROUTER, deposit: USD })).find((l) => l.what.trim() === 'holder caps')?.detail ?? '';
  const capMcpLine = (await mcpStatusText()).split('\n').find((l) => l.startsWith('more requests a minute for $OREY holders: ')) ?? '';
  check('orrery doctor and the status tool of orrery mcp name the nodes on the map that take more requests a minute from $OREY holders, and that this wallet gets the higher cap',
    capDoc === 'Rate Lab takes 5 requests a minute from holders (2 from others); your wallet gets the higher cap at it'
      && capMcpLine === 'more requests a minute for $OREY holders: Rate Lab takes 5 requests a minute from holders (2 from others); your wallet gets the higher cap at it',
    `doctor: ${capDoc || 'silent'} \u00b7 mcp: ${capMcpLine || 'silent'}`);
  // orrery spend counts those answers with the rest of what holding $OREY did, from the router's own log: /orrery/spend
  // gives the line among its holder lines, the same ones orrery spend --holder prints.
  const pastSpend = (await (await fetch(`${ROUTER}/orrery/spend?since=24h`)).json()) as { holder?: { lines?: string[] } };
  const pastTripsNow = (((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { trips?: { pastCap?: number }[] }).trips ?? []).filter((t) => (t.pastCap ?? 0) > 0).length;
  const pastSpendLine = (pastSpend.holder?.lines ?? []).find((l) => l.includes('past the requests a minute')) ?? '';
  check('orrery spend counts the answers a node let this wallet in for past the requests a minute it takes from other wallets, for holding $OREY, with the rest of what holding did',
    pastTripsNow >= 2 && pastSpendLine === `${pastTripsNow} of these answers came from nodes that let you in past the requests a minute they take from other wallets, for holding $OREY.`,
    `${pastTripsNow} past the cap in the router's list \u00b7 spend: ${pastSpendLine || 'silent'}`);
  // The router console says in one line what this wallet's $OREY gets it on the map right now, running its own page code
  // on the router's live status: the holder price at every node that gives it, and Rate Lab's higher cap.
  const perksState = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { providers?: { name?: string | null; yourOff?: number; walletCap?: { perMinute: number; holders?: number; yours: number } }[] };
  const perksHtml = await (await fetch(`${ROUTER}/`)).text();
  const perksAt = perksHtml.indexOf('const perksOnMapSentence=');
  const perksSaid = perksAt < 0 ? '' : String((await import('node:vm')).runInNewContext(`(${perksHtml.slice(perksAt + 'const perksOnMapSentence='.length, perksHtml.indexOf(';\nconst ', perksAt + 1) < 0 ? perksHtml.indexOf(';\n', perksAt + 1) : perksHtml.indexOf(';\nconst ', perksAt + 1))})(s)`, { s: perksState }));
  const perksPriced = (perksState.providers ?? []).filter((p) => (p.yourOff ?? 0) > 0);
  const perksWant = `What this wallet\u2019s $OREY gets it on the map right now: the holder price at ${perksPriced.length} node${perksPriced.length === 1 ? '' : 's'}, up to \u2212${Math.max(0, ...perksPriced.map((p) => p.yourOff ?? 0)) / 100}%`;
  check('the router console says in one line what this wallet\'s $OREY gets it on the map right now, node by node: its holder price at every node that gives it and the most it takes off, and more requests a minute at Rate Lab, running its own page code',
    perksPriced.length > 0 && perksSaid.startsWith(perksWant) && perksSaid.includes(' \u00b7 more requests a minute at 1 node') && perksHtml.includes('<p class="lede" id="perks" hidden></p>') && perksHtml.includes('pks=perksOnMapSentence(s)'),
    `${perksPriced.length} node(s) at the holder price \u00b7 map: ${(perksState.providers ?? []).map((p) => `${p.name ?? '?'} ${p.yourOff ? '\u2212' + p.yourOff / 100 + '%' : 'list price'}${p.walletCap ? ` ${p.walletCap.yours}/min (${p.walletCap.perMinute} for others)` : ''}`).join(', ')} \u00b7 console: ${perksSaid || 'silent'}`);
  writeFileSync(join(WORK, 'router-rate.json'), JSON.stringify({ status: rateStatus, spend: await (await fetch(`${ROUTER}/orrery/spend?since=24h&by=model`)).json() }, null, 1));
  writeFileSync(join(WORK, 'rate-cap.json'), JSON.stringify({ at: new Date().toISOString(), node: 'Rate Lab', holder: holderRate, plain: plainRateRuns, status: rateOwn.walletCap ?? null, said: rateLine.trim(), offers: rateOffers }, null, 1));
  await rateNode.close();
  registry.entries.delete(rateNode.pda.toBase58());
  rateUp.kill('SIGTERM');
}

// A holder check any app can use: an app asks its router whether the wallet that signed holds $OREY. The rehearsal
// wallet holds 2% of the supply; a new wallet holds none; a proof made for another app, or three minutes old, is refused.
{
  const { holderCheckMessage } = await import('../src/router/holdercheck.ts');
  const { signerOf } = await import('../src/keys.ts');
  const checkProof = (kp: Keypair, app: string, at = Date.now()) => ({ wallet: kp.publicKey.toBase58(), app, at, signature: Buffer.from(signerOf(kp)(holderCheckMessage(app, at))).toString('base64url') });
  const askCheck = (b: unknown) => fetch(`${ROUTER}/orrery/holder-check`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })
    .then(async (r) => ({ status: r.status, j: (await r.json()) as { holder?: boolean; share?: string; needs?: string; app?: string; error?: { code?: string; message?: string } } }));
  const holderSaid = await askCheck(checkProof(user, 'notes-app'));
  const emptySaid = await askCheck(checkProof(Keypair.generate(), 'notes-app'));
  const moreSaid = await askCheck({ ...checkProof(user, 'notes-app'), minShareBp: 300 });
  const otherApp = await askCheck({ ...checkProof(user, 'chat-app'), app: 'notes-app' });
  const stale = await askCheck(checkProof(user, 'notes-app', Date.now() - 180_000));
  const checksSaid = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { holderChecks?: { answered: number; holders: number } }).holderChecks;
  check('a holder check any app can use: the wallet signs the app’s name and the time, the router answers from chain whether it holds $OREY, and a proof made for another app or three minutes old is refused',
    holderSaid.status === 200 && holderSaid.j.holder === true && holderSaid.j.share === '2.00%' && holderSaid.j.needs === '0.01%' && holderSaid.j.app === 'notes-app'
      && emptySaid.status === 200 && emptySaid.j.holder === false && moreSaid.status === 200 && moreSaid.j.holder === false && moreSaid.j.needs === '3%'
      && otherApp.status === 401 && otherApp.j.error?.code === 'bad_proof' && stale.status === 401 && stale.j.error?.code === 'bad_proof'
      && checksSaid?.answered === 3 && checksSaid.holders === 1,
    `rehearsal wallet: ${holderSaid.status} ${JSON.stringify(holderSaid.j).replace(/"wallet":"[^"]+",?/, '')} · a new wallet: ${emptySaid.status} holder ${emptySaid.j.holder} (${emptySaid.j.share}) · asking 3%: holder ${moreSaid.j.holder} · signed for chat-app: ${otherApp.status} ${otherApp.j.error?.code} · three minutes old: ${stale.status} ${stale.j.error?.message ?? ''} · status: ${JSON.stringify(checksSaid ?? null)}`);
  // The same check from JavaScript: holderCheckProof signs with the user's wallet, checkHolder asks the router (at its
  // /v1 address, as an app holding a client's base URL would), and a stale proof throws with the router's reason.
  let jsHolder: { holder?: boolean; share?: string; needs?: string; app?: string } = {};
  let jsEmpty: { holder?: boolean; share?: string } = {};
  let jsStale = '';
  let jsFailed = '';
  try {
    const { holderCheckProof, checkHolder } = await import('../src/embed.ts');
    jsHolder = await checkHolder(`${ROUTER}/v1`, await holderCheckProof(user, 'notes-app'));
    jsEmpty = await checkHolder(ROUTER, await holderCheckProof(Keypair.generate(), 'notes-app'));
    jsStale = await checkHolder(ROUTER, await holderCheckProof(user, 'notes-app', Date.now() - 180_000)).then(() => 'answered', (e) => (e as Error).message);
  } catch (e) {
    jsFailed = String(e);
  }
  check('an app does the holder check from JavaScript: holderCheckProof signs with the user\'s wallet, checkHolder asks the router, and a stale proof throws with the router\'s reason',
    !jsFailed && jsHolder.holder === true && jsHolder.share === '2.00%' && jsHolder.needs === '0.01%' && jsHolder.app === 'notes-app' && jsEmpty.holder === false
      && jsStale === 'the holder check was refused (401 bad_proof): the signed time is more than two minutes from now; sign a new one',
    jsFailed || `rehearsal wallet: holder ${jsHolder.holder} (${jsHolder.share}, needs ${jsHolder.needs}) · a new wallet: holder ${jsEmpty.holder} (${jsEmpty.share}) · three minutes old: ${jsStale}`);
  const chatSaid = await askCheck(checkProof(user, 'chat-app'));
  const appsStatus = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { holderChecks?: { answered: number; holders: number; apps?: { app: string; answered: number; holders: number }[] } }).holderChecks;
  const appsHtml = await (await fetch(`${ROUTER}/`)).text();
  const appsFnAt = appsHtml.indexOf('const holderChecksSentence=');
  const { runInNewContext: runAppsPage } = await import('node:vm');
  const appsLine = appsFnAt < 0 ? '' : String(runAppsPage(`(${appsHtml.slice(appsFnAt + 'const holderChecksSentence='.length, appsHtml.indexOf(';\nconst ', appsFnAt + 1))})(s)`, { s: { holderChecks: appsStatus } }));
  check('the router counts the holder checks apps asked it for by app, the busiest first, with how many of the wallets held $OREY, and its console says so with no wallet in it',
    chatSaid.status === 200 && chatSaid.j.holder === true && JSON.stringify(appsStatus?.apps) === JSON.stringify([{ app: 'notes-app', answered: 5, holders: 2 }, { app: 'chat-app', answered: 1, holders: 1 }])
      && appsLine === 'Holder checks from apps since this router started: notes-app 5 (2 holders), chat-app 1 (1 holder).' && !JSON.stringify(appsStatus).includes(user.publicKey.toBase58()),
    `status: ${appsStatus?.apps ? appsStatus.apps.map((x) => `${x.app} ${x.answered}/${x.holders}`).join(', ') : 'no apps'} · console: ${appsLine || (appsFnAt < 0 ? 'no such sentence' : 'silent')}`);
  const hcWallet = join(WORK, 'home', 'holder-check-wallet.json');
  writeFileSync(hcWallet, JSON.stringify(Array.from(user.secretKey)));
  const hcCli = (args: string[]) => new Promise<{ code: number | null; out: string; err: string }>((done) => { let out = ''; let err = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'holder-check', '--wallet', hcWallet, '--router', ROUTER, ...args], { stdio: ['ignore', 'pipe', 'pipe'] }); pc.stdout!.on('data', (c) => { out += c; }); pc.stderr!.on('data', (c) => { err += c; }); pc.on('exit', (code) => done({ code, out: out.trim(), err })); });
  const hcShort = `${user.publicKey.toBase58().slice(0, 4)}\u2026${user.publicKey.toBase58().slice(-4)}`;
  const hcYes = await hcCli(['--app', 'notes-cli']);
  const hcNo = await hcCli(['--app', 'notes-cli', '--min', '3']);
  const hcBad = await hcCli(['--min', 'lots']);
  const hcApps = ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { holderChecks?: { apps?: { app: string; answered: number; holders: number }[] } }).holderChecks?.apps ?? [];
  check('orrery holder-check tries the check an app uses with this wallet against the running router, says whether it holds enough $OREY, and the router counts it under the app',
    hcYes.code === 0 && hcYes.out.split('\n')[0] === `notes-cli: ${hcShort} holds 2.00% of $OREY's supply, a holder (this check needs 0.01%).` && hcYes.out.includes("holderCheckProof(wallet, 'notes-cli')")
      && hcNo.code === 0 && hcNo.out.split('\n')[0] === `notes-cli: ${hcShort} holds 2.00% of $OREY's supply, not a holder (this check needs 3%).`
      && hcBad.code !== 0 && hcBad.err.includes('--min is the share of the supply to hold')
      && JSON.stringify(hcApps.find((x) => x.app === 'notes-cli')) === JSON.stringify({ app: 'notes-cli', answered: 2, holders: 1 }),
    `${hcYes.out.split('\n')[0] || `exit ${hcYes.code}`} · --min 3: ${hcNo.out.split('\n')[0] || `exit ${hcNo.code}`} · --min lots: ${hcBad.code !== 0 ? 'refused' : 'taken'} · router: ${JSON.stringify(hcApps.find((x) => x.app === 'notes-cli') ?? 'not counted')}`);
  // The answer says when the router read the wallet on chain, and orrery holder-check prints it.
  const hcReadLine = hcYes.out.split('\n')[1] ?? '';
  const hcReadM = /^The router read this wallet's \$OREY on chain at (\d\d:\d\d:\d\d) UTC, (\d+) s before this answer, and answers from what it read until it reads again\.$/.exec(hcReadLine);
  const hcReadAgo = hcReadM ? (Date.now() - Date.parse(`${new Date().toISOString().slice(0, 11)}${hcReadM[1]}.000Z`)) / 1000 : NaN;
  check('the holder check an app uses says when the router read the wallet on chain, and orrery holder-check prints it',
    !!hcReadM && hcReadAgo >= -2 && hcReadAgo < 900 && Number(hcReadM[2]) < 900,
    hcReadLine.slice(0, 200) || 'nothing said');
  // The holder cache reads the $OREY supply once a minute, not again for each wallet it has not seen: three new
  // wallets' checks read three balances and at most one supply.
  type HolderReads = { supply: number; wallets: number };
  const readsOf = async () => ((await (await fetch(`${ROUTER}/orrery/status`)).json()) as { holderReads?: HolderReads }).holderReads;
  const readsBefore = await readsOf();
  const { holderCheckProof: newProof, checkHolder: newCheck } = await import('../src/embed.ts');
  const newAnswers = [];
  for (let i = 0; i < 3; i++) newAnswers.push(await newCheck(ROUTER, await newProof(Keypair.generate(), 'reads-app')).catch((err) => ({ holder: null, error: (err as Error).message })));
  const readsAfter = await readsOf();
  const readSupply = readsBefore && readsAfter ? readsAfter.supply - readsBefore.supply : null;
  const readWallets = readsBefore && readsAfter ? readsAfter.wallets - readsBefore.wallets : null;
  check('the router reads the $OREY supply once a minute, not for every new wallet: three new wallets\' holder checks read three balances and at most one supply, counted in /orrery/status',
    newAnswers.every((x) => x.holder === false) && readWallets === 3 && readSupply !== null && readSupply <= 1,
    readsAfter ? `wallet reads +${readWallets} · supply reads +${readSupply} (now ${readsAfter.wallets} wallets, ${readsAfter.supply} supply)` : 'no holderReads in the status');
  // The router console says the same counts in a sentence, from /orrery/status.
  const readsState = (await (await fetch(`${ROUTER}/orrery/status`)).json()) as { holderReads?: HolderReads & { kept?: number } };
  const readsPage = await (await fetch(`${ROUTER}/`)).text();
  const readsFnAt = readsPage.indexOf('const holderReadsSentence=');
  const readsSaid = readsFnAt < 0 ? '' : String((await import('node:vm')).runInNewContext(`(${readsPage.slice(readsFnAt + 'const holderReadsSentence='.length, readsPage.indexOf(';\nconst ', readsFnAt + 1))})(s)`, { s: readsState }));
  const rr = readsState.holderReads;
  const readsWant = rr ? `For $OREY holder prices and checks, this router has read the supply ${rr.supply} time${rr.supply === 1 ? '' : 's'} and ${rr.wallets} wallet${rr.wallets === 1 ? '' : 's'} on chain since it started, and keeps ${rr.kept} wallet${rr.kept === 1 ? '' : 's'} in memory.` : 'no holderReads';
  check('the router console says what $OREY holder prices and checks have read on chain since it started: the supply, the wallets, and the wallets it keeps, from /orrery/status',
    !!rr && typeof rr.kept === 'number' && rr.wallets >= 3 && readsSaid === readsWant,
    readsSaid || 'console silent');
  // The router's holder cache keeps a bounded number of wallets: here one that keeps two, against this chain, lets go
  // of the wallet read longest ago and reads it again when it comes back; the router says how many it keeps.
  const keptBook = new HolderBook(conn, 60_000, undefined, { serveStale: true, keep: 2 } as { serveStale: boolean });
  const [keptA, keptB] = [Keypair.generate().publicKey, Keypair.generate().publicKey];
  for (const w of [user.publicKey, keptA, keptB, user.publicKey]) await keptBook.standing(w);
  const keptInfo = keptBook as unknown as { walletsKept?: number; reads: { supply: number; wallets: number } };
  const routerKept = (await readsOf()) as (HolderReads & { kept?: number }) | undefined;
  check('a holder cache keeps a bounded number of wallets, lets go of the one read longest ago and reads it again on chain when it comes back, and the router says how many it keeps',
    keptInfo.walletsKept === 2 && keptInfo.reads.wallets === 4 && !!routerKept && typeof routerKept.kept === 'number' && routerKept.kept >= 4 && routerKept.kept <= 10_000,
    `keeps two: ${keptInfo.walletsKept ?? 'no count'} kept after ${keptInfo.reads.wallets} wallet reads for 4 asks · router keeps ${routerKept?.kept ?? 'no count'}`);
  // A router reads the chain for at most 120 wallets it has not read yet a minute, however many fresh wallets ask: past
  // that a new wallet's check waits for the next minute (429, Retry-After), and a wallet it knows is answered as always.
  const flood: { status: number; retryAfter: string | null; code?: string }[] = [];
  for (let i = 0; i < 140; i++) {
    const proof = await newProof(Keypair.generate(), 'flood-app');
    const r = await fetch(`${ROUTER}/orrery/holder-check`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(proof) });
    const j = (await r.json().catch(() => ({}))) as { error?: { code?: string } };
    flood.push({ status: r.status, retryAfter: r.headers.get('retry-after'), code: j.error?.code });
    if (r.status === 429) break;
  }
  const floodLast = flood[flood.length - 1];
  const floodKnown = await newCheck(ROUTER, await newProof(user, 'flood-app')).catch((err) => ({ holder: null, error: (err as Error).message }));
  const floodClient = await newCheck(ROUTER, await newProof(Keypair.generate(), 'flood-app')).then(() => 'answered', (err) => (err as Error).message);
  check('a router reads the chain for at most 120 new wallets a minute: past that a new wallet\'s holder check gets 429 with Retry-After, checkHolder says why, and a wallet it knows is still answered',
    floodLast?.status === 429 && floodLast.code === 'too_many_new_wallets' && Number(floodLast.retryAfter) >= 1 && Number(floodLast.retryAfter) <= 60
      && flood.slice(0, -1).every((x) => x.status === 200) && flood.length - 1 <= 120
      && floodKnown.holder === true && floodClient.startsWith('the holder check was refused (429 too_many_new_wallets)'),
    `${flood.length - 1} new wallets answered, then ${floodLast?.status ?? 'none'} ${floodLast?.code ?? ''} (retry-after ${floodLast?.retryAfter ?? 'none'}) · known wallet: ${floodKnown.holder === true ? 'holder' : JSON.stringify(floodKnown)} · checkHolder: ${floodClient.slice(0, 90)}`);
}

// Apps without API keys: an app starts a router inside itself with its user's own wallet (startRouter from the package
// entry), points an OpenAI-shaped request at the address it gets back with no key at all, and the answer is paid from
// that wallet; close() stops it.
let appNoOrey: unknown;
const embedModule = await import('../src/embed.ts').catch(() => null);
if (!embedModule) check('apps without API keys: a router started inside an app with its user\u2019s own wallet answers an OpenAI request sent with no key, pays the node from that wallet, and stops on close()', false, 'no startRouter in this build');
else {
  const { startRouter } = embedModule;
  const appUser = Keypair.generate();
  await fund(appUser.publicKey, 1);
  const appUsdc = await getOrCreateAssociatedTokenAccount(conn, admin, usdc, appUser.publicKey);
  await mintTo(conn, admin, usdc, appUsdc.address, admin, 2n * USD);
  const appHome = join(WORK, 'home', 'app-router');
  const appSaid: string[] = [];
  const embedded = await startRouter({ wallet: appUser, home: appHome, rpc: RPC, mint: usdc.toBase58(), route: 'price', deposit: 0.5, topUpBelow: 0.1, dailyCap: 1, log: (l) => appSaid.push(l) });
  const appAsk = await fetch(`${embedded.url}/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'llama-3.3-70b', max_tokens: 16, messages: [{ role: 'user', content: 'Hello from an app.' }] }) })
    .then(async (r) => ({ status: r.status, name: r.headers.get('x-orrery-provider-name'), cost: r.headers.get('x-orrery-cost'), text: ((await r.json()) as { choices?: { message?: { content?: string } }[] }).choices?.[0]?.message?.content ?? '' }));
  const appLeft = (await getAccount(conn, appUsdc.address)).amount;
  const appChannels = ((await (await fetch(embedded.url.replace(/\/v1$/, '/orrery/status'))).json()) as { channels?: { provider?: string }[] }).channels ?? [];
  const appPort = Number(new URL(embedded.url).port);
  appNoOrey = 'holder' in embedded ? await (embedded as { holder: () => Promise<unknown> }).holder() : undefined;
  await embedded.close();
  const appGone = await fetch(`http://127.0.0.1:${appPort}/v1/models`).then(() => false, () => true);
  check('apps without API keys: a router started inside an app with its user’s own wallet answers an OpenAI request sent with no key, pays the node from that wallet, and stops on close()',
    /^http:\/\/127\.0\.0\.1:\d+\/v1$/.test(embedded.url) && embedded.wallet === appUser.publicKey.toBase58() && appAsk.status === 200 && !!appAsk.name && !!appAsk.cost
      && appLeft === 2n * USD - USD / 2n && appChannels.length === 1 && appGone,
    `url http://127.0.0.1:<port>/v1 · no key: ${appAsk.status} from ${appAsk.name ?? 'nobody'}, cost $${appAsk.cost ?? '?'} · the user's wallet put $${Number(2n * USD - appLeft) / 1e6} in 1 channel (${appChannels.length}) · after close(): ${appGone ? 'nothing listening' : 'still answering'}`);
  writeFileSync(join(WORK, 'app-router.json'), JSON.stringify({ at: new Date().toISOString(), wallet: embedded.wallet, port: appPort, ask: appAsk, put: Number(2n * USD - appLeft) / 1e6, left: Number(appLeft) / 1e6, channels: appChannels.length, gone: appGone, said: appSaid.slice(0, 12), holder: appNoOrey ?? null }, null, 2));
}

// An app that ships the router shows its user what holding $OREY gets them: r.holder() answers from the holder balance
// the router keeps for its prices, with the same sentence orrery status says.
{
  type Held = { holder: boolean; share: string; bestOff: number; at: string[]; line: string | null } | null;
  const embedHold = await import('../src/embed.ts').catch(() => null);
  const holdUser = Keypair.generate();
  await fund(holdUser.publicKey, 1);
  const holdUsdc = await getOrCreateAssociatedTokenAccount(conn, admin, usdc, holdUser.publicKey);
  await mintTo(conn, admin, usdc, holdUsdc.address, admin, USD);
  const holdOrey = await getOrCreateAssociatedTokenAccount(conn, admin, orey, holdUser.publicKey);
  await mintTo(conn, admin, orey, holdOrey.address, admin, 20_000_000n * TOKEN);
  const held = embedHold ? await embedHold.startRouter({ wallet: holdUser, home: join(WORK, 'home', 'app-holder'), rpc: RPC, mint: usdc.toBase58(), deposit: 0.5, topUpBelow: 0.1, dailyCap: 1, keepPlace: true } as Parameters<typeof embedHold.startRouter>[0]) : null;
  const hold = held && 'holder' in held ? await (held as { holder: () => Promise<Held> }).holder() : undefined;
  const heldNodes = held ? ((await (await fetch(held.url.replace(/\/v1$/, '/orrery/status'))).json()) as { holder?: { line?: string | null } | null }).holder?.line ?? null : null;
  const heldKeep = held ? ((await (await fetch(held.url.replace(/\/v1$/, '/orrery/status'))).json()) as { keepPlace?: boolean }).keepPlace ?? null : null;
  await held?.close();
  check('an app that starts its router with startRouter({ keepPlace: true }) asks busy nodes to keep its user\'s place, and its router says so',
    heldKeep === true, `the app's router, /orrery/status keepPlace: ${heldKeep ?? 'not said'}`);
  const none = appNoOrey as Held | undefined;
  if (held) writeFileSync(join(WORK, 'app-holder.json'), JSON.stringify({ at: new Date().toISOString(), wallet: held.wallet, holder: hold ?? null, statusLine: heldNodes }, null, 2));
  // The same app in $OREY holder mode, startRouter({ holderOnly: true }): its holder user's router lists only the models
  // the wallet gets its holder price on and answers one; a user with no $OREY is told before any node is asked.
  if (embedHold) {
    type ModelsList = { data?: { id: string; kind?: string }[]; holder_only?: { models: number; of: number } };
    // Halo's model server has been off since the /health checks; it runs again for these app routers' one request, then stops.
    const haloForApp = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/devtools/mock-upstream.ts'), '19104', '70', 'halo'], { stdio: 'ignore' });
    procs.push(haloForApp);
    for (let i = 0; i < 40 && !(await fetch('http://127.0.0.1:19104/v1/models').then((r) => r.ok, () => false)); i++) await sleep(150);
    // The node looks at its model server at most every 15 s: wait until it says it is up before the routers read it.
    for (let i = 0; i < 40 && (await fetch('http://127.0.0.1:17284/health').then(async (r) => ((await r.json()) as { upstream?: string }).upstream, () => null)) !== 'up'; i++) await sleep(500);
    const noneUser = Keypair.generate();
    await fund(noneUser.publicKey, 1);
    const noneUsdc = await getOrCreateAssociatedTokenAccount(conn, admin, usdc, noneUser.publicKey);
    await mintTo(conn, admin, usdc, noneUsdc.address, admin, USD);
    const start = (wallet: Keypair, home: string) => embedHold.startRouter({ wallet, home: join(WORK, 'home', home), rpc: RPC, mint: usdc.toBase58(), deposit: 0.5, topUpBelow: 0.1, dailyCap: 1, holderOnly: true } as Parameters<typeof embedHold.startRouter>[0]);
    const hoYes = await start(holdUser, 'app-holder-only');
    const hoNo = await start(noneUser, 'app-holder-only-none');
    const base = (r: { url: string }) => r.url.replace(/\/v1$/, '');
    const hoStatus = async (r: { url: string }) => ((await (await fetch(`${base(r)}/orrery/status`)).json()) as { holderOnly?: boolean; trips?: unknown[] });
    const hoList = (await (await fetch(`${hoYes.url}/models`)).json()) as ModelsList;
    const hoWhole = (await (await fetch(`${hoYes.url}/models?holder_only=0`)).json()) as ModelsList;
    const hoPick = (hoList.data ?? []).find((m) => !m.kind && !m.id.endsWith(':lan'))?.id ?? '';
    const ask = (r: { url: string }, model: string) => fetch(`${r.url}/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, max_tokens: 8, messages: [{ role: 'user', content: 'Repeat: a key left at home' }] }) })
      .then(async (x) => ({ status: x.status, name: x.headers.get('x-orrery-provider-name'), off: x.headers.get('x-orrery-holder-off'), j: (await x.json()) as { error?: { code?: string; message?: string }; choices?: unknown[] } }));
    const hoAnswer = hoPick ? await ask(hoYes, hoPick) : { status: 0, name: null, off: null, j: {} as { error?: { code?: string; message?: string }; choices?: unknown[] } };
    // A plain quote (holder mode off for it) says what each user's $OREY does for the model: the holder's price beside the
    // list price, and for the user with none, the smallest share of the supply that gets one.
    const quoteText = async (r: { url: string }) => ((await (await fetch(`${base(r)}/orrery/quote?model=gemma-3-27b&holder_only=0`)).json()) as { text?: string }).text ?? '';
    const priceSaid = (t: string) => t.split('\n').find((l) => l.startsWith('at your $OREY holder price: ') || l.startsWith('no $OREY holder price for this wallet')) ?? '';
    const [quoteHeld, quoteNone] = [priceSaid(await quoteText(hoYes)), priceSaid(await quoteText(hoNo))];
    const quotePaid = /^at your \$OREY holder price: Halo Compute \u221235%, \$([0-9.]+) instead of \$([0-9.]+)$/.exec(quoteHeld);
    haloForApp.kill();
    const hoRefused = await ask(hoNo, 'llama-3.3-70b');
    const [yesStatus, noStatus] = [await hoStatus(hoYes), await hoStatus(hoNo)];
    await hoYes.close();
    await hoNo.close();
    check('an app can start its router in $OREY holder mode, startRouter({ holderOnly: true }): a holder’s router lists only the models its wallet gets the holder price on and answers one there; a user with none is refused before any node is asked',
      yesStatus.holderOnly === true && noStatus.holderOnly === true && (hoList.holder_only?.models ?? 0) > 0 && hoList.holder_only?.models === (hoList.data ?? []).filter((m) => !m.kind && !m.id.endsWith(':lan')).length
        && (hoList.data ?? []).length < (hoWhole.data ?? []).length && !!hoPick && hoAnswer.status === 200 && !!hoAnswer.name && Number(hoAnswer.off) > 0
        && hoRefused.status === 403 && hoRefused.j.error?.code === 'holder_only' && (noStatus.trips ?? []).length === 0,
      `holder's router: holder mode ${yesStatus.holderOnly}, lists ${hoList.holder_only ? `${hoList.holder_only.models} of ${hoList.holder_only.of}` : `all ${(hoList.data ?? []).length}`} models, ${hoPick || 'none'} answered ${hoAnswer.status} by ${hoAnswer.name ?? 'nobody'}${hoAnswer.off ? ` at ${Number(hoAnswer.off) / 100}% off` : ''}${hoAnswer.j.error ? ` (${hoAnswer.j.error.code}: ${(hoAnswer.j.error.message ?? '').slice(0, 120)})` : ''} \u00b7 no $OREY: ${hoRefused.status} ${hoRefused.j.error?.code ?? ''}, ${(noStatus.trips ?? []).length} nodes asked`);
    check('a quote says what the wallet\u2019s $OREY does for the model: a holder sees its holder price beside the list price, a wallet with none the smallest share of the supply that gets one',
      !!quotePaid && Number(quotePaid[1]) < Number(quotePaid[2]) && quoteNone === 'no $OREY holder price for this wallet on gemma-3-27b yet: Halo Compute takes \u221220% from 0.1% of the supply',
      `holder: ${quoteHeld || 'no line'} \u00b7 none: ${quoteNone || 'no line'}`);
    writeFileSync(join(WORK, 'app-holder-only.json'), JSON.stringify({ at: new Date().toISOString(), models: hoList.holder_only ?? null, picked: hoPick, answered: { status: hoAnswer.status, name: hoAnswer.name, off: hoAnswer.off }, refused: { status: hoRefused.status, code: hoRefused.j.error?.code ?? null, message: hoRefused.j.error?.message ?? null } }, null, 2));
  }
  check('an app that ships the router shows its user what holding $OREY gets them: r.holder() gives the share, the best holder price and where, and the status sentence',
    !!hold && hold.holder && /^\d\.\d\d%$/.test(hold.share) && hold.bestOff === 3_500 && hold.at.includes('Halo Compute') && !!hold.line && hold.line === heldNodes
      && hold.line.startsWith(`You hold ${hold.share} of $OREY's supply: 35% off at `)
      && !!none && none.holder === false && none.bestOff === 0 && none.at.length === 0,
    hold === undefined ? 'no holder() on the embedded router' : `holder: ${hold?.holder} ${hold?.share}, best ${(hold?.bestOff ?? 0) / 100}% off at ${hold?.at.join(', ')} · "${hold?.line}" · a user with none: holder ${none?.holder}, ${none?.share}`);
}

// One address to fund: the listing wallet sends the node's key its fee money in the register transaction.
await fund(brokeWallet.publicKey, 1);
const fundedOut = await new Promise<{ code: number | null; text: string }>((done) => { let text = ''; const pc = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'node/src/cli.ts'), 'provider', 'register', '--config', join(brokeDir, 'provider.json'), '--rpc', RPC, '--fund-key', '0.02'], { stdio: ['ignore', 'pipe', 'pipe'] }); pc.stdout!.on('data', (c) => (text += c)); pc.stderr!.on('data', (c) => (text += c)); pc.on('exit', (code) => done({ code, text })); });
const fundedKey = /to the node’s key (\S+) /.exec(fundedOut.text)?.[1];
const fundedLamports = fundedKey ? await conn.getBalance(new PublicKey(fundedKey)) : -1;
const fundedListed = await conn.getAccountInfo(pda.provider(brokeWallet.publicKey));
check('orrery provider register --fund-key lists the node and sends its key fee money in the same transaction, so a new operator funds one address', fundedOut.code === 0 && !!fundedListed && fundedLamports === 20_000_000 && /sent 0\.0200 SOL to the node’s key/.test(fundedOut.text), `exit ${fundedOut.code} · listed: ${fundedListed ? 'yes' : 'no'} · node key holds ${fundedLamports < 0 ? 'unknown' : `${(fundedLamports / 1e9).toFixed(4)} SOL`} · ${(fundedOut.text.split('\n').find((l) => l.startsWith('sent')) ?? 'no line about the key').replace(fundedKey ?? '-', '<key>').slice(0, 90)}`);

// What that one transaction did, as the chain recorded it: for the record, and for anyone who wants to check the claim.
const fundedSig = /tx (\S+)/.exec(fundedOut.text)?.[1];
const fundedTx = fundedSig ? await conn.getTransaction(fundedSig, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 }) : null;
if (fundedTx?.meta && fundedListed) {
  const keys = fundedTx.transaction.message.getAccountKeys().staticAccountKeys.map((k) => k.toBase58());
  const moved = (who: string) => { const i = keys.indexOf(who); return i < 0 ? null : fundedTx.meta!.postBalances[i] - fundedTx.meta!.preBalances[i]; };
  writeFileSync(join(WORK, 'fund-key.json'), JSON.stringify({
    instructions: fundedTx.transaction.message.compiledInstructions.length, signatures: fundedTx.transaction.signatures.length, feeLamports: fundedTx.meta.fee,
    wallet: moved(brokeWallet.publicKey.toBase58()), listing: moved(pda.provider(brokeWallet.publicKey).toBase58()), nodeKey: fundedKey ? moved(fundedKey) : null,
    listingBytes: fundedListed.data.length, said: fundedOut.text.trim().split('\n').map((l) => l.replace(/[1-9A-HJ-NP-Za-km-z]{43,88}/g, '<…>')),
  }, null, 1));
}

const summary = {
  ranAt: new Date().toISOString(), program: PROGRAM_ID, requests: trips.length, settledUnits: paidTotal.toString(),
  trips: trips.map((t) => ({ route: t.route, model: t.model, provider: t.providerName, tokens: `${t.inputTokens}+${t.outputTokens}`, cost: t.cost, ttftMs: t.ttftMs, sealed: t.sealed, fellThrough: t.fellThrough, holderOff: t.off })),
  holder: { mint: orey.toBase58(), tiers: HOLDER_TIERS, userShare: standing ? sharePct(standing) : null, listCost: listCost.toString(), paidCost: holderCost.toString() },
  providers: providerSpecs.map((s, i) => ({
    name: s.name, region: s.region, enclave: s.tee, holderTiers: 'holder' in s, address: nodes[i].pda.toBase58(),
    models: s.models.map(([id, input, output]) => ({ id, input, output })),
    ...(signed[nodes[i].pda.toBase58()] ?? {}), redeemTx: redeemTx[nodes[i].pda.toBase58()] ?? null,
  })),
  balances: { user: userNow.toString(), providers: paidTotal.toString(), deposits: inVaults.toString() },
  session: session.publicKey.toBase58(),
  checks,
};
writeFileSync(join(WORK, 'summary.json'), JSON.stringify(summary, null, 2));
await router.close();
for (const n of nodes.slice(1)) await n.close();
for (const p of procs) p.kill('SIGTERM');
const failed = checks.filter((c) => !c.ok).length;
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
process.exit(failed ? 1 : 0);
