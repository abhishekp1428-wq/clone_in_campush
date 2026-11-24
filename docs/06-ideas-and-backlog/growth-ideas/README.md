# Four ideas for keeping students, and getting some to pay

Written for: Abhay, deciding what to build next.

Four features worth building, in the order I'd build them. Each one says what
it is, why it works, what it costs to build, and — the part most feature lists
leave out — **how it could go wrong**.

None of these is built. This is a proposal, not a changelog.

A note on sequencing: **Question of the day** first, because retention is the
problem that kills campus apps, and a dating app with nobody on it has nothing
to sell. **Secret admirer** second, because it converts. Streaks and Boost are
smaller bets that only pay off once the first two are working.

---

## 1. Question of the day

**What.** One question to the whole campus each morning: *"Best chai near
campus?"*, *"The most underrated spot to study?"*, *"Worst exam you've
survived?"*. Everyone can answer. Browsing everyone else's answers — and
reacting to them — needs a plan.

**Why it works.** It gives a student a reason to open the app that isn't
swiping. That matters more than it sounds: on a single campus the Discover deck
runs out. A student who has seen everyone has nothing to come back for, and the
5-swap free tier makes that happen in about a week. A daily question is a
reason to open the app on the day the deck is empty.

It also produces the thing dating apps are worst at: something to talk about.
"You said the canteen chai was overrated" is a better opener than "hey".

**Where it sits.** The Campus tab, above the feed. One card, today's question,
with the student's own answer if they've given one.

```
CAMPUS                              [ + New post ]

┌─────────────────────────────────────────┐
│ TODAY                                   │
│ Best chai near campus?                  │
│ ┌─────────────────────────────────────┐ │
│ │ your answer…                        │ │
│ └─────────────────────────────────────┘ │
│ 142 answered        [ See answers → ]   │
└─────────────────────────────────────────┘
```

**Build.** A `campus_questions` table (one row per campus per day) and
`question_answers`. The questions are written by hand and seeded ahead — no
generation, no moderation queue for the question itself. Answers are short
(≤140 characters) and go through the same reporting path as Confessions.
Roughly the size of the Confessions feature, which took a phase.

**How it goes wrong.** A question nobody answers looks worse than no question
at all — an empty "0 answered" card every morning is a daily reminder the app
is dead. Mitigation: don't show the count until it passes a floor (say 5), and
don't show the card at all on a campus with fewer than ~30 active students.

**Second risk:** the answers are public writing by named students, so this is a
moderation surface. It needs the report-and-hide path from day one, not later.

---

## 2. Secret admirer

**What.** When someone likes a student, they're told *something* without being
told *who*: "Someone from 2nd year, Electronics liked you." The name needs
Crush+.

**Why it works.** It is the single strongest conversion lever in dating apps,
and it works because the tease is real information. The student knows a
specific person exists. Curiosity does the rest.

It fits what you already have: the Likes You screen exists, the data exists,
and the plan tiers exist. This is mostly presentation.

**Where it sits.** Top of Matches, where Likes You already is.

```
┌─────────────────────────────────────────┐
│ ❤  Someone from 2nd year, Electronics   │
│    liked you                            │
│                    [ See who — Crush+ ] │
└─────────────────────────────────────────┘
```

**Build.** Small. The server already knows who liked whom; it returns a
redacted descriptor (year + programme, never a name or photo) for students
without a plan. The gate is the existing entitlement check. A day or two.

**How it goes wrong — read this one.** This mechanic works *because* it nags,
and that is exactly what makes it easy to overdo. Three rules:

- **Show it once per person, not per visit.** A banner that reappears every
  time the app opens is a dark pattern, and students talk to each other about
  apps that feel manipulative.
- **Never fabricate it.** If nobody liked them, show nothing. A "someone liked
  you" that is really a nudge to upgrade is a lie, and one screenshot of that
  going around a campus WhatsApp group is the end of the app's reputation.
- **Keep the descriptor coarse.** On one campus, "3rd year, Electronics" can be
  four people. "3rd year, Electronics, from Indore" is one. Year and programme,
  nothing more — the same reason branch and year came off the Discover card.

---

## 3. Chat streaks

**What.** A counter on a Duo for consecutive days both people send a message.
`Aarushi · 🔥 6 days`.

**Why it works.** It is why Snapchat holds teenagers: the streak becomes a
thing two people maintain together, and neither wants to be the one who broke
it. It turns a conversation that would have died on day three into a habit.

**Build.** Small. `duo_streaks(match_id, length, last_day)`, advanced when both
members have sent a message on the same campus day. The campus-day helper
already exists (`today_on_campus`). A day's work.

**How it goes wrong.** Streaks create obligation, and obligation is not
affection. Some students will keep a streak alive with "hey" every morning for
a month and feel worse for it; others will feel genuinely bad when one breaks.
That is the mechanic working as designed, which is the uncomfortable part.

If you build it: let people turn it off per Duo, don't send a notification when
a streak is about to break, and don't put it on the Matches list where it
becomes a scoreboard. A streak between two people is between them.

**My honest view:** build this last, and only if the chat is already busy. A
streak counter on a dead conversation is just a 0 that reminds people the app
isn't working.

---

## 4. Profile boost

**What.** Pay to be shown first in Discover on your campus for an hour.

**Why it works.** It is the standard paid add-on in every dating app because it
sells a feeling people already have: *nobody is seeing me*. It works best when
there's a reason to be seen now — fresher week, a fest, the night before a long
weekend.

**Where it sits.** Profile, under the plan. ~₹20 a go.

```
[ Boost for 1 hour — ₹20 ]

   "You were seen by 38 people during your boost"
```

**Build.** Medium. The ranking already exists in `discovery/service.py`, so a
boost is a term in the sort plus `profile_boosts(user_id, started_at,
ends_at)`. The payment is the awkward part: one-off ₹20 payments through
Razorpay are a different flow from the plan purchase, and **see
`docs/06-ideas-and-backlog/OPEN_ITEMS.md` — subscription billing isn't finished yet**, so this
should wait until payments are settled.

**How it goes wrong.** Boost only has value if Discover has enough people to
rank. On a campus with 40 active students, being "first" means being first of
eleven, and the student will notice. Don't offer it below a few hundred active
students on that campus — selling a boost that does nothing is the fastest way
to make someone never pay again.

**Also:** report the real number afterwards ("seen by 38 people"), even when it
is small. An invented number is a lie, and a disappointing true number at least
tells them the campus is quiet.

---

## What I'd actually do

If you build one thing: **Question of the day**. The others are monetisation,
and monetisation needs people to still be opening the app. Right now the free
tier gives 5 swaps a week — on a single campus, that student has seen everyone
within a fortnight. Something has to be there on the day the deck is empty, or
the tiers are selling access to a room nobody's in.
