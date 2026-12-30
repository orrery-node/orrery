#!/usr/bin/env python3
"""Private AI in one Python file. Nothing to install, no account, no API key and no wallet.

    python3 ask.py "What does it cost me to leave early?" lease.txt

or from your own code:

    from ask import ask
    answer = ask("What should I check before I sign a lease?")
    print(answer.text, answer.node, answer.cost)

A program written for openai's client changes its import and the name of the model:

    from ask import OpenAI          (or AsyncOpenAI)

The question is sealed on this computer, to the key of the computer that will answer it, once that key is found to be the
one in the computer's listing on Solana. The site named below carries the box and pays for the answer. It holds no key
that opens the box, and none that opens the answer. Everything that touches a question is in this file: read it.
"""
import base64, hashlib, hmac, json, os, re, shutil, struct, sys, threading, time, unicodedata, urllib.error, urllib.request, warnings
from types import SimpleNamespace
from urllib.parse import urlsplit

__all__ = ["ask", "Answer", "Talk", "NoAnswer", "OpenAI", "AsyncOpenAI"]

# The site that pays when none is named. Whoever serves this file writes its own address in this line and changes no other.
DESK = "orrerynode.com"
RPC = "https://api.mainnet-beta.solana.com"
PROGRAM = "7UHevY47LgbJv9hz4iymecR8FURy27jX55KYb1sxytZS"

# A question is padded to the smallest of these that holds it, so its length says which of the three it was and no more.
BOXES = (4096, 16384, 65536)
ANSWER_TOKENS = 400
# One site's wallet asks for everybody who comes: a word made at each start tells the computer that answers whose prompts
# are whose, so that it never tells one asker what another had it read. It goes inside the box and names nobody.
APART = os.urandom(9).hex()
SILENT_SECONDS = 75
CHAIN_SECONDS = 8
MONTHS = "January February March April May June July August September October November December".split()
# What JavaScript trims from the ends of a text. A computer trims the words it signs so, and whoever checks them does too.
SPACE = "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
# What a program says about its own user, and what is between it and an API company: no computer that answers needs it.
UNSENT = ("user", "metadata", "safety_identifier", "prompt_cache_key", "store")
# The headers a framework adds to say what it is. Nobody is told that either.
NAMES_ITSELF = re.compile(r"user-agent$|x-stainless-", re.I)
TOO_LONG = "That question is too long to send from here. Shorten it and ask again."
NOBODY = "No computer that takes sealed questions is up right now. Try again in a minute."
NO_TOOLS = "The computers that are up right now cannot let this model use tools. Leave the tools out, or name another model."


class NoAnswer(Exception):
    """Says in words why there is no answer."""


class _Turn(tuple):
    """A question and its answer, with the signature that came under it."""
    signed = None


class Talk:
    """What was said so far, and the one computer that heard it."""

    def __init__(self, node, model, turns, name="", outside=False):
        self.node, self.model, self.turns, self.name, self.outside = node, model, turns, name or "a computer", outside

    def save(self, path):
        """Keeps the talk in a file: words anybody can read, all of them. orrerynode.com/try goes on from it, and
        orrerynode.com/signed says of each answer who signed it, and whether a word was changed since."""
        ran, now, signed = " ".join(self.name.split()) + (", which orrerynode.com does not run" if self.outside else ""), time.localtime(), [getattr(t, "signed", None) for t in self.turns]
        lines = ["A talk with private AI, kept by ask.py on %d %s %d" % (now.tm_mday, MONTHS[now.tm_mon - 1], now.tm_year), "", "orrerynode.com has no copy of this talk. To go on with it, open this file on orrerynode.com/try."]
        if any(signed):
            lines.append("The signature under an answer is from the computer that gave it. orrerynode.com/signed says who that is, and whether a word was changed since.")
        lines += ["", "Computer: " + ran, "Address: " + self.node, "Model: " + self.model, ""]
        # A line of the talk that looks like one of the headings gets a space in front.
        for (q, a), by in zip(self.turns, signed):
            for heading, words in (("You", q), ("Answer", a)):
                lines += ["=== %s ===" % heading, re.sub(r"(?m)^( *)=== ", r" \1=== ", words.strip(SPACE)), ""]
            if by:
                lines += ["=== Signed by %s, with %s at %s ===" % (ran, self.model, self.node), _json(by), ""]
        with open(path, "w", encoding="utf-8", newline="\n") as f:
            f.write("\n".join(lines))


class Answer:
    """An answer: its text, who gave it (node, address, model), whether somebody other than the site runs that computer
    (outside), whether its key was found on Solana (on_chain), what the site paid for it in dollars (cost), whether it was
    cut at the longest answer the site pays for (cut), the computer's signature under these words (signed, None from one that
    does not sign), and what to hand in with a follow-up (conversation). answer.conversation.save("boss.txt") keeps it all."""

    def __init__(self, **k):
        self.__dict__.update(k)

    def __str__(self):
        return self.text


