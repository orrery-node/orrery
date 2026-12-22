// The page at http://127.0.0.1:7171/ — what the router did, read from /orrery/status. Plain HTML, no build step.
import { jobsListPrivateLine, privateJobsLine, privateOnlyJobsLine, rootSpendHint, skipNote, unansweredNote } from '../spend.ts';
import { NAME } from '../brand.ts';
import { FONT_FACES } from './fonts.ts';

/** The shared page head, styles and header bar of the local consoles (router and provider). The page asks nothing of
 * any other computer: its two typefaces are carried in the page (fonts.ts), where a font link would tell a third party
 * every time a console is opened. */
export function consoleHead(title: string, here: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>
${FONT_FACES}
:root{--bg:#000;--card:#0c0c0c;--well:#070707;--line:#1c1c1c;--line2:#2e2e2e;--fg:#f7f7f7;--fg2:#c6c6c6;--fg3:#9c9c9c;--green:#14f195;--purple:#b98aff;--warn:#f0a868;
--sans:'Instrument Sans','Helvetica Neue',Arial,sans-serif;--mono:'Geist Mono',ui-monospace,SFMono-Regular,Menlo,monospace;color-scheme:dark}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 var(--sans);-webkit-font-smoothing:antialiased;padding:0 clamp(16px,4vw,48px) 64px}
header{display:flex;align-items:center;gap:12px;height:64px;border-bottom:1px solid var(--line);margin:0 calc(-1*clamp(16px,4vw,48px)) 32px;padding:0 clamp(16px,4vw,48px)}
.brand{display:inline-flex;align-items:center;gap:10px;font-weight:500;font-size:17px;letter-spacing:-.02em}
.grad{background-image:linear-gradient(90deg,#9945ff,#5f8ff2 50%,#14f195);-webkit-background-clip:text;background-clip:text;color:transparent}
.here{color:var(--fg3);font-size:14px}.live{margin-left:auto;display:inline-flex;align-items:center;gap:8px;font:400 12px var(--mono);color:var(--fg2)}
.live i{width:7px;height:7px;border-radius:50%;background:var(--green);box-shadow:0 0 0 3px rgba(20,241,149,.15);animation:b 2.4s ease-in-out infinite}@keyframes b{50%{opacity:.35}}
main{max-width:1180px;margin:0 auto;display:grid;grid-template-columns:minmax(0,1fr);gap:36px}
h1{margin:0;font-size:clamp(28px,3.2vw,40px);font-weight:500;letter-spacing:-.03em;line-height:1.08}h1 span{color:var(--fg3)}
.lede{margin:10px 0 0;color:var(--fg2);max-width:46em}.lede code{font:400 13px var(--mono);color:var(--fg)}
.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border:1px solid var(--line);border-radius:16px;background:var(--card);overflow:hidden}
.stats div{padding:18px 20px;display:flex;flex-direction:column-reverse;gap:6px}.stats div+div{border-left:1px solid var(--line)}
.stats b{font:500 22px var(--mono);letter-spacing:0}.cap{font:500 11px/1.4 var(--mono);letter-spacing:.16em;text-transform:uppercase;color:var(--fg3)}
section h2{margin:0 0 12px;font:500 11px/1.4 var(--mono);letter-spacing:.16em;text-transform:uppercase;color:var(--fg3)}
.wrap{overflow-x:auto;border:1px solid var(--line);border-radius:16px;background:var(--card)}
table{width:100%;border-collapse:collapse;font:400 13px/1.5 var(--mono);font-variant-numeric:tabular-nums}
th,td{text-align:left;padding:12px 16px;border-bottom:1px solid var(--line);white-space:nowrap}tbody tr:last-child td{border-bottom:0}
th{color:var(--fg3);font-weight:500;font-size:10.5px;text-transform:uppercase;letter-spacing:.14em;background:var(--well)}
td{color:var(--fg2)}td:first-child{color:var(--fg)}tbody tr:hover td{background:#101010}
td.rec{white-space:normal;min-width:300px;line-height:1.6}
.go{color:var(--green)}.off td{color:var(--fg3)}.privtag{margin-left:8px;font:500 10.5px/1 var(--mono);color:var(--green);border:1px solid var(--line2);border-radius:6px;padding:3px 6px;white-space:nowrap}.stop{color:var(--warn)}.sig{color:var(--purple)}.dim{color:var(--fg3)}td.reach{white-space:normal;min-width:240px;max-width:420px}.empty td{color:var(--fg3);font-family:var(--sans);font-size:14px;padding:22px 16px}
.pay{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 12px}.pay h2{margin:0}#jobsec:not([hidden]){display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;column-gap:12px}#jobsec>*{grid-column:1/-1}#jobsec>h2{grid-column:1;grid-row:1}#jobsec>#jobprivonly{grid-column:2;grid-row:1;margin:0 0 12px}#jobsec>#jobscsv{justify-self:start;margin:0 0 12px}.check[aria-pressed=true]{color:var(--green);border-color:var(--green)}
.check{font:500 12px/1 var(--mono);color:var(--fg);background:var(--well);border:1px solid var(--line2);border-radius:8px;padding:8px 12px;cursor:pointer;white-space:nowrap;flex:none;text-decoration:none}.check:hover{border-color:var(--fg3)}.check:focus-visible{outline:2px solid var(--green);outline-offset:2px}.check:disabled{color:var(--fg3);cursor:default}.sealedbtn{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;text-decoration:underline dotted;text-underline-offset:3px}.sealedbtn[aria-expanded=true]{text-decoration-style:solid}.sealedbtn:focus-visible{outline:2px solid var(--green);outline-offset:2px}#jobsealed{margin-top:12px}#jobpriv{margin:12px 0 0;color:var(--fg2);max-width:46em}#jobsealed .lede{margin:0 0 12px}#jobsealed .wrap+.lede{margin:12px 0 0}#jobsealed .csvget{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin:0 0 12px;font:400 12px/1.5 var(--mono);color:var(--fg3)}#jobsealed .csvget i{font-style:normal;white-space:nowrap}
.stats.five{grid-template-columns:repeat(5,minmax(0,1fr))}
.wrap td button.tx{font:inherit;color:inherit;background:none;border:0;border-bottom:1px dashed var(--line2);padding:0;cursor:copy}.wrap td button.tx:hover{color:var(--fg);border-color:var(--fg3)}.wrap td button.tx:focus-visible{outline:2px solid var(--green);outline-offset:2px}
@media (max-width:760px){.stats,.stats.five{grid-template-columns:repeat(2,minmax(0,1fr))}.stats div:nth-child(3),.stats div:nth-child(5){border-left:0}.stats.five div:nth-child(5){grid-column:1/-1}.stats div:nth-child(n+3){border-top:1px solid var(--line)}.live{display:none}}
</style></head><body>
<header><span class="brand"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="g" x1="2" y1="18" x2="22" y2="6" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#9945ff"/><stop offset=".5" stop-color="#5f8ff2"/><stop offset="1" stop-color="#14f195"/></linearGradient></defs><ellipse cx="12" cy="12" rx="10.2" ry="4.3" fill="none" stroke="url(#g)" stroke-width="1.3"/><ellipse cx="12" cy="12" rx="10.2" ry="4.3" fill="none" stroke="url(#g)" stroke-width="1.3" opacity=".6" transform="rotate(62 12 12)"/><circle cx="12" cy="12" r="2.5" fill="#f5f5f5"/><circle cx="20.6" cy="9.7" r="1.7" fill="#14f195"/></svg><span class="grad">${NAME}</span></span><span class="here">${here}</span><span class="live"><i></i>live from this computer</span></header>`;
}

/** The paid cell of one answer: what this router paid and, beside it, how the node's bill compared with what the
 * prices it listed on chain come to (`billed`, `listed`, logged since 0.1.18). Its source goes into the page. */
export function paidCell(t: { cost: string; billed?: string; listed?: string }): string {
  if (typeof t.billed !== 'string' || typeof t.listed !== 'string') return '$' + t.cost;
  if (Number(t.billed) > Number(t.listed)) return '$' + t.cost + ' <span class=sig>it asked $' + t.billed + '; paid its listed price</span>';
  if (Number(t.billed) < Number(t.listed)) return '$' + t.cost + ' <span class=dim>under its list of $' + t.listed + '</span>';
  return '$' + t.cost;
}

/** Beside an answer that came after other nodes failed: those nodes were paid nothing. Its source goes into the page. */
export function failedNote(n: number): string {
  return n ? ' <span class=sig>after ' + n + ' failed, ' + (n === 1 ? 'which was' : 'which were') + ' paid nothing</span>' : '';
}

/** Under the 7-day spend: what holding the network token took off those answers, what its holder price would have
 * taken off the ones paid in full at nodes that list one, how many went ahead of the line and at
 * which busy nodes, how many full peer relays carried for holding it, and how many came from models their nodes keep
 * for holders; empty when none. Self-contained: the page inlines it. */
/** The console's rows by weights: one per build that answered in the window, as its node states it, with what it
 * cost. Self-contained: the page inlines it. */
export function weightsRows(rows: { key: string; answers: number; usd: string }[]): string {
  return rows.map((r) => [r.key, r.usd].map((s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c))).map(([key, usd], i) => '<tr><td>' + key + '</td><td>' + Number(rows[i].answers).toLocaleString('en-US') + '</td><td class=go>$' + usd + '</td></tr>').join('');
}

/** The console's rows by files root: one per set of weight files that answered in the window, named the way an
 * agent asks for those files again, with what they cost; answers from nodes that state no files root keep their own
 * row. Empty when no answer came from a node that states one. Self-contained: the page inlines it. */
export function rootAskRow(hint: string): string {
  if (!hint) return '';
  return '<tr class=empty><td colspan=3>' + (hint.charAt(0).toUpperCase() + hint.slice(1) + '.').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c) + '</td></tr>';
}

export function rootRows(rows: { key: string; answers: number; usd: string }[]): string {
  if (!rows.some((r) => /:root-[0-9a-f]{8}$/.test(r.key))) return '';
  return rows.map((r) => [r.key, r.usd].map((s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c))).map(([key, usd], i) => '<tr><td>' + (/:root-[0-9a-f]{8}$/.test(rows[i].key) ? '<code>' + key + '</code>' : key) + '</td><td>' + Number(rows[i].answers).toLocaleString('en-US') + '</td><td class=go>$' + usd + '</td></tr>').join('');
}

/** The console's Jobs table: one row per task, with how many of its answers went sealed to an enclave this router verified,
 * and a private tag on a job kept private, whose every answer goes sealed to such an enclave or is refused. With since (the
 * Private only view) the tag is followed by since when the job is private, as orrery tasks --private ends its row. A job
 * pinned to enclave images then says which, cut as a sealed answer's receipt cuts them, each whole in the title. */
