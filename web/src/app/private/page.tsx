import type { Metadata } from 'next';
import Link from 'next/link';
import { Mark } from '@/components/Mark';
import Elsewhere from '@/components/Elsewhere';
import { CopyButton } from '@/components/parts';
import { NAME, PROGRAM_ID } from '@/brand';
import { privateState } from '@/lib/private';
import { claimsAt, claimUntil, enclaveImages, imagesCommand, modelsShort, privateModels } from '@/lib/private-claims';
import { PRIVATE_CHECKS, checksHeading } from '@/lib/private-checks';
import { BETWEEN_READS, LAST_ONE, LET_GO } from '@/lib/private-letgo';
import { AGENT_SAYS, NODE_BACK, NODE_QUIET, NODE_SAYS, RECEIPT } from '@/lib/private-receipt';
import { FRESH_CMD, FRESH_HEADER, FRESH_REFUSED, FRESH_SECS } from '@/lib/private-fresh';
import { CLOCK } from '@/lib/private-clock';
import { LOCK, LOCK_CMD } from '@/lib/private-lock';
import { CARRY, CARRY_KINDS, CARRY_LISTED, CARRY_NOTE, CARRY_REFUSED, CARRY_SEALED, CARRY_WORDS } from '@/lib/private-carry';
import { SERVE_CHECK, SERVE_CONFIG, SERVE_ROWS, SERVE_SAYS } from '@/lib/private-serve';
import { EARNED_CMD, EARNED_CONSOLE, EARNED_HELD_NOTE, EARNED_HELD_SAYS, EARNED_NOTE, EARNED_OUT, EARNED_SAYS } from '@/lib/private-earned';
import { STEPS_NOTE, privateSteps } from '@/lib/private-releases';
import { OFFLINE_CMD, OFFLINE_NOTE } from '@/lib/private-offline';
import { PROOF, PROOF_NOTE } from '@/lib/private-proof';
import { REFUSALS, REFUSALS_NOTE } from '@/lib/private-refusals';
import { IN_CODE, IN_CODE_FORMATS, IN_CODE_KINDS, IN_CODE_LOCAL, IN_CODE_NOTE } from '@/lib/private-in-code';
import { BROKE_IN } from '@/lib/vault';
import { AGENT_JOB, AGENT_RUN, AGENT_WAYS } from '@/lib/private-agents';
import { KEPT, KEPT_NODE_SAYS, KEPT_NOTE, KEPT_OWNER, KEPT_ROUTER_SAYS } from '@/lib/private-kept';
import { PAY_ENDS, PAY_NODE_SAYS, PAY_NOTE, PAY_ROUTER_SAYS, PAY_SAYS_NOTE } from '@/lib/private-payment';
import { CONSOLE_NODE_SAYS, CONSOLE_ROUTER_SAYS, CONSOLES_NOTE, NODE_MARKS } from '@/lib/private-consoles';
import '../docs/docs.css';
import '../prices/prices.css';
import '../burn/burn.css';
import './private.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: `Private AI you can check — ${NAME}`,
  description: `Prompts sealed to a hardware enclave, and a router that checks the enclave itself: who can read what on ${NAME}, and the ${PRIVATE_CHECKS.length} checks before a prompt leaves your computer.`,
};

const WHO: [string, string, string, 'no' | 'yes' | 'part'][] = [
  ['You', 'Your computer writes the prompt and reads the answer.', 'everything', 'yes'],
  ['The network in between', 'TLS, and inside it a box encrypted to the enclave’s key.', 'ciphertext', 'no'],
  ['The node’s operator', 'Hosts the machine. In an enclave that booted an image you know, the key is out of the host’s reach.', 'ciphertext', 'no'],
  ['The enclave', 'Decrypts inside CPU-protected memory, runs the model, encrypts the answer back to you.', 'the prompt, in memory only', 'part'],
  ['The model server', 'Answers the prompt the enclave opened. On a private node it runs in the same confidential VM; orrery provider check fails a node whose model server is on another machine.', 'the prompt, inside the enclave', 'part'],
  [`${NAME}`, 'Runs no server on the path. There is nothing here to send a prompt to.', 'nothing', 'no'],
  ['Solana', 'Deposits, signed totals, and the enclave’s claim: image hash and key.', 'payments, no content', 'no'],
];


