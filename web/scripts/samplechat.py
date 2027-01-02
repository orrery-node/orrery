# Writes web/public/samples/chat.txt: four months of two people who don't exist, the way an iPhone saves a WhatsApp chat.
#   python3 -I web/scripts/samplechat.py
# The same file every time. Each block is one conversation; T and R are the two of them, "." leaves the last question open.
import datetime, pathlib, random
TALK = """
T landed!! the flat is freezing
R haha told you. heating is the switch behind the door
T you are a lifesaver
T dinner thursday?
R yes please
R the noodle place?
T obviously
--
T what time thursday
R 7?
T 7 it is
--
R running 5 min late
T same lol
R perfect
--
T home. my face hurts from laughing
R the WAITER
T do not. I will start again
R "and for the other lady"
T STOP
--
T ok serious question
T do we do the lake this year
R yes
R yes yes yes
T ok I'll look at cabins
R you're the best
--
T look at this one. sauna. SAUNA
R omg
R how much
T 840 for the week
R so 420 each. doable
T should I book?
R do it
--
T booked!!! 5 to 12 june
T I paid the deposit, 260
R amazing
R I'll send you my half this week
T no rush
--
R how was the interview
T good? I think? they laughed at my joke
R they'd be lucky to have you
T ok crying on a tram now thanks
--
T GOT IT
R AAAAAH
R drinks. tonight. no excuses
T 8?
R 8
--
R morning. how is the head
T who let us order the blue one
R you did
T rude
--
T first day tomorrow. tell me I can do this
R you can do this
R wear the green jacket
T wearing the green jacket
--
T survived
R knew it
--
T are you coming saturday?
R what's saturday
T sam's thing
R oh. yes maybe
T maybe yes or maybe no
R I'll let you know
--
T so saturday?
.
--
R sorry, totally missed this. was wiped out
T no worries
T it was fun, sam asked about you
R aw. next time
--
T film tonight?
R can't, work
T tomorrow?
R let me see how it goes
--
T did it go
.
--
T I made the soup. the one from your mum
R ohh
R how was it
T not your mum's
R nobody's is
--
R do you still have my charger
T yes! want to come get it?
R can you drop it at reception
T sure
--
T dropped it
R thx
--
T have you thought about the lake at all? food, who drives
.
--
T hello from the other side
R hey sorry, mad week
T it's ok. just need to know who drives
R I can probably
T probably?
R let me check with work
--
T so I can get the early ferry if we leave by 7
T does 7 work for you?
.
--
T also you never sent your half of the deposit, no stress, just so I can sort my rent
R oh god yes
R will do it tonight
T thank you
--
T did you send it?
.
--
T hey. are you ok?
R yeah just busy
T ok
T I feel like I'm always the one writing
R that's not fair
T isn't it
R I've had a LOT on
T I know. you said. I just want to know if we're going
R of course we're going
--
T the cabin wants the rest by friday. 580
T can you send yours before then?
R yes
--
T it's friday
T rowan?
.
--
T I paid all of it. I had to or we'd lose it
R you could have waited a day
T I waited eight weeks
R wow ok
T I'm not trying to fight
R feels like it
T you owe me 420 and you haven't asked how I am in weeks
R maybe go with someone else then
T are you serious?
--
R hey
R I've been writing this for days and deleting it
R you were right about all of it. I'm sorry
R I lost the job in april. I didn't tell anyone. I was embarrassed and I couldn't pay you and instead of saying that I got weird
T oh rowan
T why didn't you say
R because you'd just got yours
T I would have been on your sofa in ten minutes
R I know
R I'm really sorry tess
T I'm sorry too. I counted messages instead of asking
--
R I can do 150 now and the rest by august. is that ok?
T that's ok
T are you eating
R define eating
T I'm bringing soup
R not my mum's
T nobody's is
--
T leaving work now. open your door
R it's open
--
R thank you for yesterday
T always
R is the lake still
T it's on the 5th. I never cancelled
R I'll drive
T probably?
R definitely
--
R 7 works for me by the way
T from the message of 24 april??
R better late
T you're an idiot. 7
--
T they gave me the whole week off. no questions
R told you they'd be lucky to have you
--
T did you pack a towel
R I packed four
T why
R apology towels
--
R outside
T ALREADY? it's 6.40
R told you
--
T the sauna is real. it exists
R best deposit you ever paid
T you still owe me 270
R august!!
--
T home safe?
R home safe
R best week in a long time
T same
T noodle place thursday?
R 7
T 7 it is
"""
R = random.Random(20260302)
blocks = [[l for l in b.strip().split('\n') if l] for b in TALK.strip().split('\n--\n')]
# the day each conversation is on, counted from Monday 2 March, and the hour its first message goes out
AT = [(0,19.3),(1,10.1),(3,18.9),(3,23.4),(8,20.5),(9,21.2),(11,22.1),(16,13.2),(18,16.4),(19,9.9),(27,21.7),(28,18.4),(31,12.5),(32,11.2),(35,10.8),(37,18.2),(38,21.9),(41,20.3),(44,12.1),(45,8.8),(47,20.9),(50,13.6),(53,21.1),(56,19.2),(58,8.3),(61,22.4),(64,19.8),(67,17.6),(68,21.3),(79,1.6),(80,10.2),(80,18.1),(81,11.4),(82,9.2),(88,17.2),(94,20.9),(95,6.66),(95,22.2),(102,20.1)]
assert len(blocks) == len(AT), (len(blocks), len(AT))
start, out = datetime.datetime(2026, 3, 2), []
say = lambda t, who, text: out.append((t, who, text))
for i, b in enumerate(blocks):
    t, was = start + datetime.timedelta(days=AT[i][0], hours=AT[i][1], seconds=R.randrange(60)), None
    for l in b:
        if l == '.': continue
        who, text = ('Tess' if l[0] == 'T' else 'Rowan'), l[2:]
        if was: # the one who is answering takes as long as they did in those weeks; a second line of the same person is quick
            slow = 1 if i < 12 else 24 if i < 29 else 2
            mid = (0.35 if who == was else (1.6 if who == 'Tess' else 2.2 * slow))
            t += datetime.timedelta(minutes=max(0.15, R.lognormvariate(0, 0.55) * mid))
        say(t, who, text); was = who
head = '[02/03/2026, 19:16:40] Tess: \u200eMessages and calls are end-to-end encrypted. Only people in this chat can read, listen to, or share them.'
body = [f'[{t:%d/%m/%Y, %H:%M:%S}] {who}: {text}' for t, who, text in sorted(out, key=lambda x: x[0])]
p = pathlib.Path(__file__).resolve().parents[1] / 'public/samples/chat.txt'
p.write_text('\n'.join([head, *body]) + '\n', encoding='utf8'); print(len(body), 'messages', body[0][:60], '|', body[-1][:60])
