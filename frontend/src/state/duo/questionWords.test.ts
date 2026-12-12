// What a finished game leaves behind for the four games with a question deck
// (This or That, Would You Rather, Who's More Likely, Never Have I Ever): the
// Kept moment's words and the conversation starter, as a student has always read
// them. These were written against the build that held every deck at start-up and
// must read the same however the decks are loaded.
import { describe, expect, it } from "vitest";
import { describeRounds, handRows, handSides } from "@/lib/activities";
import type {
  Choice,
  ChoiceRound,
  Duo,
  NeverHaveIEverRun,
  ThisOrThatRun,
  WhoMoreLikelyRun,
  WouldYouRatherRun,
} from "@/types";
import { withServerRun } from "./activities";
import { withServerMoments } from "./moments";
import { newDuo } from "./model";

const T0 = Date.parse("2026-09-28T10:00:00Z");
const PARTNER = "Kavya";
const fresh = (): Duo => newDuo("duo-1", "profile-1", T0);

const base = {
  status: "completed" as const,
  startedBy: "me" as const,
  startedAt: T0,
  updatedAt: T0 + 1000,
  completedAt: T0 + 1000,
  ended: false,
  version: 4,
  moment: { id: "moment-1", createdAt: T0 + 1000 },
  sealed: [],
  partnerAnswered: [],
};

const pick = (
  questionId: string,
  mine: Choice,
  theirs: Choice,
  flags: { mine?: boolean; theirs?: boolean } = {},
): ChoiceRound => ({ questionId, mine, theirs, mineFlag: flags.mine ?? false, theirsFlag: flags.theirs ?? false });

const hand = (rounds: ChoiceRound[]): ThisOrThatRun => ({
  ...base,
  id: "run-hand",
  kind: "this_or_that",
  hand: true,
  questionIds: rounds.map((round) => round.questionId),
  rounds,
  partnerProgress: rounds.length,
});

const oneAtATime = <Run extends ThisOrThatRun | WouldYouRatherRun>(run: Run): Run => ({ ...run, hand: false });

const wouldYouRather = (rounds: ChoiceRound[]): WouldYouRatherRun => ({
  ...base,
  id: "run-wyr",
  kind: "would_you_rather",
  hand: false,
  questionIds: rounds.map((round) => round.questionId),
  rounds,
  partnerProgress: 0,
});

const likely = (rounds: WhoMoreLikelyRun["rounds"]): WhoMoreLikelyRun => ({
  ...base,
  id: "run-wml",
  kind: "who_more_likely",
  questionIds: rounds.map((round) => round.questionId),
  rounds,
});

const never = (rounds: NeverHaveIEverRun["rounds"]): NeverHaveIEverRun => ({
  ...base,
  id: "run-nhie",
  kind: "never_have_i_ever",
  questionIds: rounds.map((round) => round.questionId),
  rounds,
});

type Finished = ThisOrThatRun | WouldYouRatherRun | WhoMoreLikelyRun | NeverHaveIEverRun;

/** The run seen under way and then finishing: what the viewer who watched it end is left with. */
function watched(run: Finished) {
  const underWay = { ...run, status: "inProgress" as const, version: 3, moment: null, completedAt: null };
  const next = withServerRun(withServerRun(fresh(), underWay, PARTNER), { ...run, status: "completed" }, PARTNER);
  return { moment: next.moments.map(({ title, detail }) => ({ title, detail })), starter: next.starter };
}

const TEN = [
  "tt-night-walk",
  "tt-calls",
  "tt-together",
  "tt-chai",
  "tt-study",
  "tt-fest",
  "tt-mountains",
  "tt-plans",
  "tt-voice",
  "tt-snack",
];
const allApart = TEN.map((id) => pick(id, 0, 1));

