// /private: what a router and a node keep through a crash or a cut file. The two lines are the ones they say, from
// node/src/router/registry.ts pinsUnreadableLine and node/src/provider/key-file.ts keyFileLine, with the rehearsal's
// numbers; node/test/private-kept.test.ts holds them to that code, and a rehearsal check to what was said there.

export const KEPT_NOTE = 'Private inference rests on a few files on your own computer and on the node’s: the keys that open sealed prompts, and the list of nodes your router pays inside the seal. A crash can cut a file off mid-write. This is what each one does then, and none of them falls back to sending anything in the clear.';

export type KeptRow = { file: string; whose: string; holds: string; cut: string };

export const KEPT: KeptRow[] = [
  {
    file: 'pins.json',
    whose: 'router',
    holds: 'the nodes that showed, with a signed wire key, that they read payment inside the seal. Your router never sends them a request in the clear, even if the flag or the key goes missing in front of one',
    cut: 'written whole, so a crash leaves the last copy. One found cut off anyway is kept as pins.json.unreadable, and your router keeps payment inside again for every node its own record of answers shows it paid that way',
  },
  {
    file: 'enclave.key',
    whose: 'node in an enclave',
    holds: 'the key prompts sealed to the enclave are opened with, the one its claim on chain names',
    cut: 'the node stops and says so, and makes no new key over it: put back your copy, or move it aside and post a new claim with orrery provider attest',
  },
  {
    file: 'wire.key',
    whose: 'node',
    holds: 'the key requests sealed to it outside an enclave are opened with, signed by the node key',
    cut: 'the node stops and says so: put back your copy, or move it aside and start the node again, and it makes a new one that routers read signed',
  },
  {
    file: 'wire-mlkem.key',
    whose: 'node',
    holds: 'the second key of the same requests, for ML-KEM-768: a box opens only with both. The node makes it by itself the first time it starts on 1.20.0 or later, and its node key signs it',
    cut: 'the node stops and says so, as for wire.key: put back your copy, or move it aside and start the node again, and it makes a new one',
  },
  {
    file: 'channels, vouchers',
    whose: 'router, node',
    holds: 'what is owed on each payment channel, on both sides',
    cut: 'written to a new file that then takes the old one’s place, so a crash leaves the last copy, never half a file',
  },
];

export const KEPT_OWNER = 'Each of these is readable by its owner only. A key file other accounts on the computer could read is narrowed to its owner when it is loaded, and the router or node says so once.';

export const KEPT_ROUTER_PATH = '~/.orrery/router/pins.json';

export const KEPT_ROUTER_SAYS = '~/.orrery/router/pins.json could not be read whole, so it is kept as ~/.orrery/router/pins.json.unreadable; this router\'s own record of answers shows 21 nodes it paid inside the seal, and it keeps payment inside for them again from its next read of the map, nothing sent in the clear';

export const KEPT_NODE_PATH = '/var/lib/orrery/enclave.key';

export const KEPT_NODE_SAYS = '/var/lib/orrery/enclave.key does not hold a whole key (64 hex characters; it has 40): it is the key prompts sealed to this node’s enclave are opened with, and the one your claim on chain names. Put back the copy you keep of it, or move this file aside and run orrery provider attest again: a new key needs a new claim. The node makes no new key over it.';
