# Duo Wave 3: Desk games (Carrom and Pen Fight) — parked

**Status: parked, not planned.** On 2026-11-24, while Wave 2 was being built, the product owner and team decided not to build Wave 3 for now: the Duo already has plenty of games. This page keeps the idea, and every decision already made about it, so the team can pick it up later without starting again.

Nothing of Wave 3 is in the app. The only trace is an empty **Desk games** group in `frontend/src/config/games.ts` (`{ id: "desk", title: "Desk games", kinds: [] }`). The Games screen hides a group with no available games (`frontend/src/lib/games/catalogue.ts`), so students see nothing.

---

## 1. What Wave 3 is

Two "desk games", the kind students play on a classroom bench or in a hostel common room, drawn in the Duo's "Last Page" style:

| Game | Tagline (from the approved prototype) | What it replaces in other apps |
|---|---|---|
| **Carrom** | "The common-room board, flicked live" | A pool duel. The hostel common-room board instead of a pool table. |
| **Pen Fight** | "Knock their pen off the desk" | The real bench game, flicked live. |

Both are two-player, short, played live (both in the game) or turn by turn (each takes a shot when they open it).

### Where everything already lives

| What | Where |
|---|---|
| The rules as designed | The spec, `docs/02-product-and-design/specs/2026-11-20-duo-last-page-design.md`: the "Carrom" and "Pen Fight" sections, the games table (`carrom`, `pen_fight`, group `D`), decision 9 ("Trust the phone"), "Canvas", "Left to the builder" and "Calls I made". |
| The drawings | The approved prototype, `docs/02-product-and-design/specs/2026-11-20-duo-last-page-prototype.html`: the game marks `mk-carrom` and `mk-pen`, and the "Coming later" rows on the Games screen. Search the file for `mk-carrom`. |
| The machinery to build on | Waves 1 and 2: the activities framework, the shared turn engine (`rules/turns.py`, built in Wave 2), `GameShell`, `GameFinish`, `useRun`, the motion primitives, the 200% text hooks and the logging policy. |

## 2. The rules, as designed