describe("a finished This or That hand", () => {
  it("is remembered as different sides when nothing matched", () => {
    expect(watched(hand(allApart))).toMatchInlineSnapshot(`
      {
        "moment": [
          {
            "detail": "Different sides on every card",
            "title": "Different sides on all ten. Plenty to talk about.",
          },
        ],
        "starter": {
          "context": "Different sides on all ten. Plenty to talk about.",
          "text": "Make your case for a campus walk.",
        },
      }
    `);
  });

  it("leads with the other person's stand on a card you split on", () => {
    const rounds = [pick("tt-calls", 0, 1), pick("tt-plans", 0, 1, { theirs: true }), pick("tt-chai", 1, 0)];
    expect(watched(hand(rounds))).toMatchInlineSnapshot(`
      {
        "moment": [
          {
            "detail": "Different sides on every card",
            "title": "Kavya will die on the hill of going with the flow.",
          },
        ],
        "starter": {
          "context": "Kavya will die on the hill of going with the flow.",
          "text": "Most spontaneous thing you've done this year?",
        },
      }
    `);
  });

  it("leads with your own stand when theirs is not on a split card", () => {
    const rounds = [pick("tt-chai", 0, 0, { theirs: true }), pick("tt-plans", 1, 0, { mine: true })];
    expect(watched(hand(rounds))).toMatchInlineSnapshot(`
      {
        "moment": [
          {
            "detail": "Late-night\u00a0chai",
            "title": "You'll die on the hill of going with the flow.",
          },
        ],
        "starter": {
          "context": "You'll die on the hill of going with the flow.",
          "text": "Most spontaneous thing you've done this year?",
        },
      }
    `);
  });

  it("says when you both picked what few do", () => {
    const rounds = [pick("tt-chai", 0, 0), pick("tt-sun", 0, 0)];
    expect(watched(hand(rounds))).toMatchInlineSnapshot(`
      {
        "moment": [
          {
            "detail": "Late-night\u00a0chai · Sunrise",
            "title": "You both picked sunrise over sunset. Not everyone does.",
          },
        ],
        "starter": {
          "context": "You both picked sunrise over sunset. Not everyone does.",
          "text": "What actually gets you up for a sunrise?",
        },
      }
    `);
  });

  it("names the first side you both picked, and keeps two for the stub", () => {
    const rounds = [pick("tt-calls", 0, 1), pick("tt-chai", 1, 1), pick("tt-study", 0, 0), pick("tt-fest", 1, 1)];
    expect(watched(hand(rounds))).toMatchInlineSnapshot(`
      {
        "moment": [
          {
            "detail": "Morning\u00a0coffee · The\u00a0library",
            "title": "You both picked morning coffee.",
          },
        ],
        "starter": {
          "context": "You both picked morning coffee.",
          "text": "Black, or with milk and sugar?",
        },
      }
    `);
  });

  it("leaves out a card this build doesn't have, and still words the rest", () => {
    const rounds = [pick("tt-from-the-future", 0, 0), pick("tt-chai", 1, 1)];
    expect(watched(hand(rounds))).toMatchInlineSnapshot(`
      {
        "moment": [
          {
            "detail": "Morning\u00a0coffee",
            "title": "You both picked morning coffee.",
          },
        ],
        "starter": {
          "context": "You both picked morning coffee.",
          "text": "Black, or with milk and sugar?",
        },
      }
    `);
  });

  it("has little to say when it knows none of the cards", () => {
    expect(watched(hand([pick("tt-from-the-future", 0, 0)]))).toMatchInlineSnapshot(`
      {
        "moment": [
          {
            "detail": "Different sides on every card",
            "title": "You played This or That together.",
          },
        ],
        "starter": null,
      }
    `);
  });

  it("reads each card's sides in the stub and the headline's rows", () => {
    const run = hand([pick("tt-night-walk", 1, 1), pick("tt-plans", 0, 1)]);
    expect(handSides(run)).toMatchInlineSnapshot(`"A\u00a0campus\u00a0walk"`);
    expect(
      handRows(run).map((row) => ({ options: row.options.map((option) => option.label), mine: row.mine })),
    ).toMatchInlineSnapshot(`
      [
        {
          "mine": 1,
          "options": [
            "Movie night",
            "Campus walk",
          ],
        },
        {
          "mine": 0,
          "options": [
            "Plan everything",
            "Go with the flow",
          ],
        },
      ]
    `);
  });
});

