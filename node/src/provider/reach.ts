import { STALE_AFTER_READS } from '../router/stale-check.ts';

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

/** How long nothing outside may check a node that was being checked before it says so. Routers ask every 30 s; a router
 * that restarts is back well inside this. */
export const OUTSIDE_QUIET_MS = 600_000;

/** The node log's line the first time something outside reaches it: the first sign the public address works. */
export function firstReachNote(upMs: number): string {
  return `reached from outside ${ago(upMs)} after starting: the public address works, and routers that know this node check it every 30 s`;
}

/** The node log's line, once, when nothing outside has checked it three minutes after it started. `ask` is the other way
 * to find out, for a node that was never paid: have it asked from outside. */
export function quietNote(upMs: number, ask?: string): string {
  return `nothing outside this computer has checked this node in the ${ago(upMs)} since it started; routers that know it check every 30 s, so either none is running or the public address does not reach it: orrery provider check says which${ask ? `. Or ${ask}` : ''}`;
}

/** The line `provider status` prints. Silence soon after a start says nothing yet; after two minutes it says what the
 * two possible reasons are, since a network with no router running looks the same from here as an unreachable address. */
export function reachLine(r: ReachNow, config: string, now = Date.now()): string {
  const label = '  checked from outside  ';
  if (r.lastAt !== null && now - r.lastAt >= OUTSIDE_QUIET_MS) return `${label}not for ${ago(now - r.lastAt)} (${r.lastHour.toLocaleString('en-US')} time${r.lastHour === 1 ? '' : 's'} in the last hour). A router that knows this node asks every 30 s, so either its address no longer reaches it or none is running: orrery provider check --config ${config}`;
  if (r.lastAt !== null) return `${label}${r.lastHour.toLocaleString('en-US')} time${r.lastHour === 1 ? '' : 's'} in the last hour, the last ${ago(now - r.lastAt)} ago`;
  if (r.upMs < 120_000) return `${label}not yet, ${ago(r.upMs)} since this node started`;
  return `${label}not in the last hour. A router that knows this node asks every 30 s, so either none is running or the public address does not reach it: orrery provider check --config ${config}`;
}

/** The console's sentence, from the same numbers as reachLine. Its source goes into the page, so it uses nothing from
 * outside itself and names no local function. Empty when the node did not say. */
export function reachSentence(r: ReachNow | null | undefined, now: number): string {
  if (!r) return '';
  if (r.lastAt !== null && now - r.lastAt >= 600000) return 'Not checked from outside this computer for ' + Math.round((now - r.lastAt) / 60000) + ' min. A router that knows this node asks every 30 s, so either its address no longer reaches it or none is running: orrery provider check says which.';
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


/** How long routers may go without reading a node's hardware report before they stop sealing to it: their check of it
 * is then older than five reads of their map, at the default --refresh of 60 s. */
export const READS_QUIET_AFTER_MS = STALE_AFTER_READS * 60_000;

/** The node log's line, once, when routers that were reading this node's hardware report stop for longer than that. */
export function readsQuietNote(gapMs: number): string {
  return `no router has read this node's hardware report for ${ago(gapMs)}: routers stop sealing :private requests to an enclave whose last check is older than ${STALE_AFTER_READS} reads of their map (${ago(READS_QUIET_AFTER_MS)} at the default --refresh), so none come here until a router reads it again`;
}

/** The node log's line when reads come back after that: how long they stopped. */
export function readsBackNote(gapMs: number): string {
  return `routers read this node's hardware report again after ${ago(gapMs)} without one: they check it each time they read their map and seal :private requests here again while it passes`;
}

/** Keeps the time of the last read from outside and says each change once: reads stopped long enough for routers to
 * stop sealing here, and reads back. Nothing is said before the first read; the start of the node has its own lines. */
export class ReadGap {
  private last: number | null = null;
  private quiet = false;

  seen(now = Date.now()): string | null {
    const prev = this.last;
    this.last = now;
    if (!this.quiet || prev === null) return null;
    this.quiet = false;
    return readsBackNote(now - prev);
  }

  /** The computer was asleep for this long: nobody could have read it, so that time does not count as quiet. */
  slept(ms: number): void {
    if (this.last !== null && !this.quiet) this.last += ms;
  }

  tick(now = Date.now()): string | null {
    if (this.last === null || this.quiet || now - this.last <= READS_QUIET_AFTER_MS) return null;
    this.quiet = true;
    return readsQuietNote(now - this.last);
  }
}

const span = (ms: number) => (ms < 7_200_000 ? ago(ms) : ms < 172_800_000 ? `${Math.round(ms / 3_600_000)} h` : `${Math.round(ms / 86_400_000)} days`);

export type OutsideChange = { state: 'quiet' | 'back'; at: number; gapMs: number };

/** What a node that routers were checking says when they stop, and when they are back:
 *   nothing outside this computer has checked this node for 10 min. Routers that know it check every 30 s, so ... */
export function outsideSentence(c: OutsideChange, publicUrl: string): string {
  if (c.state === 'back') return `checked from outside again after ${span(c.gapMs)} without: routers reach this node`;
  return `nothing outside this computer has checked this node for ${span(c.gapMs)}. Routers that know it check every 30 s, so either ${publicUrl} no longer reaches it, and no requests come until it does, or no router is running: orrery provider check says which. If the address changed, set publicUrl and run orrery provider register again`;
}

/** The same line for the notify webhook, with what changed as data. */
export function outsideNotice(node: string, sentence: string, c: OutsideChange): { text: string; content: string; outside: { node: string; state: 'quiet' | 'back'; at: string; minutes: number } } {
  const line = `${node}: ${sentence}`;
  return { text: line, content: line, outside: { node, state: c.state, at: new Date(c.at).toISOString(), minutes: Math.round(c.gapMs / 60_000) } };
}

/** Keeps the time of the last check from outside and gives each change once: checks stopped, and checks back. A node
 * nothing has checked yet has its own line three minutes after it starts, so nothing is given before the first. */
export class OutsideGap {
  private last: number | null = null;
  private quiet = false;

  seen(now = Date.now()): OutsideChange | null {
    const prev = this.last;
    this.last = now;
    if (!this.quiet || prev === null) return null;
    this.quiet = false;
    return { state: 'back', at: now, gapMs: now - prev };
  }

  /** The computer was asleep for this long: that is said on its own, and does not count as routers staying away. */
  slept(ms: number): void {
    if (this.last !== null && !this.quiet) this.last += ms;
  }

  tick(now = Date.now()): OutsideChange | null {
    if (this.last === null || this.quiet || now - this.last < OUTSIDE_QUIET_MS) return null;
    this.quiet = true;
    return { state: 'quiet', at: now, gapMs: now - this.last };
  }
}
