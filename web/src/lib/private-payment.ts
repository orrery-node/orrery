// /private: keeping payment inside the seal, at each end. The request header is the router's own (node/src/router/
// payment-ask.ts PAYMENT_HEADER), the router switch its own (`orrery router --help`, node/src/cli.ts), and the node setting
// its own (node/src/provider/node.ts ProviderConfig.paymentInsideOnly). The two lines are what a router and a node said in
// the rehearsal, made by node/src/router/payment-ask.ts paymentInsideStartLine and node/src/provider/payment-inside-only.ts
// paymentInsideOnlyStatusSentence. node/test/private-payment.test.ts holds them to that code, and a rehearsal check to
// what was said there.

export const PAY_NOTE = 'A sealed prompt can still be paid where something in front of a node reads it: the channel a request names is your wallet\u2019s running total with that node, and it ties one request to the next. Every end can hold the payment inside the seal too, so the channel and the voucher travel in the sealed body and only the node opens them.';

export type PayEnd = { where: string; set: string; does: string };

export const PAY_ENDS: PayEnd[] = [
  { where: 'one request', set: 'x-orrery-payment: inside', does: 'goes only to a node that reads payment inside the seal, or is refused with nothing sent. Every answer says which way its payment went, under the same header' },
  { where: 'your router', set: 'orrery router --payment-inside', does: 'holds every request to such nodes without each one asking (or ORRERY_PAYMENT_INSIDE=1), and no header turns it off. On start it says how many nodes on the map read payment there, and names the rest' },
  { where: 'a node', set: '"paymentInsideOnly": true', does: 'in provider.json: the node serves a request only when its channel and voucher come inside the seal. One paid in headers is refused before anything is owed, and its router goes to another node. List "paymentInside": true beside it, so routers keep to it from their first request' },
];

export const PAY_SAYS_NOTE = 'What each end said in the rehearsal: a router started with --payment-inside while one node read payment from headers, and that node\u2019s orrery provider status once it was switched to payment inside only and an older router had asked it.';

export const PAY_ROUTER_SAYS = 'payment inside only: every request goes to a node that reads the channel and the voucher inside the seal, or is refused, so nothing in front of a node sees which channel pays. 2 of 3 nodes on the map read payment there; Ironbridge Compute reads it from headers and gets nothing from this router';

export const PAY_NODE_SAYS = '  payment inside only   1 answer paid inside the seal since start; refused 1 that named its channel in headers before anything was owed: routers before 0.1.16 send it there, and the router that sent it went to another node';
