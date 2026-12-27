/** Why somebody who waited does not ask here any more: they left, the ones before them take too long, or the node did not
 * answer the one before them. */
export type Away = 'left' | 'busy' | 'missed';
export type Waiting = {
  /** Fires when whoever asks has gone. Nothing is sent for them then, and nothing paid. */
  left?: AbortSignal;
  /** How long to stand behind others, for somebody who has another node to go to. They leave a node that has just failed
   * the one before them, too. Unset: this is the last one there is, so they stay. */
  mostMs?: number;
  /** Told at once that there is a wait, and every so often after that. */
  tick?: () => void;
  tickMs?: number;
  /** How many questions the node answers at the same time for this site: one unless it says more. */
  atOnce?: number;
};
/** What goes on at one node: how many questions it is answering, who waits, and how many it answered at once when last asked. */
type Place = { open: number; line: Stander[]; atOnce: number };
type Stander = { end: (how: Away | 'go') => void; hasAnother: boolean };

/** Places for the questions a site carries at once. One node takes one question at a time, or as many as it says it
 * answers side by side, and the others for that node wait without a place: a slow computer at home holds one of them, and
 * never all. */
export class Turns {
  private readonly at = new Map<string, Place>();
  private readonly waiting: Stander[] = [];
  private taken = 0;

  constructor(private readonly places: number) {}

  /** Waits for a place, behind whoever asks the same `node`, and hands back what gives it up: with true when the node did
   * not answer. Or says why there is nothing left to wait for. */
  async take(node?: string, o: Waiting = {}): Promise<((missed?: boolean) => void) | Away> {
    if (o.left?.aborted) return 'left';
    if (node !== undefined) {
      const here = this.at.get(node) ?? { open: 0, line: [], atOnce: 1 };
      this.at.set(node, here);
      here.atOnce = Math.max(1, o.atOnce ?? 1);
      if (here.open < here.atOnce && !here.line.length) here.open += 1;
      else {
        const how = await stand(here.line, o);
        if (how !== 'go') return how;
      }
    }
    if (this.taken < this.places) this.taken += 1;
    else {
      const how = await stand(this.waiting, o);
      if (how !== 'go') {
        this.next(node);
        return how;
      }
    }
    return (missed = false) => {
      this.next(node, missed);
      const go = this.waiting[0];
      if (go) go.end('go');
      else this.taken -= 1;
    };
  }

  /** How many questions a node has from here that one more would stand behind, with those it is answering when it has no
   * room beside them. */
  ahead(node: string): number {
    const here = this.at.get(node);
    return here ? Math.max(0, here.open + here.line.length - (here.atOnce - 1)) : 0;
  }

  private next(node: string | undefined, missed = false): void {
    if (node === undefined) return;
    const here = this.at.get(node)!;
    if (missed) for (const s of here.line.filter((x) => x.hasAnother)) s.end('missed');
    const go = here.line[0];
    if (go) return go.end('go');
    here.open -= 1;
    if (!here.open) this.at.delete(node);
  }
}

function stand(line: Stander[], o: Waiting): Promise<Away | 'go'> {
  return new Promise((done) => {
    const gone = () => me.end('left');
    const me: Stander = {
      hasAnother: o.mostMs !== undefined,
      end: (how) => {
        clearTimeout(most);
        clearInterval(beat);
        o.left?.removeEventListener('abort', gone);
        const i = line.indexOf(me);
        if (i >= 0) line.splice(i, 1);
        done(how);
      },
    };
    const most = o.mostMs === undefined ? undefined : setTimeout(() => me.end('busy'), o.mostMs), beat = o.tick && setInterval(o.tick, o.tickMs ?? 10_000);
    o.left?.addEventListener('abort', gone);
    line.push(me);
    o.tick?.();
  });
}

/** The nodes in the order to try them, with those that have a line in front of them put behind. A node somebody outside
 * the team runs keeps its place with one question ahead: that is a wait of seconds, and the answer pays its owner. */
export function shortestLine<T extends { address: string; outside: boolean }>(nodes: readonly T[], ahead: (address: string) => number): T[] {
  const late = new Map(nodes.map((n) => [n, Math.max(0, ahead(n.address) - (n.outside ? 1 : 0))]));
  return [...nodes].sort((x, y) => late.get(x)! - late.get(y)!);
}
