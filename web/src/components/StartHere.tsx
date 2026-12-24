'use client';

import { useEffect, useState } from 'react';
import { COMPUTERS, INSTALL, ONE_LINE, osOf } from '@/lib/first-computer';
import { CopyButton } from './parts';
import SendToComputer from './SendToComputer';

/** Which computer, and the lines to type on it: from nothing installed to a node on the network. `share` is what one more
 * operator would get from the Genesis pool as things stand and how many can join before that gets smaller, null outside
 * the week. `pulls`: the release on npm has Ollama download the model itself, so that is no step of its own. `oneLine`:
 * it also knows the command that join.sh leaves on a computer, so one line does everything. */
export default function StartHere({ command, paid, pulls, oneLine, share, until }: { command: string; paid: boolean; pulls: boolean; oneLine: boolean; share: { each: string; before: number } | null; until: string }) {
  const [at, setAt] = useState(1);
  const [os, setOs] = useState(0);
  useEffect(() => setOs(osOf(navigator.userAgent)), []);
  const c = COMPUTERS[at];
  const pull = `ollama pull ${c.model}`;
  const osTabs = (
    <div className="start__os" role="group" aria-label="Your computer">
      {INSTALL.map((x, i) => <button key={x.os} type="button" aria-pressed={i === os} onClick={() => setOs(i)}>{x.os}</button>)}
    </div>
  );
  return (
    <section className="start" id="start" aria-labelledby="start-h">
      <div className="start__pick">
        <h2 id="start-h">
          <span className="lead">Your computer is enough.</span> Pick its memory
        </h2>
        <p className="d-lead">A node serves one model or more. {oneLine ? 'One line takes' : 'These lines take'} a computer with nothing on it to its first paid answer.</p>
        <fieldset className="start__mem">
          <legend>Memory in your computer</legend>
          {COMPUTERS.map((x, i) => (
            <label key={x.label}>
              <input type="radio" name="memory" value={x.memoryGb} checked={i === at} onChange={() => setAt(i)} />
              <span>{x.label}</span>
            </label>
          ))}
        </fieldset>
        <p className="start__note">Mac, Linux or Windows. An Apple chip or a graphics card answers faster.</p>
        <div className="start__phone">
          <p>A node runs on a computer, and you are on a phone. Send yourself {oneLine ? 'the line' : 'the command'} and this page.</p>
          <SendToComputer command={oneLine ? null : command} className="start__send" />
        </div>
      </div>
      {oneLine ? (
        <div className="start__one">
          {osTabs}
          <div className="start__cmd">
            <code className="num"><span>{os === 0 ? '>' : '$'}</span> {ONE_LINE[os].line.split(' | ')[0]} <em>| {ONE_LINE[os].line.split(' | ')[1]}</em></code>
            <CopyButton text={ONE_LINE[os].line} joins />
          </div>
          <p className="start__gets">
            {ONE_LINE[os].where} <a href={ONE_LINE[os].file} target="_blank" rel="noopener">Read what it runs</a> before you paste it.
          </p>
          <ol className="start__does">
            <li>
              <b>It installs what is missing</b>
              <p>Ollama to run the model, Node.js to run the node. If you already serve a model with LM Studio, vLLM or llama.cpp, it uses that.</p>
            </li>
            <li>
              <b>It downloads a model that fits</b>
              <p aria-live="polite">After asking you once: <span className="num">{c.model}</span>, {c.gb} GB, which leaves at least half of your memory free.</p>
            </li>
            <li>
              <b>It joins, and gets paid</b>
              <p>{paid ? 'Orrery pays for the listing on Solana, so you send nothing.' : 'It asks for about 0.012 SOL, once, for the listing on Solana.'} The demo then asks your node a question and pays it in USDC.</p>
              {share && <p>A node the demo has paid that still answers on {until} also gets an equal share of the Genesis pool. As things stand that is <b className="start__share num">{share.each}</b>{share.before > 1 && `, and ${share.before} more can join before it gets smaller`}.</p>}
            </li>
          </ol>
          <details className="start__own">
            <summary>Type each step yourself</summary>
            <div className="start__cmd">
              <code className="num"><span>$</span> {INSTALL[os].line}</code>
              <CopyButton text={INSTALL[os].line} />
            </div>
            <div className="start__cmd">
              <code className="num"><span>$</span> {command}</code>
              <CopyButton text={command} joins />
            </div>
          </details>
        </div>
      ) : (
        <ol className="start__lines">
          <li>
            <b>Install Ollama and Node.js</b>
            <p>Ollama runs the model, Node.js 22 or newer runs the node. Already serving a model with LM Studio, vLLM or llama.cpp? Then only Node.js.</p>
            {osTabs}
            <div className="start__cmd">
              <code className="num"><span>$</span> {INSTALL[os].line}</code>
              <CopyButton text={INSTALL[os].line} />
            </div>
            <p className="start__gets" aria-live="polite">
              {INSTALL[os].then} Or take them from <a href="https://ollama.com/download" target="_blank" rel="noopener noreferrer">ollama.com</a> and <a href="https://nodejs.org/en/download" target="_blank" rel="noopener noreferrer">nodejs.org</a>, and open Ollama once.
            </p>
          </li>
          {!pulls && (
            <li>
              <b>Give Ollama a model that fits</b>
              <p aria-live="polite">{c.gb} GB to download. It leaves at least half of your memory free for you.</p>
              <div className="start__cmd">
                <code className="num"><span>$</span> {pull}</code>
                <CopyButton text={pull} />
              </div>
            </li>
          )}
          <li>
            <b>Join the network</b>
            {pulls && <p aria-live="polite">It asks once, then has Ollama download <b className="start__share">{c.model}</b>, {c.gb} GB, which leaves at least half of your memory free for you.</p>}
            <p>{paid ? 'Orrery pays for the listing on Solana, so you send nothing.' : 'It asks for about 0.012 SOL, once, for the listing on Solana.'} The demo then asks your node a question and pays it in USDC.</p>
            {share && <p>A node the demo has paid that still answers on {until} also gets an equal share of the Genesis pool. As things stand that is <b className="start__share num">{share.each}</b>{share.before > 1 && `, and ${share.before} more can join before it gets smaller`}.</p>}
            <div className="start__cmd">
              <code className="num"><span>$</span> {command}</code>
              <CopyButton text={command} joins />
            </div>
          </li>
        </ol>
      )}
    </section>
  );
}