export function jobRows(tasks: { name: string; budget: string; spent: string; left: string; answers: number; sealed?: number; private?: boolean; firstAt?: number; privateAt?: number; images?: string[] }[], open = '', since = false): string {
  return tasks.map((t) => [t.name, t.spent, t.budget, t.left].map((s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c))).map(([name, spent, budget, left], i) => '<tr><td>' + name + (tasks[i].private === true ? ' <span class=privtag title="every answer of this job goes sealed to an enclave this router verified, or is refused">private</span>' + (since && tasks[i].privateAt !== undefined && Number.isFinite(Number(tasks[i].privateAt)) ? ' <span class=dim>' + (Number(tasks[i].privateAt) <= Number(tasks[i].firstAt) ? 'from the start' : 'since ' + new Date(Number(tasks[i].privateAt)).toISOString().slice(0, 19).replace('T', ' ') + ' UTC') + '</span>' : '') + ((im: string[]) => (im.length ? ' <span class=dim title="every answer of this job comes from an enclave this router verified that booted ' + (im.length === 1 ? 'this image: ' : 'one of these images: ') + im.join(', ') + '">pinned to ' + im.map((h) => (h.length > 16 ? h.slice(0, 8) + '\u2026' + h.slice(-4) : h)).join(', ') + '</span>' : ''))(Array.isArray(tasks[i].images) ? tasks[i].images!.map(String).filter((h) => /^[0-9a-f]{32,96}$/.test(h)) : []) : '') + '</td><td class=go>$' + spent + ' of $' + budget + '</td><td>' + (Number(left) > 0 ? '$' + left : '<span class=stop>spent</span>') + '</td><td>' + Number(tasks[i].answers).toLocaleString('en-US') + '</td><td>' + (tasks[i].sealed ? '<button type=button class=sealedbtn data-sealed="' + name + '" aria-expanded=' + (open && tasks[i].name === open ? 'true' : 'false') + '><span class=go>' + Number(tasks[i].sealed) + ' of ' + Number(tasks[i].answers) + '</span></button>' : '—') + '</td></tr>').join('');
}

/** Under the Jobs table, when a job's count of sealed answers is opened: that job's sealed answers, newest first, from
 * the router's /orrery/sealed?task=, the same rows orrery sealed --task prints, and under them the line that command ends
 * with: whether every answer of the job went sealed, or where the rest were answered. Self-contained: the console inlines it. */
export function jobSealedHtml(task: string, r: { answers?: number; line?: string; pinned?: string[]; rows?: { at: number; model: string; node: string; enclave: { kind?: string; image?: string; verdict?: string } | null; fromPin?: boolean }[] }): string {
  const rows = r.rows || [];
  const pin = Array.isArray(r.pinned) ? r.pinned.map(String).filter((h) => /^[0-9a-f]{32,96}$/.test(h)) : [];
  const n = Number(r.answers || rows.length);
  const [tk, ln] = [task, typeof r.line === 'string' ? r.line : ''].map((v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c));
  const closing = ln ? '<p class="lede">' + ln + '</p>' : '';
  if (!rows.length) return '<p class="lede">No sealed answers for ' + tk + ' in the last 30 days.</p>' + closing;
  return '<p class="lede">' + tk + ': ' + n + ' answer' + (n === 1 ? '' : 's') + ' sealed to an enclave this router verified before it encrypted the prompt' + (rows.length < n ? ', the latest ' + rows.length + ' below' : '') + ' · orrery sealed --task ' + tk + ' lists the same</p>'
    + '<p class="csvget"><a class="check" href="/orrery/sealed?task=' + encodeURIComponent(task) + '&amp;format=csv" download="orrery-sealed-' + task.replace(/[^A-Za-z0-9._-]/g, '-') + '.csv">Download as CSV</a><span>' + (rows.length < n ? 'all ' + n + ' answers, ' : '') + 'each image measurement whole · orrery sealed <i>--task</i> ' + tk + ' <i>--csv</i> gives the same file</span></p>'
    + '<div class="wrap"><table><thead><tr><th>time (UTC)</th><th>model</th><th>node</th><th>enclave</th><th>image</th><th>verdict</th>' + (pin.length ? '<th title="whether the answer came from an enclave that booted ' + (pin.length === 1 ? 'the image this job is pinned to: ' : 'one of the images this job is pinned to: ') + pin.join(', ') + '">from the pinned image</th>' : '') + '</tr></thead><tbody>'
    + rows.map((t) => [new Date(t.at).toISOString().slice(0, 16).replace('T', ' '), t.model, t.node, (t.enclave && t.enclave.kind) || 'enclave', ((t.enclave && t.enclave.image) || '').slice(0, 16), (t.enclave && t.enclave.verdict) || ''].map((v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c)))
      .map(([at, model, node, kind, image, verdict], i) => '<tr><td>' + at + '</td><td>' + model + '</td><td>' + node + '</td><td class=go>' + kind + '</td><td>' + image + '…</td><td>' + verdict + '</td>' + (pin.length ? (rows[i].fromPin === true ? '<td class=go>yes</td>' : '<td>no</td>') : '') + '</tr>').join('')
    + '</tbody></table></div>' + closing;
}

/** The console's Enclaves panel, from the router's /orrery/enclaves: every node on the map that claims an enclave, as
 * this router's own check of it last came out, verified first. A refused node is listed with its reason and dimmed: no
 * :private prompt goes there. Under the table, the models on the map no verified enclave serves, then those whose last
 * verified enclave's claim on chain runs out within a day, then the private requests refused, as orrery enclaves gives them.
 * A node waiting for its recheck after 409 enclave_key says when, as orrery enclaves does. Each row names the first 16
 * characters of the key its claim on chain names, the part x-orrery-enclave-key takes as it is, the whole key on the
 * pointer. Self-contained: the console inlines it. */
