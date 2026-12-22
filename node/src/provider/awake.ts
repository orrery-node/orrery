import { spawn } from 'node:child_process';

/** A node on somebody's own computer stops answering when that computer goes to sleep: routers find it gone, and its
 * operator sees nothing wrong once it is awake again. On a Mac the node keeps the computer from falling asleep while it
 * runs; on any computer it says afterwards how long it was asleep. */

/** macOS's own command for holding off sleep. -i: only the sleep that comes from nobody using the computer (the display
 * still turns off); -w: until the process with this id ends, so it never outlives the node. */
const CAFFEINATE = '/usr/bin/caffeinate';

type Started = { on(event: 'error', heard: () => void): unknown; unref(): void };
type Start = (command: string, args: string[]) => Started;

/** Keeps a Mac awake while this process runs, unless provider.json says `"keepAwake": false`. Gives the line to print,
 * or null where there is nothing to hold off: another system, or an operator who turned it off. */
export function keepAwake(want: boolean | undefined, o: { platform?: string; pid?: number; start?: Start } = {}): string | null {
  if (want === false || (o.platform ?? process.platform) !== 'darwin') return null;
  const start: Start = o.start ?? ((command, args) => spawn(command, args, { stdio: 'ignore' }));
  try {
    const held = start(CAFFEINATE, ['-i', '-w', String(o.pid ?? process.pid)]);
    held.on('error', () => undefined);
    held.unref();
  } catch {
    return null;
  }
  return 'keeping this Mac awake while the node runs ("keepAwake": false in provider.json turns that off). Closing a laptop\u2019s lid still puts it to sleep';
}

/** The node looks at the clock this often; a look that comes this much later than the one before means the computer was
 * not running in between. */
export const SLEEP_LOOK_MS = 15_000;
export const SLEPT_MS = 90_000;
/** How long the computer must stay awake before the sleep is said: a sleeping Mac wakes for a moment many times a night,
 * and one night is one line. */
export const AWAKE_FOR_MS = 120_000;

/** From when to when the computer slept, and for how long in all (less than the span when it woke in between). */
export type Slept = { from: number; to: number; ms: number };

/** Finds sleep in the times the clock is looked at, and gives each stretch once, when the computer is awake for good. */
export class SleepGap {
  private last: number | null = null;
  private open: Slept | null = null;

  /** `missed` is how long the computer was asleep just before this look, 0 when it was not. */
  look(now = Date.now()): { missed: number; slept: Slept | null } {
    const prev = this.last;
    this.last = now;
    if (prev !== null && now - prev >= SLEPT_MS) {
      const ms = now - prev;
      this.open = this.open ? { from: this.open.from, to: now, ms: this.open.ms + ms } : { from: prev, to: now, ms };
      return { missed: ms, slept: null };
    }
    if (!this.open || now - this.open.to < AWAKE_FOR_MS) return { missed: 0, slept: null };
    const slept = this.open;
    this.open = null;
    return { missed: 0, slept };
  }
}

const long = (ms: number): string => {
  const min = Math.max(1, Math.round(ms / 60_000));
  if (min < 60) return `${min} min`;
  if (min < 2880) return min % 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min / 60} h`;
  return `${Math.round(min / 1440)} days`;
};
const clock = (at: number) => new Date(at).toISOString().slice(11, 16);
const day = (at: number) => new Date(at).toISOString().slice(0, 10);

/** 7 h 7 min, 23:04 to 06:11 UTC; with the dates when it lasted a day or more, and what of it was sleep when it woke in
 * between. */
export function sleptSpan(s: Slept): string {
  const whole = s.to - s.from;
  const when = whole >= 86_400_000 ? `${day(s.from)} ${clock(s.from)} to ${day(s.to)} ${clock(s.to)} UTC` : `${clock(s.from)} to ${clock(s.to)} UTC`;
  return `${long(s.ms)}, ${whole - s.ms >= 60_000 ? 'between' : 'from'} ${whole - s.ms >= 60_000 ? when.replace(' to ', ' and ') : when}`;
}

/** What the node says once its computer is awake again. */
export function sleptSentence(s: Slept, platform: string = process.platform): string {
  const next = platform === 'darwin'
    ? 'A Mac sleeps when its lid is closed, or when the node runs with "keepAwake": false: leave it open and plugged in to be asked around the clock'
    : 'Turn off sleep in its power settings to be asked around the clock';
  return `this computer was asleep or paused for ${sleptSpan(s)}, and routers could not reach this node then. It is back, and they ask again as soon as their next check passes. ${next}`;
}

/** The same line for the notify webhook, with the times as data. */
export function sleptNotice(node: string, sentence: string, s: Slept): { text: string; content: string; asleep: { node: string; from: string; to: string; minutes: number } } {
  const line = `${node}: ${sentence}`;
  return { text: line, content: line, asleep: { node, from: new Date(s.from).toISOString(), to: new Date(s.to).toISOString(), minutes: Math.round(s.ms / 60_000) } };
}

/** The line in `orrery provider status`, for a node whose computer has slept since it started. */
export function sleptLine(s: Slept): string {
  return `  last asleep           ${sleptSpan(s)}: routers could not reach this node then`;
}
