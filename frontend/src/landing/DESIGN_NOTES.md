# Landing page: design notes

The visual system is in [DESIGN.md](../../DESIGN.md). These are the decisions behind
this page, so the next person changing it knows what was deliberate.

## What it's for

The website's only job is to make someone want the app and get them to install it.
There's no sign-in here: every button opens the install sheet (`GetApp`), which knows
the device. Android gets the APK first and the web app second, iPhone gets Safari's
Add to Home Screen, a computer gets a QR code, and an in-app browser is told to open
Chrome or Safari.

## The story

Try the swipe, why campus-only changes things, what you share, it's mutual, what a
Duo gives you, the rest of the app, how to join, safety, price. The hero's proof is
the gesture itself on sample cards, because nothing explains a swipe like swiping.

The wording is always **social and dating**, never just dating: Campus has no
matching in it at all.

## The first scroll

The hero is built around one rule: **a sheet never crosses live text.**

The first version pinned the whole hero and slid a tilted sheet over it. Every frame
looked fine as a still and it was wrong in motion: the diagonal edge sliced through
the headline, and heavy type rose straight into heavy type. Tuning couldn't fix that,
because the collision was the concept.

Now the words scroll at the speed of the page with the next sheet attached to their
bottom edge, so the two can't meet. Only the rani poster pins, and the sheet slides
over it, pressing it down slightly. The sheet's tilt pivots from its top-left corner,
so the wedge only ever opens on the right, over the picture. On a phone nothing pins:
the deck is what someone wants to swipe, so it scrolls with the page.

The same pinned pattern was removed from the FAQ for the same reason.

## The Duo section

"What you can do in a Duo" (`sections/Rooms.tsx`) replaced the old room posters
when the Duo became a notebook page with games in it. It shows two true things:
a Duo home drawn on one ruled sheet, its real sections in the app's order (Your
move, Play, Hang out, Talk, Kept), with nobody's name or face on it; and every
game, shelf by shelf, read from `config/games.ts` and drawn with the app's own
marks, so a game added to the app turns up here and a shelf with nothing on it
yet isn't shown. No sample person sits in this section: a Duo is private, and
showing one in use would mean inventing what two people said to each other.

**Why After dark isn't named.** The page says the shelf exists and gives its
rule (only once you've both switched it on, and either of you can switch it
off), and stops there. Its games are flirtier, and this page is what a campus
poster sends anyone to, including the cautious first-year deciding whether it's
safe to join. Listing them would make the adult shelf a selling point and put it
in front of people who never chose it; inside the app it's never suggested
either. The rule is the part worth knowing before you join. The FAQ's three Duo
answers (`config/duoFaq.ts`) are shared with the Help page and say the same.

## Constraints kept

- No fabricated social proof. Sample people are labelled drawings, and the footer says so.
- Crush+ shows "Monthly billing opens soon" because the API refuses that plan until
  MW-044 is done. Advertising a plan checkout will turn down costs trust.
- Sections after the hero sit in `Later` with measured heights. Re-measure when a
  section's length changes.
