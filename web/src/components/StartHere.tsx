'use client';

import { useState } from 'react';
import { COMPUTERS } from '@/lib/first-computer';
import { CopyButton } from './parts';
import SendToComputer from './SendToComputer';

/** Which computer, and the lines to type on it: from nothing installed to a node on the network. */
export default function StartHere({ command, paid }: { command: string; paid: boolean }) {
  const [at, setAt] = useState(1);
  const c = COMPUTERS[at];
  const pull = `ollama pull ${c.model}`;
  return (
    <section className="start" id="start" aria-labelledby="start-h">
      <div className="start__pick">
        <h2 id="start-h">
          <span className="lead">Your computer is enough.</span> Pick its memory
        </h2>
        <p className="d-lead">A node serves one model or more. These lines take a computer with nothing on it to its first paid answer.</p>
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
          <p>A node runs on a computer, and you are on a phone. Send yourself the command and this page.</p>
          <SendToComputer command={command} className="start__send" />
        </div>
      </div>
      <ol className="start__lines">
        <li>
          <b>Install Ollama and open it</b>
          <p>Already running LM Studio, vLLM or llama.cpp with a model in it? Go straight to the last line.</p>
          <a className="start__get" href="https://ollama.com/download" target="_blank" rel="noopener noreferrer">Get it at ollama.com</a>
        </li>
        <li>
          <b>Give it a model that fits</b>
          <p aria-live="polite">{c.gb} GB to download. It leaves at least half of your memory free for you.</p>
          <div className="start__cmd">
            <code className="num"><span>$</span> {pull}</code>
            <CopyButton text={pull} />
          </div>
        </li>
        <li>
          <b>Join the network</b>
          <p>{paid ? 'Orrery pays for the listing on Solana, so you send nothing.' : 'It asks for about 0.012 SOL, once, for the listing on Solana.'} The demo then asks your node a question and pays it in USDC.</p>
          <div className="start__cmd">
            <code className="num"><span>$</span> {command}</code>
            <CopyButton text={command} joins />
          </div>
        </li>
      </ol>
    </section>
  );
}