describe("a finished This or That or Would You Rather played a question at a time", () => {
  it("is remembered by the first thing you both picked", () => {
    const run = oneAtATime(hand([pick("tt-calls", 0, 1), pick("tt-chai", 1, 1), pick("tt-study", 0, 0)]));
    expect(watched(run)).toMatchInlineSnapshot(`
      {
        "moment": [
          {
            "detail": "2 things in common",
            "title": "You both picked morning coffee.",
          },
        ],
        "starter": {
          "context": "You both picked morning coffee.",
          "text": "Black, or with milk and sugar?",
        },
      }
    `);
  });

  it("says you went different ways when you did", () => {
    const run = oneAtATime(hand([pick("tt-calls", 0, 1), pick("tt-chai", 1, 0)]));
    expect(watched(run)).toMatchInlineSnapshot(`
      {
        "moment": [
          {
            "detail": "Different answers on every one",
            "title": "You played This or That together.",
          },
        ],
        "starter": {
          "context": "You picked texting. Kavya picked calls.",
          "text": "Make your case for calls.",
        },
      }
    `);
  });

  it("words a Would You Rather the same way", () => {
    const agreed = wouldYouRather([pick("wyr-9am", 0, 1), pick("wyr-date", 1, 1)]);
    expect(watched(agreed)).toMatchInlineSnapshot(`
      {
        "moment": [
          {
            "detail": "1 thing in common",
            "title": "You both picked the quiet coffee an auto ride away.",
          },
        ],
        "starter": {
          "context": "You both picked the quiet coffee an auto ride away.",
          "text": "Coffee order. Go.",
        },
      }
    `);
    expect(watched(wouldYouRather([pick("wyr-9am", 0, 1)]))).toMatchInlineSnapshot(`
      {
        "moment": [
          {
            "detail": "Different answers on every one",
            "title": "You played Would You Rather together.",
          },
        ],
        "starter": {
          "context": "You picked skipping the 9 AM. Kavya picked staying up till 3.",
          "text": "Make your case for staying up till 3.",
        },
      }
    `);
  });

  it("lists Would You Rather's rounds with each side's label and phrase", () => {
    const run = wouldYouRather([pick("wyr-9am", 0, 1), pick("wyr-date", 1, 1), pick("wyr-from-the-future", 0, 0)]);
    expect(
      describeRounds(run).map(({ question, mine, theirs, minePhrase, theirsPhrase, same }) => ({
        prompt: question.prompt,
        mine,
        theirs,
        minePhrase,
        theirsPhrase,
        same,
      })),
    ).toMatchInlineSnapshot(`
      [
        {
          "mine": "Skip the 9 AM",
          "minePhrase": "skipping the 9 AM",
          "prompt": "Would you rather skip a 9 AM class to sleep in, or make it there after staying up till 3?",
          "same": false,
          "theirs": "Stay up till 3",
          "theirsPhrase": "staying up till 3",
        },
        {
          "mine": "Quiet coffee, far off",
          "minePhrase": "the quiet coffee an auto ride away",
          "prompt": "Would you rather catch up over a noisy canteen lunch, or a quiet coffee that's an auto ride away?",
          "same": true,
          "theirs": "Quiet coffee, far off",
          "theirsPhrase": "the quiet coffee an auto ride away",
        },
      ]
    `);
  });
});

