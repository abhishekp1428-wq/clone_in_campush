# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React 19, TypeScript (strict), Vite 8, React Router 7, Tailwind CSS 4, framer-motion 14, lucide-react, Capacitor for the Android build. FastAPI backend in `../backend`. See `ARCHITECTURE.md`.

## Users

- **Primary: Indian college students, 18 to mid-twenties**, on budget and mid-range Android phones, usually on mobile data. The launch campus is MITS Gwalior. They use the app between lectures, in the canteen and, most of all, late at night in a hostel room with the lights off.
- **Secondary: people deciding whether it's safe to join** (a cautious first-year, a friend who was sent the link) and, through the parent company's site, colleges and partners.

## Product Purpose

Campus Crush is a social app and a dating app, for one college at a time. It helps students find their people or their person on their own campus. The problem it solves: you share a campus with thousands of people and still don't know how to start, social apps only hand you followers, and general dating apps give you strangers from anywhere and a chat that dies at "hey". Success is a connection, friendly or romantic, that turns into something two people actually did together.

## Positioning

The social and dating app for your college, and nobody else's (always both: never "just a dating app"). Three things set it apart, in this order:

1. **Only your campus.** The email address the campus issued you, a live human check, and an ID card check. Everyone you see studies where you study.
2. **You see why before you decide.** Discover shows what you share as plain reasons, never a score.
3. **A match opens a room.** A Duo is a private space with things to do together, so there's always something better than "hey".

Campus Crush is a product of **SixSevnSocials** (the company's own spelling; its site is https://sixsevnsocials.com), whose thesis is "connection over attention": give people something to do together rather than an empty chat or an endless feed.

## Operating Context

- Built and deployed to a self-hosted staging server. Launch is pending email delivery (SES production access) and live payment keys.
- One campus is seeded. The landing page says "your campus", not the college's name.

## Capabilities and Constraints

The flow, verified from the code:

- **Join:** your campus email address and a six-digit code, or Google where the campus uses it. Passwordless. Campus Crush is open to one campus at a time, and an address outside it is refused on the first screen, with the domain to use. Then a live human check, then a photo of a college ID or library card reviewed by an operator — the address says which campus, the card says which student.
- **Profile:** a guided onboarding, saved on the server as you go.
- **Campus:** today's photos from everyone at the college, by name, in a 4:5 frame, with stories. Posts are gone after 24 hours. Only the author sees the like count. You can invite someone to a live round of This or That from a post; it's never saved. Nothing here becomes a like, a match or a Duo.
- **Discover:** one card at a time, ordered by what you share, with Pass, Undo, Like and View. It never scrolls. **Set me up** (the button in its header, also offered when filters hide everyone, because it ignores them) is one person, picked by the server from what you two share: a short reveal of four lines, then their card with Like or Not now. Free and Crush get one pick a week, Crush+ one a day, and the same pick is shown until the next one is due. Liking it, from the sheet or in the deck, is free on Free and costs a swap on Crush and Crush+. It needs a complete profile (three photos, a bio of at least 40 characters, two prompts); until then it lists what is missing and sends you to Edit profile.
- **Matches:** people who like you at the top, then matches, active Duos, conversations and past matches.
- **Duo:** the private space two matched students share, the last page of a notebook they both write on. The home leads with the person, then **Your move** (only when something is waiting: an invitation, their move, a reveal, a game you started), **Play** (tonight's game with a plain reason, a few more, and all of them), **Hang out** (Music, Movie, and Plan a hangout, which stays closed with a line saying so until the two of you have done something together), **Talk** (the conversation, tonight's question, a campus memory) and **Kept** (what you've done together, as stubs).
  - **Games** lists every game in groups. Get to know each other: This or That, Would You Rather, Who's More Likely, Never Have I Ever, Guess Me, Two Truths, Campus Bingo. Just play: Stone Paper Scissors, Name Place Animal Thing, Book Cricket, Dots & Boxes, Tic-tac-toe, Drop Four, Petals, Rough Sketch. Each opens on a cover with its rules. Most play live when you're both there or turn by turn when you're not; Guess Me, Two Truths, Campus Bingo, Petals and Rough Sketch are turn by turn only. The server decides every move, turn and result. Sealed answers still reveal together, some with the 3·2·1.
  - A game shows only how many times you've played it and how the last one went ("Last time: Kavya won, 23 to 22"). No win/loss record, streak or ranking. Either of you can **End game** from its menu: it won't count and keeps nothing.
  - **After dark** is a shelf of flirtier games (cheekier packs of Who's More Likely and Never Have I Ever, Truth or Dare, Egg Race, and Swim Team, which is live only) that appears only while both of you have switched it on in Duo settings. Either can switch it off, and while it's off for either, its games, answers and moments are hidden from both (kept on the server, not served). The other person sees only a quiet line ("Kavya turned this on"); nobody is pushed.
  - Music and films are a fictional demo catalogue made on the device; the UI says so.
- **Chats:** every conversation in one place, opening straight into the messages. Matches keeps the people who matched but haven't spoken yet.
- **Safety:** report and block, and private red flags that are never shown to anyone.
- **Plans** (`config/plans.ts`, mirroring the server): Free ₹0 (7 swaps to start, which don't refill), Crush ₹49/week (15 swaps a week), Crush+ ₹99/month (60 swaps across 30 days, 15 a week). One plan at a time: a second can't be bought until the current one ends, and running out is answered by an add-on pack of swaps. Campus is open on every plan and never counted.
- 18+. The app itself is phone-only and is shown as a phone screen on wide windows. Only the landing page is responsive.

The product rules in `AGENTS.md` bind every surface: no compatibility scores, streaks, levels or rankings; never nag; a Duo's contents never leave the Duo; branch and year are never shown to another student.

## Brand Commitments

- The name is written "Campus Crush". The mark is the heart-in-C in `public/logo.png`: hot rani pink. It stays.
- Launch-film voice, which may be reused: "Your campus just got interesting.", "You don't start from zero.", "Make little moments, not just messages.", "Meet someone worth knowing."
- Voice: warm, specific, a little cheeky, never corporate, never hype. Written the way a sharp friend talks about campus. Indian English and campus life are the default setting: canteen, hostel, chai, fest, lab.
- Parent line, shown in the footer: a SixSevnSocials product.

## Evidence on Hand

- Real content to draw on: `src/data/duoActivities.json` (questions and starters), `config/activities.ts` and `config/games.ts` (every game and its group), `config/rooms.ts`, `config/plans.ts`, `config/onboarding.ts`, `docs/02-product-and-design/campus-feed/README.md`.
- **Never fabricate:** users, student counts, partner colleges, testimonials, press, ratings, success stories, compatibility claims, AI-matching claims.
- **Sample people (user brief, 2026-11-07):** fictional people, profiles and conversations may be used on the landing page to show how the product works. They must always be labelled as samples and never appear as testimonials or real users. They never appear inside the app, which shows only real students.

## Product Principles

1. Something to do beats something to say.
2. Show the reason, never the score.
3. Mutual or nothing: nobody is told who passed on them.
4. Honest about what's real: say "username", not "anonymous"; say "opens soon", not "buy".
5. Never nag. Nobody owes the app their attention.

## Accessibility & Inclusion

WCAG 2.2 AA. Text at 4.5:1, 44px tap targets where the layout allows, pinch-zoom always available, 16px or larger in fields, every animation respects reduced motion. Identity options are the student's own words (`AddOwn`).
