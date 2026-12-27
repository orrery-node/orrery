// How each tool asks privately. INTEGRATIONS goes through a router with a wallet: taken from the README and `orrery
// connect`; Codex, Claude Code and the MCP server are also exercised in the rehearsal (node/devtools/e2e.ts). WALLETLESS
// needs nothing: orrerynode.com pays, and every tool in it has been run that way on the live network.
import { FOR_CLAUDE } from '../lib/agents.ts';
import { AGENT_PY, ASK_LINE, FREE_ROUTER, JS_GET, JS_SWAP, PY_SWAP, REVIEW_YML } from '../lib/askline.ts';

export type Integration = { id: string; name: string; kind: string; rehearsed?: boolean; steps: string[]; code: string; lang: string };

export const ROUTER_CMD = 'npx -y orrery-node router --wallet ~/.config/solana/id.json';

export const INTEGRATIONS: Integration[] = [
  {
    id: 'python', name: 'OpenAI Python', kind: 'SDK',
    steps: ['Point the SDK at your router. Any API key works.', 'Add :cheap, :fast, :trusted or :private to a model name to pick the route.'],
    lang: 'python',
    code: `from openai import OpenAI

client = OpenAI(base_url="http://127.0.0.1:7171/v1", api_key="unused")
reply = client.chat.completions.create(
    model="llama-3.3-70b:cheap",
    messages=[{"role": "user", "content": "Hello from the network"}],
)
print(reply.choices[0].message.content)
print(reply.usage)  # tokens, and cost: what this answer cost in USDC`,
  },
  {
    id: 'typescript', name: 'OpenAI TypeScript', kind: 'SDK',
    steps: ['Same client, streaming. The stream ends with the billed usage when you ask for it.'],
    lang: 'ts',
    code: `import OpenAI from 'openai';

const client = new OpenAI({ baseURL: 'http://127.0.0.1:7171/v1', apiKey: 'unused' });
const stream = await client.chat.completions.create({
  model: 'deepseek-v3:fast',
  stream: true,
  stream_options: { include_usage: true },
  messages: [{ role: 'user', content: 'Explain payment channels in two lines' }],
});
for await (const chunk of stream) process.stdout.write(chunk.choices[0]?.delta?.content ?? '');`,
  },
  {
    id: 'curl', name: 'curl', kind: 'HTTP',
    steps: ['Every answer says who served it and what you paid, in headers and in usage.cost.'],
    lang: 'bash',
    code: `curl http://127.0.0.1:7171/v1/chat/completions -i \\
  -H 'content-type: application/json' \\
  -d '{"model":"gpt-oss-120b:cheap","messages":[{"role":"user","content":"hi"}]}'

x-orrery-provider: 76Udba…
x-orrery-route: price
x-orrery-cost: 0.000018`,
  },
  {
    id: 'codex', name: 'Codex CLI', kind: 'Coding agent', rehearsed: true,
    steps: ['One command writes a profile next to your own config and leaves config.toml alone.', 'Codex speaks the Responses API; the router serves it.'],
    lang: 'bash',
    code: `orrery connect codex --write   # writes ~/.codex/orrery.config.toml
codex --profile orrery`,
  },
  {
    id: 'claude-code', name: 'Claude Code', kind: 'Coding agent', rehearsed: true,
    steps: ['Start the router with an alias so Claude Code’s model names are answered by a network model.', 'Then two variables point Claude Code at it.'],
    lang: 'bash',
    code: `orrery router --wallet ~/.config/solana/id.json --alias 'claude-*=gpt-oss-120b'

ANTHROPIC_BASE_URL=http://127.0.0.1:7171 ANTHROPIC_API_KEY=orrery claude`,
  },
  {
    id: 'mcp', name: 'MCP server', kind: 'Agents', rehearsed: true,
    steps: ['Tools for any MCP client: ask, embed, rerank, image, quote, models, status and spend.', 'quote prices a job at every node before the agent spends on it; spend reads back what it cost, by task.'],
    lang: 'bash',
    code: `claude mcp add orrery -- npx -y orrery-node mcp --router http://127.0.0.1:7171

# any other MCP client: run
npx -y orrery-node mcp --router http://127.0.0.1:7171`,
  },
  {
    id: 'cursor', name: 'Cursor', kind: 'Editor',
    steps: ['Cursor sends its own chat through its servers, and those cannot reach an address on your computer. Its agent can still have a private model as a tool.', 'Put this in ~/.cursor/mcp.json.'],
    lang: 'json',
    code: `{
  "mcpServers": {
    "orrery": {
      "command": "npx",
      "args": ["-y", "orrery-node", "mcp", "--router", "http://127.0.0.1:7171"]
    }
  }
}`,
  },
  {
    id: 'continue', name: 'Continue', kind: 'Editor',
    steps: ['A model with provider openai and your router as the base.'],
    lang: 'yaml',
    code: `models:
  - name: Orrery deepseek
    provider: openai
    apiBase: http://127.0.0.1:7171/v1
    apiKey: unused
    model: deepseek-v3`,
  },
  {
    id: 'aider', name: 'Aider', kind: 'Coding agent',
    steps: ['orrery connect aider prints the line: the base, a key, and an openai/ model name your router lists.'],
    lang: 'bash',
    code: `orrery connect aider
OPENAI_API_BASE=http://127.0.0.1:7171/v1 OPENAI_API_KEY=orrery aider --model openai/gpt-oss-120b`,
  },
  {
    id: 'opencode', name: 'opencode', kind: 'Coding agent',
    steps: ['orrery connect opencode prints an opencode.jsonc with your router as an OpenAI-compatible provider.', 'opencode starts on that model; /models lists it.'],
    lang: 'bash',
    code: `orrery connect opencode   # save what it prints as opencode.jsonc
opencode`,
  },
  {
    id: 'open-webui', name: 'Open WebUI', kind: 'Chat app',
    steps: ['Admin → Connections → OpenAI API.', 'Every network model shows up in the model list.'],
    lang: 'text',
    code: `URL:  http://127.0.0.1:7171/v1
Key:  any`,
  },
  {
    id: 'langchain', name: 'LangChain', kind: 'Framework',
    steps: ['ChatOpenAI with the router as base_url.'],
    lang: 'python',
    code: `from langchain_openai import ChatOpenAI

llm = ChatOpenAI(base_url="http://127.0.0.1:7171/v1", api_key="unused", model="qwen3-235b")
print(llm.invoke("Hello from the network").content)`,
  },
];

