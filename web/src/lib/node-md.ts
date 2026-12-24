// orrerynode.com/node.md: how to make a computer a node, written for the coding agent its owner hands the job to. The
// agent does the typing; whatever costs money, opens the computer or touches the wallet's key stays with the person.
// Every command here is run as written by the rehearsal, and checked against the CLI by node/test/node-md.test.ts.

const SITE = 'https://orrerynode.com';
const RUN = 'npx -y orrery-node';

/** What a person says to their agent. */
export const AGENT_LINE = `Read ${SITE}/node.md and make this computer an Orrery node`;

/** The release from which one command does it all, without a public address. */
export const JOIN_FROM = '1.15.0';

const sh = (...lines: string[]) => ['```sh', ...lines, '```'].join('\n');

export const NODE_MD = `# Make this computer a node on Orrery

Orrery is a private AI inference network on Solana. A node serves the AI models this computer already runs, and is paid in USDC for every answer, straight to its own wallet. The program takes 0%.

This page is for a coding agent with a terminal. Go through it from top to bottom. Every command comes from the npm package \`orrery-node\`, whose source is at https://github.com/orrery-node/orrery. It needs Node.js 22 or later.

## Ask your person first

1. Is this computer theirs to use for this? A computer that belongs to a company or a school needs that owner's permission. If they are not sure, stop here.
2. What should the node be called? Everyone can see the name.
3. Will they send about 0.015 SOL, once, to a new wallet on this computer? It pays for the listing on Solana and the fees of the first payouts. They send it. You never do. Orrery pays this for the next nodes, and then nothing is sent: the command itself puts the node on Solana under its name, so have their yes to that before you run it.

## Rules

- \`~/.orrery/wallet.json\` is the key to that wallet. Do not open it, print it, copy it or put it in a message. The wallet's address is public, and you get it with \`${RUN} wallet address\`.
- Do not install a model server, download a model, open a port or change a firewall unless your person says yes to that one thing.
- Nothing here needs sudo.
- Do not promise an income. What a node earns depends on who asks it.
- When a command fails, it says why and what to do. Tell your person that line before you try anything else.

## 1. See which release you get

${sh(`${RUN} --version`)}

${JOIN_FROM} or later: go to 2. Earlier: go to 3.

The node finds Ollama, LM Studio, vLLM, llama.cpp or SGLang on this computer by itself. If there is none, it says so: ask your person which one they want, and wait for the answer.

## 2. From ${JOIN_FROM}: one command

${sh(`${RUN} join --name "<name>" --paid-by orrerynode.com`)}

It keeps running, so start it in the background and read what it prints.

- It finds the models, makes the wallet and finds a way in. No port to open, no domain, no certificate.
- When Ollama is open and has no model in it yet, it names one that fits this computer and how much there is to download. Ask your person about that model. After their yes, run the same command with \`--yes\` and it downloads the model and goes on.
- It prints the wallet's address and how much SOL to send. Show your person both, exactly as printed. The moment the SOL arrives the node is listed on Solana, so tell them that sending it is their yes. \`--paid-by\` asks orrerynode.com to pay for the listing instead: while it still pays for new nodes, the command says that it did and there is nothing to send.
- When it prints \`listed on Solana\`, the node is up. Go to 4.

The node stops when this command stops. If your person wants it on after a restart too, stop the command and run:

${sh(`${RUN} join --always-on`)}

\`${RUN} join --always-on off\` ends that. No administrator rights are needed on a Mac, Linux or Windows. A computer that goes to sleep stops answering: tell your person to turn sleep off in the power settings.

## 3. Before ${JOIN_FROM}: the node needs an address

Routers have to reach the node at an HTTPS address that stays the same. If this computer has none, stop here and tell your person that ${JOIN_FROM} needs none.

${sh(`${RUN} wallet new`, `${RUN} provider init --name "<name>" --public-url <https address>`, `${RUN} provider start --config provider.json`)}

The last one keeps running: start it in the background. Then see whether the address opens from outside:

${sh(`curl -s ${SITE}/api/outside -H 'content-type: application/json' -d '{"address":"<https address>"}'`)}

\`ok\` says whether it does, and \`text\` says what to change if it does not. Once it does, show your person the wallet's address and ask them to send 0.015 SOL to it. When it is there, ask once more, because this is the step that spends it:

${sh(`${RUN} provider register --config provider.json --fund-key`, `${RUN} provider check --config provider.json`)}

\`provider check\` exits 0 when the node is ready to earn, and otherwise says what is missing.

## 4. The first paid answer

${sh(`curl -s ${SITE}/api/first -H 'content-type: application/json' -d '{"node":"<wallet address>"}'`)}

The demo on orrerynode.com asks the node one question and pays the price the node set. This can take a minute. Tell your person \`text\` word for word. After an answer the node can be asked this way again in ten minutes, and after a miss in one.

## 5. What to leave your person with

- The node's own page: ${SITE}/address/<wallet address>
- Every node, live: ${SITE}/run
- What it has earned: \`${RUN} provider status --config <provider.json>\`. \`join\` keeps that file at \`~/.orrery/provider.json\`.
- How to get the money out: \`${RUN} withdraw --to <an address of theirs>\`. It sends what the node earned to the wallet they use, and it cannot be taken back, so they read the address and type this one themselves.
- How to stop it: end the command that runs it.
- How to leave for good: \`${RUN} leave\`. The node goes off the list on Solana, finishes its answers, and what is still owed to it is paid to its wallet.
- They should back up \`~/.orrery/wallet.json\` themselves. What the node earns is paid to it, and there is no other copy.
`;
