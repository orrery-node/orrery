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
};
type Stander = { end: (how: Away | 'go') => void; hasAnother: boolean };

/** Places for the questions a site carries at once. One node takes one question at a time, so the others for that node
 * wait without a place: a slow computer at home holds one of them, and never all. */
export class Turns {
  private readonly at = new Map<string, Stander[]>();
  private readonly waiting: Stander[] = [];
  private taken = 0;

  constructor(private readonly places: number) {}

  /** Waits for a place, behind whoever asks the same `node`, and hands back what gives it up: with true when the node did
   * not answer. Or says why there is nothing left to wait for. */
  async take(node?: string, o: Waiting = {}): Promise<((missed?: boolean) => void) | Away> {
    if (o.left?.aborted) return 'left';
    if (node !== undefined) {
      const line = this.at.get(node);
      if (!line) this.at.set(node, []);
      else {
        const how = await stand(line, o);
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

  /** How many questions a node has from here, with the one it is answering. */
  ahead(node: string): number {
    const line = this.at.get(node);
    return line ? line.length + 1 : 0;
  }

  private next(node: string | undefined, missed = false): void {
    if (node === undefined) return;
    const line = this.at.get(node)!;
    if (missed) for (const s of line.filter((x) => x.hasAnother)) s.end('missed');
    const go = line[0];
    if (go) go.end('go');
    else this.at.delete(node);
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
