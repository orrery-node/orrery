// GET /api/here — the internet address this site sees a visitor at, told to nobody but them (/vpn draws it on a card).
// It is read from the request that asks and written down nowhere.
import { fromElsewhere, notFromThere } from '@/lib/elsewhere';
import { visitorOf } from '@/lib/visitor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = (req: Request): Response => (fromElsewhere(req) ? notFromThere() : Response.json({ from: visitorOf(req.headers) }, { headers: { 'cache-control': 'no-store' } }));
