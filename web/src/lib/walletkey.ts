// The one thing nobody should ever be sent: what opens a wallet. A text that is about to leave is looked through here for
// a recovery phrase (the 12 to 24 words of BIP-39) and for a secret key, on the computer it was written on. A phrase carries
// a checksum and a Solana key carries its own address, so what merely looks like one is told apart: the signature of a
// transaction is as long as a secret key and is written with the same letters.
import { publicOf, sha256 } from './keytools.ts';

/** The English words wallets make phrases of, in their order. */
const LIST = `
abandon ability able about above absent absorb abstract absurd abuse access accident account accuse achieve acid acoustic acquire across act action
actor actress actual adapt add addict address adjust admit adult advance advice aerobic affair afford afraid again age agent agree ahead aim air
airport aisle alarm album alcohol alert alien all alley allow almost alone alpha already also alter always amateur amazing among amount amused analyst
anchor ancient anger angle angry animal ankle announce annual another answer antenna antique anxiety any apart apology appear apple approve april arch
arctic area arena argue arm armed armor army around arrange arrest arrive arrow art artefact artist artwork ask aspect assault asset assist assume
asthma athlete atom attack attend attitude attract auction audit august aunt author auto autumn average avocado avoid awake aware away awesome awful
awkward axis baby bachelor bacon badge bag balance balcony ball bamboo banana banner bar barely bargain barrel base basic basket battle beach bean
beauty because become beef before begin behave behind believe below belt bench benefit best betray better between beyond bicycle bid bike bind biology
bird birth bitter black blade blame blanket blast bleak bless blind blood blossom blouse blue blur blush board boat body boil bomb bone bonus book
boost border boring borrow boss bottom bounce box boy bracket brain brand brass brave bread breeze brick bridge brief bright bring brisk broccoli
broken bronze broom brother brown brush bubble buddy budget buffalo build bulb bulk bullet bundle bunker burden burger burst bus business busy butter
buyer buzz cabbage cabin cable cactus cage cake call calm camera camp can canal cancel candy cannon canoe canvas canyon capable capital captain car
carbon card cargo carpet carry cart case cash casino castle casual cat catalog catch category cattle caught cause caution cave ceiling celery cement
census century cereal certain chair chalk champion change chaos chapter charge chase chat cheap check cheese chef cherry chest chicken chief child
chimney choice choose chronic chuckle chunk churn cigar cinnamon circle citizen city civil claim clap clarify claw clay clean clerk clever click
client cliff climb clinic clip clock clog close cloth cloud clown club clump cluster clutch coach coast coconut code coffee coil coin collect color
column combine come comfort comic common company concert conduct confirm congress connect consider control convince cook cool copper copy coral core
corn correct cost cotton couch country couple course cousin cover coyote crack cradle craft cram crane crash crater crawl crazy cream credit creek
crew cricket crime crisp critic crop cross crouch crowd crucial cruel cruise crumble crunch crush cry crystal cube culture cup cupboard curious
current curtain curve cushion custom cute cycle dad damage damp dance danger daring dash daughter dawn day deal debate debris decade december decide
decline decorate decrease deer defense define defy degree delay deliver demand demise denial dentist deny depart depend deposit depth deputy derive
describe desert design desk despair destroy detail detect develop device devote diagram dial diamond diary dice diesel diet differ digital dignity
dilemma dinner dinosaur direct dirt disagree discover disease dish dismiss disorder display distance divert divide divorce dizzy doctor document dog
doll dolphin domain donate donkey donor door dose double dove draft dragon drama drastic draw dream dress drift drill drink drip drive drop drum dry
duck dumb dune during dust dutch duty dwarf dynamic eager eagle early earn earth easily east easy echo ecology economy edge edit educate effort egg
eight either elbow elder electric elegant element elephant elevator elite else embark embody embrace emerge emotion employ empower empty enable enact
end endless endorse enemy energy enforce engage engine enhance enjoy enlist enough enrich enroll ensure enter entire entry envelope episode equal
equip era erase erode erosion error erupt escape essay essence estate eternal ethics evidence evil evoke evolve exact example excess exchange excite
exclude excuse execute exercise exhaust exhibit exile exist exit exotic expand expect expire explain expose express extend extra eye eyebrow fabric
face faculty fade faint faith fall false fame family famous fan fancy fantasy farm fashion fat fatal father fatigue fault favorite feature february
federal fee feed feel female fence festival fetch fever few fiber fiction field figure file film filter final find fine finger finish fire firm first
fiscal fish fit fitness fix flag flame flash flat flavor flee flight flip float flock floor flower fluid flush fly foam focus fog foil fold follow
food foot force forest forget fork fortune forum forward fossil foster found fox fragile frame frequent fresh friend fringe frog front frost frown
frozen fruit fuel fun funny furnace fury future gadget gain galaxy gallery game gap garage garbage garden garlic garment gas gasp gate gather gauge
gaze general genius genre gentle genuine gesture ghost giant gift giggle ginger giraffe girl give glad glance glare glass glide glimpse globe gloom
glory glove glow glue goat goddess gold good goose gorilla gospel gossip govern gown grab grace grain grant grape grass gravity great green grid grief
grit grocery group grow grunt guard guess guide guilt guitar gun gym habit hair half hammer hamster hand happy harbor hard harsh harvest hat have hawk
hazard head health heart heavy hedgehog height hello helmet help hen hero hidden high hill hint hip hire history hobby hockey hold hole holiday hollow
home honey hood hope horn horror horse hospital host hotel hour hover hub huge human humble humor hundred hungry hunt hurdle hurry hurt husband hybrid
ice icon idea identify idle ignore ill illegal illness image imitate immense immune impact impose improve impulse inch include income increase index
indicate indoor industry infant inflict inform inhale inherit initial inject injury inmate inner innocent input inquiry insane insect inside inspire
install intact interest into invest invite involve iron island isolate issue item ivory jacket jaguar jar jazz jealous jeans jelly jewel job join joke
journey joy judge juice jump jungle junior junk just kangaroo keen keep ketchup key kick kid kidney kind kingdom kiss kit kitchen kite kitten kiwi
knee knife knock know lab label labor ladder lady lake lamp language laptop large later latin laugh laundry lava law lawn lawsuit layer lazy leader
leaf learn leave lecture left leg legal legend leisure lemon lend length lens leopard lesson letter level liar liberty library license life lift light
like limb limit link lion liquid list little live lizard load loan lobster local lock logic lonely long loop lottery loud lounge love loyal lucky
luggage lumber lunar lunch luxury lyrics machine mad magic magnet maid mail main major make mammal man manage mandate mango mansion manual maple
marble march margin marine market marriage mask mass master match material math matrix matter maximum maze meadow mean measure meat mechanic medal
media melody melt member memory mention menu mercy merge merit merry mesh message metal method middle midnight milk million mimic mind minimum minor
minute miracle mirror misery miss mistake mix mixed mixture mobile model modify mom moment monitor monkey monster month moon moral more morning
mosquito mother motion motor mountain mouse move movie much muffin mule multiply muscle museum mushroom music must mutual myself mystery myth naive
name napkin narrow nasty nation nature near neck need negative neglect neither nephew nerve nest net network neutral never news next nice night noble
noise nominee noodle normal north nose notable note nothing notice novel now nuclear number nurse nut oak obey object oblige obscure observe obtain
obvious occur ocean october odor off offer office often oil okay old olive olympic omit once one onion online only open opera opinion oppose option
orange orbit orchard order ordinary organ orient original orphan ostrich other outdoor outer output outside oval oven over own owner oxygen oyster
ozone pact paddle page pair palace palm panda panel panic panther paper parade parent park parrot party pass patch path patient patrol pattern pause
pave payment peace peanut pear peasant pelican pen penalty pencil people pepper perfect permit person pet phone photo phrase physical piano picnic
picture piece pig pigeon pill pilot pink pioneer pipe pistol pitch pizza place planet plastic plate play please pledge pluck plug plunge poem poet
point polar pole police pond pony pool popular portion position possible post potato pottery poverty powder power practice praise predict prefer
prepare present pretty prevent price pride primary print priority prison private prize problem process produce profit program project promote proof
property prosper protect proud provide public pudding pull pulp pulse pumpkin punch pupil puppy purchase purity purpose purse push put puzzle pyramid
quality quantum quarter question quick quit quiz quote rabbit raccoon race rack radar radio rail rain raise rally ramp ranch random range rapid rare
rate rather raven raw razor ready real reason rebel rebuild recall receive recipe record recycle reduce reflect reform refuse region regret regular
reject relax release relief rely remain remember remind remove render renew rent reopen repair repeat replace report require rescue resemble resist
resource response result retire retreat return reunion reveal review reward rhythm rib ribbon rice rich ride ridge rifle right rigid ring riot ripple
risk ritual rival river road roast robot robust rocket romance roof rookie room rose rotate rough round route royal rubber rude rug rule run runway
rural sad saddle sadness safe sail salad salmon salon salt salute same sample sand satisfy satoshi sauce sausage save say scale scan scare scatter
scene scheme school science scissors scorpion scout scrap screen script scrub sea search season seat second secret section security seed seek segment
select sell seminar senior sense sentence series service session settle setup seven shadow shaft shallow share shed shell sheriff shield shift shine
ship shiver shock shoe shoot shop short shoulder shove shrimp shrug shuffle shy sibling sick side siege sight sign silent silk silly silver similar
simple since sing siren sister situate six size skate sketch ski skill skin skirt skull slab slam sleep slender slice slide slight slim slogan slot
slow slush small smart smile smoke smooth snack snake snap sniff snow soap soccer social sock soda soft solar soldier solid solution solve someone
song soon sorry sort soul sound soup source south space spare spatial spawn speak special speed spell spend sphere spice spider spike spin spirit
split spoil sponsor spoon sport spot spray spread spring spy square squeeze squirrel stable stadium staff stage stairs stamp stand start state stay
steak steel stem step stereo stick still sting stock stomach stone stool story stove strategy street strike strong struggle student stuff stumble
style subject submit subway success such sudden suffer sugar suggest suit summer sun sunny sunset super supply supreme sure surface surge surprise
surround survey suspect sustain swallow swamp swap swarm swear sweet swift swim swing switch sword symbol symptom syrup system table tackle tag tail
talent talk tank tape target task taste tattoo taxi teach team tell ten tenant tennis tent term test text thank that theme then theory there they
thing this thought three thrive throw thumb thunder ticket tide tiger tilt timber time tiny tip tired tissue title toast tobacco today toddler toe
together toilet token tomato tomorrow tone tongue tonight tool tooth top topic topple torch tornado tortoise toss total tourist toward tower town toy
track trade traffic tragic train transfer trap trash travel tray treat tree trend trial tribe trick trigger trim trip trophy trouble truck true truly
trumpet trust truth try tube tuition tumble tuna tunnel turkey turn turtle twelve twenty twice twin twist two type typical ugly umbrella unable
unaware uncle uncover under undo unfair unfold unhappy uniform unique unit universe unknown unlock until unusual unveil update upgrade uphold upon
upper upset urban urge usage use used useful useless usual utility vacant vacuum vague valid valley valve van vanish vapor various vast vault vehicle
velvet vendor venture venue verb verify version very vessel veteran viable vibrant vicious victory video view village vintage violin virtual virus
visa visit visual vital vivid vocal voice void volcano volume vote voyage wage wagon wait walk wall walnut want warfare warm warrior wash wasp waste
water wave way wealth weapon wear weasel weather web wedding weekend weird welcome west wet whale what wheat wheel when where whip whisper wide width
wife wild will win window wine wing wink winner winter wire wisdom wise wish witness wolf woman wonder wood wool word work world worry worth wrap
wreck wrestle wrist write wrong yard year yellow you young youth zebra zero zone zoo`.trim().split(/\s+/);
const PLACE = new Map(LIST.map((w, i) => [w, i]));
const LENGTHS = [24, 21, 18, 15, 12];
/** Nobody writes so many of these words in a row, and trying every place in them would take long. */
const MOST_TRIED = 400;

