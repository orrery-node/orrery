// Whether anything outside this computer is reaching the node. A router that knows a node asks its /health every 30
// seconds, so these checks are the first sign a new operator can get that the public address works, before any answer
// comes. Only the count and the time are kept, in memory: never who asked.

const HOUR = 3_600_000;
const MOST = 20_000;

export type ReachNow = { lastHour: number; lastAt: number | null; upMs: number };

export class Reach {
  private at: number[] = [];
  private readonly startedAt: number;

  constructor(now = Date.now()) {
    this.startedAt = now;
  }

  private reached = false;

  /** Counts one check from outside; true for the first since the node started. */
  note(now = Date.now()): boolean {
    this.at.push(now);
    if (this.at.length > MOST) this.at.splice(0, this.at.length - MOST);
    if (this.reached) return false;
    this.reached = true;
    return true;
  }

  get ever(): boolean {
    return this.reached;
  }

  read(now = Date.now()): ReachNow {
    this.at = this.at.filter((t) => now - t <= HOUR);
    return { lastHour: this.at.length, lastAt: this.at.at(-1) ?? null, upMs: Math.max(0, now - this.startedAt) };
  }
}

const ago = (ms: number) => (ms < 60_000 ? `${Math.max(0, Math.round(ms / 1000))} s` : `${Math.round(ms / 60_000)} min`);

/** The node log's line the first time something outside reaches it: the first sign the public address works. */
export function firstReachNote(upMs: number): string {
  return `reached from outside ${ago(upMs)} after starting: the public address works, and routers that know this node check it every 30 s`;
}

/** The node log's line, once, when nothing outside has checked it three minutes after it started. */
export function quietNote(upMs: number): string {
  return `nothing outside this computer has checked this node in the ${ago(upMs)} since it started; routers that know it check every 30 s, so either none is running or the public address does not reach it: orrery provider check says which`;
}

/** The line `provider status` prints. Silence soon after a start says nothing yet; after two minutes it says what the
 * two possible reasons are, since a network with no router running looks the same from here as an unreachable address. */
export function reachLine(r: ReachNow, config: string, now = Date.now()): string {
  const label = '  checked from outside  ';
  if (r.lastAt !== null) return `${label}${r.lastHour.toLocaleString('en-US')} time${r.lastHour === 1 ? '' : 's'} in the last hour, the last ${ago(now - r.lastAt)} ago`;
  if (r.upMs < 120_000) return `${label}not yet, ${ago(r.upMs)} since this node started`;
  return `${label}not in the last hour. A router that knows this node asks every 30 s, so either none is running or the public address does not reach it: orrery provider check --config ${config}`;
}

/** The console's sentence, from the same numbers as reachLine. Its source goes into the page, so it uses nothing from
 * outside itself and names no local function. Empty when the node did not say. */
export function reachSentence(r: ReachNow | null | undefined, now: number): string {
  if (!r) return '';
  if (r.lastAt !== null) return 'Checked from outside this computer ' + r.lastHour + (r.lastHour === 1 ? ' time' : ' times') + ' in the last hour, the last ' + (now - r.lastAt < 60000 ? Math.max(0, Math.round((now - r.lastAt) / 1000)) + ' s' : Math.round((now - r.lastAt) / 60000) + ' min') + ' ago: routers can reach this node.';
  if (r.upMs < 120000) return 'Not checked from outside this computer yet, ' + (r.upMs < 60000 ? Math.round(r.upMs / 1000) + ' s' : Math.round(r.upMs / 60000) + ' min') + ' since this node started.';
  return 'Not checked from outside this computer in the last hour. A router that knows this node asks every 30 s, so either none is running or the public address does not reach it: orrery provider check says which.';
}

/** The console's sentence about routers reading this node's hardware report, from the same numbers as enclaveReadLine.
 * Its source goes into the page, so it uses nothing from outside itself. Empty when the node is in no enclave. */
export function enclaveReadSentence(r: ReachNow | null | undefined, now: number): string {
  if (!r) return '';
  if (r.lastAt !== null) return 'Routers read this node\'s hardware report ' + r.lastHour.toLocaleString('en-US') + (r.lastHour === 1 ? ' time' : ' times') + ' in the last hour, the last ' + (now - r.lastAt < 60000 ? Math.max(0, Math.round((now - r.lastAt) / 1000)) + ' s' : Math.round((now - r.lastAt) / 60000) + ' min') + ' ago. They read it every time they read their map, and seal :private requests here only while it passes.';
  if (r.upMs < 120000) return 'No router has read this node\'s hardware report yet, ' + (r.upMs < 60000 ? Math.max(0, Math.round(r.upMs / 1000)) + ' s' : Math.round(r.upMs / 60000) + ' min') + ' since this node started.';
  return 'No router read this node\'s hardware report in the last hour. Routers read it every time they read their map, so either none is running or none reaches this node, and none seals :private requests to it.';
}

/** The node log's line the first time a router outside this computer reads the node's hardware report: routers read it
 * again at every read of their map, and seal :private requests to the node only while it passes. */
export function firstEnclaveReadNote(upMs: number): string {
  return `a router read this node's hardware report ${ago(upMs)} after starting: routers check it again every time they read their map, and seal :private requests to this node only while it passes`;
}

/** The line `provider status` prints for a node in an enclave: how often routers outside this computer read its
 * hardware report in the last hour. */
export function enclaveReadLine(r: ReachNow, now = Date.now()): string {
  const label = '  enclave checked       ';
  if (r.lastAt !== null) return `${label}${r.lastHour.toLocaleString('en-US')} time${r.lastHour === 1 ? '' : 's'} in the last hour by routers reading the hardware report, the last ${ago(now - r.lastAt)} ago`;
  if (r.upMs < 120_000) return `${label}not yet, ${ago(r.upMs)} since this node started`;
  return `${label}not in the last hour: routers read the hardware report every time they read their map, so either none is running or none reaches this node, and none seals :private requests to it`;
}

