// A page of another website can make its visitors' browsers send something here. It can't read what comes back, so all it does
// is use up their questions and what this site counts in a day for everybody. A browser says so itself, in a header no page
// can change; a program sends none, and what stands in a box on another website (lib/onpage) is a page of this one.
export const fromElsewhere = (req: Request): boolean => req.headers.get('sec-fetch-site') === 'cross-site';
export const notFromThere = (): Response => Response.json({ error: 'Ask on orrerynode.com, or put its box on your page: orrerynode.com/embed.' }, { status: 403, headers: { 'cache-control': 'no-store' } });
