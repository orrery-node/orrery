#!/usr/bin/env python3
"""Private AI in one Python file. Nothing to install, no account, no API key and no wallet.

    python3 ask.py "What does it cost me to leave early?" lease.txt

or from your own code:

    from ask import ask
    answer = ask("What should I check before I sign a lease?")
    print(answer.text, answer.node, answer.cost)

The question is sealed on this computer, to the key of the computer that will answer it, once that key is found to be the
one in the computer's listing on Solana. The site named below carries the box and pays for the answer. It holds no key
that opens the box, and none that opens the answer. Everything that touches a question is in this file: read it.
"""
import base64, hashlib, hmac, json, os, re, struct, sys, urllib.error, urllib.request, warnings
from urllib.parse import urlsplit

__all__ = ["ask", "Answer", "Talk", "NoAnswer"]

# The site that pays when none is named. Whoever serves this file writes its own address in this line and changes no other.
DESK = "orrerynode.com"
RPC = "https://api.mainnet-beta.solana.com"
PROGRAM = "7UHevY47LgbJv9hz4iymecR8FURy27jX55KYb1sxytZS"

# A question is padded to the smallest of these that holds it, so its length says which of the three it was and no more.
BOXES = (4096, 16384, 65536)
ANSWER_TOKENS = 400
SILENT_SECONDS = 75
CHAIN_SECONDS = 8


class NoAnswer(Exception):
    """Says in words why there is no answer."""


class Talk:
    """What was said so far, and the one computer that heard it."""

    def __init__(self, node, model, turns):
        self.node, self.model, self.turns = node, model, turns


class Answer:
    """An answer: its text, who gave it (node, address, model), whether somebody other than the site runs that computer
    (outside), whether its key was found on Solana (on_chain), what the site paid for it in dollars (cost), whether it was
    cut at the longest answer the site pays for (cut), and what to hand in with a follow-up (conversation)."""

    def __init__(self, **k):
        self.__dict__.update(k)

    def __str__(self):
        return self.text


# ---- What seals a question: X25519, HKDF-SHA256 and AES-256-GCM, with the node's key signed in Ed25519. The `cryptography`
# package does it where it is installed. Where it is not, the same is written out below with nothing but Python: each key
# here is made for one question and forgotten after its answer.
try:
    # On an old Python it says so on every import, which is no news to whoever asks a question.
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        from cryptography.exceptions import InvalidSignature, InvalidTag
        from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
        from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    LIBRARY = True
except ImportError:
    LIBRARY = False

