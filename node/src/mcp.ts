// An MCP server on stdio in front of the local router, so an agent (Claude Desktop, Claude Code, any MCP client) can hand
// work to models on the network. Every call goes through the router, so each answer is routed and paid per answer
// exactly like a request from any other tool.
import { answeredText, span, watchedText } from './router/watched.ts';
import { billsText, holderNoneLine, jobsListPrivateLine, pinnedStatusPart, privateJobsPastList, privatePartwayLine, rootSpendHint, sealedOfCell, sealedToolText, skipNote, speedText, unansweredNote } from './spend.ts';
export { rootSpendHint };
import { keepPlaceDoctorLine, lanHolderLine, lanLetInLine, peerCheck, peersReport, relayChoices, relayChoicesJson, sameFilesLines } from './doctor.ts';
import { couldTodayText, givesHolderPerk, holderHoursSummary, holderLongerSummary, holderModelsSummary, holderRoomSummary, holderSlotsNote, holderSlotsSummary, holdersFirstSummary, holderWalletCapSummary, type HolderSlotsSeen } from './holder.ts';
import { parseWeightsHeader, utcMinute, weightsLine, weightsSay, type WeightsSeen } from './manifest.ts';
import { holderContextModelsNote, holderHoursModelsNote, holderLongerModelsNote, holderWalletCapModelsNote } from './quote.ts';

export { givesHolderPerk };
import { fetchNode } from './proxy.ts';
import { checkedAgo, parseReceipt, receiptSentence } from './privacy.ts';
import { TICKER } from './brand.ts';
import { cardLine } from './card.ts';
import { asLinked, LINK_INPUT, linkLine, noLinkFor } from './sending.ts';
import { bookText, type BookAnswer } from './router/book.ts';
import { agentAnswersLine, agentBlockedText, agentRouteText, agentWeightsText } from './router/agents.ts';
import { createInterface } from 'node:readline';
import { parsePlan, pickSizes, privateNodes, renderReceipts, runAgent, type AgentReport, type Listed } from './agent.ts';
import { taskName } from './run.ts';
import { parseModel } from './router/policy.ts';
import type { AgentKeeper } from './kept.ts';
import { ROUTER_PARTS } from './folders.ts';
import { aboutFolder, asksFolder, DATES_TOOL, datesIn } from './mcp-folder.ts';
import { beside, carriedLines, FILE_INPUTS, FILE_LINE, FILES_TOOL, foundIn, KEEP_LINE, LARGEST, paidByCall, paidByTools, quotesIn, SAVE_TOOL, saveCall, shelfFor, sumsIn } from './mcp-paidby.ts';
import { NOTES_INPUT, NOTES_LINE, ownLines } from './mcp-notes.ts';
import { asksPage, NotOpened, PAGE_INPUT, PAGE_LINE, unaddressed, type Web } from './mcp-web.ts';
import type { Note } from './notes.ts';
import { NotRead, pagesWithin, shelfText, withPages, type Shelf } from './shelf.ts';
import { walletSaid } from './walletkey.ts';

type Json = Record<string, unknown>;
type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; headers: { get(name: string): string | null }; json(): Promise<unknown>; text?(): Promise<string> }>;

const TOOLS = [
  {
    name: 'ask',
    description: 'Ask a model on the Orrery network. The local router picks a provider listed on Solana and pays it for this one answer. Add :cheap, :fast, :trusted, :private or :near (a node on the router\u2019s own network first) to the model name to pick the route, and max_price to cap what you pay per million tokens.',
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string', description: 'a network model id, e.g. llama-3.3-70b or deepseek-v3:cheap; add :open to ask only nodes that state where its weights come from, :original only nodes that state the original weights, or :root-<hex> only nodes that state that weight files root (status names them)' },
        prompt: { type: 'string', description: 'what to ask' },
        system: { type: 'string', description: 'optional system prompt' },
        max_tokens: { type: 'number', description: 'cap on the answer length (default 1024)' },
        max_price: { type: 'string', description: 'optional price ceiling in dollars per million tokens, input/output, e.g. 0.50/1.50; no provider above it is used' },
        max_cost: { type: 'number', description: 'optional budget in dollars for this one answer, e.g. 0.001; only providers whose worst case fits are used' },
        task: { type: 'string', description: 'optional name for the job this call belongs to; every call with the same task draws from one budget' },
        task_budget: { type: 'number', description: 'the budget in dollars for that task, e.g. 0.05, sent with its first call; when it is spent the router refuses further calls under the task. Every answer and refusal under a task says what it has spent and has left' },
        task_private: { type: 'boolean', description: 'optional, with a task: keep that task private from this call on; every later call under it, by any tool, goes sealed to an enclave the router verified, or is refused with nothing sent. The mark stays on the task' },
        node: { type: 'string', description: 'optional: ask this node only, by the name status lists (e.g. Orrery Seed) or by its address' },
        patience: { type: 'number', description: 'optional: seconds to wait for a node that is away, restarting say, before giving up, 0 to 30; 30 when not given, 0 to fail at once' },
        lan_only: { type: 'boolean', description: 'optional: keep this one request on the router\'s own network: only a node reached there is asked, and when none serves the model the call is refused rather than sent elsewhere (the models tool says how many serve each model there)' },
        holder_only: { type: 'boolean', description: 'optional: send this one request only to nodes that give this wallet its $OREY holder price; when none serving the model does, the call is refused instead of paying the list price' },
        ...LINK_INPUT,
        card: { type: 'boolean', description: 'optional: also make this answer a card to share: a link to orrerynode.com/a/ that opens on X with the question, the answer, the GPU that gave it, the model and the USDC paid on Solana, signed by the wallet that paid' },
        keep_place: { type: 'boolean', description: 'optional: more steps of this job follow: a busy node that keeps $OREY holders\' places holds this wallet\'s slot for a few seconds after the answer, and the router sends the next step for the same model back to it' },
      },
      required: ['model', 'prompt'],
    },
  },
  {
    name: 'agent',
    description: 'Hand the Orrery network a whole job. A model plans it in two to five steps, each marked small or big; each step is bought from a small or a big model through the local router, all under one task and its budget, and every step comes back with its receipt: the node that answered, the model, what it paid. Returns the last step\u2019s answer, the plan and the receipts. With private: true the plan and every step are asked only of nodes in an enclave this router checked before it sealed the prompt to them, each receipt names the enclave, and an answer with none on its receipt stops the job.',
    inputSchema: {
      type: 'object',
      properties: {
        job: { type: 'string', description: 'the job, in plain words, e.g. Write a two-line note on how a request gets paid.' },
        private: { type: 'boolean', description: 'optional: keep the plan and every step on private nodes, in an enclave this router checked (models with no such node are not picked)' },
        budget: { type: 'number', description: 'optional: the most the whole job may spend, in dollars (default 0.25); the router refuses a step past it' },
        task: { type: 'string', description: 'optional: a name for the job (letters, digits, . _ : -, at most 64); the spend tool with this task gives its bill' },
        small: { type: 'string', description: 'optional: the model for small steps (default: the cheapest chat model per output token)' },
        big: { type: 'string', description: 'optional: the model for big steps and the plan (default: gpt-oss-120b, else the longest context)' },
        enclave_image: { description: 'optional: pin the whole job to enclave images, in hex as a sealed answer\u2019s receipt names them (32 to 96 characters; the x-orrery-enclave-image header gives the first 32), a comma list or an array for several. The plan and every step go only to enclaves this router verified that booted one of them, which makes the job private; an answer from any other image stops the job', anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
        one_enclave: { type: 'boolean', description: 'optional: hold the whole job to one enclave: every step goes only to the enclave that answered the plan, by the key its receipt names, which makes the job private; an answer from another key stops the job' },
      },
      required: ['job'],
    },
  },
  {
    name: 'embed',
    description: 'Turn text into vectors with an embedding model on the Orrery network, paid for this one call. Returns the vectors as JSON.',
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string', description: 'a network embedding model id, e.g. bge-m3' },
        input: { description: 'a string or an array of strings', anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
        max_price: { type: 'string', description: 'optional price ceiling in dollars per million input tokens, written input/output, e.g. 0.05/0' },
        max_cost: { type: 'number', description: 'optional budget in dollars for this one call, e.g. 0.001; only providers whose worst case fits are used' },
        task: { type: 'string', description: 'optional name for the job this call belongs to; ask and embed calls with the same task draw from one budget' },
        task_budget: { type: 'number', description: 'the budget in dollars for that task, e.g. 0.05, sent with its first call; when it is spent the router refuses further calls under the task' },
        task_private: { type: 'boolean', description: 'optional, with a task: keep that task private from this call on; every later call under it, by any tool, goes sealed to an enclave the router verified, or is refused with nothing sent. The mark stays on the task' },
        node: { type: 'string', description: 'optional: use this node only, by the name status lists (e.g. Orrery Seed) or by its address' },
        patience: { type: 'number', description: 'optional: seconds to wait for a node that is away, restarting say, before giving up, 0 to 30; 30 when not given, 0 to fail at once' },
      },
      required: ['model', 'input'],
    },
  },
  {
    name: 'rerank',
    description: 'Order documents by how well they answer a query, with a reranker on the Orrery network, paid for this one call on input tokens. Returns the documents best first, each with its index in the list you gave and its score.',
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string', description: 'a network reranker id, e.g. bge-reranker-v2-m3' },
        query: { type: 'string', description: 'what the documents should answer' },
        documents: { type: 'array', items: { type: 'string' }, description: 'the texts to order' },
        top_n: { type: 'number', description: 'optional: return only this many, the best' },
        max_cost: { type: 'number', description: 'optional budget in dollars for this one call, e.g. 0.001; only providers whose worst case fits are used' },
        task: { type: 'string', description: 'optional name for the job this call belongs to; ask, embed and rerank calls with the same task draw from one budget' },
        task_budget: { type: 'number', description: 'the budget in dollars for that task, e.g. 0.05, sent with its first call' },
        task_private: { type: 'boolean', description: 'optional, with a task: keep that task private from this call on; every later call under it, by any tool, goes sealed to an enclave the router verified, or is refused with nothing sent. The mark stays on the task' },
        node: { type: 'string', description: 'optional: use this node only, by the name status lists or by its address' },
        patience: { type: 'number', description: 'optional: seconds to wait for a node that is away, 0 to 30; 30 when not given' },
      },
      required: ['model', 'query', 'documents'],
    },
  },
  {
    name: 'image',
    description: "Make images with an image model on the Orrery network, paid for this one call: each image is billed as 1,000 output tokens at the node's listed price, and the prompt on input. Returns the images themselves.",
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string', description: 'a network image model id, e.g. flux.1-schnell' },
        prompt: { type: 'string', description: 'what to draw' },
        n: { type: 'number', description: 'optional: how many images, 1 to 4; 1 when not given' },
        size: { type: 'string', description: 'optional: e.g. 1024x1024, as the model server takes it' },
        max_cost: { type: 'number', description: 'optional budget in dollars for this one call, e.g. 0.01; only providers whose worst case fits are used' },
        task: { type: 'string', description: 'optional name for the job this call belongs to; ask, embed, rerank and image calls with the same task draw from one budget' },
        task_budget: { type: 'number', description: 'the budget in dollars for that task, e.g. 0.05, sent with its first call' },
        task_private: { type: 'boolean', description: 'optional, with a task: keep that task private from this call on; every later call under it, by any tool, goes sealed to an enclave the router verified, or is refused with nothing sent. The mark stays on the task' },
        node: { type: 'string', description: 'optional: use this node only, by the name status lists or by its address' },
        patience: { type: 'number', description: 'optional: seconds to wait for a node that is away, 0 to 30; 30 when not given' },
      },
      required: ['model', 'prompt'],
    },
  },
  {
    name: 'book',
    description: 'For $OREY holders: book a GPU slot before a job starts. The router picks a node that serves the model at this wallet\u2019s holder price and takes bookings, and signs a booking with its channel key; the node holds a slot for a few seconds, and the job\u2019s first request (ask, or any request through the router) goes straight into it, ahead of anyone waiting. Nothing is paid for a booking.',
    inputSchema: { type: 'object', properties: { model: { type: 'string', description: 'the model the job will ask, e.g. gpt-oss-120b' } }, required: ['model'] },
  },
  {
    name: 'quote',
    description: 'What one request would cost at every provider that lists a model, from the prices pinned on Solana, cheapest first, with the cached-input rate where one is listed, and what this router itself saw of each node: how often it was up, what it answered and how fast it started. Nothing is sent or paid. Use it to pick a model or a node, or check a job fits a budget before asking.',
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string', description: 'a network model id, e.g. gpt-oss-120b; with :open or :original, only the nodes that state where its weights come from, or the original weights' },
        input_tokens: { type: 'number', description: 'tokens the model will read (default 2000)' },
        output_tokens: { type: 'number', description: 'tokens it will write (default 500)' },
        prompt: { type: 'string', description: 'instead of input_tokens: the prompt, to estimate from' },
        text: { type: 'string', description: 'for a speech model: the text to speak, counted one input token per 4 characters, the way a node bills it' },
        images: { type: 'number', description: 'for an image model: how many images, 1 to 10 (default 1), each billed as 1,000 output tokens the way a node bills it' },
        cached_share: { type: 'number', description: 'share of the input resent from a prompt cache, 0 to 1 (default 0.8)' },
        lan_only: { type: 'boolean', description: 'optional: price only the nodes the router reaches on its own network, the ones a request with lan_only would ask' },
        holder_only: { type: 'boolean', description: 'optional: price only the nodes that give this wallet its $OREY holder price, the ones a request with holder_only would ask, at that price beside the list price' },
      },
      required: ['model'],
    },
  },
  {
    name: 'models',
    description: 'List the models on the Orrery network with the cheapest price per million tokens, the cheapest cached-input price where one is listed, context length, how many providers serve each, how many of those run in an enclave this router verified (the only ones :private sends to), and how many the router reaches on its own network (--lan-listen). On a router started with --weights-models, also the names that hold a request to one set of weight files (<model>:root-<hex>), where two or more nodes state that files root. Prices come from listings pinned on Solana. With holder_perks: true, only the models where this wallet gets something for holding $OREY: its holder price at a node, a model a node keeps for holders, or a slot a node keeps for holders.',
    inputSchema: { type: 'object', properties: { holder_perks: { type: 'boolean', description: 'true: list only the models where this wallet gets something for holding $OREY, and say how many of the network\u2019s they are' } } },
  },
  {
    name: 'status',
    description: 'What the local router has spent today and what holding $OREY took off today’s answers, where its wallet stands on $OREY holder prices (its share of the supply, the best holder price it gets and where, and how much more gets the next bigger discount), which nodes started giving this wallet its $OREY holder price since it started, whether it asks busy nodes to keep its place between the steps of a job and which models its wallet gets a $OREY holder price on (nodes keep places for holders), which nodes on the map are open to $OREY holders first, until when, and whether its wallet gets in, the payment channels it has open, whether each node’s model server answers (the router skips one that is down), which nodes on its map claim a GPU enclave and which passed its own check of their hardware report (and the models a :private prompt can reach there), the last 24 hours of spend by model from its own log, every task with what it has spent and has left (and, for a job pinned to enclave images, which ones), and every agent with its limit for today (UTC) and what it has spent.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'spend',
    description: 'What this router paid, from its own log of answers, over a window (24h by default; 7d or 30d for a week or a month), grouped by model, provider, task, agent, kind or day, with the total, what holding the network token took off, and what part went to an enclave this router verified. For a job\'s own bill, give its task name: what that job cost and what holding $OREY took off it, alone. With holder: true, only what holding $OREY did for this router (a week unless since says otherwise), one line each, as orrery spend --holder prints it. With private: true, the answers of the jobs kept private alone, as orrery spend --private prints them.',
    inputSchema: {
      type: 'object',
      properties: {
        since: { type: 'string', description: 'how far back: 24h (default), 7d, 30d, or any number of h or d' },
        by: { type: 'string', enum: ['model', 'provider', 'task', 'agent', 'kind', 'network', 'weights', 'root', 'day'], description: 'how to group it (default model); network splits what nodes on the router\'s own network answered from the rest; weights puts each build that answered (original or derived, as its node states it) on its own row; root puts the answers from each files root on its own row, named model:root-<8 hex> as an ask for those files' },
        task: { type: 'string', description: 'one job alone, by the task name it was sent with (x-orrery-task): its own spend, and what holding $OREY took off it' },
        holder: { type: 'boolean', description: 'true: only what holding $OREY did for this router in the window (7d unless since is given): the holder price, the answers ahead of the line, from slots and places kept for holders, and on holder lanes' },
        private: { type: 'boolean', description: 'true: the bill of the jobs kept private alone (every answer of them sealed to an enclave this router verified, or refused), and how many of those jobs had answers in the window' },
      },
    },
  },
  {
    name: 'sealed',
    description: 'The answers this router sealed to an enclave it verified before it encrypted the prompt, from its own log, newest first: for each, the time, the model, the node, the enclave, the image it booted and the verdict, as orrery sealed prints them. Give a task name for one job\'s sealed answers alone, the list a private job\'s bill points to. With csv: true, the same answers as the file orrery sealed --csv writes, to keep or hand on: at_utc,task,model,node,enclave,image,verdict, each image measurement whole, every row in the window.',
    inputSchema: {
      type: 'object',
      properties: {
        since: { type: 'string', description: 'how far back: 30d (default), or any number of h or d' },
        task: { type: 'string', description: 'one job alone, by the task name it was sent with (x-orrery-task)' },
        csv: { type: 'boolean', description: 'true: the CSV orrery sealed --csv writes, one row for each sealed answer, in place of the list' },
      },
    },
  },
  {
    name: 'peers',
    description: 'The local router\u2019s P2P side: how many peer routers it reads, each with who signed its notes on nodes, which peer introduced it, and the relay port it offers (usable as the router\u2019s --proxy, so nodes see that router and not this computer), and the router\u2019s own relay. Read from the local router; nothing is sent to a peer or a node. With check, it reads that one router instead, before it is added as a peer: whether its notes are signed (and by the key given after #), how fresh, whether it relays, how many routers it introduces, and the --peer line to add it with.',
    inputSchema: { type: 'object', properties: { check: { type: 'string', description: 'a router to read before adding it as a peer: http(s)://host:port, optionally #<key> to pin it' }, relays: { type: 'boolean', description: 'list the relays the peers offer as --proxy lines, least busy first, as orrery peers --relays does (full ones that still carry $OREY holders are offered when this router\u2019s wallet rides the holder lanes)' }, json: { type: 'boolean', description: 'with relays: the same relays as JSON, as orrery peers --relays --json gives them (proxy, peer, open, readMs, signed, usable, full, holderLane, downFor, inUse)' } } },
  },
];

