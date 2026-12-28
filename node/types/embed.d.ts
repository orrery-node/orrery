// What `import … from 'orrery-node'` gives a TypeScript program. The package carries what it needs inside, so nothing here
// names a type of another package. test/embed-types.test.ts holds this against the code.

/** A wallet with its key: a Keypair of the program's own @solana/web3.js, whichever version that is, or its two halves. */
export type Wallet = { publicKey: { toBase58(): string }; secretKey: Uint8Array };

export type SealedFetchOptions = {
  /** The model every request goes to, whatever the program names; `auto` takes any the site pays for. Without it a request
   * goes to the model it names, and one the site does not have is refused with the names of those it does. */
  model?: string;
  /** What the owner of the site gave you, when it answers only some people. */
  invite?: string;
  /** The wallet that pays a site that charges, as a keypair or the path of its key file: USDC on Solana, no SOL needed. */
  pay?: { secretKey: Uint8Array } | string;
  /** A key that was paid for in advance at this site (`orrery key buy`), as the line it is. One of its answers goes with each
   * request, and the site cannot tell which key it came from. */
  key?: string;
  /** The file the answers of a key are kept in: ~/.orrery/keys.json unless set, which `orrery ask --key` uses too. */
  keys?: string;
  /** A wallet that holds the token of a site that answers its holders, as a keypair or the path of its key file. It signs one
   * line a day and nothing leaves it; the site then sees that a holder is asking, and not which one. */
  holder?: { secretKey: Uint8Array } | string;
  /** The file the day's passes are kept in: ~/.orrery/passes.json unless set, which `orrery ask --holder` uses too. A wallet
   * gets them once a day, so keep the file where it is still there after a restart. */
  passes?: string;
  /** Dollars: the most one answer may cost (0.05) and the most this wallet spends in a day (1). */
  most?: number;
  perDay?: number;
  /** The Solana RPC the listing of a node is read from. */
  rpc?: string;
  /** The settlement mint; USDC unless set. */
  mint?: string;
  log?: (line: string) => void;
};

/** What an AI SDK's client is given to be private: `new OpenAI(sealed(site))`, `new Anthropic(sealed(site))`,
 * `createOpenAI(sealed(site))`. Every request goes to `auto`, whatever model the program names, unless one is named here;
 * the answer says which model gave it. */
export function sealed(site: string, options?: SealedFetchOptions): { apiKey: string; fetch: typeof fetch };

/** A `fetch` for an AI SDK. `site` pays for the answers and carries boxes it cannot open. */
export function sealedFetch(site: string, options?: SealedFetchOptions): typeof fetch;

export type EmbedOptions = {
  /** The app user's wallet, as a keypair or the path of its key file: every answer is paid from it. */
  wallet: Wallet | string;
  /** A folder of the app's where this router keeps its session key, its channels and what it learned of the nodes. */
  home: string;
  /** The Solana RPC the router reads the network from and settles through. */
  rpc: string;
  /** The port on 127.0.0.1; any free one when left out. */
  port?: number;
  route?: 'auto' | 'price' | 'speed' | 'reputation' | 'privacy' | 'burn' | 'near';
  /** Dollars: what each new channel to a node holds, when to top one up, and the most this wallet spends in a day (UTC). */
  deposit?: number;
  topUpBelow?: number;
  dailyCap?: number;
  /** How many questions go to one node at the same time, each paid on a channel with a deposit of its own (orrery router
   * --at-once): 1 unless set, at most 16. Only a node that says it answers several at once is asked so. */
  atOnce?: number;
  /** Ask only the nodes that give the user's wallet its $OREY holder price, and list only the models it gets that
   * price on, as orrery router --holder-only does. A request can still say x-orrery-holder-only: 0 to ask them all. */
  holderOnly?: boolean;
  /** Ask busy nodes to keep the user's place between the steps of a job on every request, as orrery router --keep-place
   * does: a node that keeps $OREY holders' places holds the slot while the app's agent works. */
  keepPlace?: boolean;
  /** One new conversation in this many goes first to a node in its first week that costs no more than the route's pick:
   * 10 unless set, 0 for none (orrery router --newcomers). */
  newcomers?: number;
  /** The model server on the user's own computer, like http://127.0.0.1:11434/v1: a chat request for a model it lists is
   * answered there, with no channel, payment or seal, and every other model goes to the network (orrery router --local). */
  local?: string;
  /** With local: a chat request bigger than this many tokens (prompt and max_tokens) goes to the network instead when a
   * node serves its model (orrery router --local-up-to). */
  localUpTo?: number;
  /** Write nothing about requests to disk (orrery router --keep none): no log of answers, no task budgets, no count of
   * what each node was sent. Spend, budgets and agent caps count in memory while the router runs; channels are kept. */
  keep?: 'none';
  /** The settlement mint; USDC unless set. */
  mint?: string;
  log?: (line: string) => void;
};

