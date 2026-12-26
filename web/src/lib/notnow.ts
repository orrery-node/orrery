// A node can list two models and have a model server that answers with one of them. When it turns a question away, the
// site asks that model a question of its own. Only that decides: a visitor's question is sealed, so what was in it is
// not known here, and nobody can take a model off this page by sending one that no server would take. A model whose
// server turned the site's own question away is not offered until it has answered one.

export type Look = { address: string; model: string };
/** What came of the site's own question: `byModel` when the node took it and its model server turned it away. */
export type Came = { ok: boolean; byModel?: boolean };

/** How long after a question of the site's own the same model can be asked again, and the longest it is left alone when
 * its server keeps turning it away. A question turned away costs nobody anything. */
export const LOOK_AGAIN_MS = 10 * 60_000;
export const LEFT_AT_MOST_MS = 60 * 60_000;

type State = { off: boolean; wait: number; next: number };
type Shown = { address: string; manifest: { models: readonly { id: string }[] } | null };

export class NotNow {
  private m = new Map<string, State>();
  constructor(private ask: (n: Look) => Promise<unknown>, private log: (line: string) => void = () => undefined, private now: () => number = Date.now) {}

  off(address: string, model: string): boolean {
    return this.m.get(`${address} ${model}`)?.off ?? false;
  }

  /** What one of the site's own questions came to, whoever sent it: a round, an operator's press, or this. */
  heard({ address, model }: Look, came: Came) {
    const key = `${address} ${model}`, was = this.m.get(key);
    if (came.ok) {
      this.m.set(key, { off: false, wait: LOOK_AGAIN_MS, next: this.now() + LOOK_AGAIN_MS });
      if (was?.off) this.log(`${address.slice(0, 6)} answers with ${model} again`);
    } else if (came.byModel) {
      const wait = was?.off ? Math.min(LEFT_AT_MOST_MS, was.wait * 2) : LOOK_AGAIN_MS;
      this.m.set(key, { off: true, wait, next: this.now() + wait });
      if (!was?.off) this.log(`${address.slice(0, 6)} has a model server that turns ${model} away: not offered until it answers with it`);
    }
  }

  /** A visitor's question was turned away by the model server. */
  turnedAway(address: string, model: string) {
    const key = `${address} ${model}`, was = this.m.get(key);
    if (was && was.next > this.now()) return;
    this.m.set(key, { off: was?.off ?? false, wait: was?.wait ?? LOOK_AGAIN_MS, next: this.now() + (was?.wait ?? LOOK_AGAIN_MS) });
    void this.ask({ address, model }).catch(() => undefined);
  }

  /** Asks every model that is left out and due another look; one its node no longer lists is forgotten. */
  look(nodes: readonly Shown[]) {
    for (const [key, s] of this.m) {
      const cut = key.indexOf(' '), address = key.slice(0, cut), model = key.slice(cut + 1);
      const node = nodes.find((n) => n.address === address);
      if (node?.manifest && !node.manifest.models.some((m) => m.id === model)) this.m.delete(key);
      else if (s.off && node && s.next <= this.now()) this.turnedAway(address, model);
    }
  }

  /** The nodes with the models they answer with now. One with nothing left out is handed back as it came. */
  offered<T extends Shown>(nodes: readonly T[]): T[] {
    return nodes.map((n) => n.manifest?.models.some((m) => this.off(n.address, m.id))
      ? { ...n, manifest: { ...n.manifest, models: n.manifest.models.filter((m) => !this.off(n.address, m.id)) } } : n);
  }
}
