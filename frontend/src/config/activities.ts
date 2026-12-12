// The Duo activity catalogue. Every activity answers "what does this help two
// people do?". To add one: extend ActivityKind (types/duo.ts), add its entry
// here (with its room), a run type + parser, and a screen in
// components/duo/activities registered in pages/duo/DuoActivity.tsx.
import type { ActivityKind, DuoRoomId } from "@/types";

export interface ActivityInfo {
  kind: ActivityKind;
  room: DuoRoomId;
  title: string;
  /** One line on what it is. */
  tagline: string;
  /** What it helps two people do. */
  purpose: string;
  /** Rough length, e.g. "2 min". */
  length: string;
  /** Where the game sits in the catalogue. */
  group: "know" | "play" | "desk" | "afterDark" | "talk" | "hangout";
  /** Live together, taking turns over time, or either. */
  plays: "live" | "turns" | "both";
  /** False for a game that isn't open yet. */
  available: boolean;
  /**
   * How to play, in order, as the game's cover numbers it: two or three short
   * lines. `{name}` is the other person; `**words**` stand out.
   */
  rules: readonly string[];
}

export const ACTIVITIES: Readonly<Record<ActivityKind, ActivityInfo>> = {
  this_or_that: {
    kind: "this_or_that",
    room: "games",
    title: "This or That",
    tagline: "Ten quick cards to break the ice",
    purpose: "See where you agree.",
    length: "2 min",
    group: "know",
    plays: "both",
    available: true,
    rules: [
      "Ten cards, two sides each. Tap yours and the next one comes.",
      "Once a game, flag a pick with **I'll defend this**.",
      "Nothing shows until {name} has played theirs too. Then both hands at once.",
    ],
  },
  guess_me: {
    kind: "guess_me",
    room: "games",
    title: "Guess Me",
    tagline: "How well are you paying attention?",
    purpose: "Find out what they'd choose.",
    length: "2 min",
    group: "know",
    plays: "turns",
    available: true,
    rules: [
      "Three questions about {name}: their real answer, and three they didn't pick.",
      "Guess which is theirs. You see straight away if you read them right.",
      "Getting it wrong is half the fun. Now you know.",
    ],
  },
  would_you_rather: {
    kind: "would_you_rather",
    room: "games",
    title: "Would You Rather",
    tagline: "Choose your side",
    purpose: "Campus dilemmas, answered together.",
    length: "2 min",
    group: "know",
    plays: "both",
    available: true,
    rules: [
      "Four campus dilemmas, two ways out. Choose your side.",
      "Nobody sees a choice until you've both chosen.",
      "Then see whether you'd be stuck in the same mess.",
    ],
  },
  who_more_likely: {
    kind: "who_more_likely",
    room: "games",
    title: "Who's More Likely",
    tagline: "Point at one of you, then compare",
    purpose: "See who the two of you think is the one.",
    length: "2 min",
    group: "know",
    plays: "both",
    available: true,
    rules: [
      "Six questions, each about which of you is more likely to do something.",
      "Point at **you** or **{name}**. It stays sealed until you've both pointed.",
      "Then see where you agree about each other.",
    ],
  },
  never_have_i_ever: {
    kind: "never_have_i_ever",
    room: "games",
    title: "Never Have I Ever",
    tagline: "Campus confessions, sealed till both answer",
    purpose: "Find out what you've both been up to.",
    length: "3 min",
    group: "know",
    plays: "both",
    available: true,
    rules: [
      "Six campus confessions. For each, say whether **you have** or **you never have**.",
      "Your answers stay sealed until {name} has answered too.",
      "Then find out what you've both been up to.",
    ],
  },
  name_place_animal_thing: {
    kind: "name_place_animal_thing",
    room: "games",
    title: "Name Place Animal Thing",
    tagline: "One letter, sixty seconds",
    purpose: "See who's quicker, and who's funnier.",
    length: "3 min",
    group: "play",
    plays: "both",
    available: true,
    rules: [
      "You both get the same letter. Write a **name**, a **place**, an **animal** and a **thing** that start with it.",
      "Sixty seconds, sealed. Then the two sheets go side by side.",
      "**10** for an answer only you wrote, **5** when you both wrote the same. Three letters a game.",
    ],
  },
  book_cricket: {
    kind: "book_cricket",
    room: "games",
    title: "Book Cricket",
    tagline: "Cricket at the back of a notebook",
    purpose: "Open a page, score the runs, chase the target.",
    length: "3 min",
    group: "play",
    plays: "both",
    available: true,
    rules: [
      "Open the book anywhere and look at the **left page**.",
      "Its last digit is your ball: **2, 4 or 6** runs. **8** is a no-ball, one run and bat again. **0** and you're out.",
      "Six balls each. {name} bats second and chases your score.",
    ],
  },
  dots_and_boxes: {
    kind: "dots_and_boxes",
    room: "games",
    title: "Dots & Boxes",
    tagline: "Close a box, go again",
    purpose: "Make a little territory together, one line at a time.",
    length: "5 min",
    group: "play",
    plays: "both",
    available: true,
    rules: [
      "Take turns drawing a line between two dots.",
      "Close a box and it's yours, your initial inside. Then **go again**.",
      "When all sixteen boxes are closed, more boxes wins.",
    ],
  },
  tic_tac_toe: {
    kind: "tic_tac_toe",
    room: "games",
    title: "Tic-tac-toe",
    tagline: "The free-period classic",
    purpose: "Find three in a row, one move at a time.",
    length: "1 min",
    group: "play",
    plays: "both",
    available: true,
    rules: [
      "Three in a line wins: across, down or corner to corner.",
      "**X** goes first: whoever starts your first game, then you swap every game.",
      "Play it live with {name}, or one move at a time.",
    ],
  },
  chess: {
    kind: "chess",
    room: "games",
    title: "Chess",
    tagline: "The long game, one move at a time",
    purpose: "Think a few moves ahead of each other.",
    length: "20 min",
    group: "desk",
    plays: "both",
    available: true,
    rules: [
      "**White** moves first: whoever starts your first game, then you swap.",
      "Every rule counts: castling, en passant, promotion. Mate wins.",
      "Play it live with {name}, or a move whenever you're both free.",
    ],
  },
  ludo: {
    kind: "ludo",
    room: "games",
    title: "Ludo",
    tagline: "Four tokens home, first",
    purpose: "Race your tokens round and knock theirs back.",
    length: "15 min",
    group: "desk",
    plays: "both",
    available: true,
    rules: [
      "Roll a **6** to bring a token out. A 6 rolls again.",
      "Land on {name}'s token to send it home, and roll again. Stars are safe.",
      "Get all four tokens home first to win.",
    ],
  },
  quiz_battle: {
    kind: "quiz_battle",
    room: "games",
    title: "Quiz Battle",
    tagline: "Seven questions, fifteen seconds each",
    purpose: "Find out who knows more, and who's quicker.",
    length: "3 min",
    group: "play",
    plays: "both",
    available: true,
    rules: [
      "Open a question and your **15 seconds** start. Pick one of four.",
      "Right is 10 points, and up to 5 more for being quick.",
      "You see the answer once {name} has answered too.",
    ],
  },
  word_battle: {
    kind: "word_battle",
    room: "games",
    title: "Word Battle",
    tagline: "Seven letters, as many words as you can",
    purpose: "See whose head is fuller of words.",
    length: "3 min",
    group: "play",
    plays: "both",
    available: true,
    rules: [
      "Open a rack and your **45 seconds** start. Make words of 3 letters or more.",
      "Longer words score more. All seven letters is 90.",
      "Your words show once {name} has played the same rack.",
    ],
  },
  petals: {
    kind: "petals",
    room: "games",
    title: "Petals",
    tagline: "Guess their word before the flower's bare",
    purpose: "Choose a word they can uncover letter by letter.",
    length: "3 min",
    group: "play",
    plays: "turns",
    available: true,
    rules: [
      "You pick a word for {name}, one of three on offer.",
      "{name} guesses a letter at a time. Each wrong letter pulls a **petal**.",
      "{name} has to find every letter before all **seven** petals fall.",
    ],
  },
  rough_sketch: {
    kind: "rough_sketch",
    room: "games",
    title: "Rough Sketch",
    tagline: "Draw it, they guess it",
    purpose: "Turn a quick drawing into a word they know.",
    length: "3 min",
    group: "play",
    plays: "turns",
    available: true,
    rules: [
      "You get a word and **sixty seconds** to draw it.",
      "{name} watches it come together, then has **three guesses**.",
      "Plurals count. The spelling has to be right.",
    ],
  },
  // After dark. Each turns `available` on in its own task, once its rules, screen
  // and tests are in; the group shows only while both members have it on.
  who_more_likely_after_dark: {
    kind: "who_more_likely_after_dark",
    room: "games",
    title: "Who's More Likely: After Dark",
    tagline: "The cheekier pack, just for you two",
    purpose: "Find out what each of you would actually do.",
    length: "2 min",
    group: "afterDark",
    plays: "both",
    available: true,
    rules: [
      "Six questions. For each, point at **you** or **{name}**.",
      "Your pick stays sealed until {name} points too.",
      "Then you both see who thinks what.",
    ],
  },
  never_have_i_ever_after_dark: {
    kind: "never_have_i_ever_after_dark",
    room: "games",
    title: "Never Have I Ever: After Dark",
    tagline: "A little more honest than the first pack",
    purpose: "Trade the stories you'd only tell each other.",
    length: "2 min",
    group: "afterDark",
    plays: "both",
    available: true,
    rules: [
      "Six statements. Say whether **you have** or **you haven't**.",
      "Your answer stays sealed until {name} answers too.",
      "Then you both see where your stories match.",
    ],
  },
  truth_or_dare: {
    kind: "truth_or_dare",
    room: "games",
    title: "Truth or Dare",
    tagline: "Three turns each, every card skippable",
    purpose: "Say the thing, or do the thing.",
    length: "5 min",
    group: "afterDark",
    plays: "turns",
    available: true,
    rules: [
      "Take turns: pick **truth** or **dare**, and get a card.",
      "Answer the truth, or do the dare right here in the app.",
      "Skip any card, any time. Nobody keeps count.",
    ],
  },
  swim_team: {
    kind: "swim_team",
    room: "games",
    title: "Swim Team",
    tagline: "One swimmer, two of you steering",
    purpose: "See how far you get together.",
    length: "1 min",
    group: "afterDark",
    plays: "live",
    available: true,
    rules: [
      "You steer **left**, {name} steers **right**. Both at once is a burst.",
      "Dodge everything in the lane, together.",
      "You both need to be here, at the same time.",
    ],
  },
  our_questions: {
    kind: "our_questions",
    room: "questions",
    title: "Questions",
    tagline: "One real question, answered by both of you",
    purpose: "Go a little deeper than small talk.",
    length: "3 min",
    group: "talk",
    plays: "turns",
    available: true,
    rules: [
      "One real question, the same for both of you.",
      "Write your answer. It stays sealed until {name} answers too.",
      "Then you read both together.",
    ],
  },
  first_hangout: {
    kind: "first_hangout",
    room: "hangout",
    title: "Build a first hangout",
    tagline: "Where, what mood and when",
    purpose: "See where you meet in the middle.",
    length: "2 min",
    group: "hangout",
    plays: "both",
    available: true,
    rules: [
      "Pick where you'd go, the mood and a time.",
      "{name} picks theirs on their own.",
      "Then see where you meet in the middle.",
    ],
  },
  campus_memory: {
    kind: "campus_memory",
    room: "campus",
    title: "Campus Memories",
    tagline: "One moment only this campus has",
    purpose: "Share something only you two would get.",
    length: "3 min",
    group: "talk",
    plays: "turns",
    available: true,
    rules: [
      "Write one moment only this campus has.",
      "{name} writes one too. You read each other's once both are in.",
    ],
  },
  song_swap: {
    kind: "song_swap",
    room: "music",
    title: "Pick a song for each other",
    tagline: "Choose one, then swap",
    purpose: "Start a playlist that's yours.",
    length: "1 min",
    group: "hangout",
    plays: "both",
    available: true,
    rules: [
      "Pick a song for {name}, and they pick one for you.",
      "Nobody hears theirs until both have picked.",
      "Then swap, and listen.",
    ],
  },
  movie_pick: {
    kind: "movie_pick",
    room: "movie",
    title: "What should we watch?",
    tagline: "Pick separately, reveal together",
    purpose: "Find a film you both want to see.",
    length: "1 min",
    group: "hangout",
    plays: "both",
    available: true,
    rules: [
      "Each of you picks the films you'd watch, on your own.",
      "Reveal together and see what you both want.",
      "Settle on one, then watch side by side.",
    ],
  },
};

export function isActivityKind(value: string | undefined): value is ActivityKind {
  return value !== undefined && Object.hasOwn(ACTIVITIES, value);
}