/** What to type and where: a file, or one of two terminals. */
export type Block = { where: string; lang: string; code: string };
export type Walletless = { id: string; name: string; kind: string; steps: string[]; blocks: Block[]; film?: string };

const GET_ASK: Block = { where: 'Beside your program', lang: 'bash', code: 'curl -sO https://orrerynode.com/ask.py' };
const LEFT_RUNNING: Block = { where: 'In one terminal, left running', lang: 'bash', code: FREE_ROUTER };

export const WALLETLESS: Walletless[] = [
  {
    id: 'python', name: 'Python', kind: 'OpenAI SDK',
    steps: ['One file stands in for the SDK, with nothing to install.', 'Change the import and ask for the model “auto”. Streaming and tool calls come back as before.'],
    blocks: [GET_ASK, { where: 'In your program', lang: 'python', code: PY_SWAP }],
  },
  {
    id: 'agents', name: 'Python agents', kind: 'Agents SDK, LangChain',
    steps: ['The same file has an async client, which is what agent toolkits take. This is the OpenAI Agents SDK.', 'That SDK reports every run to OpenAI unless its tracing is off, so the example turns it off.'],
    blocks: [GET_ASK, { where: 'In your agent', lang: 'python', code: AGENT_PY }],
  },
  {
    id: 'javascript', name: 'JavaScript', kind: 'OpenAI SDK',
    steps: ['You keep the SDK and hand it a fetch that seals. Anthropic’s SDK and Vercel’s take the same option.'],
    blocks: [{ where: 'Beside your program', lang: 'bash', code: JS_GET }, { where: 'In your program', lang: 'js', code: JS_SWAP }],
  },
  {
    id: 'claude', name: 'Claude Code', kind: 'MCP',
    steps: ['One line gives Claude a private model as a tool. It decides when to ask.', 'With --files it can ask about a file without being shown it.'],
    blocks: [{ where: 'In any terminal', lang: 'bash', code: FOR_CLAUDE }],
  },
  {
    id: 'openai-cli', name: 'OpenAI CLI', kind: 'Terminal',
    steps: ['The first line opens the address OpenAI’s tools already know how to use, on this computer only.', 'Name any model. A model on the network answers.'],
    blocks: [LEFT_RUNNING, { where: 'In another', lang: 'bash', code: `export OPENAI_BASE_URL=http://127.0.0.1:7171/v1 OPENAI_API_KEY=orrery
openai responses create --model gpt-4o \\
  --input "Name three things to check before I sign a lease."` }],
    film: 'https://x.com/OrreryNode/status/2136610543989637307',
  },
  {
    id: 'aicommits', name: 'aicommits', kind: 'Git',
    steps: ['It reads your staged change and writes the commit message.', 'If it works for you already, only the address line is new. A long change needs a wallet of your own.'],
    blocks: [LEFT_RUNNING, { where: 'In your repository', lang: 'bash', code: `aicommits config set OPENAI_BASE_URL=http://127.0.0.1:7171/v1
aicommits config set OPENAI_API_KEY=sk-none
aicommits config set OPENAI_MODEL=gpt-4o-mini
aicommits` }],
  },
  {
    id: 'pulls', name: 'GitHub pull requests', kind: 'GitHub Actions',
    steps: ['Each pull request gets a review as a comment. The change is sealed on the runner, and the node that reads it is not told whose repository it is.', 'GitHub gives the step a token of its own, so there is no secret to add. On a pull request from a fork that token can only read, and no comment is written.', 'A change too long for one sealed question is gone through on the runner, and the parts of it closest to the question are what the node reads.'],
    blocks: [{ where: '.github/workflows/private-review.yml', lang: 'yaml', code: REVIEW_YML }],
  },
  {
    id: 'terminal', name: 'No tool at all', kind: 'Terminal',
    steps: ['Ask from the command line. To ask about a text file, end the line with < and its name.'],
    blocks: [{ where: 'In any terminal', lang: 'bash', code: ASK_LINE }],
  },
];
