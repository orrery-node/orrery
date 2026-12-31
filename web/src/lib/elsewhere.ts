// A page of another website can make its visitors' browsers send something here. It can't read what comes back, so all it does
// is use up their questions and what this site counts in a day for everybody. A browser says so itself, in a header no page
// can change; a program sends none, and what stands in a box on another website (lib/onpage) is a page of this one.
//   One thing is open to them: an app that was given answers by the person who uses it (lib/allowance) asks with those. They
// were paid for, so nothing of that visitor's is used up.
export const fromElsewhere = (req: Request): boolean => req.headers.get('sec-fetch-site') === 'cross-site';
export const notFromThere = (): Response => Response.json({ error: 'Ask on orrerynode.com, or put its box on your page: orrerynode.com/embed. An app asks with answers its user gives it: orrerynode.com/apps.' }, { status: 403, headers: { 'cache-control': 'no-store' } });

/** Lets the page of another website read an answer that is meant for it. */
export const readable = (r: Response): Response => new Response(r.body, { status: r.status, headers: { ...Object.fromEntries(r.headers), 'access-control-allow-origin': '*' } });
/** What a browser is told when it asks, ahead of a question, whether that website may send one. */
export const maySend = (): Response => new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '7200' } });