const text = (t: string, isError = false) => ({ content: [{ type: 'text', text: t }], ...(isError ? { isError: true } : {}) });

/** The agent tool's answer: the last step's answer, the plan, every step's receipt as orrery agent prints them, why the job
 * stopped if it did, and where its whole bill is. */
export function agentToolText(r: AgentReport, privateLine = ''): string {
  const last = r.steps[r.steps.length - 1];
  const answer = last?.text.trim() || (last ? '(the last step returned an empty answer)' : '(the job stopped before a step was answered)');
  const by = r.plan.receipt?.node ? ` on ${r.plan.receipt.node}` : '';
  const plan = r.plan.text.trim() ? parsePlan(r.plan.text, r.job).map((s) => `  ${s.n}. [${s.size}] ${s.what}`).join('\n') : '  (no plan came back)';
  const receipts = renderReceipts(r).split('\n').slice(1).join('\n');
  return `${answer}\n\n— the plan, by ${r.models.big}${by}:\n${plan}\n${privateLine ? `— ${privateLine}\n` : ''}— receipts${r.private ? ', private' : ''}${r.images?.length ? `, pinned to ${r.images.map((h) => (h.length > 16 ? `${h.slice(0, 8)}…${h.slice(-4)}` : h)).join(', ')}` : ''}:\n${receipts}${r.stopped ? `\n— stopped: ${r.stopped}` : ''}\n— task ${r.task}: the spend tool with task ${r.task} gives this job’s whole bill${r.private ? `, and the sealed tool with task ${r.task} the enclave each of its answers ran in` : ''}`;
}

type SpendRow = { key: string; answers: number; usd: string; private?: boolean; sealedAnswers?: number };
/** The spend tool's answer, from /orrery/spend: one line a group, the total, then what holding took off and what went to
 * an enclave, when either happened in the window. */
/** The models tool's note on a row that holds requests to one set of weight files (`files_root` on the rows a router
 * started with --weights-models lists as <model>:root-<hex>): how many nodes state that files root, and its first and
 * last hex digits. */
export function filesRootModelText(root: string, nodes: number): string {
  return `held to one set of weight files: ${nodes} nodes state files root ${root.slice(0, 8)}\u2026${root.slice(-4)}`;
}

/** The status tool's lines on the weight files the nodes on the map state, under a heading; the lines are orrery
 * doctor's (`sameFilesLines`). */
export function sameFilesStatusText(providers: Parameters<typeof sameFilesLines>[0]): string {
  const lines = sameFilesLines(providers);
  return lines.length ? `same weight files:\n${lines.join('\n')}` : '';
}

/** What the ask tool adds when the router refuses a :root-<hex> name: the files roots the nodes on the map do state
 * for that model, each with the name that sends only there (the asked name with its root part swapped, so its other
 * suffixes stay; the hex lengthened past 8 where another stated root for the model shares the first 8). Nothing for a
 * name without :root- or where no node states a files root for the model. */
