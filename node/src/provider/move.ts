// A node reached through another is off the network when that other one goes. A carrier that restarts is back in
// seconds; one that stays away is left: `orrery join` looks on Solana for another that takes this node, dials out to it,
// and writes the new address into the listing. Nobody has to be at the computer.
import type { CarrierSeen } from './join.ts';

/** How often the way in is looked at, and for how many looks in a row it is gone before another is sought: ten minutes.
 * Looks are counted, not the clock: a computer that slept all night has not missed one. */
export const LOOK_MS = 30_000, GONE_LOOKS = 20;
/** Between two searches that found nobody: ten minutes, then twice that, and never more than about two hours. */
const MOST_REST = 12;

export type MoveDeps = {
  /** Whether requests can come in now. */
  reached: () => boolean;
  /** The host that carries this node, or should. */
  host: () => string;
  /** The nearest node on Solana that takes one more, other than the one it has. */
  find: () => Promise<CarrierSeen | null>;
  /** Dials out to it. False, and the old way in is tried again, when it does not take this node after all. */
  moveTo: (url: string) => Promise<boolean>;
  /** Remembers it for the next start. */
  save: (url: string) => void;
  /** Writes the new address into the listing, and says which transaction did. */
  list: () => Promise<string>;
  log: (line: string) => void;
  /** The operator named the carrier: it is theirs to change. */
  fixed?: boolean;
};

const minutes = (looks: number, every: number) => { const m = Math.max(1, Math.round((looks * every) / 60_000)); return `${m} minute${m === 1 ? '' : 's'}`; };

export class Mover {
  /** False while `orrery join` still waits to list this node: that listing is written with the address of the moment. */
  listed = true;
  private missed = 0;
  private rest = 1;
  private until = GONE_LOOKS;
  private owed = false;
  private busy = false;
  private saidFixed = false;
  /** Looks before the listing is tried again, and how many next time. */
  private wait = 0;
  private again = 4;
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly d: MoveDeps, private readonly everyMs = LOOK_MS) {}

  start(): this {
    this.timer = setInterval(() => void this.look(), this.everyMs);
    this.timer.unref?.();
    return this;
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** One look at the way in. */
  async look(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      if (this.d.reached()) {
        this.missed = 0;
        this.rest = 1;
        this.until = GONE_LOOKS;
        // Reached at an address the listing does not have yet: no router looks there until it does.
        if (this.owed && --this.wait <= 0) await this.tell();
        return;
      }
      if (++this.missed < this.until) return;
      await this.move();
    } finally {
      this.busy = false;
    }
  }

  private async move(): Promise<void> {
    const was = this.d.host(), gone = minutes(this.missed, this.everyMs);
    if (this.d.fixed) {
      if (!this.saidFixed) this.d.log(`${was} has not carried this node for ${gone}, so no router reaches it. You named that one, so it is not changed: take "throughFixed" out of provider.json and start again, and this node finds another by itself`);
      this.saidFixed = true;
      return;
    }
    if (this.rest === 1) this.d.log(`${was} has not carried this node for ${gone}, so no router reaches it. Looking on Solana for another way in`);
    let why = 'no other node on Solana takes one more right now';
    const to = await this.d.find().catch((e: Error) => {
      why = `the list of nodes could not be read (${e.message.split('\n')[0]})`;
      return null;
    });
    // It may have come back while the others were asked.
    if (this.d.reached()) return;
    if (to && (await this.d.moveTo(to.url))) {
      this.owed = true;
      this.again = 4;
      this.d.save(to.url);
      this.d.log(`${to.name} carries this node now, in place of ${was}`);
      return this.tell();
    }
    if (to) why = `${to.name} did not take this node after all`;
    const looks = GONE_LOOKS * this.rest;
    this.until = this.missed + looks;
    this.rest = Math.min(MOST_REST, this.rest * 2);
    this.d.log(`${why}. Still trying ${was}, and looking for another again in ${minutes(looks, this.everyMs)}`);
  }

  private async tell(): Promise<void> {
    try {
      const tx = this.listed ? await this.d.list() : null;
      this.owed = false;
      if (tx) this.d.log(`its new address is in its listing on Solana: tx ${tx}. Routers use it from the next time they read the list`);
    } catch (e) {
      this.wait = this.again;
      this.again = Math.min(120, this.again * 2);
      this.d.log(`the new address is not in the listing yet: ${(e as Error).message.split('\n')[0]}. Trying again in ${minutes(this.wait, this.everyMs)}`);
    }
  }
}
