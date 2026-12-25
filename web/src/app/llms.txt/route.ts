// GET /llms.txt: what an AI assistant should know when somebody asks it for private AI (lib/llms).
import { LLMS_TXT } from '@/lib/llms';

export const dynamic = 'force-static';

export const GET = () => new Response(LLMS_TXT, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