describe("a finished Who's More Likely", () => {
  it("leads with a round you agreed on", () => {
    const run = likely([
      { questionId: "wml-2am-maggi", mine: "me", theirs: "them" },
      { questionId: "wml-proxy-attendance", mine: "them", theirs: "them" },
    ]);
    expect(watched(run)).toMatchInlineSnapshot(`
      {
        "moment": [
          {
            "detail": "Who's more likely to mark proxy for the whole bench · 1 of 2 the same",
            "title": "You both said Kavya.",
          },
        ],
        "starter": {
          "context": "You both said Kavya.",
          "text": "Whose roll number do you know by heart?",
        },
      }
    `);
  });

  it("falls back to the first round when you never agreed", () => {
    expect(watched(likely([{ questionId: "wml-canteen-uncle", mine: "me", theirs: "them" }]))).toMatchInlineSnapshot(`
      {
        "moment": [
          {
            "detail": "Who's more likely to know the canteen uncle by name · 0 of 1 the same",
            "title": "You each pointed at yourselves.",
          },
        ],
        "starter": {
          "context": "You each pointed at yourselves.",
          "text": "What's your usual at the canteen?",
        },
      }
    `);
  });

  it("skips a card this build doesn't have", () => {
    const run = likely([
      { questionId: "wml-from-the-future", mine: "me", theirs: "me" },
      { questionId: "wml-2am-maggi", mine: "me", theirs: "me" },
    ]);
    expect(watched(run)).toMatchInlineSnapshot(`
      {
        "moment": [
          {
            "detail": "Who's more likely to finish a whole Maggi at 2 AM · 1 of 1 the same",
            "title": "You both said you.",
          },
        ],
        "starter": {
          "context": "You both said you.",
          "text": "Plain masala or the full upgrade: how do you make yours?",
        },
      }
    `);
  });

  it("has only the plain line when it knows none of the cards", () => {
    expect(watched(likely([{ questionId: "wml-from-the-future", mine: "me", theirs: "me" }]))).toMatchInlineSnapshot(`
      {
        "moment": [
          {
            "detail": "Played together",
            "title": "You played Who's More Likely together.",
          },
        ],
        "starter": null,
      }
    `);
  });
});

describe("a finished Never Have I Ever", () => {
  it("leads with a statement you both have", () => {
    const run = never([
      { questionId: "nhie-library-nap", mine: false, theirs: false },
      { questionId: "nhie-bunked-lab-film", mine: true, theirs: true },
    ]);
    expect(watched(run)).toMatchInlineSnapshot(`
      {
        "moment": [
          {
            "detail": "You've both done 1 of 2",
            "title": "You both have bunked a lab to watch a film.",
          },
        ],
        "starter": {
          "context": "You both have bunked a lab to watch a film.",
          "text": "Which film is worth bunking a lab for?",
        },
      }
    `);
  });

  it("names who has when only one of you has", () => {
    const run = never([
      { questionId: "nhie-library-nap", mine: false, theirs: true },
      { questionId: "nhie-wrong-classroom", mine: false, theirs: false },
    ]);
    expect(watched(run)).toMatchInlineSnapshot(`
      {
        "moment": [
          {
            "detail": "You've both done 0 of 2",
            "title": "Kavya has slept in the library.",
          },
        ],
        "starter": {
          "context": "Kavya has slept in the library.",
          "text": "Which library corner is the best for a nap?",
        },
      }
    `);
  });

  it("says neither of you has, when every card was read", () => {
    const run = never([
      { questionId: "nhie-library-nap", mine: false, theirs: false },
      { questionId: "nhie-wrong-classroom", mine: false, theirs: false },
    ]);
    expect(watched(run)).toMatchInlineSnapshot(`
      {
        "moment": [
          {
            "detail": "Neither of you has done any of these 2",
            "title": "Neither of you has done any of it.",
          },
        ],
        "starter": null,
      }
    `);
  });

  it("only says you played when a card it can't read hides the rest", () => {
    const run = never([
      { questionId: "nhie-library-nap", mine: false, theirs: false },
      { questionId: "nhie-from-the-future", mine: false, theirs: false },
    ]);
    expect(watched(run)).toMatchInlineSnapshot(`
      {
        "moment": [
          {
            "detail": "Played together",
            "title": "You played Never Have I Ever together.",
          },
        ],
        "starter": null,
      }
    `);
  });
});

describe("a Kept moment the server lists for a run already here", () => {
  it("is worded from the run, in the same words", () => {
    const run = hand([pick("tt-calls", 0, 1), pick("tt-chai", 1, 1)]);
    const withRun = { ...fresh(), runs: [run] };
    const next = withServerMoments(
      withRun,
      [
        {
          id: "moment-1",
          kind: "this_or_that",
          sourceKey: "run:run-hand",
          runId: "run-hand",
          createdAt: T0 + 1000,
        },
      ],
      PARTNER,
    );
    expect(next.moments.map(({ title, detail, type, runId }) => ({ title, detail, type, runId }))).toMatchInlineSnapshot(`
      [
        {
          "detail": "Morning\u00a0coffee",
          "runId": "run-hand",
          "title": "You both picked morning coffee.",
          "type": "this_or_that",
        },
      ]
    `);
  });
});
