// /private: what a node in an enclave earns from sealed prompts, split from the rest. The command is the node's own
// (node/src/cli.ts provider earnings --by sealed), the rows and the sentence under them are its words
// (node/src/provider/sealed-books.ts), and the output is the rehearsal's, as it printed it for Vault Nine;
// node/test/private-earned.test.ts holds the command, the row names and the sentence to the code, and
// node/test/private-earned-held.test.ts the holder lines (sealedHeldLine), as the rehearsal printed them for Cinder Vault.

export const EARNED_CMD = 'orrery provider earnings --config provider.json --by sealed --since 24h';

export const EARNED_NOTE = 'A node in an enclave logs on each answer whether its request came sealed to the enclave key its hardware report names, and splits what it billed that way. Answers it logged before it began keeping track get a row of their own instead of counting as not sealed. From the rehearsal, Vault Nine:';

export const EARNED_OUT = `"Vault Nine", last 24h, by sealed (billed; routers sign the lower of the bill and their own math)
sealed to the enclave          7 answers         137 in        161 out    $0.000081
not sealed                    19 answers      12,271 in        415 out    $0.002044
total                         26 answers      12,408 in        576 out    $0.002125`;

export const EARNED_SAYS =
  `7 of the 26 answers in the last 24h came sealed to this node's enclave key: $0.000081 of $0.002125 billed (3.8%), prompts only the enclave could read`;

export const EARNED_CONSOLE = "The node's console says the same line under its table of the last 24 hours.";

export const EARNED_HELD_NOTE =
  "On a node that lists a $OREY holder price, the next line says how many of those sealed answers went at it. From the rehearsal, Cinder Vault after one :private request from a wallet holding 1% of the supply:";

export const EARNED_HELD_SAYS = `1 of the 1 answer in the last 24h came sealed to this node's enclave key: $0.000004 of $0.000004 billed (100%), prompts only the enclave could read
that sealed answer went to a $OREY holder at 35% off, $0.000002 under your list prices: a sealed prompt gets the same holder price as a plain one`;