export function enclavesHtml(r: { line?: string; rows?: { node: string; kind: string; image: string; key?: string | null; verified: boolean; reason: string; checkedAt: string | null; privateModels: string[]; sealed24h: number; recheckAt?: string | null }[]; noEnclave?: { line?: string | null } | null; ending?: { line?: string | null } | null; refused?: { line?: string } }, now: number = Date.now()): string {
  const rows = Array.isArray(r.rows) ? r.rows : [];
  const ln = String(r.line ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
  const lede = ln ? '<p class="lede">' + ln + '</p>' : '';
  const rl = String((r.refused && r.refused.line) || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
  const nl = String((r.noEnclave && r.noEnclave.line) || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
  const el = String((r.ending && r.ending.line) || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
  const unserved = (nl ? '<p class="lede">' + nl + '</p>' : '') + (el ? '<p class="lede">' + el + '</p>' : '');
  const turned = rl ? '<p class="lede refused">' + rl + '</p>' : '';
  if (!rows.length) return lede + unserved + turned;
  return lede + '<div class="wrap"><table><thead><tr><th>node</th><th>enclave</th><th>image</th><th>key</th><th>this router\'s check</th><th>checked (UTC)</th><th>models a :private prompt can reach</th><th>sealed answers (24h)</th></tr></thead><tbody>'
    + rows.map((e) => { const t = e.recheckAt ? Date.parse(e.recheckAt) : NaN; const again = Number.isFinite(t) ? (t > now ? 'checked again in ' + Math.max(1, Math.ceil((t - now) / 1000)) + ' s' : 'checked again on this read of the map') : ''; return [e.node, e.kind, String(e.image || ''), e.reason + (again ? '; ' + again : ''), e.checkedAt ? String(e.checkedAt).slice(0, 16).replace('T', ' ') : 'not yet', (e.privateModels || []).join(', ')].map((v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c)); })
      .map(([node, kind, image, reason, at, models], i) => '<tr' + (rows[i].verified ? '' : ' class=off') + '><td>' + node + '</td><td' + (rows[i].verified ? ' class=go' : '') + '>' + kind + '</td><td title="' + image + '">' + image.slice(0, 16) + '…</td>' + (typeof rows[i].key === 'string' && /^[0-9a-f]{16,64}$/.test(String(rows[i].key)) ? '<td title="' + rows[i].key + '">' + String(rows[i].key).slice(0, 16) + '</td>' : '<td>none</td>') + '<td>' + (rows[i].verified ? '<span class=go>verified</span> · ' : '<span class=stop>refused</span> · ') + reason + '</td><td>' + at + '</td><td>' + (models || 'none') + '</td><td>' + Number(rows[i].sealed24h || 0).toLocaleString('en-US') + '</td></tr>').join('')
    + '</tbody></table></div>' + unserved + turned;
}

export function heldNote(sd: { held?: { answers: number; line: string }; holderCould?: { answers: number; line: string }; holdersOnly?: { answers: number; line: string }; firstOpen?: { answers: number; line: string }; ahead?: { answers: number; line: string; atLine?: string }; relayLane?: { answers: number; line: string }; keptSlot?: { answers: number; line: string; atLine?: string }; placeResumed?: { answers: number; line: string; atLine?: string }; holderAsked?: { answers: number; line: string } }): string {
  return [sd.held && sd.held.answers ? sd.held.line : '', sd.holderCould && sd.holderCould.answers ? sd.holderCould.line : '', sd.holderAsked && sd.holderAsked.answers ? sd.holderAsked.line : '', sd.ahead && sd.ahead.answers ? sd.ahead.line : '', sd.ahead && sd.ahead.answers && sd.ahead.atLine ? sd.ahead.atLine : '', sd.keptSlot && sd.keptSlot.answers ? sd.keptSlot.line : '', sd.keptSlot && sd.keptSlot.answers && sd.keptSlot.atLine ? sd.keptSlot.atLine : '', sd.placeResumed && sd.placeResumed.answers ? sd.placeResumed.line : '', sd.placeResumed && sd.placeResumed.answers && sd.placeResumed.atLine ? sd.placeResumed.atLine : '', sd.relayLane && sd.relayLane.answers ? sd.relayLane.line : '', sd.holdersOnly && sd.holdersOnly.answers ? sd.holdersOnly.line : '', sd.firstOpen && sd.firstOpen.answers ? sd.firstOpen.line : ''].filter((x) => x).join(' ');
}

/** Under the 24-hour spend: answers that came after a node did not answer or finish, and requests no node answered,
 * all of them signed nothing; empty when there were none. Its source goes into the page, with the two it uses. */
export function spendNotes(sp: { afterANodeDidNotAnswer?: { answers: number; nodes: number }; finishedByAnotherNode?: number; unanswered?: { requests: number; nodes: number } }): string {
  return [skipNote({ answers: sp.afterANodeDidNotAnswer?.answers ?? 0, nodes: sp.afterANodeDidNotAnswer?.nodes ?? 0, resumed: sp.finishedByAnotherNode ?? 0 }), sp.unanswered ? unansweredNote(sp.unanswered) : ''].filter((x) => x).join(' ');
}

/** The console's line under the last 24 hours on how those answers traveled: the line orrery spend prints, as the
 * router's /orrery/spend gives it (traveled.line), or nothing when no answer in the window has its way logged. Inlined
 * into the page, so it runs the same in a test as in the browser. */
export function travelNote(sp: { traveled?: { line?: string } | null } | null | undefined): string {
  return sp && sp.traveled && sp.traveled.line ? sp.traveled.line : '';
}

/** The console's lines on this router's own network: what --lan-listen heard (nodes and routers) and what --lan-announce
 * says. Inlined into the page, so it runs the same in a test as in the browser. */
export function lanBits(s: { lan?: { listening: string | null; heard: number; nodes: number; routers?: { key: string; url: string }[]; peers?: boolean; first?: boolean; only?: boolean; answered?: number; held?: number; saved?: string; refused?: number; unsigned?: string[]; shared?: number } | null; lanAnnouncing?: { to: string; url: string; sent: number; holdersOnly?: { shared: number; refused: number } } | null }): string[] {
  const out: string[] = [];
  if (s.lan) {
    out.push('listening on ' + s.lan.listening + ' for nodes on this network: ' + s.lan.heard + ' heard' + (s.lan.shared ? ' (' + s.lan.shared + ' passed on by routers met here)' : '') + ', ' + s.lan.nodes + ' reached there directly' + (s.lan.answered ? ', ' + s.lan.answered + ' request' + (s.lan.answered === 1 ? '' : 's') + ' answered there' + (s.lan.held ? ' (' + (s.lan.held >= s.lan.answered ? (s.lan.answered === 1 ? 'at' : 'all at') : s.lan.held + ' at') + ' your $OREY holder price' + (s.lan.saved ? ', $' + s.lan.saved + ' off' : '') + ')' : '') : ''));
    const host = (s.lan.listening || '').slice(0, (s.lan.listening || '').lastIndexOf(':'));
    if (host === 'localhost' || host.indexOf('127.') === 0 || host === '::1') out.push('only this computer can reach ' + s.lan.listening + ': give --lan-listen a port alone to hear the rest of the network');
    const n = (s.lan.routers || []).length;
    if (n) out.push(n + ' router' + (n === 1 ? '' : 's') + ' heard on this network, each signed with its own key' + (s.lan.peers ? ', read as peers' : ' (--lan-peers reads them as peers)'));
    if (s.lan.unsigned && s.lan.unsigned.length) out.push('not followed: ' + s.lan.unsigned.join(', ') + ' (the beacon heard here was not signed by the node key on ' + (s.lan.unsigned.length === 1 ? 'its listing' : 'their listings') + ')');
    if (s.lan.refused) out.push(s.lan.refused + ' request' + (s.lan.refused === 1 ? '' : 's') + ' kept to this network refused: no node here served the model');
    if (s.lan.only) out.push('--lan-only: requests go only to nodes on this network; a model none of them serves is refused, never sent elsewhere');
    if (s.lan.first) out.push(s.lan.nodes ? 'the ' + (s.lan.nodes === 1 ? 'node' : s.lan.nodes + ' nodes') + ' reached here ' + (s.lan.nodes === 1 ? 'goes' : 'go') + ' first for the models ' + (s.lan.nodes === 1 ? 'it serves' : 'they serve') + ' (--lan-first)' : '--lan-first is on: a node reached here will go first for the models it serves');
  }
  if (s.lanAnnouncing) out.push('this router says where its notes are on this network (' + s.lanAnnouncing.url + '): ' + s.lanAnnouncing.sent + ' beacon' + (s.lanAnnouncing.sent === 1 ? '' : 's') + ' sent, signed with its key' + (s.lanAnnouncing.holdersOnly ? '; its map of this network goes to $OREY holders only: ' + s.lanAnnouncing.holdersOnly.shared + ' let in, ' + s.lanAnnouncing.holdersOnly.refused + ' turned away' : ''));
  return out;
}

/** The console's line on the proxy the router reaches the nodes and the RPC through (--proxy, --tor), or nothing. */
export function proxyBit(s: { proxy?: string | null }): string {
  if (!s.proxy) return '';
  if (s.proxy.indexOf('Tor (') === 0) return 'your requests reach the nodes and the Solana RPC through ' + s.proxy + ': they see a Tor exit, not this computer';
  return 'your requests reach the nodes and the Solana RPC through the proxy ' + s.proxy + ': they see its address, not this computer';
}

/** The console's line on the relays of routers met on this network that --proxy-via-peers passes over, or nothing.
 * Inlined into the page. */
/** The console's line for what the router did not take from the routers it met on this network at the last read, or
 * nothing when it took everything. Self-contained: the page inlines it. */
export function shareBit(s: { lan?: { sharedRefused?: number; sharedUnlisted?: number } | null }): string {
  const r = (s.lan && s.lan.sharedRefused) || 0;
  const u = (s.lan && s.lan.sharedUnlisted) || 0;
  if (!r && !u) return '';
  return 'not taken from routers here at the last read: ' + [r ? r + ' list' + (r === 1 ? '' : 's') + ' not signed by the key ' + (r === 1 ? 'its router is' : 'their routers are') + ' pinned to' : '', u ? u + ' beacon' + (u === 1 ? '' : 's') + ' for listings not on chain' : ''].filter(Boolean).join(', ');
}

/** The console's line for the near route since the router started: how many requests asked it and how many a node on
 * this network answered, or nothing before the first. Self-contained: the page inlines it. */
export function nearBit(s: { lan?: { near?: { asked: number; here: number } } | null }): string {
  const n = s.lan && s.lan.near;
  if (!n || !n.asked) return '';
  return ':near: ' + n.asked + ' request' + (n.asked === 1 ? '' : 's') + ' asked, ' + n.here + ' answered on this network' + (n.asked > n.here ? ', ' + (n.asked - n.here) + ' by the rest' : '');
}

/** The console's line for what this router's $OREY gets on its own network: the nodes here that give it the holder
 * price, largest first, with the discount, or nothing. Self-contained: the page inlines it. */
export function holderBit(s: { lan?: { holderHere?: { name: string; off: number }[] } | null }): string {
  const h = (s.lan && s.lan.holderHere) || [];
  if (!h.length) return '';
  return 'your $OREY gets the holder price here at ' + h.map((x) => x.name + ' (\u2212' + x.off / 100 + '%)').join(', ');
}

export function lanRelaysBit(s: { proxyViaPeers?: boolean; peerRelaysAside?: boolean; lanRelaysPassed?: number }): string {
  if (!s.proxyViaPeers || s.peerRelaysAside || !s.lanRelaysPassed) return '';
  return (s.lanRelaysPassed === 1 ? 'the relay of a router met on this network is' : s.lanRelaysPassed + ' relays of routers met on this network are') + ' passed over: this network shares one public address, so the nodes would see it anyway';
}

/** The console's marks beside a node's name: where the router found its listing (and, for one found because nodes
 * named it, which nodes did), and its address on this network, with how many answered there and how many of those at
 * this wallet's $OREY holder price. Self-contained: the page inlines it. */
export function foundCap(p: { found?: string; lan?: { url: string } | null; namedBy?: string[]; lanAnswered?: number; lanHeld?: number; lanSaved?: string; lanFrom?: string | null }): string {
  const named = p.namedBy && p.namedBy.length ? p.namedBy.join(', ').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string) : 'a node';
  const found = p.found === 'peers' ? 'found through peers' : p.found === 'record' ? 'from this router\u2019s record' : p.found === 'lan' ? 'heard on this network' : p.found === 'nodes' ? 'named by ' + named : '';
  return (found ? ' <span class=cap>' + found + '</span>' : '') + (p.lan ? ' <span class=cap>on this network \u00b7 ' + p.lan.url.replace(/^https?:\/\//, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string) + (p.lanAnswered ? ' \u00b7 ' + p.lanAnswered + ' answered here' + (p.lanHeld ? ' (' + (p.lanHeld >= p.lanAnswered ? (p.lanAnswered === 1 ? 'at' : 'all at') : p.lanHeld + ' at') + ' your $OREY holder price' + (p.lanSaved ? ', $' + String(p.lanSaved).replace(/[^0-9.]/g, '') + ' off' : '') + ')' : '') : '') + (p.lanFrom ? ' \u00b7 passed on by the router at ' + String(p.lanFrom.split('//').pop()).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string) : '') + '</span>' : '');
}

/** The console's note beside a node's model count on the models it keeps for $OREY holders, and whether this router's
 * wallet gets in there; nothing for a node that keeps none. Self-contained: the page inlines it. */
export function holderModelsCap(p: { holdersOnly?: { models: string[]; youGetIn: boolean } }): string {
  const h = p.holdersOnly;
  if (!h || !h.models.length) return '';
  const ids = h.models.join(', ').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
  return ' <span class=cap>' + ids + ': $OREY holders only, ' + (h.youGetIn ? 'your wallet gets in' : 'not open to your wallet yet') + '</span>';
}

/** The console's note beside a node's model count on the files root it states for each model, the first 8 hex digits
 * as `:root-` takes them, and the other nodes on the map that state the same root for that model; nothing for a node
 * that states none. Self-contained: the page inlines it. */
export function filesRootCap(p: { address?: string; filesRoots?: { model: string; root: string }[] }, all: { address?: string; name?: string | null; filesRoots?: { model: string; root: string }[] }[]): string {
  const rs = p.filesRoots || [];
  if (!rs.length) return '';
  return ' <span class=cap>' + rs.map((r) => {
    const same = (all || []).filter((q) => q.address !== p.address && (q.filesRoots || []).some((x) => x.model === r.model && x.root === r.root)).map((q) => q.name || (q.address || '').slice(0, 8));
    return (r.model + ' files root ' + r.root.slice(0, 8) + (same.length ? ', the same files as ' + same.join(', ') : '')).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
  }).join(' \u00b7 ') + '</span>';
}

/** The console's sentence, beside where the wallet stands, on the models nodes on the map keep for $OREY holders and at
 * how many of them this wallet gets in; nothing when no node keeps one. Self-contained: the page inlines it. */
/** The sentence beside where this wallet stands on the nodes of the map that keep slots for $OREY holders, and where this
 * wallet takes them (it gets the node's holder price there); empty when none does. Self-contained: the page inlines it. */
/** The first tile of the console's summary: the route, or what every request is held to (--private-only, --holder-only).
 * Self-contained: the page inlines it. */
export function routeTile(s: { route?: string; privateOnly?: boolean; holderOnly?: boolean }): [string, string] {
  if (s.privateOnly) return ['private only', s.holderOnly ? 'every request sealed, at your $OREY holder price' : 'every request sealed'];
  if (s.holderOnly) return ['holder only', 'every request at your $OREY holder price'];
  return [s.route || '', 'default route'];
}

/** The summary tile beside what was spent today: what holding $OREY took off today's answers (UTC); nothing when none
 * came at a holder price. Self-contained: the page inlines it. */
export function heldTodayTile(s: { heldToday?: { answers: number; usd: string } }): [string, string] | null {
  const h = s.heldToday;
  if (!h || !h.answers) return null;
  return ['$' + h.usd, 'off ' + (h.answers === 1 ? 'one answer' : h.answers.toLocaleString('en-US') + ' answers') + ' today, for holding $OREY'];
}

/** The summary tile for a router without the $OREY holder price: what holder prices would have taken off today's answers
 * paid at list price at nodes that list one (UTC); nothing when a holder price took something off today or none would
 * have. Self-contained: the page inlines it. */
export function couldTodayTile(s: { heldToday?: { answers: number }; couldToday?: { answers: number; usd: string } }): [string, string] | null {
  const c = s.couldToday;
  if ((s.heldToday && s.heldToday.answers) || !c || !c.answers || !/^\d+(\.\d+)?$/.test(String(c.usd)) || !(Number(c.usd) > 0)) return null;
  return ['up to $' + c.usd, 'off ' + (c.answers === 1 ? 'one answer today at its $OREY holder price' : c.answers.toLocaleString('en-US') + ' answers today at their $OREY holder prices')];
}

/** The console's sentence on the newest change in this wallet's $OREY holder prices on the map (`holderNews`, newest
 * first), with when it was seen; empty when there has been none since the router started. Self-contained: the page
 * inlines it. */
export function holderNewsSentence(s: { holderNews?: { at: number; line: string }[] }): string {
  const n = s.holderNews && s.holderNews[0];
  if (!n) return '';
  const d = new Date(n.at);
  const more = s.holderNews!.length - 1;
  return n.line + ' (' + String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') + ' UTC' + (more > 0 ? ', after ' + more + ' more since the router started' : '') + ').';
}

/** The console's sentence on what $OREY holder prices and checks have read on chain since the router started
 * (`holderReads`): the supply, the wallets, and how many wallets it keeps in memory; empty before any read.
 * Self-contained: the page inlines it. */
export function holderReadsSentence(s: { holderReads?: { supply: number; wallets: number; kept?: number } }): string {
  const r = s.holderReads;
  if (!r || (!r.supply && !r.wallets)) return '';
  return 'For $OREY holder prices and checks, this router has read the supply ' + r.supply + ' time' + (r.supply === 1 ? '' : 's') + ' and ' + r.wallets + ' wallet' + (r.wallets === 1 ? '' : 's') + ' on chain since it started' + (typeof r.kept === 'number' ? ', and keeps ' + r.kept + ' wallet' + (r.kept === 1 ? '' : 's') + ' in memory' : '') + '.';
}

/** The console's sentence on the $OREY holder checks apps asked this router for since it started (`holderChecks`), the
 * busiest app first; empty when there have been none. Self-contained: the page inlines it. */
export function holderChecksSentence(s: { holderChecks?: { answered: number; holders: number; apps?: { app: string; answered: number; holders: number }[] } }): string {
  const c = s.holderChecks;
  if (!c || !c.answered) return '';
  const apps = c.apps || [];
  if (!apps.length) return 'Holder checks from apps since this router started: ' + c.answered + ' (' + c.holders + ' holder' + (c.holders === 1 ? '' : 's') + ').';
  const named = apps.slice(0, 3).map((a) => a.app + ' ' + a.answered + ' (' + a.holders + ' holder' + (a.holders === 1 ? '' : 's') + ')');
  const more = apps.length - named.length;
  return 'Holder checks from apps since this router started: ' + named.join(', ') + (more > 0 ? ' and ' + more + ' more app' + (more === 1 ? '' : 's') : '') + '.';
}

/** The console's sentence on :holder: the models this wallet gets its $OREY holder price on somewhere, which a request
 * names with :holder to ask only the nodes that give it; empty when there are none. With --holder-only it says every
 * request already asks only those nodes. Self-contained: the page inlines it. */
export function holderTagSentence(s: { holderPriceModels?: string[]; holderOnly?: boolean }): string {
  const m = s.holderPriceModels || [];
  if (!m.length) return s.holderOnly ? 'This router asks only the nodes that give this wallet its holder price, for every request (--holder-only), and none gives it one yet, so every request is refused; x-orrery-holder-only: 0 sends a request past it.' : '';
  const named = m.slice(0, 5);
  const more = m.length - named.length;
  const list = more > 0 ? named.join(', ') + ' and ' + more + ' more' : named.length > 1 ? named.slice(0, -1).join(', ') + ' and ' + named[named.length - 1] : named[0];
  if (s.holderOnly) return 'This router asks only the nodes that give this wallet its holder price, for every request (--holder-only): it gets one on ' + list + '; x-orrery-holder-only: 0 sends a request past it.';
  return 'This wallet gets its holder price on ' + list + ': add :holder to the model name (' + m[0] + ':holder) to ask only the nodes that give it.';
}

export function holderSlotsSentence(s: { providers?: { holderSlots?: { kept: number; of: number }; yourOff?: number }[] }): string {
  const keeping = (s.providers || []).filter((p) => p.holderSlots && p.holderSlots.kept > 0);
  if (!keeping.length) return '';
  const inAt = keeping.filter((p) => (p.yourOff || 0) > 0).length;
  return 'Slots kept for $OREY holders on the map: at ' + keeping.length + ' node' + (keeping.length === 1 ? '' : 's') + '; this wallet takes them ' + (inAt === 0 ? 'at none yet' : inAt === keeping.length ? (keeping.length === 1 ? 'there' : 'at all of them') : 'at ' + inAt + ' of them') + '.';
}

/** The console's sentence on the nodes on the map open to $OREY holders first, until when, and at how many of them this
 * wallet gets in; nothing when none is. Self-contained: the page inlines it. */
export function holdersFirstMapSentence(s: { providers?: { name?: string | null; address?: string; holdersFirst?: { until: string; youGetIn: boolean } }[] }): string {
  const open = (s.providers || []).filter((p) => p.holdersFirst && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(p.holdersFirst.until));
  if (!open.length) return '';
  const where = open.map((p) => (p.name || (p.address || '').slice(0, 8)) + ' until ' + Number(p.holdersFirst!.until.slice(8, 10)) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(p.holdersFirst!.until.slice(5, 7)) - 1] + ' ' + p.holdersFirst!.until.slice(11, 16) + ' UTC').join(', ');
  const inAt = open.filter((p) => p.holdersFirst!.youGetIn).length;
  return 'Open to $OREY holders first on the map: ' + where + '; ' + (inAt === 0 ? 'this wallet does not get in yet' : 'this wallet gets in at ' + (inAt === open.length ? (open.length === 1 ? 'it' : 'all of them') : inAt + ' of them')) + '.';
}

/** The router console's line on what this wallet's $OREY gets it on the map right now, node by node, from the rows the
 * router already keeps: its holder price and the most it takes off, slots kept for holders at those nodes, models kept
 * for holders it gets into, nodes open to holders first it gets into, nodes in their holder hours of the day (`now`)
 * that let it in, longer answers, and more requests a minute. Empty when it gets none of them. */
export function perksOnMapSentence(s: { providers?: { yourOff?: number; holderSlots?: { kept: number; of: number }; holdersOnly?: { models: string[]; youGetIn: boolean }; holdersFirst?: { until: string; youGetIn: boolean }; holderHours?: { from: string; to: string; youGetIn: boolean }; holderLonger?: { models: { model: string; upTo: number; others: number }[]; youGetIt: boolean }; walletCap?: { perMinute: number; holders?: number; yours: number } }[] }, now = Date.now()): string {
  const ps = s.providers || [];
  const at = Math.floor(now / 60000) % 1440;
  const inHours = ps.filter((p) => {
    const h = p.holderHours;
    if (!h || !h.youGetIn || !/^([01]\d|2[0-3]):[0-5]\d$/.test(h.from) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(h.to)) return false;
    const from = Number(h.from.slice(0, 2)) * 60 + Number(h.from.slice(3)), to = Number(h.to.slice(0, 2)) * 60 + Number(h.to.slice(3));
    return from < to ? at >= from && at < to : from > to && (at >= from || at < to);
  }).length;
  const priced = ps.filter((p) => (p.yourOff || 0) > 0);
  const longer = ps.filter((p) => p.holderLonger && p.holderLonger.youGetIt && p.holderLonger.models.length);
  const items: [string, number, string][] = [
    ['the holder price', priced.length, priced.length ? ', up to −' + Math.max(...priced.map((p) => p.yourOff || 0)) / 100 + '%' : ''],
    ['slots kept for holders', priced.filter((p) => p.holderSlots && p.holderSlots.kept > 0).length, ''],
    ['models kept for holders', ps.filter((p) => p.holdersOnly && p.holdersOnly.youGetIn && p.holdersOnly.models.length).length, ''],
    ['in early', ps.filter((p) => p.holdersFirst && p.holdersFirst.youGetIn).length, ''],
    ['every model in holder hours', inHours, ''],
    ['longer answers', longer.length, longer.length ? ', up to ' + Math.max(...longer.map((p) => Math.max(...p.holderLonger!.models.map((m) => m.upTo)))).toLocaleString('en-US') + ' tokens out' : ''],
    ['more requests a minute', ps.filter((p) => p.walletCap && p.walletCap.holders && p.walletCap.holders > p.walletCap.perMinute && p.walletCap.yours >= p.walletCap.holders).length, ''],
  ];
  const bits = items.filter((x) => x[1] > 0).map((x) => x[0] + ' at ' + x[1] + ' node' + (x[1] === 1 ? '' : 's') + x[2]);
  return bits.length ? 'What this wallet’s $OREY gets it on the map right now: ' + bits.join(' · ') + '.' : '';
}

export function holderModelsSentence(s: { providers?: { holdersOnly?: { models: string[]; youGetIn: boolean } }[] }): string {
  const keeping = (s.providers || []).filter((p) => p.holdersOnly && p.holdersOnly.models.length);
  if (!keeping.length) return '';
  const models: string[] = [];
  for (const p of keeping) for (const m of p.holdersOnly!.models) if (models.indexOf(m) < 0) models.push(m);
  const inAt = keeping.filter((p) => p.holdersOnly!.youGetIn).length;
  return 'Kept for $OREY holders on the map: ' + models.length + ' model' + (models.length === 1 ? '' : 's') + ' at ' + keeping.length + ' node' + (keeping.length === 1 ? '' : 's') + '; this wallet gets in at ' + (inAt === keeping.length ? (keeping.length === 1 ? 'it' : 'all of them') : inAt + ' of them') + '.';
}

/** The note on a peer row met on this network about its map of the network: what it passed on (and, when it keeps the
 * map for $OREY holders, that this wallet was let in), that it keeps the map for $OREY holders and this wallet was not let
 * in, or that it did not answer. Self-contained: the page inlines it. */
export function lanShareCap(p: { lanShared?: number | null; lanHoldersOnly?: boolean; lanHolderIn?: boolean }): string {
  if (p.lanHoldersOnly) return ' <span class=cap>keeps its map of this network for $OREY holders</span>';
  if (p.lanShared === null) return ' <span class=cap>did not answer /orrery/lan</span>';
  return typeof p.lanShared === 'number' ? ' <span class=cap>passed on ' + p.lanShared + ' heard here' + (p.lanHolderIn ? ', kept for $OREY holders and open to this wallet' : '') + '</span>' : '';
}

/** The note on a peer row whose clock is two minutes or more from this computer's, for a wallet that rides holder lanes:
 * that router takes no $OREY pass from it, since a pass is good only within two minutes of the time it was signed.
 * Nothing for a close clock or a wallet with no pass. Self-contained: the page inlines it. */
export function peerClockCap(p: { clockMs?: number }, lane: boolean): string {
  const ms = Math.abs(p.clockMs ?? 0);
  if (!lane || ms < 120000) return '';
  const span = ms < 5400000 ? Math.round(ms / 60000) + ' min' : Math.round(ms / 3600000) + ' h';
  return ' <span class=cap>its clock is ' + span + ' ' + ((p.clockMs ?? 0) > 0 ? 'ahead of' : 'behind') + ' this computer\u2019s: it takes no $OREY pass from this wallet</span>';
}

/** The note on a request in the console's list when it went to a model its node keeps for $OREY holders, or nothing:
 * for a node in its holders-first window, until when (`firstUntil`, an ISO time); for a node in its holder hours, until
 * when they end (`hoursUntil`). Self-contained: the page inlines it. */
export function tripKeptCap(t: { holdersOnly?: boolean; firstUntil?: string; hoursUntil?: string }): string {
  if (!t.holdersOnly) return '';
  if (t.hoursUntil && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(t.hoursUntil)) return ' <span class=cap>in its holder hours, until ' + t.hoursUntil.slice(11, 16) + ' UTC</span>';
  if (!t.firstUntil || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(t.firstUntil)) return ' <span class=cap>a model kept for holders</span>';
  return ' <span class=cap>in early: holders first here until ' + Number(t.firstUntil.slice(8, 10)) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(t.firstUntil.slice(5, 7)) - 1] + ' ' + t.firstUntil.slice(11, 16) + ' UTC</span>';
}

/** The note on a request in the console's list when a busy node let it in ahead of requests without a holder price, or
 * nothing. Self-contained: the page inlines it. */
export function tripAheadCap(t: { ahead?: number }): string {
  return t.ahead ? ' <span class=go>ahead of ' + t.ahead + ' in line</span>' : '';
}

/** The note on a request in the console's list when a peer relay full for the day carried it anyway because this wallet
 * holds $OREY, or nothing. Self-contained: the page inlines it. */
export function tripRelayLaneCap(t: { relayLane?: boolean }): string {
  return t.relayLane ? ' <span class=go>past a full relay, for holding $OREY</span>' : '';
}

/** The note on a request in the console's list when a node answered it in a slot it keeps for $OREY holders while every
 * other slot was answering, or nothing. Self-contained: the page inlines it. */
export function tripHolderSlotCap(t: { keptSlot?: boolean }): string {
  return t.keptSlot ? ' <span class=go>in a slot kept for $OREY holders, the rest full</span>' : '';
}

/** The note on a request in the console's list when the router asked its node first because it tied with another at
 * the top of the route and its operator holds $OREY, or nothing. Self-contained: the page inlines it. */
/** The note on a request in the console's list when a node let this wallet in past the requests a minute it takes from
 * other wallets, for holding $OREY, or nothing. Self-contained: the page inlines it. */
export function tripPastCapCap(t: { pastCap?: number }): string {
  return t.pastCap ? ' <span class=go>past the ' + t.pastCap.toLocaleString('en-US') + ' a minute it takes from other wallets, for holding $OREY</span>' : '';
}

/** The note on a request in the console's list when its node took a longer prompt or gave a longer answer than it does
 * other wallets, for holding $OREY: the tokens and the number others get, or nothing. Self-contained: the page inlines it. */
export function tripPastLimitsCap(t: { inputTokens: number; outputTokens: number; roomierThan?: number; longerThan?: number }): string {
  const room = t.roomierThan && t.inputTokens > t.roomierThan ? ' <span class=go>' + t.inputTokens.toLocaleString('en-US') + ' tokens in, past the ' + t.roomierThan.toLocaleString('en-US') + ' other wallets can send, for holding $OREY</span>' : '';
  const out = t.longerThan && t.outputTokens > t.longerThan ? ' <span class=go>' + t.outputTokens.toLocaleString('en-US') + ' tokens out, past the ' + t.longerThan.toLocaleString('en-US') + ' other wallets get, for holding $OREY</span>' : '';
  return room + out;
}

/** An answer from a node asked first because it was in its first week on the network. */
export function tripNewcomerCap(t: { newcomer?: boolean }): string {
  return t.newcomer ? ' <span class=cap>asked first in its first week</span>' : '';
}

export function tripTiebreakCap(t: { operatorTiebreak?: boolean }): string {
  return t.operatorTiebreak ? ' <span class=cap>won the tie on its operator\u2019s $OREY</span>' : '';
}

/** The notes on a request in the console's list when the busy node that answered it went back into the place it kept for
 * this wallet since its last step, or said it keeps the place for the next step and for how long; nothing otherwise.
 * Self-contained: the page inlines it. */
export function tripPlaceCap(t: { placeHeld?: number; placeResumed?: boolean }): string {
  const held = Number(t.placeHeld);
  return (t.placeResumed ? ' <span class=go>back in the place kept since its last step</span>' : '') + (Number.isInteger(held) && held > 0 && held <= 60 ? ' <span class=cap>place kept ' + held + ' s for the next step</span>' : '');
}

/** The tag on a request in the console's list that came from a job kept private: the job's name, so the answers held to
 * an enclave this router verified stand out, or nothing. Self-contained: the page inlines it. */
export function tripPrivateJobCap(t: { task?: string; privateTask?: boolean }): string {
  if (t.privateTask !== true || typeof t.task !== 'string' || !t.task) return '';
  return ' <span class=privtag title="every answer of this job goes sealed to an enclave this router verified, or is refused">private job ' + t.task.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c) + '</span>';
}

/** The note on a request in the console's list that came at this wallet's $OREY holder price: the share the node took
 * off and the dollars that took off this answer, or nothing. Self-contained: the page inlines it. */
export function tripOffCap(t: { off?: number; saved?: string }): string {
  if (!t.off) return '';
  const saved = /^\d+(\.\d+)?$/.test(String(t.saved ?? '')) && Number(t.saved) > 0 ? ', $' + t.saved + ' off' : '';
  return ' <span class=go>holder \u2212' + t.off / 100 + '%' + saved + '</span>';
}

/** The note on a request in the console's list that was paid at list price at a node that lists a $OREY holder price:
 * that node's top holder discount and what it would have taken off this answer, or nothing. Self-contained: the page
 * inlines it. */
export function tripCouldCap(t: { off?: number; couldOff?: number; couldSave?: string }): string {
  const off = Number(t.couldOff);
  const save = String(t.couldSave ?? '');
  if (t.off || !Number.isInteger(off) || off <= 0 || off >= 10000 || !/^\d+(\.\d+)?$/.test(save) || !(Number(save) > 0)) return '';
  return ' <span class=dim>holder price here \u2212' + off / 100 + '%: up to $' + save + ' off</span>';
}

/** The note beside a node's name when it keeps some of its answering slots for $OREY holders (from its /health), or
 * nothing. Self-contained: the page inlines it. */
export function holderSlotsCap(p: { holderSlots?: { kept: number; of: number } }): string {
  const h = p.holderSlots;
  return h ? ' <span class=cap>keeps ' + h.kept + ' of ' + h.of + ' slots for $OREY holders</span>' : '';
}

/** The note beside a node's name while it is open to $OREY holders first: until when, and whether this router's wallet
 * gets in there; nothing for a node that is not. Self-contained: the page inlines it. */
export function holdersFirstCap(p: { holdersFirst?: { until: string; youGetIn: boolean } }): string {
  const h = p.holdersFirst;
  if (!h || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(h.until)) return '';
  const when = Number(h.until.slice(8, 10)) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(h.until.slice(5, 7)) - 1] + ' ' + h.until.slice(11, 16) + ' UTC';
  return ' <span class=cap>open to $OREY holders first until ' + when + ', ' + (h.youGetIn ? 'your wallet gets in' : 'not open to your wallet yet') + '</span>';
}

