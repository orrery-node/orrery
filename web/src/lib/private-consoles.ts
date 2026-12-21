// /private: seeing how answers traveled in the two consoles, without a command. The router line is what the router
// console writes under Last 24 hours, by model (node/src/router/console.ts travelNote, the line node/src/spend.ts
// traveledLine makes for orrery spend), as the rehearsal's router gave it. The marks are the ones the node console puts
// on each recent answer (node/src/provider/console.ts, nodeSealCap and the sealed note beside it). The node sentence is
// made by consoleNodeSentence from what the rehearsal's Vault Nine listed. node/test/private-consoles.test.ts holds them
// to that code, and a rehearsal check to what the consoles showed there.

export const CONSOLES_NOTE = 'Neither console needs a command to show how answers traveled. Your router\u2019s console at http://127.0.0.1:7171 says it under Last 24 hours, by model, in the line orrery spend prints. A node\u2019s console marks each of its recent answers.';

export const CONSOLE_ROUTER_SAYS = 'How these 288 answers traveled: 288 sealed (82 to an enclave, 206 to the node\u2019s own key), 287 with the payment inside the seal \u00b7 26 through your proxy or a peer\u2019s relay, 8 to nodes on this network, 254 straight from this computer \u00b7 client IDs dropped from 4 \u00b7 the log holds token counts and prices, never a prompt or an answer.';

export type NodeMark = { mark: string; means: string };

export const NODE_MARKS: NodeMark[] = [
  { mark: 'sealed', means: 'the prompt was sealed to the node\u2019s enclave key, the key its claim on chain names, and opened only inside the enclave' },
  { mark: 'sealed to your node key', means: 'the prompt was sealed to the node\u2019s own key, so whatever sits in front of the node read only ciphertext' },
  { mark: 'paid inside the seal', means: 'the channel and the voucher came inside the sealed body, so nothing in front of the node saw which channel paid' },
];

export function consoleNodeSentence(n: { name: string; rows: number; enclave: number; wire: number; inside: number }): string {
  const paid = n.inside === n.rows ? `all ${n.rows}` : `${n.inside}`;
  return `In the rehearsal, ${n.name}\u2019s console listed its latest ${n.rows} answers: ${n.enclave} marked sealed, ${n.wire} sealed to your node key, and ${paid} paid inside the seal.`;
}

export const CONSOLE_NODE_SAYS = consoleNodeSentence({ name: 'Vault Nine', rows: 50, enclave: 35, wire: 15, inside: 50 });