export function rootAskHint(asked: string, providers: Parameters<typeof sameFilesLines>[0]): string {
  const parts = asked.split(':');
  const at = parts.findIndex((p, i) => i > 0 && /^root-[0-9a-f]{8,64}$/i.test(p));
  if (at < 0) return '';
  const model = parts[0];
  const groups = new Map<string, string[]>();
  for (const p of providers ?? []) {
    for (const r of p.filesRoots ?? []) if (r.model === model) groups.set(r.root, [...(groups.get(r.root) ?? []), p.name || (p.address ?? '').slice(0, 8)]);
  }
  if (!groups.size) return '';
  const roots = [...groups.keys()];
  const lines = [...groups].sort((x, y) => y[1].length - x[1].length || x[0].localeCompare(y[0])).map(([r, names]) => {
    let len = 8;
    while (len < r.length && roots.some((o) => o !== r && o.startsWith(r.slice(0, len)))) len += 1;
    const who = names.length === 1 ? `${names[0]} states` : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} state`;
    const name = parts.map((q, i) => (i === at ? `root-${r.slice(0, len)}` : q)).join(':');
    return `${who} files root ${r.slice(0, 8)}\u2026${r.slice(-4)} for ${model}: ask ${name}`;
  });
  return `files roots the nodes on the map state for ${model}:\n${lines.join('\n')}`;
}

/** The status tool's line on the router's own network, for an agent deciding whether lan_only (or :lan) can work. */
/** For an agent, beside that line: the near route, while a node is reached on this network and requests are not kept
 * there already. Nothing otherwise. */
/** What the ask tool adds when a model is kept for $OREY holders and this wallet is not let in: where to look next. */
export const HOLDERS_ONLY_ASK_HINT = 'the models tool marks the models some nodes keep for $OREY holders and says whether your wallet gets in there: ask one it marks "your wallet gets in", or one open to everyone';

/** The models tool's note on a model some nodes keep for $OREY holders: at how many nodes, and whether this router's
 * wallet gets in there. Empty for a model open to everyone. */
/** The models tool's words on the nodes serving a model that keep slots for $OREY holders, and whether this wallet takes
 * them there. Empty when none does. */
/** The models tool's words on where this router's wallet gets a $OREY holder price for a model: at how many of the nodes
 * serving it, and the most any of them takes off. Nothing when none does. */
export function holderPriceModelText(h: { nodes: number; best_off: number } | undefined): string {
  if (!h || !h.nodes || !(h.best_off > 0)) return '';
  return `  \u00b7  your $OREY holder price at ${h.nodes} node${h.nodes === 1 ? '' : 's'}, ${h.nodes === 1 ? '' : 'up to '}\u2212${h.best_off / 100}%`;
}

/** The models tool's words, for a wallet without the $OREY holder price on a model, on what holders get there: the
 * most any node serving it takes off at its holder price, and at how many (`holder_listed` in the router's list).
 * Nothing when none lists one. */
export function holderListedModelText(h: { nodes: number; best_off: number } | undefined): string {
  if (!h || !(h.nodes > 0) || !Number.isInteger(h.best_off) || h.best_off <= 0 || h.best_off >= 10_000) return '';
  return `  \u00b7  $OREY holders: up to \u2212${h.best_off / 100}% at ${h.nodes} node${h.nodes === 1 ? '' : 's'}`;
}

/** The status tool's line under what was spent today: what holding $OREY took off today's answers (UTC), from
 * `heldToday` in the router's status; nothing when none came at a holder price. */
export function heldTodayText(h: { answers: number; usd: string } | undefined): string {
  if (!h || !h.answers) return '';
  return `held today: holding $OREY took $${h.usd} off ${h.answers === 1 ? 'one' : h.answers.toLocaleString('en-US')} of today's answers (UTC)`;
}

export { couldTodayText };

/** The status tool's lines on what changed in this wallet's $OREY holder prices since the router started
 * (`holderNews` in its status, newest first): a node that now gives one, or takes more off, with the time it was seen
 * (UTC). Nothing when nothing changed. */
export function holderNewsText(n: { at: number; line: string }[] | undefined): string {
  if (!n || !n.length) return '';
  return `new holder prices since the router started (newest first, UTC):\n${n.map((x) => `  ${new Date(x.at).toISOString().slice(11, 16)}  ${x.line}`).join('\n')}`;
}

/** The models tool's first line when the router runs with --holder-only: it lists only the models this wallet gets its
 * $OREY holder price on, priced at it, since those are the only ones it asks; or that none has one yet. */
/** The status tool's line on a router that asks busy nodes to keep its place (--keep-place): the line orrery doctor
 * shows, with the models its wallet gets a $OREY holder price on, since nodes keep places for holders. */
export function keepPlaceStatusText(s: { keepPlace?: boolean; holderPriceModels?: string[] } | null | undefined): string {
  const l = keepPlaceDoctorLine(s);
  return l ? `keep your place: ${l.detail}` : '';
}

export function holderOnlyModelsHead(models: number, of: number): string {
  const all = `${of} model${of === 1 ? '' : 's'}`;
  if (!models) return `this router asks only the nodes that give this wallet its $OREY holder price (--holder-only), and none of the network's ${all} has one for it yet, so every request is refused`;
  return `this router asks only the nodes that give this wallet its $OREY holder price (--holder-only): ${models} of the network's ${all} ${models === 1 ? 'has' : 'have'} one for it, priced at it:`;
}

/** The models tool's first line when asked for holder_perks: how many of the network's models give this wallet something
 * for holding $OREY, or that none does yet. */
export function holderPerksHead(n: number, total: number): string {
  if (!total) return 'no models on the network right now';
  const models = `${total} model${total === 1 ? '' : 's'}`;
  if (!n) return `none of the ${models} on the network gives this wallet anything for holding $OREY yet: no node gives it a holder price, lets it into a model kept for holders or keeps a slot it takes`;
  return `${n} of ${models} give${n === 1 ? 's' : ''} this wallet something for holding $OREY:`;
}

export function holderSlotsModelText(h: HolderSlotsSeen | undefined): string {
  return holderSlotsNote(h);
}

export function holderModelText(h: { nodes: number; open_to_you: number; opens_at?: string } | undefined): string {
  if (!h || !h.nodes) return '';
  const at = `  \u00b7  open to $OREY holders only at ${h.nodes} node${h.nodes === 1 ? '' : 's'}: `;
  if (h.open_to_you >= h.nodes) return `${at}your wallet gets in`;
  if (h.open_to_you > 0) return `${at}your wallet gets in at ${h.open_to_you}`;
  const opens = h.opens_at ? `; ${h.nodes === 1 ? 'it opens' : 'the first of them opens'} to every wallet at ${utcMinute(h.opens_at)}` : '';
  return `${at}your wallet does not get the holder price there yet${opens}`;
}

/** The ask tool's words on what $OREY did for this answer, from the router's headers: the holder price the node gave this
 * wallet, whether the model is one the node keeps for holders (open to them first, or in its holder hours, until when), how many requests it went ahead of at a busy node, whether
 * it was answered in a slot the node keeps for holders while every other slot was busy, and whether a peer relay full for
 * the day carried it anyway, with what the holder price took off the answer, whether the node let it in past the requests
 * a minute it takes from other wallets, and whether the node was asked first because it tied at the top of the route and
 * its operator holds $OREY. Empty when none of them. */
export function holderAnswerText(h: { get(name: string): string | null }): string {
  const off = Number(h.get('x-orrery-holder-off') ?? 0);
  const said = h.get('x-orrery-holder-saved') ?? '';
  const saved = /^\d+(\.\d+)?$/.test(said) && Number(said) > 0 ? `, $${said} off` : '';
  const held = h.get('x-orrery-holders-only') === '1';
  const firstAt = Date.parse(h.get('x-orrery-holders-first-until') ?? '');
  const early = held && Number.isFinite(firstAt) ? ` in early, while this node is open to $OREY holders first until ${utcMinute(new Date(firstAt).toISOString())}` : '';
  const hoursAt = Date.parse(h.get('x-orrery-holder-hours-until') ?? '');
  const inHours = held && Number.isFinite(hoursAt) ? ` in this node's holder hours, kept for $OREY holders until ${utcMinute(new Date(hoursAt).toISOString())}` : '';
  const ahead = Math.max(0, Math.floor(Number(h.get('x-orrery-ahead') ?? 0)) || 0);
  const lane = h.get('x-orrery-relay-lane') === '1';
  const kept = h.get('x-orrery-kept-slot') === '1';
  const back = h.get('x-orrery-place-resumed') === '1';
  const place = Math.max(0, Math.floor(Number(h.get('x-orrery-place-held') ?? 0)) || 0);
  const tie = h.get('x-orrery-operator-tiebreak') === '1';
  const pastCap = Math.min(100_000, Math.max(0, Math.floor(Number(h.get('x-orrery-past-wallet-cap') ?? 0)) || 0));
  return [off > 0 ? ` at your $OREY holder price (\u2212${off / 100}%${saved})` : '', early || inHours || (held ? ' from a model this node keeps for $OREY holders' : ''), back ? ' straight back into the place this node kept for it since the last step' : '', ahead ? ` ahead of ${ahead} in line at a busy node` : '', kept ? ' in a slot this node keeps for $OREY holders while every other slot was busy' : '', pastCap ? ` past the ${pastCap.toLocaleString('en-US')} request${pastCap === 1 ? '' : 's'} a minute this node takes from other wallets` : '', lane ? ' through a full peer relay that carried it for holding $OREY' : '', place ? ` with its place kept ${place} s for the next step` : '', tie ? ' from a node asked first because it tied at the top of the route and its operator holds $OREY' : ''].filter((x) => x).join(',');
}

/** The ask tool's words for an answer from a node the router asked first because it was in its first week on the network. */
export function newcomerAnswerText(h: { get(name: string): string | null }): string {
  return h.get('x-orrery-newcomer') === '1' ? ', from a node asked first in its first week on the network' : '';
}

/** The ask tool's words for an answer paid in full at a node that lists a $OREY holder price, from the router's headers:
 * the node's top holder discount and what it would have taken off this answer. Empty when the answer had a holder price
 * or the node lists none. */
export function holderCouldText(h: { get(name: string): string | null }): string {
  if (Number(h.get('x-orrery-holder-off') ?? 0) > 0) return '';
  const off = Number(h.get('x-orrery-holder-could-off') ?? '');
  const save = h.get('x-orrery-holder-could-save') ?? '';
  if (!Number.isInteger(off) || off <= 0 || off >= 10_000 || !/^\d+(\.\d+)?$/.test(save) || !(Number(save) > 0)) return '';
  return `; this node charges $OREY holders up to ${off / 100}% less: up to $${save} off this answer`;
}

export function nearStatusText(lan: { nodes: number; only?: boolean; first?: boolean } | null | undefined): string {
  if (!lan || !lan.nodes || lan.only || lan.first) return '';
  return `this network: add :near to the model to ask ${lan.nodes === 1 ? 'that node' : `those ${lan.nodes} nodes`} first for one request; a model none of them serves is still answered by the rest`;
}

/** The status tool's line for what this router's $OREY gets on its own network: the nodes here that give it the holder
 * price, with the discount, so an agent knows where :near will go first, and how many answers here came at it since the
 * router started (`held`). Empty without one. */
export function holderStatusText(lan: { holderHere?: { name: string; off: number }[]; held?: number; saved?: string } | null | undefined): string {
  const line = lanHolderLine(lan?.holderHere);
  const held = lan?.held ? `; ${lan.held} answer${lan.held === 1 ? '' : 's'} here came at it since the router started${lan.saved ? `, $${lan.saved} off` : ''}` : '';
  return line ? `this network: ${line}; :near asks ${lan!.holderHere!.length === 1 ? 'it' : 'them'} first${held}` : '';
}

/** The status tool's line naming the routers met on this network that keep their map of it for $OREY holders and let
 * this router's wallet in. Empty when none did. */
export function holderMapStatusText(peers: { url: string; lanHolderIn?: boolean }[] | undefined): string {
  const line = lanLetInLine(peers ?? []);
  return line ? `this network: ${line}` : '';
}

/** The status tool's line when this computer's clock is too far from its peers' for its $OREY pass (signed with the time,
 * good for two minutes), so an agent can say why relays and room maps stopped treating the wallet as a holder. Empty
 * when the clock is close. */
export function holderPassText(holder: { clock?: { line?: string | null } | null } | null | undefined): string {
  return holder?.clock?.line ? `$OREY pass: ${holder.clock.line}` : '';
}

/** The status tool's line on where this router's wallet stands on $OREY holder prices, in the router's own words
 * (`holder.line` in its status, the sentence its console and `orrery doctor` show): its share of the supply, the best
 * holder price it gets and where, and how much more of the supply gets it the nearest bigger discount. Empty when no
 * node on the map lists holder prices. */
export function holderStandingText(holder: { line?: string | null } | null | undefined): string {
  return holder?.line ? `holder price: ${holder.line}` : '';
}

/** The status tool's line on the models nodes keep for $OREY holders: how many, at how many nodes, and at how many of
 * those this router's wallet gets in. Empty when no node keeps one. */
export function holderModelsStatusText(providers: { holdersOnly?: { models: string[]; youGetIn: boolean } }[] | undefined): string {
  const summary = holderModelsSummary(providers);
  return summary ? `kept for $OREY holders: ${summary}` : '';
}

/** The status tool's line on the nodes on the map open to $OREY holders first: which, until when, and whether this
 * router's wallet gets in at them. Empty when no node is. */
export function holdersFirstStatusText(providers: { name?: string | null; address?: string; holdersFirst?: { until: string; youGetIn: boolean } }[] | undefined): string {
  const summary = holdersFirstSummary(providers);
  return summary ? `open to $OREY holders first: ${summary}` : '';
}

/** The status tool's line on the nodes on the map that keep every model for $OREY holders at set hours of every day:
 * which, at what hours, whether they are in them now, and whether this router's wallet gets in then. Empty when none does. */
export function holderHoursStatusText(providers: Parameters<typeof holderHoursSummary>[0], now = Date.now()): string {
  const summary = holderHoursSummary(providers, now);
  return summary ? `holder hours: ${summary}` : '';
}

/** The status tool's line on the nodes on the map that take more requests a minute from $OREY holders: how many from
 * holders and from others, and at how many this router's wallet gets the higher cap. Empty when no node does. */
export function holderWalletCapStatusText(providers: { name?: string | null; address?: string; walletCap?: { perMinute: number; holders?: number; yours: number } }[] | undefined): string {
  const summary = holderWalletCapSummary(providers);
  return summary ? `more requests a minute for $OREY holders: ${summary}` : '';
}

/** The status tool's lines on the nodes on the router's map that claim an enclave, in the router's own words
 * (/orrery/enclaves): which passed its own check of their hardware report and which were refused and why, then the
 * models a :private prompt can reach on the ones that passed, then the ones whose last verified enclave's claim on chain
 * runs out within a day, then, when there were any, the requests that had to go
 * sealed and found no verified enclave for their model since the router started. Empty from a router older than the route. */
/** The verified enclaves on the router's map whose holder price takes something off for this router's wallet, as
 * /orrery/enclaves gives it on each row (holderOff, in basis points, worked out while routing: no chain read), most off
 * first: "Cinder Vault −35%". Rows not verified, with no holder price or from an older router say nothing. */
export function enclaveHolderPrices(rows: unknown[]): string[] {
  return rows
    .map((r) => (r ?? {}) as { node?: unknown; verified?: unknown; holderOff?: unknown })
    .filter((r) => r.verified === true && typeof r.node === 'string' && r.node !== '' && typeof r.holderOff === 'number' && r.holderOff > 0)
    .sort((a, b) => (b.holderOff as number) - (a.holderOff as number) || String(a.node).localeCompare(String(b.node)))
    .map((r) => `${r.node} \u2212${(r.holderOff as number) / 100}%`);
}

export function enclavesStatusText(e: unknown): string {
  const j = (e ?? {}) as { line?: unknown; rows?: unknown; ending?: { line?: unknown } | null; refused?: { line?: unknown } | null };
  if (typeof j.line !== 'string' || !j.line) return '';
  const rows = Array.isArray(j.rows) ? (j.rows as ({ verified?: unknown; privateModels?: unknown } | null)[]) : [];
  const models = [...new Set(rows.filter((r) => r?.verified === true && Array.isArray(r.privateModels)).flatMap((r) => (r!.privateModels as unknown[]).filter((m): m is string => typeof m === 'string' && m !== '')))];
  const shown = models.slice(0, 8);
  const refused = typeof j.refused?.line === 'string' && j.refused.line ? `\nprivate requests refused: ${j.refused.line}` : '';
  const ending = typeof j.ending?.line === 'string' && j.ending.line ? `\nrunning out: ${j.ending.line}` : '';
  const held = enclaveHolderPrices(rows);
  const holder = held.length ? `\nholder prices inside the seal: ${held.join(', ')}, for this router's wallet's $${TICKER}` : '';
  return `enclaves: ${j.line}${shown.length ? `\nmodels a :private prompt can reach: ${shown.join(', ')}${models.length > shown.length ? ` and ${models.length - shown.length} more` : ''}` : ''}${holder}${ending}${refused}`;
}

/** The status tool's lines on the nodes on the map that take longer prompts or give longer answers to $OREY holders,
 * and whether this router's wallet gets them there; empty when no node does. */
export function holderLimitsStatusText(providers: Parameters<typeof holderRoomSummary>[0]): string {
  const room = holderRoomSummary(providers), longer = holderLongerSummary(providers);
  return [room ? `longer prompts for $OREY holders: ${room}` : '', longer ? `longer answers for $OREY holders: ${longer}` : ''].filter(Boolean).join('\n');
}

export function lanStatusText(lan: { nodes: number; only?: boolean; refused?: number; unsigned?: string[]; shared?: number } | null | undefined): string {
  if (!lan) return '';
  const reach = lan.nodes ? `${lan.nodes} node${lan.nodes === 1 ? '' : 's'} reached directly` : 'no node reached directly yet';
  const keep = lan.only ? '; --lan-only: every request stays here' : lan.nodes ? '; add lan_only (or :lan to the model) to keep a request here' : '; a request kept here would be refused until a node says where it is';
  return `this network: ${reach}${keep}${lan.shared ? `; ${lan.shared} passed on by routers met here` : ''}${lan.refused ? `; ${lan.refused} kept here refused so far` : ''}${lan.unsigned?.length ? `; not followed: ${lan.unsigned.join(', ')} (its beacon was not signed by the node key on its listing)` : ''}`;
}

export function spendText(j: { since: string; by: string; task?: string; rows: SpendRow[]; total: SpendRow; held?: { answers: number; line: string }; holderCould?: { answers: number; line: string }; holdersOnly?: { answers: number; line: string }; firstOpen?: { answers: number; line: string }; ahead?: { answers: number; line: string; atLine?: string }; relayLane?: { answers: number; line: string }; keptSlot?: { answers: number; line: string; atLine?: string }; placeResumed?: { answers: number; line: string; atLine?: string }; holderAsked?: { answers: number; line: string }; private?: { answers: number; line: string }; lan?: { answers: number; line: string }; weights?: { line: string }; privateJobs?: { jobs: number; line: string }; privateJobsOnly?: { jobs: number; withAnswers: number; line: string; sinceLine?: string } }): string {
  const only = j.privateJobsOnly;
  if (!j.total.answers) return only ? `nothing paid${j.task ? ` for ${j.task}` : ''} for jobs kept private in the last ${j.since}${only.jobs ? `; this router's book holds ${only.jobs} private job${only.jobs === 1 ? '' : 's'}` : ''}` : `nothing paid${j.task ? ` for ${j.task}` : ''} in the last ${j.since}`;
  const row = (r: SpendRow) => `${r.key}  ·  ${r.answers.toLocaleString('en-US')} answer${r.answers === 1 ? '' : 's'}  ·  $${r.usd}${typeof r.sealedAnswers === 'number' ? `  ·  ${sealedOfCell(r.answers, r.sealedAnswers)}` : ''}${r.private === true ? '  ·  private' : ''}`;
  return [`${j.task ? `${j.task}, last ${j.since}` : `last ${j.since}, by ${j.by}`}${only ? ', jobs kept private only' : ''}`, ...(j.task ? [] : j.rows.map(row)), row({ ...j.total, key: 'total', private: undefined }), ...(only?.line ? [only.line] : !j.task && j.privateJobs?.line ? [j.privateJobs.line] : []), ...(j.held?.answers ? [j.held.line] : []), ...(j.holderCould?.answers ? [j.holderCould.line] : []), ...(j.holdersOnly?.answers ? [j.holdersOnly.line] : []), ...(j.firstOpen?.answers ? [j.firstOpen.line] : []), ...(j.ahead?.answers ? [j.ahead.line, ...(j.ahead.atLine ? [j.ahead.atLine] : [])] : []), ...(j.keptSlot?.answers ? [j.keptSlot.line, ...(j.keptSlot.atLine ? [j.keptSlot.atLine] : [])] : []), ...(j.placeResumed?.answers ? [j.placeResumed.line, ...(j.placeResumed.atLine ? [j.placeResumed.atLine] : [])] : []), ...(j.holderAsked?.answers ? [j.holderAsked.line] : []), ...(j.relayLane?.answers ? [j.relayLane.line] : []), ...(j.private?.answers ? [j.private.line] : []), ...(only?.sinceLine ? [only.sinceLine] : []), ...(j.weights?.line ? [j.weights.line] : []), ...(j.lan?.answers ? [j.lan.line] : [])].join('\n');
}

/** The type of a base64 image from its first bytes: PNG, JPEG or WebP, as image servers send them; PNG otherwise. */
export const imageType = (b64: string): string => (b64.startsWith('/9j/') ? 'image/jpeg' : b64.startsWith('UklGR') ? 'image/webp' : 'image/png');

/** Answers one JSON-RPC message from an MCP client; null for notifications. */
/** How this MCP server asks: with near, every call an agent makes goes by the near route unless its model names a route;
 * with private, every call goes sealed to an enclave the router verified, or is refused. `paidBy`: the site that carries
 * and pays, when no wallet is behind this. `shelf`: the folder whose files an agent may put into a question unread.
 * `web`: the web pages an agent may ask about unread (`--web`). `kept`: names and numbers stay on this computer, and both
 * the node and the agent read stand-ins (`--keep-names`). */
export type McpOptions = { near?: boolean; private?: boolean; paidBy?: string; shelf?: Shelf; web?: Web; kept?: AgentKeeper; /** The lines somebody keeps about themselves, as they stand now (`--notes`). */ notes?: () => Note[] };

/** The tools that hand the network words of the agent's as they are. With --keep-names they are not offered. */
const AS_WRITTEN = ['agent', 'embed', 'rerank', 'image'];

/** Whether this MCP server sends calls by the near route: --near, or ORRERY_NEAR=1 for clients that set an environment
 * rather than arguments. */
export function mcpNear(argv: string[], env: Record<string, string | undefined>): boolean {
  return argv.includes('--near') || env.ORRERY_NEAR === '1';
}

/** Whether this MCP server keeps every call private: --private, or ORRERY_PRIVATE=1 for clients that set an environment
 * rather than arguments. */
export function mcpPrivate(argv: string[], env: Record<string, string | undefined>): boolean {
  return argv.includes('--private') || env.ORRERY_PRIVATE === '1';
}

/** With --private, the model name a call goes out with: the name with :private last, so the router seals the call to an
 * enclave it verified or refuses it with nothing sent. Null when the name asks for another route (:cheap, :fast,
 * :near), which this server does not send. */
export function privateAsk(model: string): string | null {
  if (parseModel(model, 'privacy').route !== 'privacy') return null;
  return /:priva(te|cy)$/i.test(model) ? model : `${model}:private`;
}

/** What an agent is told when --private turns down a call whose model names another route. */
export const privateRouteRefusal = (model: string) => `this MCP server runs with --private: every call goes sealed to an enclave your router verified, or is refused. ${model} names another route, so nothing was sent; ask again without that suffix`;

/** The sentence --private adds to each tool that asks the network, so an agent reads it before it calls. */
export const PRIVATE_TOOL_LINE = ' This server runs with --private: every call goes sealed to an enclave the router verified, or is refused with nothing sent; a model that names another route (:cheap, :fast) is refused.';

/** The tools as this server lists them: with --private, each tool that asks the network says so. */
export function toolsFor(opts: McpOptions = {}) {
  if (opts.paidBy) return paidByTools(opts.paidBy, opts.shelf, !!opts.kept, !!opts.web, !!opts.notes);
  const mine = opts.kept ? TOOLS.filter((t) => !AS_WRITTEN.includes(t.name)).map((t) => (t.name === 'ask' ? { ...t, description: t.description + KEEP_LINE } : t)) : TOOLS;
  const says = `${opts.shelf ? FILE_LINE : ''}${opts.web ? PAGE_LINE : ''}${opts.notes ? NOTES_LINE : ''}`, inputs = { ...(opts.shelf ? FILE_INPUTS : {}), ...(opts.web ? PAGE_INPUT : {}), ...(opts.notes ? NOTES_INPUT : {}) };
  const tools = !says ? mine : [...mine.map((t) => (t.name === 'ask' ? { ...t, description: t.description + says, inputSchema: { ...t.inputSchema, properties: { ...t.inputSchema.properties, ...inputs } } } : t)), ...(opts.shelf ? [FILES_TOOL, DATES_TOOL, ...(opts.kept ? [SAVE_TOOL] : [])] : [])];
  return opts.private ? tools.map((t) => (['ask', 'agent', 'embed', 'rerank', 'image'].includes(t.name) ? { ...t, description: t.description + PRIVATE_TOOL_LINE } : t)) : tools;
}

/** What a client may tell its model about this server before any tool is called. */
export function aboutThis({ paidBy, shelf, web, kept, notes }: McpOptions): string | null {
  if (!paidBy && !shelf && !web && !kept && !notes) return null;
  return `${paidBy ? `Private answers from open models: a question is sealed on this computer, and ${paidBy} pays without being able to read it. ` : ''}${shelf ? 'When the user wants something from a file you should not see, name it in the "files" of ask rather than reading it yourself, and for something that may be in any of them put "." in its "folder". What is due or coming up in them is in dates, which sends nothing. ' : ''}${web ? 'When the user wants something from a web page, put its address in the "page" of ask: you get the answer without taking in the page. ' : ''}${notes ? 'What this server should know about the user is on this computer, and goes into the questions of ask that it has to do with, without being shown to you. ' : ''}${kept ? `Names and numbers stay on this computer: the model reads stand-ins such as Person A, and so do you.${shelf ? ' When the user needs a text with the real ones in it, write it with the stand-ins and hand it to save. ' : ''}` : ''}`.trim();
}

/** The site behind a router that has no wallet (`orrery router --paid-by`), as its /health names it. Asked when a client lists
 * the tools, and kept for the calls after that. */
const sites = new Map<string, string>();
async function siteBehind(router: string, fetchFn: Fetch): Promise<string | undefined> {
  try {
    const r = await fetchFn(`${router}/health`), { paid_by } = (r.ok ? await r.json() : {}) as { paid_by?: unknown };
    if (typeof paid_by === 'string' && /^[\w.:[\]-]{1,253}$/.test(paid_by)) sites.set(router, paid_by); else sites.delete(router);
  } catch { /* no router answers yet: the tools are listed as for one with a wallet */ }
  return sites.get(router);
}

/** The line under an answer on the weights that gave it, from the router's x-orrery-weights; empty when the node states
 * none for that model. */
export function answeredWeightsLine(h: string | null | undefined): string {
  const w = parseWeightsHeader(h);
  return w ? `\n— weights: ${weightsSay(w)}, as the node states them on its price list` : '';
}

export async function handle(msg: Json, router: string, fetchFn: Fetch, version: string, agent: string | null = null, opts: McpOptions = {}): Promise<Json | null> {
  const id = msg.id;
  if (id === undefined) return null;
  const ok = (result: unknown) => ({ jsonrpc: '2.0', id, result });
  const params = (msg.params ?? {}) as Json;
  switch (msg.method) {
    case 'initialize':
      return ok({ protocolVersion: (params.protocolVersion as string) ?? '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'orrery', version }, ...(aboutThis(opts) ? { instructions: aboutThis(opts) } : {}) });
    case 'ping':
      return ok({});
    case 'tools/list':
      return ok({ tools: toolsFor(opts.paidBy || opts.private ? opts : { ...opts, paidBy: await siteBehind(router, fetchFn) }) });
    case 'tools/call':
      return ok(await call(String(params.name), (params.arguments ?? {}) as Json, router, fetchFn, agent, opts));
    default:
      return { jsonrpc: '2.0', id, error: { code: -32601, message: `method not found: ${String(msg.method)}` } };
  }
}

/** The line a router puts on a refusal for want of a verified enclave: the models a :private prompt can reach now. */
const reachLine = (j: { error?: object }) => {
  const said = (j.error as { privateReach?: unknown } | undefined)?.privateReach;
  return typeof said === 'string' && said ? `\n${said}` : '';
};

async function call(name: string, a: Json, router: string, fetchFn: Fetch, agent: string | null, opts: McpOptions = {}) {
  try {
    const host = opts.paidBy ?? (opts.private ? undefined : sites.get(router));
    if (host) return await paidByCall(name, a, router, fetchFn, host, opts.shelf, opts.kept, opts.web, opts.notes);
    if (name === 'files' && opts.shelf) return text(shelfText(opts.shelf.list()));
    if (name === 'dates' && opts.shelf) return text(await datesIn(a, opts.shelf));
    if (name === 'save' && opts.shelf && opts.kept) return saveCall(a, opts.shelf, opts.kept);
    if (opts.kept && AS_WRITTEN.includes(name)) return text(`this server runs with --keep-names, and ${name} would send your words as they are. ask puts stand-ins in first; nothing was sent`, true);
    if (opts.private && ['ask', 'embed', 'rerank', 'image'].includes(name) && typeof a.model === 'string') {
      const sealedName = privateAsk(a.model);
      if (!sealedName) return text(privateRouteRefusal(a.model), true);
      a = { ...a, model: sealedName };
    }
    if (['ask', 'embed', 'rerank', 'image'].includes(name) && a.task_private === true && !(typeof a.task === 'string' && a.task)) {
      return text('task_private keeps a named job private: give the call a task too, e.g. task: "audit-7"; nothing was sent', true);
    }
    if (name === 'ask') {
      if (typeof a.model !== 'string' || typeof a.prompt !== 'string') return text('ask needs a model and a prompt', true);
      const linked = a.link === true, none = noLinkFor(a, !!opts.kept);
      if (none) return text(none, true);
      if (linked) a = { ...a, prompt: asLinked(a.prompt) };
      const all = asksFolder(a) ? await aboutFolder(a, shelfFor(opts.shelf), opts.kept) : null;
      const read = all ? null : await beside(a, opts.shelf, opts.web);
      if (asksPage(a)) a = unaddressed(a);
      const own = ownLines(a, !all && !read && !linked, opts.notes);
      const veiled = all ? undefined : opts.kept?.ask([String(a.prompt), typeof a.system === 'string' ? a.system : ''], read, own.under);
      // A web page can be of any length, so of a long one the parts closest to the question go.
      const pages = veiled ? veiled.pages : read, fits = pages?.map((p) => (p.web ? pagesWithin(String(a.prompt), [p], LARGEST) : { pages: [p], said: [] })), system = veiled && typeof a.system === 'string' ? veiled.words[1] : a.system, prompt = veiled ? [veiled.words[0] + veiled.under, veiled.note].filter(Boolean).join('\n\n') : `${a.prompt}${own.under}`;
      const messages = all ? all.out(ROUTER_PARTS).messages : [...(typeof system === 'string' ? [{ role: 'system', content: system }] : []), { role: 'user', content: fits ? withPages(String(prompt), fits.flatMap((f) => f.pages)) : prompt }];
      const wallet = walletSaid((messages as { content: unknown }[]).map((m) => m.content), ' Ask again without it.');
      if (wallet) return text(wallet.message, true);
      const headers = callHeaders(a, agent, opts);
      const noSuchNode = await pinNode(a, headers, router, fetchFn);
      if (noSuchNode) return text(noSuchNode, true);
      const send = () => fetchFn(`${router}/v1/chat/completions`, { method: 'POST', headers, body: JSON.stringify({ model: a.model, messages, max_tokens: Number(a.max_tokens ?? 1024), ...(linked ? { signed: true } : {}) }) });
      const { r, j } = await sendPatiently<{ model?: string; signed?: unknown; choices?: { message?: { content?: string }; finish_reason?: string }[]; error?: { code?: string; message?: string } }>(send, headers);
      const task = taskLine(a, r) + agentLine(agent, r);
      if (!r.ok) {
        const rootHint = j.error?.code === 'weights_not_stated' && /:root-[0-9a-f]{8,64}(:|$)/i.test(String(a.model))
          ? await fetchFn(`${router}/orrery/status`).then(async (s) => (s.ok ? rootAskHint(a.model as string, ((await s.json()) as { providers?: Parameters<typeof sameFilesLines>[0] }).providers) : '')).catch(() => '')
          : '';
        return text(`the router could not answer: ${j.error?.message ?? r.status}${reachLine(j)}${j.error?.code === 'holders_only' ? `\n${HOLDERS_ONLY_ASK_HINT}` : ''}${rootHint ? `\n${rootHint}` : ''}${own.line}${task}`, true);
      }
      const said = j.choices?.[0]?.message?.content ?? '', answer = all ? all.answer(said) : veiled ? veiled.back(said) : said;
      // The model ran out of room. A reasoning model thinks first and that counts against the cap, so the whole cap can
      // go before a word of the answer: the agent is told which, instead of handed an empty or half answer in silence.
      const cap = Number(a.max_tokens ?? 1024), ranOut = j.choices?.[0]?.finish_reason === 'length';
      const shown = answer.trim() ? answer : ranOut ? `(no answer: the model used all ${cap} output tokens before it wrote one. A reasoning model thinks first and that counts. Ask again with a larger max_tokens.)` : '(the model returned an empty answer)';
      const cutOff = `${all ? all.under(said) : `${foundIn(read)}${sumsIn(answer, read, String(a.prompt))}${veiled ? veiled.back(quotesIn(said, pages, veiled.words[0])) : quotesIn(said, pages, String(a.prompt))}${(fits ?? []).flatMap((f) => f.said).map((l) => `\n— ${l}`).join('')}`}${answer.trim() && ranOut ? `\n— stopped at max_tokens ${cap}, so the answer is cut off: ask with a larger max_tokens for all of it` : ''}${linked && answer.trim() ? await linkLine(r.headers, [j.model, String(a.model)], String(a.prompt), said, j.signed, messages) : ''}${own.line}${opts.kept ? opts.kept.line(!!opts.shelf) : ''}`;
      // A router with no wallet: a site carried the question and paid.
      const carrier = r.headers.get('x-orrery-paid-by');
      if (carrier) return text(`${shown}\n\n${carriedLines(r, (j as { model?: string }).model, carrier)}${cutOff}`);
      const cost = r.headers.get('x-orrery-cost');
      // What the node asked against what the prices it listed on chain come to: the router paid no more than those.
      const billed = r.headers.get('x-orrery-billed'), listed = r.headers.get('x-orrery-listed');
      const checked = billed === null || listed === null ? ''
        : Number(billed) > Number(listed) ? ` (it asked $${billed}; paid its listed price)`
        : Number(billed) < Number(listed) ? `, under its listed $${listed}` : ', what its listed prices come to';
      // Nodes that failed before this one answered: the router moved on, and a node that does not answer is not paid.
      const skippedN = Number(r.headers.get('x-orrery-skipped') ?? 0);
      const skipped = skippedN > 0 ? `\n— ${skippedN} node${skippedN === 1 ? '' : 's'} failed before this one answered; a node that does not answer is not paid` : '';
      // How soon the answer started, as the router timed it: a node's speed, answer by answer.
      const ttft = Number(r.headers.get('x-orrery-ttft-ms') ?? NaN);
      const started = Number.isFinite(ttft) && ttft >= 0 ? ` in ${ttft < 1000 ? `${Math.round(ttft)} ms` : `${(ttft / 1000).toFixed(1)} s`}` : '';
      // How this answer traveled, from the router's own headers: an agent can tell what the node's host could read.
      const payment = r.headers.get('x-orrery-payment') === 'inside' ? 'payment inside the seal' : 'payment in headers its host can read';
      // A router that sends the whole receipt (x-orrery-privacy) also says the size it was padded to, the IDs dropped and the way it went.
      const receipt = parseReceipt(r.headers.get('x-orrery-privacy'));
      // When the router last checked the enclave this answer was sealed to: it checks each node again at every read of the map.
      const checkedBefore = checkedAgo(r.headers.get('x-orrery-enclave-checked'), Date.now());
      const traveled = receipt ? receiptSentence(receipt, r.headers.get('x-orrery-enclave'), checkedBefore)
        : r.headers.get('x-orrery-sealed') === '1' ? `sealed to a verified enclave (${r.headers.get('x-orrery-enclave') ?? 'enclave'})${checkedBefore ? `, last checked ${checkedBefore} before this answer` : ''}, ${payment}`
        : r.headers.get('x-orrery-wire') === '1' ? `sealed to the node’s own key, ${payment}` : 'as plain JSON inside TLS, which the node’s host can read';
      // A node reached at its address on the router's own network says so, so an agent can see the answer stayed close.
      const here = r.headers.get('x-orrery-lan') === '1' ? ' on this network, at its address there,' : '';
      if (r.headers.get('x-orrery-local') === '1') return text(`${shown}\n\n— answered by the model server on this computer${started}, nothing paid${cutOff}\n— traveled ${traveled}${task}`);
      return text(`${shown}\n\n— answered by ${answeredBy(r)}${here}${started} via route ${r.headers.get('x-orrery-route') ?? 'auto'}, paid $${cost ?? '?'} for this answer${holderAnswerText(r.headers)}${newcomerAnswerText(r.headers)}${holderCouldText(r.headers)}${checked}${skipped}${cutOff}\n— traveled ${traveled}${answeredWeightsLine(r.headers.get('x-orrery-weights'))}${task}${nearDefaultLine(opts, a.model, r.headers.get('x-orrery-route'))}${a.card === true ? cardLine(r.headers.get('x-orrery-card'), r.headers.get('x-orrery-card-none')) : ''}`);
    }
    if (name === 'agent') {
      if (typeof a.job !== 'string' || !a.job.trim()) return text('agent needs a job', true);
      const task = typeof a.task === 'string' && a.task ? a.task : taskName('agent', 'mcp');
      if (!/^[A-Za-z0-9._:\-]{1,64}$/.test(task)) return text('task: letters, digits, . _ : - (at most 64)', true);
      const given = Array.isArray(a.enclave_image) ? a.enclave_image.map(String) : typeof a.enclave_image === 'string' ? a.enclave_image.split(',') : [];
      const images = given.map((h) => h.trim().toLowerCase()).filter(Boolean);
      if (a.enclave_image !== undefined && (!images.length || images.some((h) => !/^[0-9a-f]{32,96}$/.test(h) || /^0+$/.test(h)))) {
        return text('enclave_image takes an enclave image in hex, 32 to 96 characters, as a sealed answer\u2019s receipt names it (x-orrery-enclave-image gives the first 32); give several as a comma list or an array. Nothing was sent', true);
      }
      const priv = a.private === true || images.length > 0 || a.one_enclave === true || !!opts.private;
      const listed = (((await (await fetchFn(`${router}/v1/models`)).json()) as { data?: Listed[] }).data) ?? [];
      const sizes = pickSizes(listed, { ...(typeof a.small === 'string' && a.small ? { small: a.small } : {}), ...(typeof a.big === 'string' && a.big ? { big: a.big } : {}) }, { private: priv });
      if (!sizes) return text(priv ? 'no chat model on this router has a private node yet; the models tool says how many nodes in an enclave this router verified serve each' : 'the router lists no chat model yet; the models tool lists what it has', true);
      const pn = priv ? privateNodes(listed, sizes) : null;
      const refusal = pn?.refusal ?? null;
      if (refusal) return text(refusal.replace(/--(small|big) /g, '$1 '), true);
      const budget = typeof a.budget === 'number' && a.budget > 0 ? String(a.budget) : '0.25';
      const headers: Record<string, string> = { ...(agent ? { 'x-orrery-agent': agent } : {}), ...(opts.near ? { 'x-orrery-route': 'near' } : {}) };
      // A router that refuses the plan (no node for it, a pin no enclave booted) ends the job before any step; the agent
      // gets the router's own reason, not a generic failure.
      const report = await runAgent({ router, job: a.job.trim(), task, budget, models: sizes, private: priv, ...(images.length ? { images } : {}), ...(a.one_enclave === true ? { oneEnclave: true } : {}), headers, fetchFn: fetchFn as unknown as Parameters<typeof runAgent>[0]['fetchFn'] })
        .catch((e: Error & { status?: unknown }) => { if (typeof e.status === 'number') return e; throw e; });
      if (report instanceof Error) return text(`the router refused the plan of the job, so no step was asked and nothing was paid: ${report.message}`, true);
      return text(agentToolText(report, pn?.line ?? ''), !!report.stopped);
    }
    if (name === 'embed') {
      if (typeof a.model !== 'string' || (typeof a.input !== 'string' && !Array.isArray(a.input))) return text('embed needs a model and an input', true);
      const headers = callHeaders(a, agent, opts);
      const noSuchNode = await pinNode(a, headers, router, fetchFn);
      if (noSuchNode) return text(noSuchNode, true);
      const { r, j } = await sendPatiently<{ data?: { embedding: number[] }[]; usage?: { prompt_tokens?: number }; error?: { code?: string; message?: string } }>(() => fetchFn(`${router}/v1/embeddings`, { method: 'POST', headers, body: JSON.stringify({ model: a.model, input: a.input }) }), headers);
      const task = taskLine(a, r) + agentLine(agent, r);
      if (!r.ok) return text(`the router could not answer: ${j.error?.message ?? r.status}${reachLine(j)}${task}`, true);
      const vectors = (j.data ?? []).map((d) => d.embedding);
      return text(`${JSON.stringify(vectors)}\n\n— ${vectors.length} vector${vectors.length === 1 ? '' : 's'} of ${vectors[0]?.length ?? 0} dimensions, ${j.usage?.prompt_tokens ?? '?'} input tokens, paid $${r.headers.get('x-orrery-cost') ?? '?'}, answered by ${answeredBy(r)}${task}`);
    }
    if (name === 'rerank') {
      if (typeof a.model !== 'string' || typeof a.query !== 'string' || !Array.isArray(a.documents) || !a.documents.length) return text('rerank needs a model, a query and a list of documents', true);
      const docs = a.documents.map(String);
      const headers = callHeaders(a, agent, opts);
      const noSuchNode = await pinNode(a, headers, router, fetchFn);
      if (noSuchNode) return text(noSuchNode, true);
      const { r, j } = await sendPatiently<{ results?: { index: number; relevance_score: number }[]; usage?: { total_tokens?: number }; error?: { code?: string; message?: string } }>(() => fetchFn(`${router}/v1/rerank`, { method: 'POST', headers, body: JSON.stringify({ model: a.model, query: a.query, documents: docs, ...(typeof a.top_n === 'number' && a.top_n > 0 ? { top_n: Math.floor(a.top_n) } : {}) }) }), headers);
      const task = taskLine(a, r) + agentLine(agent, r);
      if (!r.ok) return text(`the router could not answer: ${j.error?.message ?? r.status}${reachLine(j)}${task}`, true);
      const rows = (j.results ?? []).map((x, i) => `${i + 1}. [${x.index}] ${x.relevance_score.toFixed(4)}  ${(docs[x.index] ?? '').replace(/\s+/g, ' ').slice(0, 160)}`);
      return text(`${rows.join('\n') || '(no results)'}\n\n— ${rows.length} of ${docs.length} document${docs.length === 1 ? '' : 's'} ranked, ${j.usage?.total_tokens ?? '?'} input tokens, paid $${r.headers.get('x-orrery-cost') ?? '?'}, answered by ${answeredBy(r)}${task}`);
    }
    if (name === 'image') {
      if (typeof a.model !== 'string' || typeof a.prompt !== 'string' || !a.prompt) return text('image needs a model and a prompt', true);
      const n = typeof a.n === 'number' && Number.isFinite(a.n) ? Math.max(1, Math.min(4, Math.floor(a.n))) : 1;
      const headers = callHeaders(a, agent, opts);
      const noSuchNode = await pinNode(a, headers, router, fetchFn);
      if (noSuchNode) return text(noSuchNode, true);
      const { r, j } = await sendPatiently<{ data?: { b64_json?: string }[]; usage?: { input_tokens?: number; output_tokens?: number }; error?: { code?: string; message?: string } }>(() => fetchFn(`${router}/v1/images/generations`, { method: 'POST', headers, body: JSON.stringify({ model: a.model, prompt: a.prompt, n, ...(typeof a.size === 'string' ? { size: a.size } : {}) }) }), headers);
      const task = taskLine(a, r) + agentLine(agent, r);
      if (!r.ok) return text(`the router could not answer: ${j.error?.message ?? r.status}${reachLine(j)}${task}`, true);
      const images = (j.data ?? []).filter((d) => typeof d.b64_json === 'string' && d.b64_json).map((d) => ({ type: 'image', data: d.b64_json!, mimeType: imageType(d.b64_json!) }));
      const said = `— ${images.length} image${images.length === 1 ? '' : 's'}, ${j.usage?.input_tokens ?? '?'} prompt tokens + ${(j.usage?.output_tokens ?? 0).toLocaleString('en-US')} output tokens, paid $${r.headers.get('x-orrery-cost') ?? '?'}, answered by ${answeredBy(r)}${task}`;
      return { content: [...images, { type: 'text', text: said }] };
    }
    if (name === 'book') {
      if (typeof a.model !== 'string' || !a.model) return text('book needs a model', true);
      const r = await fetchFn(`${router}/orrery/book`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: a.model }) });
      const j = (await r.json().catch(() => ({}))) as BookAnswer;
      return text(bookText(j, TICKER), !r.ok);
    }
    if (name === 'quote') {
      if (typeof a.model !== 'string') return text('quote needs a model', true);
      const q = new URLSearchParams({ model: a.model });
      if (typeof a.prompt === 'string') q.set('prompt', a.prompt);
      if (typeof a.text === 'string') q.set('text', a.text);
      if (typeof a.images === 'number') q.set('images', String(a.images));
      if (typeof a.input_tokens === 'number') q.set('in', String(a.input_tokens));
      if (typeof a.output_tokens === 'number') q.set('out', String(a.output_tokens));
      if (typeof a.cached_share === 'number') q.set('cached', String(a.cached_share));
      if (a.lan_only === true) q.set('lan', '1');
      if (a.holder_only === true) q.set('holder_only', '1');
      if (agent) q.set('agent', agent);
      const r = await fetchFn(`${router}/orrery/quote?${q}`);
      const j = (await r.json()) as { text?: string; error?: { message?: string } };
      return r.ok ? text(j.text ?? '') : text(`the router could not quote: ${j.error?.message ?? r.status}`, true);
    }
    if (name === 'models') {
      const r = await fetchFn(`${router}/v1/models`);
      const j = (await r.json()) as { holder_only?: { models: number; of: number }; data?: { id: string; providers: number; files_root?: string; weights?: WeightsSeen & { of: number }; private_providers?: number; lan_providers?: number; lan_names?: string[]; holders_only?: { nodes: number; open_to_you: number; opens_at?: string }; holder_slots?: HolderSlotsSeen; holder_price?: { nodes: number; best_off: number }; holder_listed?: { nodes: number; best_off: number }; holder_max_output?: { nodes: number; up_to: number; others: number; open_to_you: number }; holder_context?: { nodes: number; up_to: number; others: number; open_to_you: number }; holder_hours?: { nodes: number; hours: { from: string; to: string }[]; in_now: number; open_to_you: number }; holder_wallet_cap?: { nodes: number; up_to: number; others: number; open_to_you: number }; context_length?: number; kind?: string; pricing: { prompt_per_million: number; completion_per_million: number; cached_prompt_per_million?: number; per_image?: number; per_million_characters?: number } }[] };
      const usd = (v: number) => `$${v < 0.1 ? v.toFixed(4) : v.toFixed(2)}`;
      const all = j.data ?? [];
      const listed = a.holder_perks === true ? all.filter(givesHolderPerk) : all;
      const rows = listed.map((m) => `${m.id}  ·  ${m.providers} provider${m.providers === 1 ? '' : 's'}  ·  from ${usd(m.pricing.prompt_per_million)} in / ${usd(m.pricing.completion_per_million)} out per million${m.pricing.cached_prompt_per_million !== undefined ? ` · cached in from ${usd(m.pricing.cached_prompt_per_million)}` : ''}${m.context_length ? `  ·  ${m.context_length.toLocaleString('en-US')} context` : ''}${m.private_providers ? `  ·  ${m.private_providers} in an enclave this router verified: add :private to send only there` : ''}${holderModelText(m.holders_only)}${holderSlotsModelText(m.holder_slots)}${holderPriceModelText(m.holder_price)}${holderListedModelText(m.holder_listed)}${holderLongerModelsNote(m.holder_max_output, '  \u00b7  ')}${holderContextModelsNote(m.holder_context, '  \u00b7  ')}${holderHoursModelsNote(m.holder_hours, '  \u00b7  ')}${holderWalletCapModelsNote(m.holder_wallet_cap, '  \u00b7  ')}${m.lan_names?.length ? `  ·  :near asks ${m.lan_names.join(', ')} first` : ''}${m.lan_providers ? `  ·  ${m.lan_providers} on this network, reached directly` : ''}${m.pricing.per_image !== undefined ? `  ·  from ${usd(m.pricing.per_image)} an image` : ''}${m.pricing.per_million_characters !== undefined ? `  ·  from ${usd(m.pricing.per_million_characters)} per million characters` : ''}${m.kind ? `  ·  ${m.kind}: ${m.kind === 'speech' ? 'send it to /v1/audio/speech on your router; its answer is audio' : m.kind === 'image' ? 'use the image tool' : `use the ${m.kind === 'rerank' ? 'rerank' : 'embed'} tool`}` : ''}${m.weights?.stated ? `  ·  ${weightsLine(m.weights, m.providers)}` : ''}${m.files_root ? `  ·  ${filesRootModelText(m.files_root, m.providers)}` : ''}`);
      const noEnclave = rows.length && !all.some((m) => m.private_providers) ? "\n:private: no node serving these runs in an enclave this router verified yet, so a :private ask would be refused. Without :private, each request still goes sealed to the node's own key." : '';
      const wideHead = j.holder_only ? holderOnlyModelsHead(j.holder_only.models, j.holder_only.of) + '\n' : '';
      if (a.holder_perks === true) return text(wideHead + holderPerksHead(rows.length, all.length) + (rows.length ? '\n' + rows.join('\n') + (j.holder_only ? '' : noEnclave) : ''));
      if (j.holder_only) return text(wideHead.trimEnd() + (rows.length ? '\n' + rows.join('\n') : ''));
      return text(rows.length ? rows.join('\n') + noEnclave : 'no models on the network right now');
    }
    if (name === 'peers') {
      if (typeof a.check === 'string' && a.check) {
        if (!/^https?:\/\/\S+$/.test(a.check)) return text('check needs a router address: http(s)://host:port, optionally #<key>', true);
        // That router read once, through the proxy when one is set, as orrery peers --check does.
        const base = a.check.split('#')[0].replace(/\/$/, '');
        const notes = await fetchNode(`${base}/orrery/notes`, { timeoutMs: 5_000 }).then(async (r) => (r.ok ? r.json() : `${r.status}`)).catch((e: Error) => e.message);
        const intros = await fetchNode(`${base}/orrery/peers`, { timeoutMs: 5_000 }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
        const mine = await fetchFn(`${router}/orrery/status`).then(async (r) => (r.ok ? new Set(((await r.json()) as { providers?: { address: string }[] }).providers?.map((p) => p.address) ?? []) : null)).catch(() => null);
        const out = peerCheck(a.check, notes, intros, Date.now(), mine);
        return text(out.lines.join('\n'), !out.ok);
      }
      const r = await fetchFn(`${router}/orrery/status`);
      if (!r.ok) return text(`the router could not say who its peers are: ${r.status}`, true);
      const status = (await r.json()) as Parameters<typeof peersReport>[0] & { holder?: { lane?: boolean } | null };
      if (a.relays === true && a.json === true) return text(JSON.stringify(relayChoicesJson(status.peers ?? [], status.holder?.lane === true, (status as { peerRelays?: string[] }).peerRelays ?? []), null, 2));
      if (a.relays === true) return text(relayChoices(status.peers ?? [], status.holder?.lane === true, (status as { peerRelays?: string[] }).peerRelays ?? []).join('\n'));
      return text(peersReport(status).join('\n'));
    }
    if (name === 'sealed') {
      const since = typeof a.since === 'string' && /^\d+(h|d)$/.test(a.since) ? a.since : '30d';
      const task = typeof a.task === 'string' && /^[A-Za-z0-9._:\-]{1,64}$/.test(a.task) ? a.task : null;
      if (typeof a.task === 'string' && !task) return text('task: the name the job was sent with, letters, digits, . _ : - (at most 64)', true);
      const csv = a.csv === true;
      const r = await fetchFn(`${router}/orrery/sealed?${new URLSearchParams({ since, ...(task ? { task } : {}), ...(csv ? { format: 'csv' } : {}) })}`);
      if (r.status === 404) return text('this router does not list its sealed answers yet: restart it on this orrery-node', true);
      if (!r.ok) return text(`the router could not list its sealed answers: ${r.status}`, true);
      // A router older than the CSV answers with its list; say so rather than hand that over as the file.
      if (csv) return (r.headers.get('content-type') ?? '').startsWith('text/csv') && r.text ? text((await r.text()).trimEnd()) : text('this router does not give its sealed answers as CSV yet: restart it on this orrery-node', true);
      return text(sealedToolText((await r.json()) as Parameters<typeof sealedToolText>[0], since, task ?? undefined));
    }
    if (name === 'spend') {
      const by = typeof a.by === 'string' && ['model', 'provider', 'task', 'agent', 'kind', 'network', 'weights', 'root', 'day'].includes(a.by) ? a.by : 'model';
      const since = typeof a.since === 'string' && /^\d+(h|d)$/.test(a.since) ? a.since : a.holder === true ? '7d' : '24h';
      const task = typeof a.task === 'string' && /^[A-Za-z0-9._:\-]{1,64}$/.test(a.task) ? a.task : null;
      if (typeof a.task === 'string' && !task) return text('task: the name the job was sent with, letters, digits, . _ : - (at most 64)', true);
      const priv = a.private === true;
      const r = await fetchFn(`${router}/orrery/spend?${new URLSearchParams({ since, by, ...(task ? { task } : {}), ...(priv ? { private: '1' } : {}) })}`);
      if (!r.ok) return text(`the router could not say what it spent: ${r.status}`, true);
      const j = (await r.json()) as Parameters<typeof spendText>[0];
      // A router that does not read private jobs alone gives its whole bill; say so rather than pass that off as theirs.
      if (priv && !j.privateJobsOnly) return text('this router does not read its private jobs alone yet: restart it on this orrery-node', true);
      if (priv && !j.privateJobsOnly!.jobs) return text(j.privateJobsOnly!.line);
      // A router that reads every job together cannot say what one job cost alone; say so rather than give them all.
      if (task && j.task !== task) return text(`this router reads every job together, so it cannot say what ${task} cost alone; ask with by: "task" for each job\u2019s row`, true);
      // What holding $OREY did, alone: the router's own lines, or what orrery spend --holder says when there were none.
      if (a.holder === true) {
        const h = (j as { holder?: { line: string; lines: string[] } }).holder;
        const could = (j as { holderCould?: { line: string } }).holderCould?.line ?? '';
        if (h) return text([h.line, ...h.lines, could].filter((l) => l).join('\n'));
        return text(j.total.answers ? [holderNoneLine(since, j.total.answers, task ?? undefined), could].filter((l) => l).join('\n') : `no answers${task ? ` for ${task}` : ''}${priv ? ' of jobs kept private' : ''} in the last ${since}`);
      }
      const rootHint = by === 'root' ? rootSpendHint(j.rows) : '';
      return text([spendText(j), rootHint].filter((l) => l).join('\n'));
    }
    if (name === 'status') {
      const r = await fetchFn(`${router}/orrery/status`);
      const j = (await r.json()) as { heldToday?: { answers: number; usd: string }; couldToday?: { answers: number; usd: string; off: number }; holderNews?: { at: number; line: string }[]; lan?: { nodes: number; only?: boolean; refused?: number; unsigned?: string[]; holderHere?: { name: string; off: number }[]; held?: number; saved?: string } | null; peers?: { url: string; lanHolderIn?: boolean }[]; privacy?: { line: string } | null; holder?: { line?: string | null; clock?: { line?: string | null } | null } | null; spentToday?: string; channels?: { provider: string; spent: string; left: string }[]; providers?: { address: string; name: string | null; modelServer?: string | null; healthMs?: number | null; sealing?: string; redeems?: number; watched?: { checks: number; up: number; since: number; sent?: number; answered?: number; askedSince?: number } | null; observed?: { ok: number; fail: number; broke?: number } | null; answering?: boolean | null; unansweredSince?: number | null; holdersOnly?: { models: string[]; youGetIn: boolean }; holdersFirst?: { until: string; youGetIn: boolean } }[]; proxy?: string | null; proxySeen?: { node: string | null; address: string | null; givenAway: string | null } | null; privateOnly?: boolean; holderOnly?: boolean; keepPlace?: boolean; holderPriceModels?: string[]; agents?: { name: string; cap: string | null; spent: string; answers?: number; left: string | null; models?: string[]; route?: string; weights?: string; blocked?: { model: string; why: string }[] }[] };
      // How requests leave this computer, as the router last checked it from the far side.
      const seen = j.proxySeen;
      const leaving = !j.proxy ? 'no proxy, so nodes see the address this computer’s requests leave from (orrery router --proxy hides it)'
        : !seen?.address ? `through the proxy at ${j.proxy}; no node has said yet what address it sees`
        : seen.givenAway ? `through the proxy at ${j.proxy}, but ${seen.node ?? 'a node'} saw this computer’s own address (${seen.givenAway}); the router sends nothing until it does not`
        : `through the proxy at ${j.proxy}; ${seen.node ?? 'a node'} sees ${seen.address}`;
      const sealing: Record<string, string> = { inside: ', request and payment sealed to it', request: ', request sealed, payment in headers its host can read', plain: ', plain JSON its host can read', withheld: ', nothing sent: its wire key went missing' };
      const ch = (j.channels ?? []).map((c) => `${c.provider.slice(0, 6)}…  spent $${c.spent}, $${c.left} left`);
      const nodes = (j.providers ?? []).filter((p) => p.modelServer === 'up' || p.modelServer === 'down' || p.answering === false).map((p) => `${p.name ?? `${p.address.slice(0, 6)}…`}: ${p.answering === false ? `not answering health checks${typeof p.unansweredSince === 'number' ? ` for ${span(Date.now() - p.unansweredSince)}` : ''}` : `model server ${p.modelServer === 'up' ? `up${typeof p.healthMs === 'number' ? ` (${p.healthMs} ms)` : ''}` : 'down, skipped'}`}${sealing[p.sealing ?? ''] ?? ''}${typeof p.redeems === 'number' ? `, paid out ${p.redeems === 1 ? 'once' : `${p.redeems} times`} on chain` : ''}${watchedText(p.watched) ? `, ${watchedText(p.watched)}` : ''}${(answeredText(p.watched) || answeredText(p.observed)) ? `, ${answeredText(p.watched) || answeredText(p.observed)}` : ''}`);
      const sp = (await fetchFn(`${router}/orrery/spend?since=24h&by=model`).then((x) => (x.ok ? x.json() : null)).catch(() => null)) as { rows?: { key: string; answers: number; usd: string }[]; afterANodeDidNotAnswer?: { answers: number; nodes: number }; finishedByAnotherNode?: number; unanswered?: { requests: number; nodes: number }; speed?: { name: string; answers: number; medianTtftMs: number }[]; bills?: { name: string; checked: number; over: number }[] } | null;
      // How fast each node started answering, timed by this router: nobody reports it.
      const speed = (sp?.speed ?? []).map((s) => `${s.name} ${speedText(s)}`);
      // And each node's bills against the prices it listed on chain: the router pays no more than those prices.
      const billed = (sp?.bills ?? []).filter((b) => b.checked > 0).map((b) => `${b.name} ${billsText(b)}`);
      // Under the spend: answers that came from the next node after another did not answer. That node was signed nothing.
      const skips = sp?.afterANodeDidNotAnswer ? skipNote({ ...sp.afterANodeDidNotAnswer, resumed: sp.finishedByAnotherNode ?? 0 }) : '';
      // And requests no node answered at all: no voucher was signed for them.
      const unanswered = sp?.unanswered ? unansweredNote(sp.unanswered) : '';
      const byModel = (sp?.rows ?? []).map((r) => `${r.key}: ${r.answers} answer${r.answers === 1 ? '' : 's'}, $${r.usd}`);
      // Which enclaves on the map passed this router's own check, as the console's Enclaves panel says it.
      const enclaves = enclavesStatusText(await fetchFn(`${router}/orrery/enclaves`).then((x) => (x.ok ? x.json() : null)).catch(() => null));
      const tk = (await fetchFn(`${router}/orrery/tasks`).then((x) => (x.ok ? x.json() : null)).catch(() => null)) as { tasks?: { name: string; budget: string; spent: string; left: string; answers: number; sealed?: number; private?: boolean; firstAt?: number; privateAt?: number; images?: string[] }[] } | null;
      const tasks = (tk?.tasks ?? []).slice(0, 10).map((t) => `${t.name}: $${t.spent} of $${t.budget} spent, $${t.left} left, ${t.answers} answer${t.answers === 1 ? '' : 's'}${t.sealed ? `, ${t.sealed} of them sealed to an enclave this router verified` : ''}${t.private === true ? `; private, so a step no verified enclave can answer is refused${pinnedStatusPart(t)}` : ''}`);
      const pastPrivate = privateJobsPastList((tk?.tasks ?? []).slice(10), 10);
      const partway = privatePartwayLine(tk?.tasks ?? []);
      // Each agent's day, this server's own agent first. The limit is the router's, set where the router was started.
      const ags = [...(j.agents ?? [])].sort((x, y) => Number(y.name === agent) - Number(x.name === agent));
      const agents = ags.slice(0, 10).map((g) => `${g.name}${g.name === agent ? ' (this one)' : ''}: $${g.spent} spent today${g.cap === null ? ', no limit' : Number(g.left) > 0 ? ` of $${g.cap}, $${g.left} left` : ` of $${g.cap}, nothing left until 00:00 UTC`}${g.models?.length ? `; may use ${g.models.join(', ')}` : ''}${g.route ? `; ${agentRouteText(g.route)}` : ''}${g.weights ? `; ${agentWeightsText(g.weights)}` : ''}${g.blocked?.length ? `; ${agentBlockedText(g.blocked)}` : ''}`);
      const own = agent && !ags.some((g) => g.name === agent) ? `\nthis agent: ${agent}, nothing spent today` : '';
      return text(`spent today: $${j.spentToday ?? '0'}${heldTodayText(j.heldToday) ? `\n${heldTodayText(j.heldToday)}` : ''}${couldTodayText(j.heldToday, j.couldToday) ? `\n${couldTodayText(j.heldToday, j.couldToday)}` : ''}${holderStandingText(j.holder) ? `\n${holderStandingText(j.holder)}` : ''}\nleaving this computer: ${leaving}${j.privacy?.line ? `\nprivacy: ${j.privacy.line}` : ''}${j.privateOnly ? '\nprivate only: every request goes sealed to an enclave this router verified, or not at all' : ''}${enclaves ? `\n${enclaves}` : ''}${j.holderOnly ? '\nholder only: every request asks only the nodes that give this wallet its $OREY holder price, or is refused (x-orrery-holder-only: 0 sends one past it)' : ''}${keepPlaceStatusText(j) ? `\n${keepPlaceStatusText(j)}` : ''}${lanStatusText(j.lan) ? `\n${lanStatusText(j.lan)}` : ''}${nearStatusText(j.lan) ? `\n${nearStatusText(j.lan)}` : ''}${holderStatusText(j.lan) ? `\n${holderStatusText(j.lan)}` : ''}${holderMapStatusText(j.peers) ? `\n${holderMapStatusText(j.peers)}` : ''}${holderModelsStatusText(j.providers) ? `\n${holderModelsStatusText(j.providers)}` : ''}${holdersFirstStatusText(j.providers) ? `\n${holdersFirstStatusText(j.providers)}` : ''}${holderHoursStatusText(j.providers as Parameters<typeof holderHoursStatusText>[0]) ? `\n${holderHoursStatusText(j.providers as Parameters<typeof holderHoursStatusText>[0])}` : ''}${holderWalletCapStatusText(j.providers as Parameters<typeof holderWalletCapStatusText>[0]) ? `\n${holderWalletCapStatusText(j.providers as Parameters<typeof holderWalletCapStatusText>[0])}` : ''}${holderLimitsStatusText(j.providers as Parameters<typeof holderLimitsStatusText>[0]) ? `\n${holderLimitsStatusText(j.providers as Parameters<typeof holderLimitsStatusText>[0])}` : ''}${holderSlotsSummary(j.providers as { name?: string | null; address?: string; holderSlots?: { kept: number; of: number } }[] | undefined) ? `\nslots kept for $OREY holders: ${holderSlotsSummary(j.providers as { name?: string | null; address?: string; holderSlots?: { kept: number; of: number } }[] | undefined)}` : ''}${holderPassText(j.holder) ? `\n${holderPassText(j.holder)}` : ''}${holderNewsText(j.holderNews) ? `\n${holderNewsText(j.holderNews)}` : ''}\n${ch.length ? ch.join('\n') : 'no open channels'}${nodes.length ? `\nnodes:\n${nodes.join('\n')}` : ''}${sameFilesStatusText(j.providers as Parameters<typeof sameFilesStatusText>[0]) ? `\n${sameFilesStatusText(j.providers as Parameters<typeof sameFilesStatusText>[0])}` : ''}${byModel.length ? `\nlast 24h by model:\n${byModel.join('\n')}${skips ? `\n${skips}` : ''}${unanswered ? `\n${unanswered}` : ''}` : ''}${speed.length ? `\nspeed, by this router’s own clock:\n${speed.join('\n')}` : ''}${billed.length ? `\nbills, checked by this router against each node’s listed prices:\n${billed.join('\n')}` : ''}${tasks.length ? `\ntasks:\n${tasks.join('\n')}${jobsListPrivateLine((tk?.tasks ?? []).filter((t) => t.private === true).length, (tk?.tasks ?? []).length, tasks.length) ? `\n${jobsListPrivateLine((tk?.tasks ?? []).filter((t) => t.private === true).length, (tk?.tasks ?? []).length, tasks.length)}` : ''}${pastPrivate ? `\n${pastPrivate}` : ''}${partway ? `\n${partway}` : ''}` : ''}${agents.length ? `\nagents, today (UTC):\n${agents.join('\n')}${agentAnswersLine(ags) ? `\n${agentAnswersLine(ags)}` : ''}` : ''}${own}`);
    }
    return text(`unknown tool ${name}`, true);
  } catch (e) {
    if (e instanceof NotRead) return text(`${e.message}. ${e instanceof NotOpened ? 'No question' : 'Nothing'} was sent`, true);
    // An agent passes this on to its user, so a router that is not running gets the command that starts one.
    const code = (e as { cause?: { code?: string } }).cause?.code;
    if (code === 'ECONNREFUSED' || code === 'ENOTFOUND' || code === 'ECONNRESET' || (e as Error).message === 'fetch failed')
      return text(`no Orrery router is answering at ${router}. Start one with: npx -y orrery-node router --wallet <your keypair.json> (it pays providers from that wallet's USDC). If one runs elsewhere, start orrery mcp with --router <its address>.`, true);
    return text(`the router at ${router} answered with something unexpected: ${(e as Error).message}`, true);
  }
}

/** What ask and embed send alike: how long to wait for a node that is away, the task the call belongs to and its
 * budget, and the caps on what it may cost. */
function callHeaders(a: Json, agent: string | null, opts: McpOptions = {}): Record<string, string> {
  return {
    'content-type': 'application/json',
    // The router's route for a model that names none; a suffix on the model (:cheap, :fast, :lan) still decides.
    ...(opts.near ? { 'x-orrery-route': 'near' } : {}),
    ...(agent ? { 'x-orrery-agent': agent } : {}),
    'x-orrery-patience': patienceOf(a.patience),
    ...(typeof a.task === 'string' && a.task ? { 'x-orrery-task': a.task } : {}),
    ...(typeof a.task_budget === 'number' && a.task_budget > 0 ? { 'x-orrery-task-budget': String(a.task_budget) } : {}),
    ...(a.task_private === true && typeof a.task === 'string' && a.task ? { 'x-orrery-task-private': '1' } : {}),
    ...(typeof a.max_price === 'string' && a.max_price ? { 'x-orrery-max-price': a.max_price } : {}),
    ...(typeof a.max_cost === 'number' && a.max_cost > 0 ? { 'x-orrery-max-cost': String(a.max_cost) } : {}),
    ...(a.lan_only === true ? { 'x-orrery-lan-only': '1' } : {}),
    ...(a.holder_only === true ? { 'x-orrery-holder-only': '1' } : {}),
    ...(a.keep_place === true ? { 'x-orrery-keep-place': '1' } : {}),
    ...(a.card === true ? { 'x-orrery-card': '1' } : {}),
  };
}

/** Staying with one node: an address goes as is; a name is looked up in the router's own list of nodes. Returns what
 * to tell the agent when no node has that name. */
async function pinNode(a: Json, headers: Record<string, string>, router: string, fetchFn: Fetch): Promise<string | null> {
  if (typeof a.node !== 'string' || !a.node.trim()) return null;
  const wanted = a.node.trim();
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(wanted)) {
    headers['x-orrery-provider'] = wanted;
    return null;
  }
  const st = (await (await fetchFn(`${router}/orrery/status`)).json()) as { providers?: { address: string; name?: string | null }[] };
  const listed = st.providers ?? [];
  const hit = listed.find((p) => (p.name ?? '').toLowerCase() === wanted.toLowerCase());
  if (!hit) return `no node named ${wanted} is listed. The router knows: ${listed.map((p) => p.name ?? p.address).join(', ') || 'no nodes yet'}`;
  headers['x-orrery-provider'] = hit.address;
  return null;
}

