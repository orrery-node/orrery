/** The one line that asks from a terminal with nothing set up, and the first release that has it. */
export const ASK_FROM = '1.17.0';
export const ASK_LINE = 'npx -y orrery-node ask --paid-by orrerynode.com "How do I ask for a raise?"';
/** What a website's own page needs for a question box of its own, and the first release with `orrery desk` behind it. */
export const DESK_FROM = '1.17.0';
export const DESK_HTML = `<script type="module" src="https://desk.example.com/ask.js"></script>
<orrery-ask></orrery-ask>`;
/** The same question from Python: one file (public/ask.py), and nothing to install. */
export const PY_LINE = `curl -sO https://orrerynode.com/ask.py
python3 ask.py "How do I ask for a raise?"`;
export const PY_CODE = `from ask import ask

answer = ask("What should I check before I sign a lease?")
print(answer.text, answer.node, answer.cost)`;
/** A program written for openai's client, with its import changed. */
export const PY_IMPORT = 'from ask import OpenAI', PY_IMPORT_WAS = 'from openai import OpenAI';
export const PY_SWAP = `${PY_IMPORT}  # was: ${PY_IMPORT_WAS}

client = OpenAI()
answer = client.chat.completions.create(model="auto", messages=[
    {"role": "user", "content": "Rewrite this so it sounds calm: ..."},
])
print(answer.choices[0].message.content, answer.node)`;
/** A JavaScript program written for OpenAI's SDK, which it keeps: the package seals each request inside the program. */
export const JS_GET = 'npm install orrery-node';
export const JS_SWAP = `import OpenAI from 'openai';
import { sealedFetch } from 'orrery-node';

// was: const ai = new OpenAI();
const ai = new OpenAI({
  apiKey: 'none',
  fetch: sealedFetch('orrerynode.com', { model: 'auto' }),
});`;
/** The same file under an agent toolkit that takes openai's async client. */
export const AGENT_PY = `from agents import Agent, OpenAIChatCompletionsModel, set_tracing_disabled
from ask import AsyncOpenAI

set_tracing_disabled(True)
model = OpenAIChatCompletionsModel(model="auto", openai_client=AsyncOpenAI())
agent = Agent(name="Reader", instructions="Read the lease with your tools.", model=model)`;
/** The address AI tools already know, opened with no wallet: orrerynode.com pays, whatever model a tool names. */
export const FREE_ROUTER = 'npx -y orrery-node router --paid-by orrerynode.com --model auto';
/** A review under every pull request: one step, and the token GitHub gives it. .github/workflows/private-review.yml */
export const REVIEW_YML = `name: private review
on: pull_request
permissions: { contents: read, pull-requests: write }
jobs:
  review:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    continue-on-error: true
    steps:
      - run: >
          gh pr diff $PR
          | npx -y orrery-node ask --paid-by orrerynode.com
          "Review this change. What breaks if a step fails? Two sentences."
          | gh pr comment $PR --body-file -
        env:
          PR: \${{ github.event.number }}
          GH_REPO: \${{ github.repository }}
          GH_TOKEN: \${{ github.token }}`;
