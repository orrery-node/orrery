// GET /openapi.json: the paid door of this site, described where programs that buy answers look for one (lib/openapi).
import { OPENAPI } from '@/lib/openapi';

export const dynamic = 'force-static';

export const GET = () => Response.json(OPENAPI, { headers: { 'cache-control': 'public, max-age=3600', 'access-control-allow-origin': '*' } });
