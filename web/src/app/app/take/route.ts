// Something shared from another app is taken in on the phone itself (public/app-take.js), and never gets here. It does when
// a phone has cleared that away. Then it is let go of without being looked at, and the app says what to do.
import { NOT_SHARED } from '@/lib/sharein';

export const dynamic = 'force-dynamic';

const to = (at: string) => new Response(null, { status: 303, headers: { location: at, 'cache-control': 'no-store' } });

export const GET = () => to('/app');
export async function POST(req: Request) {
  await req.body?.cancel().catch(() => undefined);
  return to(`/app${NOT_SHARED}`);
}