P = 2 ** 255 - 19
L = 2 ** 252 + 27742317777372353535851937790883648493
D = -121665 * pow(121666, P - 2, P) % P
ROOT = pow(2, (P - 1) // 4, P)


def _x25519(secret, point):
    k = int.from_bytes(secret, "little") & ((1 << 254) - 8) | 1 << 254
    x1 = (int.from_bytes(point, "little") & ((1 << 255) - 1)) % P
    x2, z2, x3, z3, swap = 1, 0, x1, 1, 0
    for t in range(254, -1, -1):
        bit = k >> t & 1
        if swap ^ bit:
            x2, x3, z2, z3 = x3, x2, z3, z2
        swap = bit
        a, b, c, d = x2 + z2, x2 - z2, x3 + z3, x3 - z3
        aa, bb, da, cb = a * a % P, b * b % P, d * a % P, c * b % P
        e = aa - bb
        x3, z3 = (da + cb) ** 2 % P, x1 * (da - cb) ** 2 % P
        x2, z2 = aa * bb % P, e * (aa + 121665 * e) % P
    if swap:
        x2, z2 = x3, z3
    return (x2 * pow(z2, P - 2, P) % P).to_bytes(32, "little")


def _add(p, q):
    a, b = (p[1] - p[0]) * (q[1] - q[0]) % P, (p[1] + p[0]) * (q[1] + q[0]) % P
    c, d = 2 * p[3] * q[3] * D % P, 2 * p[2] * q[2] % P
    e, f, g, h = b - a, d - c, d + c, b + a
    return e * f % P, g * h % P, f * g % P, e * h % P


def _times(n, p):
    out = (0, 1, 1, 0)
    while n:
        if n & 1:
            out = _add(out, p)
        p, n = _add(p, p), n >> 1
    return out


def _point(raw):
    y = int.from_bytes(raw, "little")
    sign, y = y >> 255, y & ((1 << 255) - 1)
    if y >= P:
        return None
    x2 = (y * y - 1) * pow(D * y * y + 1, P - 2, P) % P
    x = pow(x2, (P + 3) // 8, P)
    if (x * x - x2) % P:
        x = x * ROOT % P
    if (x * x - x2) % P or (x == 0 and sign):
        return None
    if x & 1 != sign:
        x = P - x
    return x, y, 1, x * y % P


BASE = _point((4 * pow(5, P - 2, P) % P).to_bytes(32, "little"))


def _signed(public, signature, message):
    """Whether this key signed this message."""
    if LIBRARY:
        try:
            Ed25519PublicKey.from_public_bytes(public).verify(signature, message)
            return True
        except (InvalidSignature, ValueError):
            return False
    a, s = _point(public), int.from_bytes(signature[32:], "little")
    if a is None or len(signature) != 64 or s >= L:
        return False
    h = int.from_bytes(hashlib.sha512(signature[:32] + public + message).digest(), "little") % L
    x, y, z, _ = _add(_times(s, BASE), _times(h, (P - a[0], a[1], 1, P - a[3])))
    back = pow(z, P - 2, P)
    return (y * back % P | (x * back % P & 1) << 255).to_bytes(32, "little") == signature[:32]


def _tables():
    twice = lambda v: (v << 1) ^ (0x11B if v & 0x80 else 0)
    box, p, q = [0] * 256, 1, 1
    while True:
        p ^= twice(p)
        for n in (1, 2, 4):
            q ^= q << n & 0xFF
        q ^= 0x09 if q & 0x80 else 0
        s = q
        for n in (1, 2, 3, 4):
            s ^= (q << n | q >> 8 - n) & 0xFF
        box[p] = s ^ 0x63
        if p == 1:
            break
    box[0] = 0x63
    first = [twice(s) << 24 | s << 16 | s << 8 | twice(s) ^ s for s in box]
    return box, [[(w >> n | w << 32 - n) & 0xFFFFFFFF for w in first] for n in (0, 8, 16, 24)]


SBOX, (T0, T1, T2, T3) = _tables()


class _Gcm:
    """AES-256-GCM without the package: a 12-byte nonce in front, a 16-byte tag at the end."""

    def __init__(self, key):
        w, r = list(struct.unpack(">8I", key)), 1
        sub = lambda v: SBOX[v >> 24] << 24 | SBOX[v >> 16 & 255] << 16 | SBOX[v >> 8 & 255] << 8 | SBOX[v & 255]
        for i in range(8, 60):
            t = w[-1]
            if i % 8 == 0:
                t, r = sub((t << 8 | t >> 24) & 0xFFFFFFFF) ^ r << 24, r << 1
            elif i % 8 == 4:
                t = sub(t)
            w.append(w[-8] ^ t)
        self.w = w
        v, powers = int.from_bytes(self._block(bytes(16)), "big"), []
        for _ in range(128):
            powers.append(v)
            v = v >> 1 ^ (0xE1 << 120 if v & 1 else 0)
        self.hash = []
        for i in range(16):
            row = [0] * 256
            for b in range(1, 256):
                low = b & -b
                row[b] = row[b ^ low] ^ powers[8 * i + 8 - low.bit_length()]
            self.hash.append(row)

    def _block(self, block):
        w = self.w
        a, b, c, d = (x ^ k for x, k in zip(struct.unpack(">4I", block), w))
        for i in range(4, 56, 4):
            a, b, c, d = (
                T0[a >> 24] ^ T1[b >> 16 & 255] ^ T2[c >> 8 & 255] ^ T3[d & 255] ^ w[i],
                T0[b >> 24] ^ T1[c >> 16 & 255] ^ T2[d >> 8 & 255] ^ T3[a & 255] ^ w[i + 1],
                T0[c >> 24] ^ T1[d >> 16 & 255] ^ T2[a >> 8 & 255] ^ T3[b & 255] ^ w[i + 2],
                T0[d >> 24] ^ T1[a >> 16 & 255] ^ T2[b >> 8 & 255] ^ T3[c & 255] ^ w[i + 3])
        last = ((a, b, c, d), (b, c, d, a), (c, d, a, b), (d, a, b, c))
        return struct.pack(">4I", *(
            (SBOX[p >> 24] << 24 | SBOX[q >> 16 & 255] << 16 | SBOX[r >> 8 & 255] << 8 | SBOX[s & 255]) ^ w[56 + i]
            for i, (p, q, r, s) in enumerate(last)))

    def _stream(self, nonce, data):
        pad = b"".join(self._block(nonce + struct.pack(">I", n + 2)) for n in range((len(data) + 15) // 16))[:len(data)]
        return (int.from_bytes(data, "big") ^ int.from_bytes(pad, "big")).to_bytes(len(data), "big")

    def _tag(self, nonce, sealed):
        y, table = 0, self.hash
        whole = sealed + bytes(-len(sealed) % 16) + struct.pack(">2Q", 0, len(sealed) * 8)
        for i in range(0, len(whole), 16):
            block = (y ^ int.from_bytes(whole[i:i + 16], "big")).to_bytes(16, "big")
            y = 0
            for row, b in zip(table, block):
                y ^= row[b]
        return (y ^ int.from_bytes(self._block(nonce + b"\0\0\0\1"), "big")).to_bytes(16, "big")

    def encrypt(self, nonce, data, _):
        sealed = self._stream(nonce, data)
        return sealed + self._tag(nonce, sealed)

    def decrypt(self, nonce, data, _):
        sealed, tag = data[:-16], data[-16:]
        if len(data) < 16 or not hmac.compare_digest(self._tag(nonce, sealed), tag):
            raise ValueError("the box does not open")
        return self._stream(nonce, sealed)


def _seal(to, text):
    """Seals a request to a node's key. Gives back what is sent, and what opens the pieces of the answer."""
    if LIBRARY:
        once = X25519PrivateKey.generate()
        epk, shared = once.public_key().public_bytes_raw(), once.exchange(X25519PublicKey.from_public_bytes(to))
    else:
        once = os.urandom(32)
        epk, shared = _x25519(once, (9).to_bytes(32, "little")), _x25519(once, to)
        if shared == bytes(32):
            raise ValueError("not a key")
    key = hmac.new(hmac.new(epk + to, shared, hashlib.sha256).digest(), b"orrery/seal/1\x01", hashlib.sha256).digest()
    aes, nonce = AESGCM(key) if LIBRARY else _Gcm(key), os.urandom(12)

    def opened(frame):
        raw = base64.b64decode(frame, validate=True)
        return aes.decrypt(raw[:12], raw[12:], None).decode()

    return base64.b64encode(epk).decode(), base64.b64encode(nonce + aes.encrypt(nonce, text, None)).decode(), opened


# ---- The way to the site and to Solana.
class _Reply:
    def __init__(self, r):
        self.r, self.status_code = r, r.status

    def json(self):
        return json.loads(self.r.read())

    def iter_lines(self):
        return self.r

    def close(self):
        self.r.close()


class _Web:
    """The few things asked of a session, done with Python's own library."""

    def post(self, url, data, headers, timeout, stream=True):
        try:
            return _Reply(urllib.request.urlopen(urllib.request.Request(url, data, headers), timeout=timeout))
        except urllib.error.HTTPError as e:
            return _Reply(e)


def _at(desk):
    """Where a site takes questions."""
    if not desk:
        raise NoAnswer('Name the site that pays for the answer: ask(question, desk="orrerynode.com")')
    here = re.match(r"(https?://)?(localhost|127\.0\.0\.1|\[::1\])(:|/|$)", desk)
    u = urlsplit(desk if "://" in desk else ("http://" if here else "https://") + desk)
    if u.scheme != "https" and not here:
        raise NoAnswer("Questions go to a site over https.")
    return "%s://%s%s/api/try" % (u.scheme, u.netloc, u.path.rstrip("/")), u.netloc


def _listed(address, rpc):
    """The node's key in its listing on Solana, or None when there is no such listing."""
    body = {"jsonrpc": "2.0", "id": 1, "method": "getAccountInfo", "params": [address, {"encoding": "base64", "commitment": "confirmed", "dataSlice": {"offset": 0, "length": 72}}]}
    r = _Web().post(rpc, json.dumps(body).encode(), {"content-type": "application/json", "user-agent": "orrery-ask.py"}, CHAIN_SECONDS)
    said = r.json()["result"]["value"]
    if said is None:
        return None
    data = base64.b64decode(said["data"][0])
    return data[40:72] if said["owner"] == PROGRAM and data[:8] == hashlib.sha256(b"account:Provider").digest()[:8] else None


def _plain(s):
    """Text from somebody else's computer, without control characters or the marks that turn its direction."""
    return re.sub("[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]", "", s)


def _node(n):
    """One of the computers a site offers, or None for an entry that is not one."""
    if not isinstance(n, dict):
        return None
    shapes = {"address": r"[1-9A-HJ-NP-Za-km-z]{32,44}", "key": "[0-9a-f]{64}", "sig": "[0-9a-f]{128}", "node": "[0-9a-f]{64}", "model": r"[^\x00-\x1f]+"}
    if not all(isinstance(n.get(k), str) and re.fullmatch(v, n[k]) for k, v in shapes.items()):
        return None
    name, room = " ".join(_plain(str(n.get("name") or "")).split())[:40] or n["address"][:4] + "\u2026", n.get("context")
    return dict(n, name=name, outside=n.get("outside") is True, room=max(0, room - ANSWER_TOKENS) * 3 if type(room) is int and room > 0 else None)


def _boxed(model, question, turns, instructions, most_question, most_answer, room=None):
    """The question and as many of the last turns as fit, padded to the smallest size that holds them."""
    most, kept = min(most_question, room or most_question), list(turns)
    while True:
        said = [m for q, a in kept for m in ({"role": "user", "content": q}, {"role": "assistant", "content": a})]
        request = {"model": model, "stream": True, "max_tokens": most_answer, "messages": ([{"role": "system", "content": instructions}] if instructions else []) + said + [{"role": "user", "content": question}]}
        text = json.dumps(request, ensure_ascii=False, separators=(",", ":")).encode()
        if len(text) <= most:
            return text.ljust(next(b for b in BOXES if len(text) <= b)), len(turns) - len(kept)
        if not kept:
            raise NoAnswer("That question is too long to send from here. Shorten it and ask again.")
        kept.pop(0)


def _words(frame):
    """The words in one opened piece, and why the answer ended when it says so."""
    j = json.loads(frame)
    all_ = [x for c in (j if isinstance(j, list) else [j]) for x in c.get("choices") or []]
    ends = [x["finish_reason"] for x in all_ if isinstance(x.get("finish_reason"), str)]
    return "".join(w for w in ((x.get("delta") or {}).get("content") for x in all_) if isinstance(w, str)), ends[-1] if ends else None


def ask(question, desk=None, model=None, instructions="", conversation=None, on_text=None, on_asking=None, invite=None, session=None, rpc=RPC):
    """Asks one question and gives back an Answer. Raises NoAnswer, which says why, when there is none.

    on_text hears the words as they come. instructions say how to answer. conversation is the one in the last answer, for a
    follow-up: it goes to the same computer and to no other. invite is what the owner of a desk gave you, when it answers
    only some people. A desk that charges is paid with x402: hand in a session that pays, as any x402 client makes one for
    the requests package. on_asking hears which computer is asked, before it is."""
    try:
        at, site = _at(desk or DESK)
        return _ask(str(question).strip(), at, site, model, instructions, conversation, on_text or (lambda s: None), on_asking or (lambda n: None), invite, session or _Web(), rpc)
    except OSError as e:
        raise NoAnswer("%s cannot be reached: %s" % (site, getattr(e, "reason", None) or e)) from e


def _ask(question, at, site, model, instructions, talk, on_text, on_asking, invite, web, rpc):
    if not question:
        raise NoAnswer("Ask something first.")
    headers = {"content-type": "application/json", "user-agent": "orrery-ask.py"}
    if invite:
        headers["authorization"] = "Bearer " + invite

    def post(body):
        r = web.post(at, data=json.dumps(body).encode(), headers=headers, stream=True, timeout=SILENT_SECONDS)
        if r.status_code == 200:
            return r
        try:
            said = r.json().get("error")
        except (ValueError, AttributeError):
            said = None
        raise NoAnswer("%s: %s" % (site, _plain(said)[:300]) if isinstance(said, str) and said else "%s answered with status %d." % (site, r.status_code))

    # Which size this question takes is asked about before it is sealed: the site names computers with room for it.
    size = len(_boxed(talk.model if talk else model or "x" * 24, question, (), instructions, BOXES[-1], ANSWER_TOKENS)[0])
    offered = post({"to": talk.model, "node": talk.node} if talk else dict({"to": model}, **({"bytes": size} if size > BOXES[0] else {}))).json()
    says = offered.get("longest") if isinstance(offered.get("longest"), dict) else {}
    longest = max([b for b in BOXES if type(says.get("question")) is int and b <= says["question"]] or BOXES[:1])
    tokens = says["answer"] if type(says.get("answer")) is int and 0 < says["answer"] <= 1000000 else ANSWER_TOKENS
    if size > longest:
        raise NoAnswer("That question is too long to send from here. Shorten it and ask again.")
    failed = "The computer that heard the rest is not answering right now. A follow-up goes to no other." if talk else "No computer that takes sealed questions is up right now. Try again in a minute."
    turns = talk.turns if talk else []
    for n in filter(None, map(_node, (offered.get("nodes") or [])[:5])):
        if talk and n["address"] != talk.node:
            continue
        # The site hands over the key. This computer believes the signature on it, and Solana about whose it has to be.
        if not _signed(bytes.fromhex(n["node"]), bytes.fromhex(n["sig"]), b"orrery/wire/1" + bytes.fromhex(n["key"])):
            failed = "The key given for %s is not signed by that computer, so nothing was sent to it." % n["name"]
            continue
        try:
            listed = _listed(n["address"], rpc)
        except Exception:
            listed = False
        if listed is None or listed and listed.hex() != n["node"]:
            failed = ("%s has no listing on Solana, so nothing was sent to it." if listed is None else "The key given for %s is not the one in its listing on Solana, so nothing was sent to it.") % n["name"]
            continue
        try:
            text, dropped = _boxed(n["model"], question, turns, instructions, longest, tokens, n["room"])
        except NoAnswer as e:
            failed = str(e)
            continue
        epk, box, opened = _seal(bytes.fromhex(n["key"]), text)
        n["on_chain"] = bool(listed)
        on_asking(n)
        r, answer, ended, paid, broke = post({"sealed": {"to": n["address"], "model": n["model"], "epk": epk, "box": box}}), "", None, None, ""
        try:
            for line in r.iter_lines():
                e = json.loads(line) if line.strip() else {}
                if e.get("t") == "box":
                    # A box that does not open is not from the computer this was sealed to: nothing of it is shown.
                    words, end = _words(opened(e["d"]))
                    ended, words = end or ended, _plain(words)
                    answer += words
                    if words:
                        on_text(words)
                elif e.get("t") == "paid":
                    paid = e
                elif e.get("t") == "error":
                    broke = _plain(str(e.get("error") or ""))[:200]
        except (OSError, ValueError, KeyError, TypeError) + ((InvalidTag,) if LIBRARY else ()):
            broke = "The answer broke off."
        finally:
            r.close()
        answer = answer.strip()
        if paid and answer:
            cost = paid.get("cost")
            return Answer(text=answer, model=n["model"], node=n["name"], address=n["address"], outside=n["outside"], on_chain=n["on_chain"],
                          cost=cost if isinstance(cost, str) and re.fullmatch(r"\d+(\.\d+)?", cost) else None, cut=ended == "length", dropped=dropped,
                          conversation=Talk(n["address"], n["model"], list(turns[dropped:]) + [(question, answer)]))
        failed = broke or ("The model spent its whole answer thinking and said nothing. Ask again." if paid else "The answer broke off.")
        # Words are on the screen already: another computer would start over, so the person decides.
        if answer:
            break
    raise NoAnswer(failed)


def main(args):
    names, given, words = {"--desk": "desk", "--model": "model", "--invite": "invite", "--rpc": "rpc"}, {}, []
    while args:
        a = args.pop(0)
        if a in names and args:
            given[names[a]] = args.pop(0)
        elif a.startswith("--"):
            sys.exit('usage: ask.py "<question>" [<file> ...] [--desk <site>] [--model <id>] [--invite <invite>] [--rpc <url>]')
        else:
            words.append(a)
    beside = lambda s: print(s, file=sys.stderr, flush=True)
    if not words:
        sys.exit('Ask something: python3 ask.py "What should I check before I sign a lease?"')
    question, site = words[0], ""

    def asking(n):
        beside("asking  %s, with %s" % (n["name"], n["model"]))
        beside("sealed  on this computer, %s\n" % ("to the key in its listing on Solana" if n["on_chain"] else "and Solana could not be read to check the key"))

    def show(s):
        sys.stdout.write(s)
        sys.stdout.flush()

    try:
        site = _at(given.get("desk") or DESK)[1]
        for path in words[1:]:
            with open(path, encoding="utf-8") as f:
                question += "\n\n" + f.read().strip()
        a = ask(question, on_text=show, on_asking=asking, **given)
    except UnicodeDecodeError:
        sys.exit("Only text files can be sent along.")
    except (NoAnswer, OSError) as e:
        sys.exit(str(e))
    show("\n")
    beside("\npaid    %sby %s, which carried a box it could not open" % ("$%s " % a.cost if a.cost else "", site))
    if a.cut:
        beside("cut     %s pays for no longer answer" % site)


if __name__ == "__main__":
    for out in (sys.stdout, sys.stderr):
        if hasattr(out, "reconfigure"):
            out.reconfigure(errors="replace")
    try:
        main(sys.argv[1:])
    except KeyboardInterrupt:
        sys.exit(130)