/** The note beside a node's name when this router has read that its operator holds $OREY, so it is asked first when it
 * ties at the top of a route; nothing otherwise. Self-contained: the page inlines it. */
export function operatorTieCap(p: { operatorHolds?: { holds: boolean; readAt: string } }): string {
  return p.operatorHolds && p.operatorHolds.holds ? ' <span class=cap>its operator holds $OREY, asked first on a tie</span>' : '';
}

/** The note beside a node's name when it gives $OREY holders longer answers on some models: up to how many tokens out,
 * what everyone else gets, and whether this router's wallet gets them; nothing otherwise. Self-contained: the page
 * inlines it. */
export function holderLongerCap(p: { holderLonger?: { models: { model: string; upTo: number; others: number }[]; youGetIt: boolean } }): string {
  const h = p.holderLonger;
  if (!h || !h.models || !h.models.length) return '';
  return ' <span class=cap>longer answers for $OREY holders: ' + h.models.map((m) => 'up to ' + m.upTo.toLocaleString('en-US') + ' tokens out on ' + m.model + ' (' + m.others.toLocaleString('en-US') + ' for others)').join(', ') + ', ' + (h.youGetIt ? 'your wallet gets them' : 'not your wallet yet') + '</span>';
}

/** The note beside a node's name when it takes longer prompts from $OREY holders on some models (holderContext): up to
 * how many tokens in on each, what everyone else sends, and whether this router's wallet can send them; nothing
 * otherwise. Self-contained: the page inlines it. */