const CMD = 'orrery enclave verify --report report.bin --vcek vcek.der';

export default async function Private() {
  const p = claimsAt(await privateState());
  const images = enclaveImages(p.claims);
  const holdCmd = imagesCommand(images);
  const models = privateModels(p.claims);
  return (
    <div className="docs pcp brn prv">
      <header className="d-nav">
        <Link href="/" className="nav__brand">
          <Mark id="private" />
          <span className="grad">{NAME}</span>
        </Link>
        <span className="d-nav__here">Private</span>
        <nav className="d-nav__links" aria-label="Pages">
          <Link href="/network">Network</Link>
          <Link href="/try">Try it</Link>
          <Link href="/prices">Prices</Link>
          <Link href="/burn">Burn</Link>
          <Link href="/docs">Docs</Link>
        </nav>
        <Link href="/" className="d-nav__back">Back to the network</Link>
        <Elsewhere />
        <Link href="/docs#install" className="pill d-nav__cta">Install</Link>
      </header>
      <main className="pcp__main">
        <p className="pcp__live">
          <span className="cap"><i aria-hidden="true" /> Read from Solana mainnet</span>
          <span className="num">
            {p.checked ? `${p.nodes} ${p.nodes === 1 ? 'node' : 'nodes'} · ${p.claims.length} with an enclave claim · at ${p.at.slice(11, 16)} UTC` : 'the chain could not be read just now'} · program{' '}
            <a href={`https://solscan.io/account/${PROGRAM_ID}`} target="_blank" rel="noopener noreferrer">{PROGRAM_ID.slice(0, 4)}…{PROGRAM_ID.slice(-4)}</a>
          </span>
        </p>
        <h1>
          <span className="lead">Private, and you can check.</span> Your computer verifies the chip before a prompt leaves it.
        </h1>
        <p className="d-lead">
          Add <code>:private</code> to a model name and your router only uses nodes running inside a hardware enclave. It verifies the enclave itself, against the chip maker’s roots, then encrypts the prompt to a key that never leaves it. No attestation service is asked, and nobody has to be believed. <Link href="/onchain">What goes on Solana, and what never does</Link>
        </p>

        <p className="brn__stage"><b>Where this stands.</b> The built-in verifier covers AMD SEV-SNP and Intel TDX as of orrery-node 0.1.9, each run against a real report from that hardware. Since 0.1.11 it reads the chip makers’ revocation lists, and since 0.1.13 it reads Intel’s signed patch-level list and refuses out-of-date platforms, and holds an AMD report’s firmware level to the one its chip key was issued for, with a minimum you can set. Nodes with a verified enclave appear below as operators list them.</p>

        <h2 className="brn__h2">Who can read your prompt</h2>
        <div className="brn__wrap">
          <table className="prv__who">
            <thead><tr><th>who</th><th>what they hold</th><th>what they can read</th></tr></thead>
            <tbody>
              {WHO.map(([who, holds, reads, k]) => (
                <tr key={who}><td>{who}</td><td>{holds}</td><td><span className={`prv__tag prv__tag--${k}`}>{reads}</span></td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="prv__fail">orrerynode.com, where you can ask without installing anything, carries boxes too. We <Link href="/vault">broke into it and searched its memory</Link> with {BROKE_IN.asked} questions on their way, and found none of them. What leaves your browser you can <Link href="/heard">see for yourself</Link>, here and on any other AI&rsquo;s page. And it may send to no other address than this one: <Link href="/leak">try to leak something</Link>.</p>

        <h2 className="brn__h2">{checksHeading()}</h2>
        <ol className="prv__checks">
          {PRIVATE_CHECKS.map(({ title, text }, i) => (
            <li key={title}><span className="num">{i + 1}</span><div><h3>{title}</h3><p>{text}</p></div></li>
          ))}
        </ol>
        <p className="prv__fail">If any check fails, the request stops before the prompt is sent, and the router says which one.</p>

        <h2 className="brn__h2">When a node stops passing</h2>
        <p className="prv__fail">A router does not check an enclave once and trust it from then on. It checks every node again each time it reads the map, and stops sealing prompts to one that fails.</p>
        <div className="brn__wrap">
          <table className="prv__who prv__letgo">
            <thead><tr><th>what happens</th><th>your router stops sealing to it</th><th>its log says</th></tr></thead>
            <tbody>
              {LET_GO.map(({ when, stops, says }) => (
                <tr key={when}><td>{when}</td><td>{stops}</td><td><code className="prv__says">{says}</code></td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="prv__fail">When the last one goes it says so (<code className="prv__says">{LAST_ONE}</code>) and sends nothing in the clear instead.</p>
        <p className="prv__fail">{BETWEEN_READS}</p>

        <h2 className="brn__h2">What a sealed answer tells you</h2>
        <p className="prv__fail">Every answer your router seals to an enclave says which enclave it ran in and when your router last checked it. You can read it on the answer, in a streamed answer&apos;s receipt, and in your router&apos;s log.</p>
        <div className="brn__wrap">
          <table className="prv__who prv__letgo">
            <thead><tr><th>where</th><th>what it says</th></tr></thead>
            <tbody>
              {RECEIPT.map(({ where, says }) => (
                <tr key={where}><td><code className="prv__says">{where}</code></td><td>{says}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="prv__fail">An agent on <code>orrery mcp</code> gets it in words under the answer:</p>
        <pre className="prv__out num">{AGENT_SAYS}</pre>
        <p className="prv__fail">The other side sees it too. On a node in an enclave, <code>orrery provider status</code> counts how often routers read its hardware report:</p>
        <pre className="prv__out num">{NODE_SAYS}</pre>
        <p className="prv__fail">And when routers stop reading it for as long as they wait before they stop sealing there, the node&apos;s log says so, once, then again when reads come back:</p>
        <pre className="prv__out prv__out--wrap num">{`${NODE_QUIET}\n\n${NODE_BACK}`}</pre>

        <h2 className="brn__h2">Check it in your code</h2>
        <p className="prv__fail">{IN_CODE_NOTE}</p>
        <pre className="prv__out num">{IN_CODE}</pre>
        <p className="prv__fail">{IN_CODE_FORMATS}</p>
        <p className="prv__fail">{IN_CODE_KINDS}</p>
        <p className="prv__fail">{IN_CODE_LOCAL}</p>

        <h2 className="brn__h2">Give an agent private inference</h2>
        <p className="prv__fail">An agent sends far more than one prompt: the files it reads, the notes it keeps, every step of a job. Each of these keeps all of it sealed to enclaves your router checked itself. To keep a file from the agent too, <Link href="/agents">let it ask by name</Link>.</p>
        <div className="brn__wrap">
          <table className="prv__who prv__letgo">
            <thead><tr><th>command</th><th>what it does</th></tr></thead>
            <tbody>
              {AGENT_WAYS.map(({ cmd, does }) => (
                <tr key={cmd}><td><code>{cmd}</code></td><td>{does}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="prv__fail">The receipts <code>orrery agent --private</code> printed in the rehearsal, for the job &ldquo;{AGENT_JOB}&rdquo;, the plan and three steps on a node whose enclave is a software stand-in:</p>
        <pre className="prv__out num">{AGENT_RUN}</pre>

        <h2 className="brn__h2">Keep the proof</h2>
        <p className="prv__fail">{PROOF_NOTE}</p>
        <div className="brn__wrap">
          <table className="prv__who prv__letgo">
            <thead><tr><th>command</th><th>what it reads back</th></tr></thead>
            <tbody>
              {PROOF.map(({ cmd, does }) => (
                <tr key={cmd}><td><code>{cmd}</code></td><td>{does}</td></tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 className="brn__h2">Ask for a more recent check</h2>
        <p className="prv__fail">Your router checks every enclave each time it reads the map, a minute apart at the default, and seals nothing on a check older than five reads. A request can ask for more: with <code>{FRESH_HEADER}</code> it goes sealed, as <code>:private</code> does, and only to an enclave your router checked in the last {FRESH_SECS} seconds.</p>
        <div className="installbar prv__bar">
          <code className="num"><span>$</span> {FRESH_CMD}</code>
          <CopyButton text={FRESH_CMD} />
        </div>
        <p className="prv__fail">When none was, nothing is sent, and the refusal names the enclave checked most recently. From the rehearsal, a request asking for 10 seconds:</p>
        <pre className="prv__out prv__out--wrap num">{FRESH_REFUSED}</pre>

        <h2 className="brn__h2">How recent every check is</h2>
        <div className="brn__wrap">
          <table className="prv__who prv__letgo">
            <thead><tr><th>what</th><th>when</th></tr></thead>
            <tbody>
              {CLOCK.map(({ what, when }) => (
                <tr key={what}><td>{what}</td><td>{when}</td></tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 className="brn__h2">Keep your router private</h2>
        <p className="prv__fail">A request goes sealed when it asks: <code>:private</code> on the model, or a header. These switches make your router seal without being asked, for every request or for one agent, and only to the enclaves you choose.</p>
        <div className="brn__wrap">
          <table className="prv__who prv__letgo">
            <thead><tr><th>switch</th><th>what your router does</th></tr></thead>
            <tbody>
              {LOCK.map(({ flag, does }) => (
                <tr key={flag}><td><code>{flag}</code></td><td>{does}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="installbar prv__bar">
          <code className="num"><span>$</span> {LOCK_CMD}</code>
          <CopyButton text={LOCK_CMD} />
        </div>

        <h2 className="brn__h2">Seal by what a request carries</h2>
        <p className="prv__fail">Without <code>:private</code> on it, a request can still go sealed because of what is in it. Start your router with either of these:</p>
        <div className="brn__wrap">
          <table className="prv__who prv__letgo">
            <thead><tr><th>flag</th><th>what goes sealed</th></tr></thead>
            <tbody>
              {CARRY.map(({ flag, env, does }) => (
                <tr key={flag}><td><code>{flag}</code><br /><code className="prv__says">{env}</code></td><td>{does}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="prv__fail">The secrets it looks for: {CARRY_KINDS.join(', ')}. A list for <code>--seal-words</code>, from the rehearsal:</p>
        <pre className="prv__out num">{CARRY_WORDS}</pre>
        <p className="prv__fail">{CARRY_NOTE} What it said in the rehearsal, for a key, for a private key when no enclave served the model, and for line 2 of that list:</p>
        <pre className="prv__out prv__out--wrap num">{`${CARRY_SEALED}\n\n${CARRY_REFUSED}\n\n${CARRY_LISTED}`}</pre>

        <h2 className="brn__h2">When nothing can be sealed</h2>
        <p className="prv__fail">{REFUSALS_NOTE}</p>
        <div className="brn__wrap">
          <table className="prv__who prv__letgo">
            <thead><tr><th>when</th><th>what comes back</th><th>what comes with it</th></tr></thead>
            <tbody>
              {REFUSALS.map(({ when, back, says }) => (
                <tr key={when}><td>{when}</td><td><code>{back}</code></td><td>{says}</td></tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 className="brn__h2">Through a crash or a cut file</h2>
        <p className="prv__fail">{KEPT_NOTE}</p>
        <div className="brn__wrap">
          <table className="prv__who prv__letgo">
            <thead><tr><th>file</th><th>what it holds</th><th>if it is cut off</th></tr></thead>
            <tbody>
              {KEPT.map(({ file, whose, holds, cut }) => (
                <tr key={file}><td><code>{file}</code><br /><span className="prv__says">{whose}</span></td><td>{holds}</td><td>{cut}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="prv__fail">{KEPT_OWNER} What each says, from the rehearsal, with the paths a router keeps by default and the dataDir set below: a router started on a pins.json cut off mid-write, and a node whose enclave.key had lost its last 24 characters.</p>
        <pre className="prv__out prv__out--wrap num">{`${KEPT_ROUTER_SAYS}\n\n${KEPT_NODE_SAYS}`}</pre>

        <h2 className="brn__h2">Serve sealed prompts</h2>
        <p className="prv__fail">On the other side, a provider runs its node and its model server in one confidential VM. These are the lines in its provider.json that make the node take sealed prompts and keep taking them:</p>
        <pre className="prv__out num">{SERVE_CONFIG}</pre>
        <div className="brn__wrap">
          <table className="prv__who prv__letgo">
            <thead><tr><th>setting</th><th>what the node does</th></tr></thead>
            <tbody>
              {SERVE_ROWS.map(({ key, does }) => (
                <tr key={key}><td><code>{key}</code></td><td>{does}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="prv__fail">Before it earns, the node checks each of them itself, where its sealed prompts go and where its enclave key is kept:</p>
        <div className="installbar prv__bar">
          <code className="num"><span>$</span> {SERVE_CHECK}</code>
          <CopyButton text={SERVE_CHECK} />
        </div>
        <pre className="prv__out prv__out--wrap num">{SERVE_SAYS}</pre>

        <h2 className="brn__h2">Keep payment inside the seal</h2>
        <p className="prv__fail">{PAY_NOTE}</p>
        <div className="brn__wrap">
          <table className="prv__who prv__letgo">
            <thead><tr><th>where</th><th>what to set</th><th>what it does</th></tr></thead>
            <tbody>
              {PAY_ENDS.map(({ where, set, does }) => (
                <tr key={where}><td>{where}</td><td><code>{set}</code></td><td>{does}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="prv__fail">{PAY_SAYS_NOTE}</p>
        <pre className="prv__out prv__out--wrap num">{`${PAY_ROUTER_SAYS}\n\n${PAY_NODE_SAYS}`}</pre>

        <h2 className="brn__h2">See it in the consoles</h2>
        <p className="prv__fail">{CONSOLES_NOTE}</p>
        <pre className="prv__out prv__out--wrap num">{CONSOLE_ROUTER_SAYS}</pre>
        <div className="brn__wrap">
          <table className="prv__who prv__letgo">
            <thead><tr><th>a node’s console marks</th><th>what it means</th></tr></thead>
            <tbody>
              {NODE_MARKS.map(({ mark, means }) => (
                <tr key={mark}><td><code>{mark}</code></td><td>{means}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="prv__fail">{CONSOLE_NODE_SAYS}</p>

        <h2 className="brn__h2">What sealed prompts earn</h2>
        <p className="prv__fail">{EARNED_NOTE}</p>
        <div className="installbar prv__bar">
          <code className="num"><span>$</span> {EARNED_CMD}</code>
          <CopyButton text={EARNED_CMD} />
        </div>
        <pre className="prv__out num">{EARNED_OUT}</pre>
        <pre className="prv__out prv__out--wrap num">{EARNED_SAYS}</pre>
        <p className="prv__fail">{EARNED_CONSOLE}</p>
        <p className="prv__fail">{EARNED_HELD_NOTE}</p>
        <pre className="prv__out prv__out--wrap num">{EARNED_HELD_SAYS}</pre>

        <h2 className="brn__h2">Check any report yourself</h2>
        <div className="installbar prv__bar">
          <code className="num"><span>$</span> {CMD}</code>
          <CopyButton text={CMD} />
        </div>
        <pre className="prv__out num">{`✗ the VM was launched with debugging allowed,
  so its memory can be read by the host
  chip certificate   chains to AMD’s Milan root (pinned)
  image booted       b07af9620f3b839b47996422ddec6058…
  debugging          allowed by the launch policy
  checked on this computer with AMD’s public roots;
  no attestation service was asked.`}</pre>
        <p className="prv__fail">Real output, on a real report from an AMD EPYC Milan machine (public test data from google/go-sev-guest). Its VM had debugging allowed, and the verifier refused it.</p>
        <p className="prv__fail">With no network, every check still runs. Hand the verifier the chip maker&apos;s lists as files, and it asks nothing of anyone:</p>
        <div className="installbar prv__bar">
          <code className="num"><span>$</span> {OFFLINE_CMD}</code>
          <CopyButton text={OFFLINE_CMD} />
        </div>
        <p className="prv__fail">{OFFLINE_NOTE}</p>

        <h2 className="brn__h2">Release by release</h2>
        <p className="prv__fail">{STEPS_NOTE}</p>
        <div className="brn__wrap">
          <table className="prv__who prv__letgo">
            <thead><tr><th>release</th><th>what it added</th></tr></thead>
            <tbody>
              {privateSteps().map(({ version, day, added }) => (
                <tr key={version}><td className="num"><code>{version}</code> · {day}</td><td>{added}</td></tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 className="brn__h2">Nodes claiming an enclave</h2>
        {p.claims.length ? (
          <div className="brn__wrap">
            <table>
              <thead><tr><th>node</th><th>hardware</th><th>models</th><th>claim on chain</th><th>image</th></tr></thead>
              <tbody>
                {p.claims.map((c) => (
                  <tr key={c.address}><td><Link href={`/address/${c.address}`}>{c.name}</Link></td><td>{c.kind}</td><td>{c.models ? modelsShort(c.models) : 'price list not read'}</td><td className="num">{claimUntil(c)}</td><td className="num">{c.image.slice(0, 24)}…</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="brn__empty">No node on mainnet has listed an enclave yet. With a SEV-SNP machine it takes one block in provider.json: <code>{'"tee": { "mode": "snp", "report": "report.bin", "vcek": "vcek.der" }'}</code>. The node refuses to start on a report made for another key or on a VM with debugging allowed.</p>}

        {models.length ? (
          <>
            <h2 className="brn__h2">Models a <code>:private</code> request can go to</h2>
            <div className="brn__wrap">
              <table>
                <thead><tr><th>request</th><th>nodes with a live enclave claim</th><th>hardware</th></tr></thead>
                <tbody>
                  {models.map((m) => (
                    <tr key={m.model}><td className="num">{m.model}:private</td><td>{m.nodes.length} {m.nodes.length === 1 ? 'node' : 'nodes'}: {modelsShort(m.nodes, 3)}</td><td>{m.kinds.join(', ')}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}

        {images.length ? (
          <>
            <h2 className="brn__h2">Enclave images on mainnet</h2>
            <div className="brn__wrap">
              <table>
                <thead><tr><th>image</th><th>hardware</th><th>booted by</th><th>live claims</th></tr></thead>
                <tbody>
                  {images.map((i) => (
                    <tr key={i.image}><td className="num" title={i.image}>{i.image.slice(0, 8)}…{i.image.slice(-4)}</td><td>{i.kind}</td><td>{i.nodes.length} {i.nodes.length === 1 ? 'node' : 'nodes'}: {modelsShort(i.nodes, 3)}</td><td className="num">{i.live}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            {holdCmd ? (
              <>
                <p className="brn__foot">Hold your router to the images with a live claim: it then seals prompts only to enclaves that booted one of them, and a node that boots anything else gets none.</p>
                <div className="installbar prv__bar">
                  <code className="num"><span>$</span> {holdCmd.length > 96 ? `${holdCmd.slice(0, 93)}…` : holdCmd}</code>
                  <CopyButton text={holdCmd} />
                </div>
              </>
            ) : null}
          </>
        ) : null}

        {p.claims.length && p.outside.length ? (
          <p className="brn__foot">
            Listed on mainnet only by nodes outside an enclave{p.claims.some((c) => c.expired) ? ' or with a claim that has run out' : ''}: {modelsShort(p.outside, 12)}. A <code>:private</code> request for one of these has no node to go to until a node in an enclave lists it.
          </p>
        ) : null}

        <p className="brn__foot">
          The encryption is X25519, HKDF-SHA256 and AES-256-GCM, and answers come back sealed under the same key. An enclave protects against the machine’s operator and host software when the image it booted is one you know, which is what <code>--enclave-images</code> is for: the report proves which image it is, not what that image does. It rests on the CPU maker’s hardware and keys. Source: <a href="https://github.com/orrery-node/orrery" target="_blank" rel="noopener noreferrer">node/src/tee/snp.ts and node/src/seal.ts</a>.
        </p>
      </main>
    </div>
  );
}
