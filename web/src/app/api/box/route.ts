// PUT  /api/box { name, box } — a talk somebody locked in their browser waits here for their other device: ten minutes, in
//   memory. `name` is made from the secret in their link, and the secret stays in the browser.
// POST /api/box { name }      — gives the box, once, and forgets it.
import { fromElsewhere, notFromThere } from '@/lib/elsewhere';
import { parsed, readUpTo } from '@/lib/body';
import { Boxes, MOST_CHARS } from '@/lib/boxes';
import { USED } from '@/lib/moved';
import { visitorOf } from '@/lib/visitor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const kept = globalThis as unknown as { orreryBoxes?: Boxes };
function boxes(): Boxes {
  if (!kept.orreryBoxes) {
    const b = (kept.orreryBoxes = new Boxes());
    setInterval(() => b.sweep(Date.now()), 30_000).unref();
  }
  return kept.orreryBoxes;
}
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const read = async (req: Request, most: number): Promise<{ name?: unknown; box?: unknown } | null> => {
  const text = await readUpTo(req, most);
  return text === null ? null : ((parsed(text) as object | null) ?? {});
};

export async function PUT(req: Request) {
  if (fromElsewhere(req)) return notFromThere();
  const body = await read(req, MOST_CHARS);
  if (!body) return json(413, { error: 'This talk is too long to go through a link. Save it as a file.' });
  const no = boxes().leave(visitorOf(req.headers), body.name, body.box, Date.now());
  return no ? json(no.status, { error: no.error }) : json(200, { kept: true });
}

export async function POST(req: Request) {
  if (fromElsewhere(req)) return notFromThere();
  const box = boxes().take((await read(req, 200))?.name, Date.now());
  return box ? json(200, { box }) : json(404, { error: USED });
}