export function holderRoomCap(p: { holderRoom?: { models: { model: string; upTo: number; others: number }[]; youGetIt: boolean } }): string {
  const h = p.holderRoom;
  if (!h || !h.models || !h.models.length) return '';
  return ' <span class=cap>longer prompts for $OREY holders: ' + h.models.map((m) => 'up to ' + m.upTo.toLocaleString('en-US') + ' tokens in on ' + m.model + ' (' + m.others.toLocaleString('en-US') + ' for others)').join(', ') + ', ' + (h.youGetIt ? 'your wallet can send them' : 'not your wallet yet') + '</span>';
}

/** The note beside a node's name when its list caps the requests a minute it takes from one wallet: what this router's
 * wallet gets there, what holders or everyone else get, and its answers from the node in the last minute; nothing
 * otherwise. Self-contained: the page inlines it. */
export function walletCapNodeCap(p: { walletCap?: { perMinute: number; holders?: number; yours: number; lastMinute: number } }): string {
  const w = p.walletCap;
  if (!w) return '';
  const holds = !!w.holders && w.yours === w.holders;
  return ' <span class=cap>takes ' + w.yours.toLocaleString('en-US') + ' requests a minute from your wallet' + (holds ? ', for holding $OREY (' + w.perMinute.toLocaleString('en-US') + ' for others)' : w.holders ? ' (' + w.holders.toLocaleString('en-US') + ' with its $OREY holder price)' : '') + ', answered ' + w.lastMinute.toLocaleString('en-US') + ' in the last minute</span>';
}