/** Sends a call. When no node answered within the wait it is sent once more, since a restart can outlast one wait (the
 * seed's takes about 40 s), unless the agent asked not to wait at all. */
async function sendPatiently<T extends { error?: { code?: string } }>(send: () => ReturnType<Fetch>, headers: Record<string, string>) {
  let r = await send();
  let j = (await r.json()) as T;
  if (r.status === 502 && j.error?.code === 'all_failed' && headers['x-orrery-patience'] !== '0') {
    r = await send();
    j = (await r.json()) as T;
  }
  return { r, j };
}

type Answered = Awaited<ReturnType<Fetch>>;

/** Under a task, what it has spent and has left, from the router's own headers: after an answer and after a refusal.
 * A task the router keeps private says so, whichever call marked it. */
function taskLine(a: Json, r: Answered): string {
  const spent = r.headers.get('x-orrery-task-spent'), left = r.headers.get('x-orrery-task-left');
  const priv = r.headers.get('x-orrery-task-private') === '1' ? ' (private)' : '';
  return typeof a.task === 'string' && a.task && spent !== null && left !== null ? `\n— task ${a.task}${priv}: $${spent} spent, $${left} left` : '';
}

/** For an agent with a limit, what it has spent today and has left, from the router's own headers: after an answer
 * and after a refusal. */
