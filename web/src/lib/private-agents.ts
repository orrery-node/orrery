// /private: giving an agent private inference. Each command is one orrery-node has, and each sentence says what its
// usage line in node/src/cli.ts says. The run under them is what orrery agent --private printed for the rehearsal's
// private job, by the CLI's own code (node/src/agent.ts renderReceipts); node/test/private-agents.test.ts holds the
// commands to the CLI and the run to that code, and the rehearsal checks the run against its own job.

export type AgentWay = { cmd: string; does: string };

export const AGENT_WAYS: AgentWay[] = [
  { cmd: 'orrery mcp --private', does: 'An MCP server for any agent, in front of your router. Every call goes sealed to an enclave your router verified, or is refused with nothing sent, and each answer says in words which enclave it came from.' },
  { cmd: 'orrery run claude --private', does: 'Claude Code on your router as one job. Every request of it goes sealed to an enclave the router verified, or is refused, and the job\u2019s bill is printed when it exits.' },
  { cmd: 'orrery agent "<job>" --private', does: 'A model plans the job in steps and buys each from a small or a big model. Every step stays on nodes in an enclave your router checks, and each step\u2019s receipt names it.' },
  { cmd: 'orrery agent "<job>" --enclave-image <hex>', does: 'The plan and every step go only to enclaves that booted that image. A step that comes back from another stops the job.' },
  { cmd: 'orrery agent "<job>" --one-enclave', does: 'The plan picks one enclave, and every step after it goes only there, by the key on the plan\u2019s receipt. A step that comes back from another key stops the job.' },
  { cmd: 'orrery tasks --private', does: 'The private jobs in your router\u2019s book: what each spent, and how many of its answers went sealed.' },
];

export const AGENT_JOB = 'Write a two-line note on how a request gets paid.';

export const AGENT_RUN = `orrery agent · rehearsal-agent-private · receipts
  plan     Vault Nine  gpt-oss-120b  $0.000007  Intel TDX + NVIDIA CC
  1 small  Vault Nine  gpt-oss-120b  $0.000007  Intel TDX + NVIDIA CC
  2 big    Vault Nine  gpt-oss-120b  $0.000009  Intel TDX + NVIDIA CC
  3 small  Vault Nine  gpt-oss-120b  $0.000010  Intel TDX + NVIDIA CC
  every answer was sealed to an enclave your router checked before the prompt left it
  your router held the job private too: a step no enclave it verified could answer is refused, and nothing is sent
  4 paid answers from 1 node · $0.000033 · each paid from your wallet to the node that served it`;