export type AppHolder = {
  /** True from 0.01% of the supply: the share holder lanes and holder slots are kept for. */
  holder: boolean;
  /** The wallet's share of the supply, e.g. "2.00%". */
  share: string;
  /** The best holder price it gets at a node on the map, in basis points off (3500 is 35% off), and the nodes that give it. */
  bestOff: number;
  at: string[];
  /** The sentence orrery status says about this wallet, or null when no node lists a holder price. */
  line: string | null;
};

export type EmbeddedRouter = {
  /** The OpenAI base URL to give a client: http://127.0.0.1:<port>/v1. No API key is checked. */
  url: string;
  /** The wallet that pays, as an address. */
  wallet: string;
  router: unknown;
  /** What the user's wallet gets for holding $OREY right now, from the holder balance the router keeps for its prices;
   * null when the chain cannot be read. */
  holder: () => Promise<AppHolder | null>;
  /** Lets answers in flight finish (up to 20 s), hands over what is owed, and stops listening. */
  close: () => Promise<void>;
};

export function startRouter(options: EmbedOptions): Promise<EmbeddedRouter>;

/** A wallet that signs: a Keypair, or a browser wallet's { publicKey, signMessage } (wallet-adapter gives the signature
 * bytes, an injected provider such as Phantom's gives { signature }). */
export type HolderSigner = Wallet | {
  publicKey: { toBase58(): string } | string;
  signMessage: (message: Uint8Array) => Uint8Array | { signature: Uint8Array } | Promise<Uint8Array | { signature: Uint8Array }>;
};

/** What a user's wallet hands an app for the holder check: its address, the app's name and the time, signed. */
export type HolderProof = { wallet: string; app: string; at: number; signature: string };

/** `share` and `needs` are parts of the supply, as "2.00%"; `readAt` is when the router read the chain, in UTC. */
export type HolderCheckAnswer = { wallet: string; app: string; holder: boolean; share: string; needs: string; readAt?: string };

/** The holder check, the user's side: the wallet signs orrery-holder-check|<app>|<time in ms>, and the proof goes to the
 * app, which asks its router with checkHolder. It holds for two minutes, and for this app only. */
export function holderCheckProof(wallet: HolderSigner, app: string, at?: number): Promise<HolderProof>;

/** The message a wallet signs for the holder check. */
export function holderCheckMessage(app: string, at: number): Uint8Array;

/** The holder check, the app's side: asks the router at routerUrl (its own address, or the /v1 one a client is given)
 * whether the wallet that made the proof holds $OREY, at least minShareBp of the supply (0.01% unless asked for more),
 * read from chain through the holder cache the router already keeps. Throws with the router's reason when the proof
 * does not hold or the router cannot read the chain just now. */
export function checkHolder(routerUrl: string, proof: HolderProof, options?: { minShareBp?: number; fetch?: typeof fetch }): Promise<HolderCheckAnswer>;