function agentLine(agent: string | null, r: Answered): string {
  const spent = r.headers.get('x-orrery-agent-spent'), left = r.headers.get('x-orrery-agent-left');
  if (!agent || spent === null || left === null) return '';
  return `\n— agent ${agent}: $${spent} spent today, ${Number(left) > 0 ? `$${left} left` : 'nothing left until 00:00 UTC'}`;
}

/** Under an answer that went by the near route only because this server runs with --near (the model named no route):
 * a line saying so, so the agent knows how to choose otherwise. Nothing in every other case. */
export function nearDefaultLine(opts: McpOptions, model: unknown, route: string | null): string {
  if (!opts.near || route !== 'near' || (typeof model === 'string' && model.toLowerCase().endsWith(':near'))) return '';
  return '\n— sent by the near route because this server runs with --near; put a route on the model (:cheap, :fast, :lan) to choose another';
}

/** The node that answered, by its name when it has one, from the router's own headers. */
function answeredBy(r: Answered): string {
  const who = r.headers.get('x-orrery-provider'), raw = r.headers.get('x-orrery-provider-name');
  const name = raw ? (() => { try { return decodeURIComponent(raw); } catch { return raw; } })() : null;
  return name && who ? `${name} (${who.slice(0, 6)}…)` : who ? `${who.slice(0, 6)}…` : 'a provider';
}

/** The x-orrery-patience an agent's call carries: its own 0 to 30 seconds, or 30. An agent would rather wait half a
 * minute for a node that is restarting than get an error it has to retry. */
export function patienceOf(p: unknown): string {
  return typeof p === 'number' && p >= 0 && p <= 30 ? String(p) : '30';
}

/** Runs the server on stdin/stdout: one JSON-RPC message per line, as the MCP stdio transport expects. */
export function serveMcp(router: string, version: string, fetchFn: Fetch = fetch as unknown as Fetch, agent: string | null = null, opts: McpOptions = {}) {
  const rl = createInterface({ input: process.stdin });
  rl.on('line', async (line) => {
    if (!line.trim()) return;
    let msg: Json;
    try {
      msg = JSON.parse(line);
    } catch {
      process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } })}\n`);
      return;
    }
    const out = await handle(msg, router.replace(/\/$/, ''), fetchFn, version, agent, opts);
    if (out) process.stdout.write(`${JSON.stringify(out)}\n`);
  });
}
