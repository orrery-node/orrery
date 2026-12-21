import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { renderReceipts } from '../src/agent.ts';
import { AGENT_JOB, AGENT_RUN, AGENT_WAYS } from '../../web/src/lib/private-agents.ts';

// /private's section on giving an agent private inference: every command on it is one the CLI has, each sentence says
// what that command's usage line says, and the run under them is what the CLI's own code prints for that job.
const cli = readFileSync(new URL('../src/cli.ts', import.meta.url), 'utf8');
const usage = (head: string) => cli.split('\n').find((l) => l.trimStart().startsWith(head)) ?? '';

describe('/private on giving an agent private inference', () => {
  it('lists only commands and flags the CLI has, each as its usage line says it', () => {
    assert.deepEqual(AGENT_WAYS.map((w) => w.cmd), ['orrery mcp --private', 'orrery run claude --private', 'orrery agent "<job>" --private', 'orrery agent "<job>" --enclave-image <hex>', 'orrery agent "<job>" --one-enclave', 'orrery tasks --private']);
    const mcp = usage('${CLI} mcp ['), run = usage('${CLI} run claude ['), agent = usage('${CLI} agent "<job>" ['), tasks = usage('${CLI} tasks [');
    assert.match(mcp, /--private \(or ORRERY_PRIVATE=1\) sends every call sealed to an enclave your router verified, or refuses it with nothing sent/);
    assert.match(run, /--private sends every request of it sealed to an enclave the router verified, or refuses it/);
    assert.match(run, /print the job's bill when it exits/);
    assert.match(agent, /--private keeps every step on nodes in an enclave your router checks, and each receipt names it/);
    assert.match(agent, /--enclave-image keeps the plan and every step on enclaves that booted that image .* and stops the job if a step comes back from another/);
    assert.match(agent, /--one-enclave keeps every step on the one enclave that answered the plan, by the key its receipt names, and stops the job if a step comes back from another key/);
    assert.match(tasks, /^\s*\$\{CLI\} tasks \[--private\]/);
    assert.match(tasks, /how many went sealed to an enclave it verified, with the private ones marked/);
    for (const w of AGENT_WAYS) assert.ok(w.does.endsWith('.') && !/[<>]/.test(w.does), w.cmd);
  });

  it('shows the receipts orrery agent --private prints for the rehearsal job, by the CLI\u2019s own code', () => {
    const kind = 'Intel TDX + NVIDIA CC';
    const at = (cost: string) => ({ node: 'Vault Nine', provider: '6tvFpC9hxyMMQvZKUBd55m235nzK1f8HDSAXApgEEAyq', model: 'gpt-oss-120b', cost, enclave: { kind, image: 'c1266f112f6fc892671c22aee4e40336', verdict: 'dev report accepted (local testing)' } });
    const report = {
      task: 'rehearsal-agent-private', private: true,
      plan: { step: null, model: 'gpt-oss-120b', receipt: at('0.000007'), held: true },
      steps: [
        { step: { n: 1, size: 'small', what: 'List what the job needs.' }, model: 'gpt-oss-120b', receipt: at('0.000007'), held: true },
        { step: { n: 2, size: 'big', what: 'Do the work.' }, model: 'gpt-oss-120b', receipt: at('0.000009'), held: true },
        { step: { n: 3, size: 'small', what: 'Check it and sum it up.' }, model: 'gpt-oss-120b', receipt: at('0.000010'), held: true },
      ],
    };
    assert.equal(renderReceipts(report as never), AGENT_RUN);
    assert.equal(AGENT_JOB, 'Write a two-line note on how a request gets paid.');
  });

  it('is on the page after Check it in your code, the run in a block of its own', () => {
    const page = readFileSync(new URL('../../web/src/app/private/page.tsx', import.meta.url), 'utf8');
    const at = page.indexOf('<h2 className="brn__h2">Give an agent private inference</h2>');
    assert.ok(at > page.indexOf('<h2 className="brn__h2">Check it in your code</h2>') && at < page.indexOf('<h2 className="brn__h2">Keep the proof</h2>'));
    assert.ok(page.includes('{AGENT_WAYS.map(({ cmd, does }) => ('));
    assert.ok(page.includes('<pre className="prv__out num">{AGENT_RUN}</pre>'));
    assert.ok(page.includes('a node whose enclave is a software stand-in'));
  });
});