# ---- What seals a question: X25519 and ML-KEM-768, HKDF-SHA256 and AES-256-GCM, with the node's keys signed in Ed25519. The `cryptography`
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


# ML-KEM-768 (FIPS 203), the half of it that seals. A computer's second key is for it: a box kept today then stays shut even if
# X25519 is broken later, by a quantum computer or otherwise. Both keys have to be undone to open it.
Q = 3329
ZETAS = [pow(17, int(format(i, "07b")[::-1], 2), Q) for i in range(128)]


def _ntt(f):
    i, half = 1, 128
    while half > 1:
        for start in range(0, 256, 2 * half):
            z, i = ZETAS[i], i + 1
            for j in range(start, start + half):
                t = z * f[j + half] % Q
                f[j], f[j + half] = (f[j] + t) % Q, (f[j] - t) % Q
        half //= 2
    return f


def _sum_back(pairs, noise):
    """The products of these pairs added up, taken back out of the transform, with the noise on top."""
    f = [0] * 256
    for a, b in pairs:
        for i in range(0, 256, 2):
            z = ZETAS[64 + i // 4] * (1 if i % 4 == 0 else -1)
            f[i] += a[i] * b[i] + a[i + 1] * b[i + 1] * z
            f[i + 1] += a[i] * b[i + 1] + a[i + 1] * b[i]
    i, half = 127, 2
    while half < 256:
        for start in range(0, 256, 2 * half):
            z, i = ZETAS[i], i - 1
            for j in range(start, start + half):
                f[j], f[j + half] = (f[j] + f[j + half]) % Q, z * (f[j + half] - f[j]) % Q
        half *= 2
    return [(3303 * x + e) % Q for x, e in zip(f, noise)]


def _numbers(raw, bits):
    whole = int.from_bytes(raw, "little")
    return [whole >> at & (1 << bits) - 1 for at in range(0, 8 * len(raw), bits)]


def _packed(f, bits):
    return sum((((x << bits) + 1664) // Q & (1 << bits) - 1) << i * bits for i, x in enumerate(f)).to_bytes(32 * bits, "little")


def _even(seed):
    """256 numbers below Q, each as likely as the next."""
    out, more = [], 672
    while len(out) < 256:
        out, more = [x for x in _numbers(hashlib.shake_128(seed).digest(more), 12) if x < Q][:256], more + 168
    return out


def _small(seed):
    return [(x & 1) + (x >> 1 & 1) - (x >> 2 & 1) - (x >> 3) for x in _numbers(hashlib.shake_256(seed).digest(128), 4)]


def _encapsulate(ek, chance):
    """What to send to an ML-KEM key, and the secret that both sides then share."""
    t = [_numbers(ek[at:at + 384], 12) for at in (0, 384, 768)]
    if len(ek) != 1184 or max(map(max, t)) >= Q:
        raise ValueError("not a key")
    both = hashlib.sha3_512(chance + hashlib.sha3_256(ek).digest()).digest()
    shared, small = both[:32], [_small(both[32:] + bytes([i])) for i in range(7)]
    y = [_ntt(f) for f in small[:3]]
    u = [_sum_back([(_even(ek[1152:] + bytes([i, j])), y[j]) for j in range(3)], small[3 + i]) for i in range(3)]
    v = _sum_back(zip(t, y), [e + 1665 * b for e, b in zip(small[6], _numbers(chance, 1))])
    return b"".join(_packed(f, 10) for f in u) + _packed(v, 4), shared


def _seal(to, text, second=None):
    """Seals a request to a node's key, and to its second one when it has shown one. Gives back what is sent, and what opens
    the pieces of the answer."""
    if LIBRARY:
        once = X25519PrivateKey.generate()
        epk, shared = once.public_key().public_bytes_raw(), once.exchange(X25519PublicKey.from_public_bytes(to))
    else:
        once = os.urandom(32)
        epk, shared = _x25519(once, (9).to_bytes(32, "little")), _x25519(once, to)
        if shared == bytes(32):
            raise ValueError("not a key")
    kem, more = _encapsulate(second, os.urandom(32)) if second else (b"", b"")
    salt, name = epk + to + kem + (second or b""), b"orrery/seal/2\x01" if second else b"orrery/seal/1\x01"
    key = hmac.new(hmac.new(salt, shared + more, hashlib.sha256).digest(), name, hashlib.sha256).digest()
    aes, nonce = AESGCM(key) if LIBRARY else _Gcm(key), os.urandom(12)

    def opened(frame):
        raw = base64.b64decode(frame, validate=True)
        return aes.decrypt(raw[:12], raw[12:], None).decode()

    sent = {"epk": epk, "kem": kem, "box": nonce + aes.encrypt(nonce, text, None)}
    return {k: base64.b64encode(v).decode() for k, v in sent.items() if v}, opened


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

    def get(self, url, headers, timeout):
        return self.post(url, None, headers, timeout)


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


def _second(n):
    """The second key of a computer, or None when it has none or did not sign the one that was given for it."""
    try:
        ek, sig = base64.b64decode(n["mlkem"], validate=True), bytes.fromhex(n["mlkemSig"])
        return ek if len(ek) == 1184 and _signed(bytes.fromhex(n["node"]), sig, b"orrery/wire-mlkem/1" + bytes.fromhex(n["key"]) + ek) else None
    except (KeyError, TypeError, ValueError):
        return None


def _node(n):
    """One of the computers a site offers, or None for an entry that is not one."""
    if not isinstance(n, dict):
        return None
    shapes = {"address": r"[1-9A-HJ-NP-Za-km-z]{32,44}", "key": "[0-9a-f]{64}", "sig": "[0-9a-f]{128}", "node": "[0-9a-f]{64}", "model": r"[^\x00-\x1f]+"}
    if not all(isinstance(n.get(k), str) and re.fullmatch(v, n[k]) for k, v in shapes.items()):
        return None
    name, room = " ".join(_plain(str(n.get("name") or "")).split())[:40] or n["address"][:4] + "\u2026", n.get("context")
    return dict(n, name=name, second=_second(n), outside=n.get("outside") is True, room=max(0, room - ANSWER_TOKENS) * 3 if type(room) is int and room > 0 else None)


def _pad(request, most):
    """A request as it goes into its box: spaces up to the smallest size that holds it, or None when it is longer than most."""
    text = json.dumps(request, ensure_ascii=False, separators=(",", ":")).encode()
    return text.ljust(next(b for b in BOXES if len(text) <= b)) if len(text) <= most else None


def _choices(piece):
    """What one opened piece says: its words and calls, and why the answer ended when it does. Another shape says nothing."""
    found = piece.get("choices") if isinstance(piece, dict) else None
    found = [x for x in found if isinstance(x, dict)] if isinstance(found, list) else []
    return [(x["delta"] if isinstance(x.get("delta"), dict) else {}, x["finish_reason"] if isinstance(x.get("finish_reason"), str) else None) for x in found]


class _Site:
    """The site that pays: it names computers that answer, and carries a box there and back."""

    def __init__(self, desk, invite, session, rpc, silent=None):
        self.at, self.name = _at(desk or DESK)
        self.web, self.rpc, self.silent = session or _Web(), rpc, silent or SILENT_SECONDS
        self.headers = dict({"content-type": "application/json", "user-agent": "orrery-ask.py"}, **({"authorization": "Bearer " + invite} if invite else {}))

    def waiting(self, seconds):
        """The same site, waited for this long. Without a number of seconds, as long as before."""
        seconds = getattr(seconds, "read", seconds)
        site = object.__new__(_Site)
        site.__dict__.update(self.__dict__, **({"silent": seconds} if type(seconds) in (int, float) and seconds > 0 else {}))
        return site

    def _unreached(self, e):
        return NoAnswer("%s cannot be reached: %s" % (self.name, getattr(e, "reason", None) or e))

    def post(self, body):
        try:
            r = self.web.post(self.at, data=json.dumps(body).encode(), headers=self.headers, stream=True, timeout=self.silent)
            if r.status_code == 200:
                return r
            try:
                said = r.json().get("error")
            except (ValueError, AttributeError):
                said = None
        except OSError as e:
            raise self._unreached(e) from e
        raise NoAnswer("%s: %s" % (self.name, _plain(said)[:300]) if isinstance(said, str) and said else "%s answered with status %d." % (self.name, r.status_code))

    def models(self):
        """The ids of the models it answers with right now."""
        try:
            j = self.web.get(self.at, headers=self.headers, timeout=self.silent).json()
        except OSError as e:
            raise self._unreached(e) from e
        except ValueError:
            j = None
        found = j.get("models") if isinstance(j, dict) else None
        return [_plain(m)[:120] for m in found if isinstance(m, str)] if isinstance(found, list) else []

    def nodes(self, model, size, only=None):
        """Computers with room for a request of this size, the longest request the site carries and the longest answer it pays for."""
        want = {"to": model, "node": only} if only else dict({"to": model}, **({"bytes": size} if size > BOXES[0] else {}))
        try:
            offered = self.post(want).json()
        except OSError as e:
            raise self._unreached(e) from e
        except ValueError:
            offered = None
        offered = offered if isinstance(offered, dict) else {}
        says, found = offered.get("longest") if isinstance(offered.get("longest"), dict) else {}, offered.get("nodes")
        longest = max([b for b in BOXES if type(says.get("question")) is int and b <= says["question"]] or BOXES[:1])
        tokens = says["answer"] if type(says.get("answer")) is int and 0 < says["answer"] <= 1000000 else ANSWER_TOKENS
        if size > longest:
            raise NoAnswer(TOO_LONG)
        return [n for n in map(_node, found[:5] if isinstance(found, list) else []) if n and (not only or n["address"] == only)], longest, tokens

    def doubt(self, n):
        """Why nothing is sealed to this computer, in words, or None when its key is its own. The site hands over the key.
        This computer believes the signature on it, and Solana about whose it has to be."""
        if not _signed(bytes.fromhex(n["node"]), bytes.fromhex(n["sig"]), b"orrery/wire/1" + bytes.fromhex(n["key"])):
            return "The key given for %s is not signed by that computer, so nothing was sent to it." % n["name"]
        try:
            listed = _listed(n["address"], self.rpc)
        except Exception:
            listed = False
        n["on_chain"] = bool(listed)
        if listed is None:
            return "%s has no listing on Solana, so nothing was sent to it." % n["name"]
        return "The key given for %s is not the one in its listing on Solana, so nothing was sent to it." % n["name"] if listed and listed.hex() != n["node"] else None

    def send(self, n, text, end, more=False):
        """Seals a request to one computer and hands on its answer, piece by piece. After the last, `end` holds the bill
        under "paid" and, when the answer is not whole, why under "broke". `more`: there is another computer to seal it to,
        so the site need not wait long for one that is slow to begin."""
        sent, opened = _seal(bytes.fromhex(n["key"]), text, n.get("second"))
        r = self.post(dict({"sealed": dict(sent, to=n["address"], model=n["model"])}, **({"more": True} if more else {})))
        try:
            for line in r.iter_lines():
                e = json.loads(line) if line.strip() else {}
                if e.get("t") == "box":
                    # A box that does not open is not from the computer this was sealed to: nothing of it is shown.
                    j = json.loads(opened(e["d"]))
                    yield from j if isinstance(j, list) else [j]
                elif e.get("t") == "paid":
                    end["paid"] = e
                elif e.get("t") == "error":
                    end["broke"] = _plain(str(e.get("error") or ""))[:200]
        except (OSError, ValueError, KeyError, TypeError, AttributeError) + ((InvalidTag,) if LIBRARY else ()):
            end["broke"] = "The answer broke off."
        finally:
            r.close()


def _json(v):
    """As JavaScript writes it, which is how the messages were read by the computer that signs them."""
    return json.dumps(v, ensure_ascii=False, separators=(",", ":"))


def _told(text):
    return re.sub(r"\r\n?", "\n", text).strip(SPACE)


def _sum(text):
    return hashlib.sha256(_told(text).encode()).hexdigest()


def _by(n, messages, words, mark, calls=()):
    """The signature that came with an answer, when it is by the computer that was asked, for these words, for the tools it has
    run and for all that was asked of it. None for any other, and the answer stands without it."""
    try:
        s, newest = {k: mark[k] for k in ("at", "asked", "last", "key", "sig")}, messages[-1]["content"]
        asked = {"asked": hashlib.sha256(_json(messages).encode()).hexdigest(), "last": _sum(newest) if isinstance(newest, str) else hashlib.sha256(_json(newest).encode()).hexdigest(), "key": n["node"]}
        said = hashlib.sha256(_json([_told(words), *calls]).encode()).hexdigest() if calls else _sum(words)
        lines = "\n".join(("orrery/calls/1" if calls else "orrery/answer/1", n["model"], "%d" % s["at"], s["asked"], s["last"], said))
        return s if type(s["at"]) is int and dict(s, **asked) == s and _signed(bytes.fromhex(s["key"]), bytes.fromhex(s["sig"]), lines.encode()) else None
    except (KeyError, TypeError, ValueError):
        return None


def _cost(paid):
    """What the site paid, in dollars, or None when it does not say."""
    cost = paid.get("cost")
    return cost if isinstance(cost, str) and re.fullmatch(r"\d+(\.\d+)?", cost) else None


# ---- One question.
def ask(question, desk=None, model=None, instructions="", conversation=None, on_text=None, on_asking=None, invite=None, session=None, rpc=RPC):
    """Asks one question and gives back an Answer. Raises NoAnswer, which says why, when there is none.

    on_text hears the words as they come. instructions say how to answer. conversation is the one in the last answer, for a
    follow-up: it goes to the same computer and to no other. invite is what the owner of a desk gave you, when it answers
    only some people. A desk that charges is paid with x402: hand in a session that pays, as any x402 client makes one for
    the requests package. on_asking hears which computer is asked, before it is."""
    question, talk, site = str(question).strip(), conversation, _Site(desk, invite, session, rpc)
    if not question:
        raise NoAnswer("Ask something first.")

    def request(name, turns, tokens):
        said = [m for q, a in turns for m in ({"role": "user", "content": q}, {"role": "assistant", "content": a})]
        return {"model": name, "stream": True, "max_tokens": tokens, "signed": True, "apart": APART, "messages": ([{"role": "system", "content": instructions}] if instructions else []) + said + [{"role": "user", "content": question}]}

    # Which size this question takes is asked about before it is sealed: the site names computers with room for it.
    least = _pad(request(talk.model if talk else model or "x" * 24, (), ANSWER_TOKENS), BOXES[-1])
    if not least:
        raise NoAnswer(TOO_LONG)
    nodes, longest, tokens = site.nodes(talk.model if talk else model, len(least), talk and talk.node)
    failed = "The computer that heard the rest is not answering right now. A follow-up goes to no other." if talk else NOBODY
    for n in nodes:
        # As many of the last turns go along as fit.
        turns, most = list(talk.turns) if talk else [], min(longest, n["room"] or longest)
        text = _pad(request(n["model"], turns, tokens), most)
        while not text and turns:
            turns.pop(0)
            text = _pad(request(n["model"], turns, tokens), most)
        why = site.doubt(n) or (None if text else TOO_LONG)
        if why:
            failed = why
            continue
        if on_asking:
            on_asking(n)
        end, answer, ended, mark = {}, "", None, None
        for piece in site.send(n, text, end, not talk and n is not nodes[-1]):
            mark = piece.get("signed", mark) if isinstance(piece, dict) else mark
            for said, why in _choices(piece):
                words, ended = _plain(said["content"]) if isinstance(said.get("content"), str) else "", why or ended
                answer += words
                if words and on_text:
                    on_text(words)
        answer = answer.strip()
        if "paid" in end and answer:
            turn = _Turn((question, answer))
            turn.signed = _by(n, request(n["model"], turns, tokens)["messages"], answer, mark)
            return Answer(text=answer, signed=turn.signed, model=n["model"], node=n["name"], address=n["address"], outside=n["outside"], on_chain=n["on_chain"], cost=_cost(end["paid"]),
                          cut=ended == "length", dropped=len(talk.turns) - len(turns) if talk else 0, conversation=Talk(n["address"], n["model"], turns + [turn], n["name"], n["outside"] and site.name == "orrerynode.com"))
        failed = end.get("broke") or ("The model spent its whole answer thinking and said nothing. Ask again." if "paid" in end else "The answer broke off.")
        # Words are on the screen already: another computer would start over, so the person decides.
        if answer:
            break
    raise NoAnswer(failed)


# ---- A whole chat, for a program written for openai's client.
class _Said(dict):
    """JSON that is read with dots too, as openai's client gives it: answer.choices[0].message.content."""

    def __init__(self, given):
        super().__init__((k, self._with_dots(v)) for k, v in given.items())

    @staticmethod
    def _with_dots(v):
        return _Said(v) if isinstance(v, dict) else [_Said._with_dots(x) for x in v] if isinstance(v, list) else v

    def __getattr__(self, k):
        if k.startswith("__"):
            raise AttributeError(k)
        return self.get(k)

    def model_dump(self, **_):
        return json.loads(json.dumps(self))


def _given(v):
    """Whether a setting was given at all. Frameworks hand on openai's own marks for those that were not."""
    return v is not None and type(v).__name__ not in ("NotGiven", "Omit")


def _theirs(answer):
    """The answer in openai's own class when the program has openai loaded, because a framework looks at the class. It
    keeps what is only said here: node, address, outside and on_chain. Nothing is loaded for it."""
    chat = sys.modules.get("openai.types.chat")
    if not chat:
        return answer
    return (chat.ChatCompletion if answer["object"] == "chat.completion" else chat.ChatCompletionChunk).construct(**answer)


class _Raw:
    """What with_raw_response gives a framework that reads the answer out of it itself. There are no headers to look at."""

    def __init__(self, answer):
        self._answer, self.headers = answer, {}

    def parse(self):
        return self._answer


class _Stream:
    """An answer on its way. The first piece is here already, so a question nobody answers is known before the loop starts."""

    def __init__(self, pieces):
        self._first, self._rest = [next(pieces)], pieces

    def __iter__(self):
        while self._first:
            yield self._first.pop()
        yield from self._rest

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()

    def close(self):
        self._rest.close()


class OpenAI:
    """openai's client as far as chat goes, with every prompt sealed on this computer before it leaves.

        from ask import OpenAI
        client = OpenAI()
        answer = client.chat.completions.create(model="auto", messages=[{"role": "user", "content": "Hello?"}])
        print(answer.choices[0].message.content, answer.node)

    stream=True, tools and the other settings of a chat go into the box as they are. What a program says about its own user
    (user, metadata, safety_identifier, prompt_cache_key) is left out of it. No key is needed: one that is given is not read
    and not sent. client.models.list() names the models, and "auto" takes any. A chat comes whole with every call, so the
    computer that answered last is asked first, and another only when that one does not answer. With
    extra_body={"signed": True}, answer.signed is the signature of the computer that answered, checked here: with its key in
    the listing on Solana it covers every message, the answer, the model and the time. desk, invite, session and rpc are what
    they are for ask()."""

    def __init__(self, *, desk=None, invite=None, session=None, rpc=RPC, api_key=None, organization=None, project=None, timeout=None, max_retries=None):
        self._site, self._heard = _Site(desk, invite, session, rpc).waiting(timeout), {}
        self.base_url = self._site.at
        self.chat, self.models = SimpleNamespace(completions=SimpleNamespace(create=self._create, with_raw_response=SimpleNamespace(create=self._raw))), SimpleNamespace(list=self._list)

    def _raw(self, **chat):
        return _Raw(self._create(**chat))

    def _list(self):
        return _Said({"object": "list", "data": [{"id": m, "object": "model"} for m in self._site.models()]})

    def _create(self, **chat):
        return self._ask(**{k: v for k, v in chat.items() if _given(v)})

    def _ask(self, *, messages, model="auto", stream=False, stream_options=None, max_tokens=None, max_completion_tokens=None, n=1, extra_body=None, extra_headers=None, timeout=None, **rest):
        if n != 1:
            raise NoAnswer("One answer at a time: leave n out and ask again for another.")
        unsent = [k for k, v in (("extra_headers", [h for h in extra_headers or () if not NAMES_ITSELF.match(h)]), ("extra_query", rest.get("extra_query"))) if v]
        if unsent:
            raise NoAnswer("Only the chat itself goes into a sealed box: leave out %s." % ", ".join(unsent))
        asked = max_completion_tokens or max_tokens
        body = {k: v for k, v in dict(rest, messages=messages, **(extra_body or {})).items() if _given(v) and k not in UNSENT + ("extra_query",)}
        if not messages:
            raise NoAnswer("Ask something first.")
        pieces = self._answer(self._site.waiting(timeout), None if model in (None, "", "auto") else str(model), lambda name, longest: dict({"model": name, "stream": True, "max_tokens": min(int(asked), longest) if asked else longest, "apart": APART}, **body))
        if not stream:
            return _theirs(self._whole(list(pieces)))
        bill = bool((stream_options or {}).get("include_usage"))
        return _Stream(_theirs(p) for p in pieces if bill or p.choices or p.signed)

    def _answer(self, site, model, request):
        """The pieces of one answer and then its bill. While a computer has said nothing yet, the next one is asked. A model
        that thought until its room was gone has said nothing; that is handed over, cut off, when nobody says more."""
        spare, begun = [], False
        try:
            for piece in self._each(site, model, request, spare):
                begun = True
                yield piece
        except NoAnswer:
            if begun or not spare:
                raise
            yield from spare

    def _each(self, site, model, request, spare):
        least = _pad(request(model or "x" * 24, ANSWER_TOKENS), BOXES[-1])
        if not least:
            raise NoAnswer(TOO_LONG)
        failed, last, tried = NOBODY, self._heard.get(model), set()
        for only in ((last, None) if last else (None,)):
            try:
                nodes, longest, tokens = site.nodes(only[1] if only else model, len(least), only and only[0])
            except NoAnswer as e:
                known = site.models() if model else []
                if not known or model in known:
                    raise
                raise NoAnswer("%s It answers with %s." % (e, ", ".join(known[:12]))) from e
            # The list says which models cannot use tools, so the site is not told that this request brings some.
            able = [n for n in nodes if n.get("tools") is not False] if request("", 1).get("tools") else nodes
            failed, nodes = NO_TOOLS if nodes and not able else failed, able
            for n in nodes:
                if n["address"] in tried:
                    continue
                tried.add(n["address"])
                text = _pad(request(n["model"], tokens), min(longest, n["room"] or longest))
                why = site.doubt(n) or (None if text else TOO_LONG)
                if why:
                    failed = why
                    continue
                end, held, begun, full, born, words, mark = {}, [], False, False, int(time.time()), "", None
                calls = {}
                about = {"id": "chatcmpl-" + os.urandom(9).hex(), "object": "chat.completion.chunk", "created": born, "model": n["model"], "node": n["name"], "address": n["address"], "outside": n["outside"], "on_chain": n["on_chain"]}
                for piece in site.send(n, text, end, not only and any(x["address"] not in tried for x in nodes)):
                    said, mark = _choices(piece), piece.get("signed", mark) if isinstance(piece, dict) else mark
                    if not said:
                        continue
                    words += "".join(d["content"] for d, _ in said[:1] if isinstance(d.get("content"), str))
                    for t in (t for d, _ in said[:1] for t in d.get("tool_calls") or [] if isinstance(t, dict)):
                        call, f = calls.setdefault(t.get("index") or 0, ["", ""]), t.get("function") or {}
                        for i, more in enumerate((f.get("name"), f.get("arguments"))):
                            call[i] += more if isinstance(more, str) else ""
                    held.append(_Said(dict(about, choices=[{"index": 0, "delta": d, "finish_reason": why} for d, why in said[:1]])))
                    begun = begun or any(str(d.get("content") or "").strip() or d.get("tool_calls") or why and why != "length" for d, why in said)
                    full = full or any(why == "length" for _, why in said)
                    if begun:
                        yield from held
                        held = []
                if (begun or full) and "paid" in end and "broke" not in end:
                    took, gave = (int(v) if str(v).isdigit() else 0 for v in (end["paid"].get("inputTokens"), end["paid"].get("outputTokens")))
                    asked = request(n["model"], tokens)
                    held.append(_Said(dict(about, choices=[], usage={"prompt_tokens": took, "completion_tokens": gave, "total_tokens": took + gave, "cost": _cost(end["paid"])}, **({"signed": _by(n, asked["messages"], words, mark, [calls[k] for k in sorted(calls)])} if asked.get("signed") else {}))))
                    if begun or model:
                        self._heard[model] = (n["address"], n["model"])
                        yield from held
                        return
                    spare[:] = spare or held
                failed = end.get("broke") or ("The answer broke off." if begun else "The model spent its whole answer thinking." if full else "The answer came back empty.")
                if begun:
                    raise NoAnswer(failed)
        raise NoAnswer(failed)

    @staticmethod
    def _whole(pieces):
        """The pieces of an answer put together, as they come when it is not streamed."""
        text, calls, ended = "", {}, None
        for d, why in (x for p in pieces for x in _choices(p)):
            text, ended = text + (d["content"] if isinstance(d.get("content"), str) else ""), why or ended
            for t in (t for t in d.get("tool_calls") or [] if isinstance(t, dict)):
                call, says = calls.setdefault(t.index or 0, {"id": None, "type": "function", "function": {"name": "", "arguments": ""}}), t.function or {}
                call["id"] = t.id or call["id"]
                for k in call["function"]:
                    call["function"][k] += str(says.get(k) or "")
        message = dict({"role": "assistant", "content": text or (None if calls else "")}, **({"tool_calls": [calls[k] for k in sorted(calls)]} if calls else {}))
        return _Said(dict(pieces[-1], object="chat.completion", choices=[{"index": 0, "message": message, "finish_reason": ended}]))


async def _aside(f, *a):
    """Does something that waits in a thread of its own, so that everything else in the program goes on. A program that is
    stopped does not wait for that thread."""
    import asyncio, contextvars
    loop = asyncio.get_running_loop()
    said = loop.create_future()

    def tell(how, what):
        if not said.done():
            how(what)

    def run():
        try:
            out = said.set_result, f(*a)
        except BaseException as e:
            out = said.set_exception, e
        try:
            loop.call_soon_threadsafe(tell, *out)
        except RuntimeError:
            pass  # The loop has ended, and nobody is waiting any more.
    threading.Thread(target=contextvars.copy_context().run, args=(run,), daemon=True).start()
    return await said


class _AsyncStream:
    """_Stream for a program that goes on with something else between two pieces."""

    def __init__(self, stream):
        self._stream, self._pieces, self._reading, self._over = stream, iter(stream), threading.Lock(), False

    def _next(self):
        with self._reading:
            piece = None if self._over else next(self._pieces, None)
        if self._over:
            self._shut()
        return piece

    def _shut(self):
        """Lets go of the connection, or leaves that to the thread that is reading from it."""
        self._over = True
        if self._reading.acquire(blocking=False):
            try:
                self._stream.close()
            finally:
                self._reading.release()

    def __aiter__(self):
        return self

    async def __anext__(self):
        try:
            piece = await _aside(self._next)
        except BaseException:
            self._shut()
            raise
        if piece is None:
            raise StopAsyncIteration
        return piece

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_):
        self._shut()

    async def close(self):
        self._shut()


class AsyncOpenAI:
    """OpenAI above for a program built on asyncio, as most agents are: the same options, the same answers, and many
    questions on their way at once.

        from ask import AsyncOpenAI
        client = AsyncOpenAI()
        answer = await client.chat.completions.create(model="auto", messages=[{"role": "user", "content": "Hello?"}])

    With stream=True: async for piece in await client.chat.completions.create(...)."""

    def __init__(self, **options):
        self._client = OpenAI(**options)
        self.base_url = self._client.base_url
        self.chat, self.models = SimpleNamespace(completions=SimpleNamespace(create=self._create, with_raw_response=SimpleNamespace(create=self._raw))), SimpleNamespace(list=self._list)

    async def _list(self):
        return await _aside(self._client._list)

    async def _create(self, **chat):
        answer = await _aside(lambda: self._client._create(**chat))
        return _AsyncStream(answer) if isinstance(answer, _Stream) else answer

    async def _raw(self, **chat):
        return _Raw(await self._create(**chat))

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_):
        return None

    async def close(self):
        """There is nothing to close: a connection lasts as long as its answer."""


BOLD, PLAIN = "\x01", "\x02"


class _ByWords:
    """An answer as it streams, broken between words at the width of the terminal and not inside them. Lines between ```
    marks stay as they are, so code can be copied, and a word longer than a line is left whole."""

    def __init__(self, columns, write):
        self.columns, self.write, self.col, self.wide = columns, write, 0, 0
        self.gap = self.word = self.line = ""
        self.code = self.begun = False

    def end(self):
        """Writes the word held back until now: nothing more of it is coming."""
        if not self.word:
            return
        if not self.code and not self.begun and self.col and self.col + len(self.gap) + self.wide > self.columns:
            self.write("\n")
            self.col, self.gap = 0, ""
        self.write(self.gap + self.word)
        self.col = (self.col + len(self.gap) + self.wide - 1) % self.columns + 1
        self.gap, self.word, self.wide = "", "", 0

    def add(self, text):
        for c in text:
            if c == "\n":
                self.end()
                self.write((self.gap if self.code else "") + c)
                self.code ^= self.line.lstrip().startswith("```")
                self.col, self.gap, self.line, self.begun = 0, "", "", False
                continue
            self.line += c
            if c in " \t":
                self.end()
                self.gap, self.begun = self.gap + c, False
                continue
            two = unicodedata.east_asian_width(c) in "WF"
            # Hangul has spaces between its words; other letters two columns wide may be broken anywhere.
            alone = two and not ("\u1100" <= c <= "\u115f" or "\uac00" <= c <= "\ud7a3")
            if alone:
                self.end()
                self.begun = False
            self.word, self.wide = self.word + c, self.wide + (0 if c in BOLD + PLAIN else 1 + two)
            if alone or self.code or self.wide >= self.columns:
                self.end()
                self.begun = not alone


class _ForTerminal:
    """An answer broken between words, with `**words**` in bold letters. Models write those marks into nearly every answer.
    They stay as they are between backticks, which is code, and where they have no other half on their line; from a mark to
    its other half the words are held back."""

    def __init__(self, columns, write):
        self.page = _ByWords(columns, lambda s: write(s.replace(BOLD, "\x1b[1m").replace(PLAIN, "\x1b[22m")))
        self.held = self.line = self.before = ""
        self.fence = self.tick = False

    def _pass(self, text):
        self.held = ""
        if text:
            self.tick ^= text.count("`") % 2 == 1
            self.before = text[-1]
            self.page.add(text)

    def add(self, text):
        for c in text:
            if c in BOLD + PLAIN:
                continue
            if c == "\n":
                self._pass(self.held)
                self.fence ^= self.line.lstrip().startswith("```")
                self.page.add(c)
                self.line = self.before = ""
                self.tick = False
                continue
            self.line += c
            held = self.held + c
            if not self.held:
                opens = c == "*" and not self.fence and not self.tick and not (self.before.isalnum() or self.before == "*")
                if opens:
                    self.held = c
                else:
                    self._pass(c)
            elif len(held) > 200 or (len(held) == 2 and c != "*") or (len(held) == 3 and (c == "*" or c.isspace())):
                self._pass(held)
            elif len(held) > 4 and held.endswith("**") and not held[-3].isspace():
                self.held, self.before = "", "*"
                self.page.add(BOLD + held[2:-2] + PLAIN)
            else:
                self.held = held

    def end(self):
        self._pass(self.held)
        self.page.end()


def _bold():
    """Whether this terminal has bold letters and its owner wants them. An old Windows console prints the codes instead."""
    return not os.environ.get("NO_COLOR") and os.environ.get("TERM") != "dumb" and (os.name != "nt" or "WT_SESSION" in os.environ)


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
        page = (_ForTerminal if _bold() else _ByWords)(shutil.get_terminal_size().columns or 80, show) if sys.stdout.isatty() else None
        try:
            a = ask(question, on_text=page.add if page else show, on_asking=asking, **given)
        finally:
            if page:
                page.end()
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