/** The note beside a node's name when it keeps every model for $OREY holders at set hours of every day (holderHours):
 * the hours, and whether this router's wallet gets in then; nothing for a node without them. Self-contained: the page
 * inlines it. */
export function holderHoursCap(p: { holderHours?: { from: string; to: string; youGetIn: boolean } }): string {
  const h = p.holderHours;
  if (!h || !/^\d\d:\d\d$/.test(h.from) || !/^\d\d:\d\d$/.test(h.to)) return '';
  return ' <span class=cap>keeps every model for $OREY holders from ' + h.from + ' to ' + h.to + ' UTC every day, ' + (h.youGetIn ? 'your wallet gets in' : 'not open to your wallet then') + '</span>';
}

/** The note beside a node's name on the holder prices it lists, from the smallest share up, and the one this wallet gets
 * there; nothing for a node without holder prices. Self-contained: the page inlines it. */
export function holderTiersCap(p: { holderTiers?: { share: number; off: number }[]; yourOff?: number }): string {
  const t = p.holderTiers || [];
  if (!t.length) return '';
  const steps = t.map((x) => '\u2212' + x.off / 100 + '% from ' + x.share / 100 + '%').join(' \u00b7 ');
  return ' <span class=cap>$OREY holders ' + steps + (p.yourOff ? ', yours \u2212' + p.yourOff / 100 + '%' : ', not yours yet') + '</span>';
}

