// /docs, the provider.json table: the two settings that keep which channel pays a node inside the seal. Each is one the
// node reads when it starts (node/src/provider/node.ts ProviderConfig); node/test/docs-payment-config.test.ts holds the
// rows to the code.

export type PaymentRow = { key: string; does: string };

export const PAYMENT_ROWS: PaymentRow[] = [
  { key: 'paymentInside', does: 'true, as orrery provider init writes it: your price list on chain says this node reads the channel and the voucher inside the sealed body, so routers keep them out of headers, where your hosting platform could read which channel (and so which wallet) pays each request, from their very first request and whatever the front of the node does to /v1/wire. It changes the list, so register again after setting it' },
  { key: 'paymentInsideOnly', does: 'true to serve a request only when its channel and voucher come inside the seal: one that names its channel in headers is refused with payment_inside_only before it is served or owed, and the router that sent it asks another node; current routers do not count that against your node. orrery provider init --payment-inside-only writes it beside paymentInside, and orrery provider status counts the answers paid inside and the requests refused. Without paymentInside, orrery provider check warns' },
];