export type WalletKey = { what: 'phrase' | 'key'; at: number; end: number; /** How many words a phrase has. */ words: number };

/** What may stand between two words of a phrase: blanks, lines, commas, quotes, and the numbers a wallet shows beside them. */
const BETWEEN = /^(?:[\s,|"'`*_~:\u2022\u00b7-]|\d{1,2}[.):]?)+$/;
/** Where a phrase begins after the words that announce it: behind a colon or on a new line, but not behind "3:". */
const BREAK = /(?:^|\D)\s*:|\n/;
/** Said beside a phrase with a slip in it, which fails its checksum and opens the wallet to whoever finds the slip. */
const SAID = /\b(?:seed|recovery|mnemonic|backup|secret)[\s_-]*(?:phrase|words?)\b|\bmnemonic\b|\b(?:12|15|18|21|24|twelve|twenty[ -]?four)[\s-]*words?\b/i;
const SAID_KEY = /\b(?:private|secret)[\s_-]*key\b/i;

/** Whether the words are a phrase as a wallet would make it: the last bits of them are a hash of the rest. */
function checks(places: readonly number[]): boolean {
  const bits = places.map((p) => p.toString(2).padStart(11, '0')).join(''), sum = bits.length / 33, body = bits.slice(0, sum * 32);
  const hash = sha256(Uint8Array.from({ length: body.length / 8 }, (_, i) => parseInt(body.slice(i * 8, i * 8 + 8), 2)));
  return hash[0].toString(2).padStart(8, '0').slice(0, sum) === bits.slice(sum * 32);
}

type Word = { at: number; end: number; place: number | undefined; /** Right behind a colon or a line break. */ first: boolean; /** Only blanks stand between it and the word before. */ plain: boolean };

/** The words without any piece of the list itself: eleven or more of them one after the other, as they stand on it. */
function offTheList(ws: readonly Word[]): (readonly Word[])[] {
  const out: (readonly Word[])[] = [];
  let from = 0;
  for (let i = 0, k = 1; i < ws.length; i = k++) {
    while (k < ws.length && ws[k].place === ws[k - 1].place! + 1) k++;
    if (k - i > 10) { out.push(ws.slice(from, i)); from = k; }
  }
  return [...out, ws.slice(from)];
}

/** The phrase in words that all are on the list, one after the other. */
function phraseOf(ws: readonly Word[], said: boolean): { words: readonly Word[]; n: number } | null {
  // One word over and over is a filler.
  if (ws.length > LENGTHS[0] && ws.every((w) => w.place === ws[0].place)) return null;
  if (ws.length > MOST_TRIED) {
    // Somebody's list of wallets has one on each line.
    const starts = ws.flatMap((w, i) => (i === 0 || w.first ? [i] : [])), rows = starts.map((s, k) => ws.slice(s, starts[k + 1]));
    const i = rows.findIndex((r) => LENGTHS.includes(r.length) && checks(r.map((x) => x.place!)));
    return i < 0 ? null : { words: rows.slice(i).flat(), n: rows[i].length };
  }
  const good = LENGTHS.flatMap((l) => ws.slice(0, Math.max(0, ws.length - l + 1)).flatMap((w, i) => (checks(ws.slice(i, i + l).map((x) => x.place!)) ? [{ l, i, first: w.first }] : [])));
  if (good.length) {
    // "phrase" and "help" are on the list too, and one row of words in sixteen checks out by chance. So the longest one
    // counts, from a place where one can begin, and with it goes everything behind it. Where none begins at such a place
    // nothing says which of the words are the phrase, and all of them stay. One or two words on the next line are no more
    // of it, since three is the least a longer phrase has more: "Alarm code is with the neighbour" goes on as written.
    const long = good.filter((g) => g.l === good[0].l), at = long.find((g) => g.first) ?? long.find((g) => g.i === 0);
    const behind = at ? ws.slice(at.i + at.l) : [];
    return { words: !at ? ws : behind.length < 3 && behind[0]?.first ? ws.slice(at.i, at.i + at.l) : ws.slice(at.i), n: good[0].l };
  }
  const from = ws.findIndex((w, i) => (i === 0 || w.first) && LENGTHS.includes(ws.length - i));
  if (from >= 0 && (said || ws.slice(from + 1).every((w) => w.plain))) return { words: ws.slice(from), n: ws.length - from };
  return said && ws.length > 10 ? { words: ws, n: ws.length } : null;
}

function phrasesIn(text: string): WalletKey[] {
  const out: WalletKey[] = [], said = SAID.test(text);
  let run: Word[] = [], /** A word on no list right behind a run: a slip in the middle of a phrase. */ slip = null as { run: Word[]; word: Word } | null;
  const settle = () => {
    for (const piece of offTheList(run)) for (let ws = piece; ws.length > 10; ) {
      const p = phraseOf(ws, said);
      if (!p) break;
      const last = p.words[p.words.length - 1];
      out.push({ what: 'phrase', at: p.words[0].at, end: last.end, words: p.n });
      ws = ws.slice(ws.indexOf(last) + 1);
      slip = null;
      run = [];
    }
    const whole = slip && run.length ? [...slip.run, slip.word, ...run] : [], from = whole.findIndex((w, i) => (i === 0 || w.first) && LENGTHS.includes(whole.length - i));
    if (said && from >= 0) out.push({ what: 'phrase', at: whole[from].at, end: whole[whole.length - 1].end, words: whole.length - from });
  };
  for (const m of text.matchAll(/(?<![\p{L}\p{N}_])[A-Za-z]+(?![\p{L}\p{N}_])/gu)) {
    const last: Word | undefined = run.at(-1) ?? slip?.word, gap: string = last ? text.slice(last.end, m.index) : '', near: boolean = !!last && gap.length <= 16 && BETWEEN.test(gap);
    const w: Word = { at: m.index, end: m.index + m[0].length, place: PLACE.get(m[0].toLowerCase()), first: BREAK.test(gap), plain: /^ +$/.test(gap) };
    if (!near) { settle(); run = []; slip = null; }
    if (w.place !== undefined) run.push(w);
    else {
      const before = run;
      settle();
      slip = near && before.length ? { run: before, word: w } : null;
      run = [];
    }
  }
  settle();
  return out;
}

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function from58(s: string): Uint8Array {
  let n = 0n;
  for (const c of s) n = n * 58n + BigInt(B58.indexOf(c));
  const hex = n ? n.toString(16) : '', body = Uint8Array.from((hex.length % 2 ? `0${hex}` : hex).match(/../g) ?? [], (h) => parseInt(h, 16));
  return Uint8Array.from([...new Array<number>(/^1*/.exec(s)![0].length).fill(0), ...body]);
}
const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
/** 64 bytes open a Solana wallet when the second half is the address the first half makes. A signature's never is. */
const opens = (b: Uint8Array): boolean => b.length === 64 && same(publicOf(b.slice(0, 32)), b.slice(32));
/** A Bitcoin key as wallets write it, with its own checksum behind it. */
const wif = (b: Uint8Array): boolean => (b.length === 37 || b.length === 38) && b[0] === 0x80 && same(sha256(sha256(b.slice(0, -4))).slice(0, 4), b.slice(-4));

function keysIn(text: string): WalletKey[] {
  const out: WalletKey[] = [], key = (at: number, s: string) => out.push({ what: 'key', at, end: at + s.length, words: 0 });
  for (const m of text.matchAll(/(?<![A-Za-z0-9])[1-9A-HJ-NP-Za-km-z]{51,111}(?![A-Za-z0-9])/g)) {
    const n = m[0].length;
    if (n >= 86 && n <= 88 ? opens(from58(m[0])) : n < 53 ? wif(from58(m[0])) : n > 106 && m[0].startsWith('xprv')) key(m.index, m[0]);
  }
  // The file solana-keygen writes: the same 64 bytes as a list.
  for (const m of text.matchAll(/\[\s*(?:\d{1,3}\s*,\s*){63}\d{1,3}\s*,?\s*\]/g)) {
    const b = m[0].match(/\d+/g)!.map(Number);
    if (b.every((x) => x < 256) && opens(Uint8Array.from(b))) key(m.index, m[0]);
  }
  // 32 bytes in hex are a hash as often as a key, and only what is said before them tells.
  for (const m of text.matchAll(/(?<![A-Za-z0-9])(?:0x)?[0-9a-fA-F]{64}(?![A-Za-z0-9])/g)) if (SAID_KEY.test(text.slice(Math.max(0, m.index - 48), m.index))) key(m.index, m[0]);
  return out;
}

/** Everything in a text that opens a wallet, in the order it stands there. */
export const walletKeysIn = (text: string): WalletKey[] => [...phrasesIn(text), ...keysIn(text)].sort((a, b) => a.at - b.at);

/** What to call one. */
export const called = (k: WalletKey): string => (k.what === 'key' ? 'a wallet\u2019s secret key' : `a wallet\u2019s ${k.words}-word recovery phrase`);

/** The text with a few words where each of them stood. */
export const without = (text: string, keys: readonly WalletKey[] = walletKeysIn(text)): string => [...keys].reverse().reduce((t, k) => `${t.slice(0, k.at)}[${k.what === 'key' ? 'a secret key' : 'a recovery phrase'}, left out]${t.slice(k.end)}`, text);

/** Nothing was sent, because what was about to go opens a wallet. */
export class OpensAWallet extends Error {
  readonly keys: readonly WalletKey[];
  constructor(keys: readonly WalletKey[], more = '') {
    const k = keys[0], it = k.what === 'phrase';
    super(`That looks like ${called(k)}. Whoever reads ${it ? 'those words' : 'it'} can empty the wallet, so ${it ? 'they go' : 'it goes'} to nobody, and nothing was sent.${more}`);
    this.keys = keys;
    this.name = 'OpensAWallet';
  }
  /** The question as it can be asked after all. Null when what opens the wallet stands somewhere else. */
  rest(question: string): string | null {
    const k = walletKeysIn(question);
    return k.length ? without(question, k) : null;
  }
}
/** What to say of it when one of the texts opens a wallet, and null when none does. */
export function walletSaid(texts: readonly unknown[], more = ''): OpensAWallet | null {
  for (const t of texts) {
    const keys = typeof t === 'string' ? walletKeysIn(t) : [];
    if (keys.length) return new OpensAWallet(keys, more);
  }
  return null;
}
/** Lets texts go on, unless one of them has something in it that opens a wallet. */
export function holdWallet(texts: readonly unknown[], more = ''): void {
  const no = walletSaid(texts, more);
  if (no) throw no;
}
