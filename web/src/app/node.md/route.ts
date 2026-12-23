// GET /node.md: the guide a coding agent follows to make a computer a node (lib/node-md).
import { NODE_MD } from '@/lib/node-md';

export const dynamic = 'force-static';

export const GET = () => new Response(NODE_MD, { headers: { 'content-type': 'text/markdown; charset=utf-8', 'cache-control': 'public, max-age=300' } });