export function consolePage(): string {
  return `${consoleHead(`${NAME} router`, 'Router console')}
<main>
<div><h1><span>Your router.</span> Every request, straight to a provider.</h1><p class="lede">Point any OpenAI-compatible tool at <code id="base">http://127.0.0.1/v1</code>, or an Anthropic client at the same address without <code>/v1</code>. Each answer is paid from your channel to the machine that served it; nothing in between.</p></div>
<div class="stats" id="sum"></div>
<p class="lede" id="standing" hidden></p>
<p class="lede" id="perks" hidden></p>
<section><h2>Recent requests</h2><div class="wrap"><table><thead><tr><th>time</th><th>route</th><th>model</th><th>provider</th><th>tokens</th><th>paid</th><th>first token</th></tr></thead><tbody id="trips"></tbody></table></div></section>
<section><h2>Last 24 hours, by model</h2><div class="wrap"><table><thead><tr><th>model</th><th>answers</th><th>tokens in</th><th>tokens out</th><th>paid</th><th>kept for cache</th></tr></thead><tbody id="spend"></tbody></table></div><p class="lede" id="spendnote" hidden></p><p class="lede" id="spendway" hidden></p><p class="lede" id="spendkinds" hidden></p></section>
<section><div class="pay"><h2>Paid by day (UTC), last 7 days</h2><a class="check" id="spendcsv" href="/orrery/spend?by=day&amp;since=90d&amp;format=csv" download="orrery-spend-by-day.csv">Download 90 days as CSV</a></div><div class="wrap"><table><thead><tr><th>day</th><th>answers</th><th>tokens in</th><th>tokens out</th><th>paid</th></tr></thead><tbody id="spendday"></tbody></table></div><p class="lede" id="spendmonth" hidden></p><p class="lede" id="spendheld" hidden></p><p class="lede" id="spendprivate" hidden></p><p class="lede" id="spendlan" hidden></p><p class="lede" id="spendweights" hidden></p><div class="wrap" id="spendbuildswrap" hidden><table><thead><tr><th>weights, as each node states them</th><th>answers</th><th>paid</th></tr></thead><tbody id="spendbuilds"></tbody></table></div></section>
<section id="rootsec" hidden><h2>Paid by weight files, last 7 days</h2><div class="wrap"><table><thead><tr><th>weight files, by the name that asks for them</th><th>answers</th><th>paid</th></tr></thead><tbody id="spendroots"></tbody></table></div></section>
<section id="cardsec" hidden><div class="pay"><h2>This month, as a card</h2><button class="check" id="cardsave" type="button">Download PNG</button></div><canvas id="card" width="2400" height="1260" style="display:block;width:100%;height:auto;border:1px solid var(--line);border-radius:14px"></canvas></section>
<section id="agentsec" hidden><h2>Agents today (UTC)</h2><div class="wrap"><table><thead><tr><th>agent</th><th>daily limit</th><th>spent</th><th>answers</th><th>left</th><th>models</th><th>route</th><th>weights</th></tr></thead><tbody id="agents"></tbody></table></div></section>
<section id="jobsec" hidden><h2>Jobs</h2><button class="check" id="jobprivonly" type="button" aria-pressed="false" title="List only the jobs kept private">Private only</button><div class="wrap" id="jobswrap"><table><thead><tr><th>job</th><th>spent</th><th>left</th><th>answers</th><th>sealed in an enclave</th></tr></thead><tbody id="jobs"></tbody></table></div><p id="jobpriv" hidden></p><a class="check" id="jobscsv" href="/orrery/spend?by=task&amp;since=30d&amp;private=1&amp;format=csv" download="orrery-spend-private-by-task.csv" title="the rows of orrery spend --private --by task --since 30d --csv" hidden>Download the private jobs&#39; bill, 30 days, as CSV</a><div id="jobsealed" hidden></div></section>
<section><h2>Providers</h2><p class="lede" id="privacy" hidden></p><div class="wrap"><table><thead><tr><th>name</th><th>models</th><th>settled on chain</th><th>enclave</th><th>model server</th><th>this router’s record</th><th>state</th></tr></thead><tbody id="prov"></tbody></table></div></section>
<section><h2>Enclaves</h2><div id="enclaves"></div></section>
<section id="p2psec" hidden><h2>Peers</h2><p class="lede" id="p2pline" hidden></p><div class="wrap"><table><thead><tr><th>peer</th><th>signed by</th><th>nodes</th><th>state</th></tr></thead><tbody id="peers"></tbody></table></div></section>
<section><h2>Channels</h2><div class="wrap"><table><thead><tr><th>provider</th><th>channel</th><th>deposit</th><th>spent</th><th>left</th></tr></thead><tbody id="ch"></tbody></table></div></section>
</main><script>
const paidCell=${paidCell.toString()};
const failedNote=${failedNote.toString()};
const skipNote=${skipNote.toString()};
const unansweredNote=${unansweredNote.toString()};
const spendNotes=${spendNotes.toString()};
const travelNote=${travelNote.toString()};
const heldNote=${heldNote.toString()};
const weightsRows=${weightsRows.toString()};
const rootRows=${rootRows.toString()};
const rootSpendHint=${rootSpendHint.toString()};
const rootAskRow=${rootAskRow.toString()};
const jobRows=${jobRows.toString()};
const privateJobsLine=${privateJobsLine.toString()};
const jobsListPrivateLine=${jobsListPrivateLine.toString()};
const privateOnlyJobsLine=${privateOnlyJobsLine.toString()};
const jobSealedHtml=${jobSealedHtml.toString()};
const enclavesHtml=${enclavesHtml.toString()};
const lanBits=${lanBits.toString()};
const foundCap=${foundCap.toString()};
const holderModelsCap=${holderModelsCap.toString()};
const filesRootCap=${filesRootCap.toString()};
const holderModelsSentence=${holderModelsSentence.toString()};
const holdersFirstMapSentence=${holdersFirstMapSentence.toString()};
const holderSlotsSentence=${holderSlotsSentence.toString()};
const holderTagSentence=${holderTagSentence.toString()};
const holderNewsSentence=${holderNewsSentence.toString()};
const holderChecksSentence=${holderChecksSentence.toString()};
const holderReadsSentence=${holderReadsSentence.toString()};
const perksOnMapSentence=${perksOnMapSentence.toString()};
const routeTile=${routeTile.toString()};
const heldTodayTile=${heldTodayTile.toString()};
const couldTodayTile=${couldTodayTile.toString()};
const lanShareCap=${lanShareCap.toString()};
const peerClockCap=${peerClockCap.toString()};
const tripKeptCap=${tripKeptCap.toString()};
const tripAheadCap=${tripAheadCap.toString()};
const tripRelayLaneCap=${tripRelayLaneCap.toString()};
const tripHolderSlotCap=${tripHolderSlotCap.toString()};
const tripPlaceCap=${tripPlaceCap.toString()};
const tripTiebreakCap=${tripTiebreakCap.toString()};
const tripNewcomerCap=${tripNewcomerCap.toString()};
const tripPastCapCap=${tripPastCapCap.toString()};
const tripPastLimitsCap=${tripPastLimitsCap.toString()};
const tripOffCap=${tripOffCap.toString()};
const tripCouldCap=${tripCouldCap.toString()};
const tripPrivateJobCap=${tripPrivateJobCap.toString()};
const holderTiersCap=${holderTiersCap.toString()};
const holderSlotsCap=${holderSlotsCap.toString()};
const holdersFirstCap=${holdersFirstCap.toString()};
const holderHoursCap=${holderHoursCap.toString()};
const operatorTieCap=${operatorTieCap.toString()};
const holderLongerCap=${holderLongerCap.toString()};
const holderRoomCap=${holderRoomCap.toString()};
const walletCapNodeCap=${walletCapNodeCap.toString()};
const proxyBit=${proxyBit.toString()};
const lanRelaysBit=${lanRelaysBit.toString()};
const nearBit=${nearBit.toString()};
const shareBit=${shareBit.toString()};
const holderBit=${holderBit.toString()};
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let cardMonth='';
let selJob='',jobPrivOnly=false,jobBook=null;
function drawJobs(){const tk=jobBook;if(!tk)return;const pj=(tk.tasks||[]).filter(t=>t.private===true);const jt=(jobPrivOnly?pj:(tk.tasks||[])).slice(0,20);document.getElementById('jobs').innerHTML=jobRows(jt,selJob,jobPrivOnly);document.getElementById('jobsec').hidden=!(tk.tasks||[]).length;document.getElementById('jobswrap').hidden=!jt.length;{const jp=document.getElementById('jobpriv'),jl=jobsListPrivateLine((tk.tasks||[]).filter(t=>t.private===true).length,(tk.tasks||[]).length,jt.length),jo=jobPrivOnly?privateOnlyJobsLine(pj.length,(tk.tasks||[]).length,jt.length):jl;jp.textContent=jo;jp.hidden=!jo;}document.getElementById('jobscsv').hidden=!(jobPrivOnly&&pj.length);}
document.getElementById('jobprivonly').addEventListener('click',e=>{jobPrivOnly=!jobPrivOnly;e.currentTarget.setAttribute('aria-pressed',String(jobPrivOnly));drawJobs();});
async function showJobSealed(){const el=document.getElementById('jobsealed');if(!selJob){el.hidden=true;el.innerHTML='';return;}try{const r=await (await fetch('/orrery/sealed?task='+encodeURIComponent(selJob))).json();el.innerHTML=jobSealedHtml(selJob,r);el.hidden=false;}catch(e){}}
document.getElementById('jobs').addEventListener('click',e=>{const b=e.target.closest('[data-sealed]');if(!b)return;selJob=selJob===b.dataset.sealed?'':b.dataset.sealed;for(const x of document.querySelectorAll('#jobs [data-sealed]'))x.setAttribute('aria-expanded',String(x.dataset.sealed===selJob));showJobSealed();});
function drawCard(m){const c=document.getElementById('card'),x=c.getContext('2d'),v=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim(),W=1200,H=630,P=64;x.setTransform(c.width/W,0,0,c.height/H,0,0);
cardMonth=m.month;const name=new Date(m.month+'-01T00:00:00Z').toLocaleString('en-US',{month:'long',year:'numeric',timeZone:'UTC'});
x.fillStyle=v('--bg')||'#000';x.fillRect(0,0,W,H);x.textBaseline='alphabetic';
x.font="500 26px 'Geist Mono',monospace";x.fillStyle=v('--fg2');x.textAlign='left';x.fillText('orrery router',P,P+22);x.textAlign='right';x.fillStyle=v('--fg3');x.fillText(name+' so far (UTC)',W-P,P+22);x.textAlign='left';
x.font="500 132px 'Instrument Sans',sans-serif";x.fillStyle=v('--fg');x.fillText('$'+m.usd,P-6,P+250);
x.font="400 34px 'Instrument Sans',sans-serif";x.fillStyle=v('--fg2');x.fillText('paid for '+Number(m.answers).toLocaleString('en-US')+' answer'+(m.answers===1?'':'s')+', each straight to the node that gave it',P,P+318);
if(m.saved&&Number(m.saved)>0){x.font="500 44px 'Instrument Sans',sans-serif";x.fillStyle=v('--green');x.fillText('$'+m.saved+' saved by holding $OREY',P,P+400);}
x.font="400 22px 'Geist Mono',monospace";x.fillStyle=v('--fg3');x.fillText("from my router's own log, on my machine",P,H-P);x.textAlign='right';x.fillText('0% taken in between',W-P,H-P);x.textAlign='left';}
document.getElementById('cardsave').onclick=()=>document.getElementById('card').toBlob(b=>{if(!b)return;const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='orrery-'+(cardMonth||'month')+'.png';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);});
async function tick(){try{const s=await (await fetch('/orrery/status')).json();const hv=document.querySelector('.here');if(hv&&s.version)hv.textContent='Router console · orrery-node '+s.version;
document.getElementById('base').textContent='http://127.0.0.1:'+location.port+'/v1';
const rt=routeTile(s),ht=heldTodayTile(s),ct=couldTodayTile(s);document.getElementById('sum').classList.toggle('five',!!ht);if(ct)document.getElementById('sum').classList.add('five');document.getElementById('sum').innerHTML='<div><b>'+esc(rt[0])+'</b><span class=cap>'+esc(rt[1])+'</span></div><div><b class=go>$'+esc(s.spentToday)+'</b><span class=cap>spent today</span></div>'+(ht?'<div><b class=go>'+esc(ht[0])+'</b><span class=cap>'+esc(ht[1])+'</span></div>':'')+(ct?'<div><b class=dim>'+esc(ct[0])+'</b><span class=cap>'+esc(ct[1])+'</span></div>':'')+'<div><b>'+s.providers.length+'</b><span class=cap>providers</span></div><div><b>'+s.channels.length+'</b><span class=cap>open channels</span></div>';
const st=document.getElementById('standing'),sl=(s.holder&&s.holder.line?s.holder.line:'')+(s.holder&&s.holder.lane?' Peer relays carry this wallet past their daily limit: it rides the $OREY holder lanes.':'')+(holderModelsSentence(s)?' '+holderModelsSentence(s):'')+(holdersFirstMapSentence(s)?' '+holdersFirstMapSentence(s):'')+(holderSlotsSentence(s)?' '+holderSlotsSentence(s):'')+(holderTagSentence(s)?' '+holderTagSentence(s):'')+(holderNewsSentence(s)?' '+holderNewsSentence(s):'')+(s.holder&&s.holder.clock&&s.holder.clock.line?' '+s.holder.clock.line:'')+(holderChecksSentence(s)?' '+holderChecksSentence(s):'')+(holderReadsSentence(s)?' '+holderReadsSentence(s):'');st.textContent=sl.trim();st.hidden=!sl.trim();const pk=document.getElementById('perks'),pks=perksOnMapSentence(s);pk.textContent=pks;pk.hidden=!pks;
const ag=s.agents||[];document.getElementById('agents').innerHTML=ag.map(a=>'<tr><td>'+esc(a.name)+'</td><td>'+(a.cap===null?'none':'$'+esc(a.cap))+'</td><td class=go>$'+esc(a.spent)+'</td><td>'+esc(a.answers??0)+'</td><td>'+(a.left===null?'—':Number(a.left)>0?'$'+esc(a.left):'<span class=stop>spent until 00:00 UTC</span>')+'</td><td class=reach>'+(a.models&&a.models.length?a.models.map(esc).join(', '):'any')+(a.blocked&&a.blocked.length?'<br><span class=dim>cannot reach '+a.blocked.map((b)=>esc(b.model)+' ('+esc(b.why)+')').join(', ')+'</span>':'')+'</td><td>'+(a.route?esc(a.route):'as asked')+'</td><td>'+(a.weights?esc(a.weights):'as asked')+'</td></tr>').join('');document.getElementById('agentsec').hidden=!ag.length;
try{jobBook=await (await fetch('/orrery/tasks')).json();drawJobs();if(selJob)showJobSealed();}catch(e){}
try{document.getElementById('enclaves').innerHTML=enclavesHtml(await (await fetch('/orrery/enclaves')).json());}catch(e){}
document.getElementById('trips').innerHTML=s.trips.map(t=>'<tr><td>'+new Date(t.at).toLocaleTimeString()+'</td><td>'+esc(t.route)+(t.sealed?' <span class=go>sealed'+(t.enclave?' · '+esc(t.enclave.kind):'')+'</span>':t.wire?' <span class=sig>wire</span>':'')+tripPrivateJobCap(t)+(t.lan?' <span class=cap>this network</span>':'')+tripOffCap(t)+tripCouldCap(t)+tripKeptCap(t)+tripAheadCap(t)+tripRelayLaneCap(t)+tripHolderSlotCap(t)+tripPlaceCap(t)+tripTiebreakCap(t)+tripPastCapCap(t)+tripPastLimitsCap(t)+tripNewcomerCap(t)+'</td><td>'+esc(t.model)+'</td><td>'+esc(t.providerName)+failedNote(t.fellThrough)+(t.cacheKept?' <span class=go>kept for its cache</span>':'')+'</td><td>'+t.inputTokens+'+'+t.outputTokens+'</td><td class=go>'+paidCell(t)+'</td><td>'+t.ttftMs+' ms</td></tr>').join('')||'<tr class=empty><td colspan=7>No requests yet. Point a tool at http://127.0.0.1:'+location.port+'/v1</td></tr>';
{const pe=document.getElementById('privacy');pe.textContent=s.privacy?'Privacy: '+s.privacy.line+'.':'';pe.hidden=!s.privacy;}
{const ps=s.peers||[],rl=s.relay,bits=[];const mp=s.providers||[];if(mp.length&&(ps.length||s.discovery!=='chain')){const mc=f=>mp.filter(p=>(p.found||'rpc')===f).length;bits.push('the map: '+mp.length+' listing'+(mp.length===1?'':'s')+', '+[mc('rpc')?mc('rpc')+' in the RPC\u2019s list':'none in the RPC\u2019s list',mc('peers')?mc('peers')+' from peers':'',mc('record')?mc('record')+' from this router\u2019s own record':'',mc('lan')?mc('lan')+' from this network':'',mc('nodes')?mc('nodes')+' named by nodes':''].filter(Boolean).join(', '));}if(s.peerRelays&&s.peerRelays.length>1)bits.push('your requests to nodes are spread over '+s.peerRelays.length+' peer relays (--spread-relays), each node always through the same one');else if(s.peerRelay)bits.push('your requests to nodes go through '+s.peerRelay+', a peer\u2019s relay (--proxy-via-peers)');else if(s.proxyViaPeers)bits.push('--proxy-via-peers is on, but no peer relay can take your requests now: they go your own way');if(lanRelaysBit(s))bits.push(lanRelaysBit(s));bits.push(...lanBits(s));if(nearBit(s))bits.push(nearBit(s));if(shareBit(s))bits.push(shareBit(s));if(holderBit(s))bits.push(holderBit(s));if(proxyBit(s))bits.unshift(proxyBit(s));if(s.discovery==='peers')bits.push('the listings came from the peers\u2019 notes, each checked on chain');else if(s.discovery==='record')bits.push('the listings came from this router\u2019s own record of the nodes it watched before, each checked on chain');else if(s.discovery==='lan')bits.push('the listings came from nodes on this network, each checked on chain');else if(s.rpcLeftOut)bits.push(s.rpcLeftOut+' listing'+(s.rpcLeftOut===1?'':'s')+' this RPC\u2019s list left out, named by the peers and read on chain');if(ps.length)bits.unshift(ps.length+' peer router'+(ps.length===1?'':'s')+': '+ps.filter(p=>p.signed&&!p.refused).length+' signed, '+ps.filter(p=>p.via).length+' met through a peer, '+ps.filter(p=>p.refused).length+' refused, '+ps.filter(p=>p.relayPort).length+' relaying'+(ps.filter(p=>p.relayPort&&p.relayFull).length?' ('+ps.filter(p=>p.relayPort&&p.relayFull).length+' full for today)':''));const rpe=ps.filter(p=>p.relayPort&&!p.refused);if(rpe.length)bits.push((rpe.length===1?'1 peer relays':rpe.length+' peers relay')+': point --proxy at '+(rpe.length===1?'it':'one')+' and the nodes see that router, not this computer');if(rl)bits.push('relay open on port '+rl.port+': carried '+rl.relayed+(rl.routersToday?' for '+rl.routersToday+' router'+(rl.routersToday===1?'':'s')+' today':'')+(rl.bytes>0?' ('+(rl.bytes<1024?rl.bytes+' B':rl.bytes<1048576?(rl.bytes/1024).toFixed(1)+' KB':(rl.bytes/1048576).toFixed(1)+' MB')+')':'')+', refused '+rl.refused+(rl.open!=null?', '+rl.open+' open now (up to '+rl.perClient+' for one address)':'')+(rl.maxBytes?', '+(rl.today<1048576?(rl.today/1024).toFixed(1)+' KB':(rl.today/1048576).toFixed(1)+' MB')+' of '+(rl.maxBytes/1048576).toFixed(1)+' MB today':'')+(rl.peersOnly?', for peer routers only':''));const pl=document.getElementById('p2pline');pl.textContent=bits.length?bits.join(' \u00b7 ')+'.':'';pl.hidden=!bits.length;document.getElementById('peers').innerHTML=ps.map(p=>'<tr><td>'+(p.name?'<b>'+esc(p.name)+'</b> ':'')+esc(p.url)+(p.pinned?' <span class=cap>pinned</span>':'')+(p.via?' <span class=cap>met through '+esc(p.via)+'</span>':'')+lanShareCap(p)+peerClockCap(p,!!(s.holder&&s.holder.lane))+(p.kept?' <span class=cap>from before the restart</span>':'')+(typeof p.say==='number'&&p.say<1?' <span class=cap>counts '+Math.round(p.say*100)+'% under --trust-peers</span>':'')+(p.relayPort?' <span class=cap>relays on :'+p.relayPort+(p.relayOpen!=null?', '+p.relayOpen+' open':'')+(p.relayFull?', full for today':'')+(p.relayDownFor?', could not be reached, passed over '+Math.max(1,Math.ceil(p.relayDownFor/60))+' more min':'')+'</span>':'')+'</td><td>'+(p.by?esc(p.by.slice(0,4)+'\u2026'+p.by.slice(-4)):p.at===0?'\u2014':p.refused?'\u2014':'<span class=cap>unsigned</span>')+'</td><td>'+p.nodes+(p.unlisted?' <span class=cap>'+p.unlisted+' not on chain</span>':'')+'</td><td>'+(p.refused?'<span class=stop>refused: '+esc(p.refused)+'</span>':p.at===0?'<span class=stop>no answer yet ('+p.missed+' read'+(p.missed===1?'':'s')+' tried)</span>'+(p.retryAt>Date.now()?' <span class=cap>next read in '+Math.max(1,Math.ceil((p.retryAt-Date.now())/60000))+' min</span>':''):'<span class=go>'+(p.signed?'signed, checks':'read, unsigned')+'</span>'+(p.readMs!=null?' <span class=cap>'+p.readMs+' ms</span>':'')+(p.missed?' <span class=cap>no answer to the last '+(p.missed===1?'read':p.missed+' reads')+'</span>':''))+'</td></tr>').join('');document.getElementById('p2psec').hidden=!(ps.length||rl||s.discovery==='peers'||s.discovery==='record'||s.discovery==='lan'||s.rpcLeftOut||s.proxyViaPeers||s.lan||s.lanAnnouncing||s.proxy);}
document.getElementById('prov').innerHTML=s.providers.map(p=>'<tr><td>'+esc(p.name||p.address.slice(0,8))+foundCap(p)+holderTiersCap(p)+holderSlotsCap(p)+holdersFirstCap(p)+operatorTieCap(p)+holderLongerCap(p)+walletCapNodeCap(p)+holderHoursCap(p)+holderRoomCap(p)+(p.via?' <span class=cap>via peer relay '+esc(p.via.replace(/^https?:\\/\\//,''))+'</span>':'')+'</td><td class=reach>'+p.models+holderModelsCap(p)+filesRootCap(p,s.providers)+'</td><td>$'+esc(p.settled)+' · '+p.redeems+' redeems</td><td>'+(p.tee?(p.tee.verified?'<span class=go>verified</span>':'<span class=stop>'+esc(p.tee.reason)+'</span>'):'—')+'</td><td>'+(p.modelServer==='up'?'<span class=go>up</span>'+(p.healthMs!=null?' · '+p.healthMs+' ms':''):p.modelServer==='down'?'<span class=stop>down, skipped</span>':'—')+'</td><td class=rec>'+(p.record&&p.record.length?p.record.map(esc).join('<br>'):p.observed.ok+' ok / '+p.observed.fail+' failed')+'</td><td>'+(p.problem?'<span class=stop>'+esc(p.problem)+'</span>':p.active?(p.full?'<span class=sig>full · asked after the others for '+p.full+' s</span>':'<span class=go>open</span>'):'closed')+'</td></tr>').join('');
try{const sp=await (await fetch('/orrery/spend?since=24h&by=model')).json();const rows=[...sp.rows,{...sp.total,key:'total'}];document.getElementById('spend').innerHTML=sp.total.answers?rows.map(r=>'<tr><td>'+esc(r.key)+'</td><td>'+r.answers+'</td><td>'+Number(r.inputTokens).toLocaleString('en-US')+'</td><td>'+Number(r.outputTokens).toLocaleString('en-US')+'</td><td class=go>$'+esc(r.usd)+'</td><td>'+(r.cacheKept||'—')+'</td></tr>').join(''):'<tr class=empty><td colspan=6>Nothing paid in the last 24 hours.</td></tr>';const note=spendNotes(sp),el=document.getElementById('spendnote');el.textContent=note;el.hidden=!note;const way=travelNote(sp),we=document.getElementById('spendway');we.textContent=way;we.hidden=!way;}catch(e){}
try{const sk=await (await fetch('/orrery/spend?since=24h&by=kind')).json(),kr=(sk.rows||[]),ke=document.getElementById('spendkinds');ke.textContent=kr.length>1?'By kind of work: '+kr.map(k=>k.key+' '+Number(k.answers).toLocaleString('en-US')+' answer'+(Number(k.answers)===1?'':'s')+', $'+k.usd).join(' · ')+'.':'';ke.hidden=!(kr.length>1);}catch(e){}
try{const sd=await (await fetch('/orrery/spend?since=7d&by=day')).json();document.getElementById('spendday').innerHTML=sd.total.answers?[...sd.rows,{...sd.total,key:'total'}].map(r=>'<tr><td>'+esc(r.key)+'</td><td>'+Number(r.answers).toLocaleString('en-US')+'</td><td>'+Number(r.inputTokens).toLocaleString('en-US')+'</td><td>'+Number(r.outputTokens).toLocaleString('en-US')+'</td><td class=go>$'+esc(r.usd)+'</td></tr>').join(''):'<tr class=empty><td colspan=5>Nothing paid in the last 7 days.</td></tr>';const sm=document.getElementById('spendmonth');sm.textContent=sd.month&&sd.month.answers?sd.month.line+'.':'';sm.hidden=!(sd.month&&sd.month.answers);const sh=document.getElementById('spendheld'),hn=heldNote(sd);sh.textContent=hn;sh.hidden=!hn;const sp=document.getElementById('spendprivate');sp.textContent=sd.private&&sd.private.answers?sd.private.line:'';sp.hidden=!(sd.private&&sd.private.answers);const sl=document.getElementById('spendlan');sl.textContent=sd.lan&&sd.lan.answers?sd.lan.line:'';sl.hidden=!(sd.lan&&sd.lan.answers);const sw=document.getElementById('spendweights'),swl=sd.weights&&sd.weights.line?sd.weights.line:'';sw.textContent=swl;sw.hidden=!swl;if(swl&&swl!==window.__swl){const sb=await (await fetch('/orrery/spend?since=7d&by=weights')).json();document.getElementById('spendbuilds').innerHTML=weightsRows(sb.rows||[]);window.__swl=swl;const sr=await (await fetch('/orrery/spend?since=7d&by=root')).json();const rr=rootRows(sr.rows||[]);document.getElementById('spendroots').innerHTML=rr+rootAskRow(rootSpendHint(sr.rows||[]));window.__srr=!!rr;}document.getElementById('spendbuildswrap').hidden=!swl;document.getElementById('rootsec').hidden=!swl||!window.__srr;
const cs=document.getElementById('cardsec');if(sd.month&&sd.month.answers){drawCard(sd.month);cs.hidden=false;}else cs.hidden=true;}catch(e){}
document.getElementById('ch').innerHTML=s.channels.map(c=>'<tr><td>'+esc(c.provider.slice(0,8))+'</td><td>'+esc(c.channel.slice(0,8))+'</td><td>$'+esc(c.deposit)+'</td><td>$'+esc(c.spent)+'</td><td>$'+esc(c.left)+'</td></tr>').join('')||'<tr class=empty><td colspan=5>None yet. The first request to a provider opens one.</td></tr>';
}catch(e){}}tick();setInterval(tick,2000);
</script></body></html>`;
}
