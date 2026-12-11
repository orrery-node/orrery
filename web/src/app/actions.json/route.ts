// GET /actions.json — where a blink client learns which links on this site are actions: the try page unfurls as the
// ask card.
import { ACTION_HEADERS, ACTIONS_RULES } from '@/lib/actions';

export const dynamic = 'force-static';

export function GET() {
  return Response.json(ACTIONS_RULES, { headers: ACTION_HEADERS });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: ACTION_HEADERS });
}