### Carrom
- 6 white coins (the starter's), 6 black, and 1 red queen. Turns alternate.
- Pocketing one of your own coins gives you another turn.
- Pocketing the striker is a foul: one of your pocketed coins goes back to the centre.
- The queen must be **covered**: pocket one of your own coins in the same turn or the next, or the queen goes back.
- **The winner** is the first to pocket all six coins plus a covered queen. If the other player covers the queen, whoever clears their own six first still wins.
- **A shot** carries:
  - the striker's position on the baseline (0–1000);
  - the angle;
  - the power (0–1000);
  - the shooting phone's simulated result: final positions and pocketed coin ids.

### Pen Fight
- Two pens on a desk, seen from above. Turns alternate.
- **A shot is a flick:**
  - where on the pen you flick it (the contact point along the pen);
  - the angle;
  - the power;
  - the simulated result: both pens' final position and angle, and which one fell off.
- A pen whose centre leaves the desk is out, and the other player wins.
- After 20 shots it's a draw.

## 3. Decisions already made (carry them forward)

1. **Trust the phone, after sanity checks** (spec decision 9, product owner's choice). The server runs Python and doesn't simulate physics. The shooting phone simulates the shot and sends the result. The server accepts it only after checking:
   - it is that player's turn and the run is open;
   - coin counts only ever go down;
   - every coin id is valid;
   - every position is on the board;
   - the shot's numbers are within range.

   This suits a casual game between two matched students. It is not tamper-proof (see §6).
2. **Deterministic physics on both phones.** The same shot replays identically on both phones, which then snap to the stored result. A fixed-step simulation of circles (Carrom) and capsules (Pen Fight) lives in `frontend/src/lib/games/physics/`.
3. **Drawn on a canvas.** Both games draw on `<canvas>`, at 30 frames per second while nothing moves and 60 while pieces move, paused when the screen is hidden. Everything else in the Duo is SVG; physics with many moving pieces is the exception the spec allows.
4. **Board style:** Carrom is on "a marigold carrom board". Pen Fight is on the lilac desk with a darker front edge. Both follow the two pens: your pieces in rani, theirs in ink, with shape backing colour.
5. **No records:** like every Duo game, only "Played N times" and the last result.
6. **Left open by the spec, for the builder:** the physics constants (friction, bounce, power curve), tuned by feel.

## 4. How it would be built, given Waves 1 and 2

Treat this as a sketch for whoever writes the Wave 3 plan, not a plan in itself.

- **Kinds:** `carrom` and `pen_fight` in `ActivityKind` and `MomentKind`, through a new migration whose CHECK lists equal the enums (the existing guard test enforces this).
- **Rules modules:** `rules/carrom.py` and `rules/pen_fight.py`, on Wave 2's shared turn engine: whose turn, move keys, `clientCommandId` reuse, refusals with the existing error codes.
- **Answer types:**
  - a `ShotAnswer` per game, with every number bounded in the schema;
  - the result's arrays capped in length: 13 Carrom pieces, 2 pens;
  - positions as integers on a 0–1000 board, like Rough Sketch's points.
- **Server checks** (§3.1) inside `clean`, with a test for each refusal: a counts increase, an unknown id, a position off the board, the wrong turn, a stale move key, and a retry with a different body.
- **App:**
  - one screen per game, using `GameShell`, `useRun`, `GameFinish` (with its `finish` prop) and the double-tap guards;
  - a shared aim control: drag to set angle and power, release to shoot;
  - for keyboard and screen readers, an alternative: arrow keys for angle, a power slider and a Shoot button. The spec asks for button controls on canvas games.
- **Physics:**
  - a pure, fixed-step, deterministic simulation in `lib/games/physics/`;
  - tests: the same shot gives the same result on repeat; results stay identical across the two replays.
- **Group:** fill the existing `desk` group in `GAME_GROUPS`, and mark each game `available: true` only when its rules, screen and tests are all done.

## 5. Effort

The approved proposal called Wave 3 "the biggest lift, and worth it only once waves 1 and 2 show people play." Expect it to be larger than Wave 2, because of:
- the physics engine, and proving it deterministic;
- the canvas rendering and its performance on low-end phones at 4× CPU;
- a touch aiming control that feels good, plus its accessible alternative;
- tuning physics constants by feel.

## 6. Risks to settle before building

| Risk | Why it matters | What to do |
|---|---|---|
| **Trusting the phone** | A modified app could send any result that passes the sanity checks, such as pocketing every coin in one shot. | Accepted for a casual game between two matched students, but decide explicitly. Possible tightening, cheapest first: cap coins pocketed per shot; check every final position is reachable; replay a sample of shots on the server later. |
| **Physics differs between phones** | Floating-point maths can differ across devices, so the replay drifts and the two phones disagree. | Integer or fixed-point maths in the simulation, a fixed time step, no `Math.random`, and tests that pin exact results. The stored result is always the truth, and phones snap to it. |
| **Canvas performance** | Many moving pieces at 60 fps on a cheap Android phone. | A 4× CPU-throttle trace as an acceptance test. Cap the frame rate when idle. Pause when hidden. |
| **Accessibility** | Aiming by dragging leaves out keyboard and screen-reader users. | The button alternative in §4, and announcing each shot's result in a live region. |
| **200% text and Android** | Canvas text doesn't scale with the phone's text size. | Keep text outside the canvas (scores, turn line, buttons) and use the existing measuring hooks for it. |
| **Security and logs** | Shot data is not private, but the logging policy still applies. | Follow `docs/04-operations/SECURITY.md`. Never pass masked keys to log calls. Keep the scan test green. |

## 7. Picking it up later

1. Confirm the decision to build it, and reconfirm "trust the phone" (§3.1, §6).
2. Write a Wave 3 plan the way Wave 2 was written. Research the code as it is then, and copy the structure of `docs/03-engineering/plans/duo-wave2/`: ground rules, blueprint, architecture, backend and frontend guides, test plan, checklist, risks.
3. Start from the then-current `main`, with every Wave 2 lesson applied: tests first, separate worktrees per game, gates between stages, and full CI (including the `images` job) before merging.

## History

| Date | What happened |
|---|---|
| 2026-11-20 | Wave 3 approved as part of "The Last Page" redesign (desk games: Carrom, Pen Fight). "Trust the phone" decided. |
| 2026-11-24 | Parked by the product owner and team during Wave 2: enough games for now. This page written to keep the idea. |
