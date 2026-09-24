// Content for the Duo activities. Each item is plain data so questions can be
// retuned, translated or served remotely later without touching the screens.
import {
  CAMPUS_RHYTHMS,
  HANGOUTS,
  INTENTS,
  ONBOARDING_INTERESTS,
  ONBOARDING_VIBES,
} from "@/config/onboarding";
import type { HangoutCategory } from "@/types";

export interface ThisOrThatOption {
  label: string;
  /** Mid-sentence form when lower-casing the label reads badly ("planning everything"). */
  phrase?: string;
  /**
   * Profile answers (interests, vibes, rhythm, hangouts) that make someone lean
   * this way. The mock partner picks the option with more matches.
   */
  leans: readonly string[];
  /** Opener suggested when both people pick this option. */
  starter: string;
}

/** A two-option question: This or That and Would You Rather share the shape. */
export interface ChoiceQuestion {
  id: string;
  prompt: string;
  options: readonly [ThisOrThatOption, ThisOrThatOption];
}

export type ThisOrThatQuestion = ChoiceQuestion;

export const THIS_OR_THAT_QUESTIONS: readonly ThisOrThatQuestion[] = [
  {
    id: "tt-night-walk",
    prompt: "Movie night or campus walk?",
    options: [
      {
        label: "Movie night",
        phrase: "movie night",
        leans: ["Movies", "Watch a movie", "Hostel chill", "Anime"],
        starter: "Okay, what are we watching?",
      },
      {
        label: "Campus walk",
        phrase: "a campus walk",
        leans: ["Campus walk", "Nature", "Always exploring", "Sunset & talk"],
        starter: "Which route are we taking?",
      },
    ],
  },
  {
    id: "tt-calls",
    prompt: "Texting or calls?",
    options: [
      {
        label: "Texting",
        leans: ["Introverted", "Thoughtful", "Coding", "Calm"],
        starter: "Careful typer or rapid-fire texter?",
      },
      {
        label: "Calls",
        leans: ["Social", "Funny", "Spontaneous", "Dance"],
        starter: "Okay, how long was your longest call ever?",
      },
    ],
  },
  {
    id: "tt-together",
    prompt: "Study together or hang out?",
    options: [
      {
        label: "Study together",
        phrase: "studying together",
        leans: ["Study together", "Library regular", "Ambitious", "Books"],
        starter: "Which subject are we pretending to study?",
      },
      {
        label: "Hang out",
        phrase: "hanging out",
        leans: ["Hostel chill", "Social", "Chill", "Food hunt"],
        starter: "Okay, where are we hanging out?",
      },
    ],
  },
  {
    id: "tt-chai",
    prompt: "Late-night chai or morning coffee?",
    options: [
      {
        label: "Late-night chai",
        leans: ["Labs & late nights", "Hostel chill", "Chill", "Café & conversations"],
        starter: "Okay, where's your favourite chai spot?",
      },
      {
        label: "Morning coffee",
        leans: ["Coffee", "Sports & fitness", "Ambitious", "Library regular"],
        starter: "Okay, what's your coffee order?",
      },
    ],
  },
  {
    id: "tt-study",
    prompt: "Library or café?",
    options: [
      {
        label: "Library",
        phrase: "the library",
        leans: ["Library regular", "Books", "Introverted", "Thoughtful"],
        starter: "Which corner of the library is yours?",
      },
      {
        label: "Café",
        phrase: "the café",
        leans: ["Café & conversations", "Coffee", "Social", "Coffee & conversation"],
        starter: "Which café are we talking about?",
      },
    ],
  },
  {
    id: "tt-fest",
    prompt: "Fest night or a quiet night in?",
    options: [
      {
        label: "Fest night",
        phrase: "fest night",
        leans: ["Social", "Clubs & events", "Dance", "Spontaneous", "Campus event"],
        starter: "Best fest night you've had so far?",
      },
      {
        label: "Quiet night in",
        phrase: "a quiet night in",
        leans: ["Introverted", "Calm", "Hostel chill", "Books"],
        starter: "What does a perfect quiet night look like for you?",
      },
    ],
  },
  {
    id: "tt-mountains",
    prompt: "Mountains or beaches?",
    options: [
      {
        label: "Mountains",
        leans: ["Hiking", "Nature", "Adventurous", "Always exploring"],
        starter: "Which mountain trip is at the top of your list?",
      },
      {
        label: "Beaches",
        leans: ["Travel", "Chill", "Calm", "Photography"],
        starter: "Goa, Gokarna or somewhere secret?",
      },
    ],
  },
  {
    id: "tt-plans",
    prompt: "Plan everything or go with the flow?",
    options: [
      {
        label: "Plan everything",
        phrase: "planning everything",
        leans: ["Ambitious", "Thoughtful", "Competitive", "Library regular"],
        starter: "Okay, planner. What's on this week's list?",
      },
      {
        label: "Go with the flow",
        phrase: "going with the flow",
        leans: ["Spontaneous", "Adventurous", "Chill", "Try something new"],
        starter: "Most spontaneous thing you've done this year?",
      },
    ],
  },
  {
    id: "tt-voice",
    prompt: "Texts or voice notes?",
    options: [
      {
        label: "Texts",
        leans: ["Introverted", "Thoughtful", "Coding", "Calm"],
        starter: "Fast typist or careful editor?",
      },
      {
        label: "Voice notes",
        leans: ["Social", "Funny", "Music", "Dance"],
        starter: "What's the longest voice note you've ever sent?",
      },
    ],
  },
  {
    id: "tt-sun",
    prompt: "Sunrise or sunset?",
    options: [
      {
        label: "Sunrise",
        leans: ["Sports & fitness", "Fitness", "Hiking", "Competitive"],
        starter: "What actually gets you up for a sunrise?",
      },
      {
        label: "Sunset",
        leans: ["Photography", "Art", "Sunset & talk", "Calm", "Creative"],
        starter: "Best sunset spot on campus. Go.",
      },
    ],
  },
  {
    id: "tt-snack",
    prompt: "Canteen samosa or 2am Maggi?",
    options: [
      {
        label: "Canteen samosa",
        leans: ["Food", "Social", "Canteen date", "Food hunt"],
        starter: "Rate the canteen samosa out of ten. Honestly.",
      },
      {
        label: "2am Maggi",
        phrase: "2am Maggi",
        leans: ["Labs & late nights", "Hostel chill", "Gaming", "Coding"],
        starter: "What's your secret Maggi upgrade?",
      },
    ],
  },
  {
    id: "tt-screen",
    prompt: "Movies or series?",
    options: [
      {
        label: "Movies",
        leans: ["Movies", "Theatre", "Watch a movie", "Photography"],
        starter: "Which movie would you happily watch again tonight?",
      },
      {
        label: "Series",
        leans: ["Anime", "Gaming", "Hostel chill", "Chill"],
        starter: "What series should I start next?",
      },
    ],
  },
  {
    id: "tt-class",
    prompt: "Early morning class or late-night lab?",
    options: [
      {
        label: "Early morning class",
        phrase: "the early morning class",
        leans: ["Sports & fitness", "Ambitious", "Library regular", "Fitness"],
        starter: "Early bird, then. What's your morning like?",
      },
      {
        label: "Late-night lab",
        phrase: "the late-night lab",
        leans: ["Labs & late nights", "Coding", "Technology", "Music production"],
        starter: "Strangest thing that's happened in a late-night lab?",
      },
    ],
  },
  {
    id: "tt-music",
    prompt: "Shuffle or the full album?",
    options: [
      {
        label: "Shuffle",
        phrase: "shuffle",
        leans: ["Spontaneous", "Social", "Dance", "Funny"],
        starter: "Which song always sneaks onto your shuffle?",
      },
      {
        label: "Full album",
        phrase: "the full album",
        leans: ["Music", "Music production", "Thoughtful", "Music & creative stuff"],
        starter: "Which album do you play start to finish?",
      },
    ],
  },
  {
    id: "tt-food",
    prompt: "Street food or café brunch?",
    options: [
      {
        label: "Street food",
        leans: ["Food", "Food hunt", "Adventurous", "Cooking"],
        starter: "Best street-food stall near campus?",
      },
      {
        label: "Café brunch",
        leans: ["Coffee", "Café & conversations", "Coffee & conversation", "Calm"],
        starter: "Brunch order. Go.",
      },
    ],
  },
  {
    id: "tt-read",
    prompt: "Books or podcasts?",
    options: [
      {
        label: "Books",
        leans: ["Books", "Library regular", "Introverted", "Thoughtful"],
        starter: "What are you reading right now?",
      },
      {
        label: "Podcasts",
        leans: ["Startups", "Technology", "Entrepreneurship", "Ambitious"],
        starter: "One podcast episode everyone should hear?",
      },
    ],
  },
  {
    id: "tt-trip",
    prompt: "Road trip or train journey?",
    options: [
      {
        label: "Road trip",
        phrase: "a road trip",
        leans: ["Travel", "Adventurous", "Spontaneous", "Hiking"],
        starter: "Dream road-trip route?",
      },
      {
        label: "Train journey",
        phrase: "a train journey",
        leans: ["Books", "Calm", "Photography", "Thoughtful"],
        starter: "Window seat views: best train route you've taken?",
      },
    ],
  },
  {
    id: "tt-bench",
    prompt: "Front bench or back bench?",
    options: [
      {
        label: "Front bench",
        phrase: "the front bench",
        leans: ["Ambitious", "Thoughtful", "Library regular", "Competitive"],
        starter: "Okay, front-bencher. Which class do you actually enjoy?",
      },
      {
        label: "Back bench",
        phrase: "the back bench",
        leans: ["Funny", "Chill", "Spontaneous", "Hostel chill"],
        starter: "Best thing that's ever happened on the back bench?",
      },
    ],
  },
];

/** Questions per This or That session. */
export const THIS_OR_THAT_ROUNDS = 5;

export interface OurQuestion {
  id: string;
  text: string;
  /** Opener suggested after both answers are revealed. */
  starter: string;
}

export const OUR_QUESTIONS: readonly OurQuestion[] = [
  {
    id: "oq-small-thing",
    text: "What's something small that instantly makes your day better?",
    starter: "Okay, I need to know more about that.",
  },
  {
    id: "oq-campus-spot",
    text: "What's one place on campus you'd show someone first?",
    starter: "Show me sometime?",
  },
  {
    id: "oq-hours",
    text: "What could you talk about for hours?",
    starter: "Okay, I want the long version of that.",
  },
  {
    id: "oq-weekend",
    text: "What does your ideal weekend look like?",
    starter: "That weekend sounds good. Which part first?",
  },
  {
    id: "oq-comfort",
    text: "What's your go-to comfort food after a long day?",
    starter: "Where do you get the best version of that?",
  },
  {
    id: "oq-recent",
    text: "What's something you learned recently that stuck with you?",
    starter: "How did you figure that out?",
  },
  {
    id: "oq-free-afternoon",
    text: "What's a perfect free afternoon for you?",
    starter: "Okay, let's plan one of those.",
  },
  {
    id: "oq-excited",
    text: "What's something you're currently excited about?",
    starter: "Tell me everything about that.",
  },
];

/** Longest allowed answer, in characters. */
export const OUR_QUESTION_ANSWER_LIMIT = 200;

export interface HangoutOption {
  value: string;
  /** Mid-sentence form, e.g. "a campus walk" (where-options only). */
  phrase?: string;
  /** Opener suggested when both people pick it (where-options only). */
  starter?: string;
}

export interface HangoutStep {
  category: HangoutCategory;
  title: string;
  options: readonly HangoutOption[];
}

/** Picks allowed per category. */
export const HANGOUT_MAX_PICKS = 2;

export const HANGOUT_STEPS: readonly HangoutStep[] = [
  {
    category: "where",
    title: "Where?",
    options: [
      {
        value: "Coffee",
        phrase: "coffee",
        starter: "Where do we get the best coffee around here?",
      },
      { value: "Campus walk", phrase: "a campus walk", starter: "Where would you go?" },
      {
        value: "Canteen",
        phrase: "the canteen",
        starter: "Canteen it is. What are we ordering?",
      },
      { value: "Movie", phrase: "a movie", starter: "Which movie are we watching?" },
      {
        value: "Food hunt",
        phrase: "a food hunt",
        starter: "First stop on the food hunt?",
      },
      {
        value: "Sports",
        phrase: "sports",
        starter: "What are we playing, and who's winning?",
      },
      {
        value: "Campus event",
        phrase: "a campus event",
        starter: "Which event is worth going to this month?",
      },
    ],
  },
  {
    category: "mood",
    title: "Mood?",
    options: [
      { value: "Chill" },
      { value: "Adventurous" },
      { value: "Spontaneous" },
      { value: "Long conversation" },
    ],
  },
  {
    category: "when",
    title: "When?",
    options: [{ value: "After class" }, { value: "Weekend" }, { value: "Evening" }],
  },
];

// ------------------------------------------------------------- Games room

/** Would You Rather: campus-sized dilemmas, both answered, revealed together. */
export const WOULD_YOU_RATHER_QUESTIONS: readonly ChoiceQuestion[] = [
  {
    id: "wyr-9am",
    prompt: "Skip a 9 AM or stay up until 3 AM?",
    options: [
      {
        label: "Skip the 9 AM",
        phrase: "skipping the 9 AM",
        leans: ["Hostel chill", "Chill", "Spontaneous", "Funny"],
        starter: "Okay, what's the best thing you've ever skipped a 9 AM for?",
      },
      {
        label: "Stay up till 3",
        phrase: "staying up till 3",
        leans: ["Labs & late nights", "Gaming", "Coding", "Music production"],
        starter: "What keeps you up till 3, honestly?",
      },
    ],
  },
  {
    id: "wyr-food-week",
    prompt: "Free food for a week or no classes for a day?",
    options: [
      {
        label: "Free food for a week",
        phrase: "a week of free food",
        leans: ["Food", "Food hunt", "Cooking", "Canteen date"],
        starter: "First thing you'd order in the free-food week?",
      },
      {
        label: "No classes for a day",
        phrase: "a day off classes",
        leans: ["Always exploring", "Travel", "Spontaneous", "Hiking"],
        starter: "Okay, a free day. What's the plan?",
      },
    ],
  },
  {
    id: "wyr-date",
    prompt: "Canteen date or coffee date?",
    options: [
      {
        label: "Canteen date",
        phrase: "a canteen date",
        leans: ["Canteen date", "Food", "Social", "Funny"],
        starter: "What are we ordering at the canteen?",
      },
      {
        label: "Coffee date",
        phrase: "a coffee date",
        leans: ["Coffee", "Coffee & conversation", "Café & conversations", "Calm"],
        starter: "Coffee order. Go.",
      },
    ],
  },
  {
    id: "wyr-fest",
    prompt: "College fest or a quiet evening?",
    options: [
      {
        label: "College fest",
        phrase: "the college fest",
        leans: ["Clubs & events", "Dance", "Social", "Campus event"],
        starter: "Which fest event are you never missing?",
      },
      {
        label: "Quiet evening",
        phrase: "a quiet evening",
        leans: ["Introverted", "Calm", "Books", "Hostel chill"],
        starter: "What does a perfect quiet evening look like for you?",
      },
    ],
  },
  {
    id: "wyr-trip",
    prompt: "A study break or a full-day trip?",
    options: [
      {
        label: "Study break",
        phrase: "a study break",
        leans: ["Library regular", "Ambitious", "Coffee", "Study together"],
        starter: "Best study-break snack?",
      },
      {
        label: "Full-day trip",
        phrase: "a full-day trip",
        leans: ["Travel", "Adventurous", "Hiking", "Always exploring"],
        starter: "Where are we going on the day trip?",
      },
    ],
  },
  {
    id: "wyr-group",
    prompt: "Lead the group project or quietly save it at 2 AM?",
    options: [
      {
        label: "Lead it",
        phrase: "leading the project",
        leans: ["Ambitious", "Competitive", "Startups", "Entrepreneurship"],
        starter: "Okay, leader. What's your style?",
      },
      {
        label: "Save it at 2 AM",
        phrase: "the 2 AM save",
        leans: ["Labs & late nights", "Coding", "Introverted", "Thoughtful"],
        starter: "Tell me about the greatest 2 AM save of your life.",
      },
    ],
  },
  {
    id: "wyr-room",
    prompt: "A hostel room with a view or one right next to the canteen?",
    options: [
      {
        label: "Room with a view",
        phrase: "the room with a view",
        leans: ["Photography", "Nature", "Calm", "Art"],
        starter: "What would you want to see from your window?",
      },
      {
        label: "Next to the canteen",
        phrase: "the room next to the canteen",
        leans: ["Food", "Food hunt", "Social", "Canteen date"],
        starter: "Midnight canteen run: what's the order?",
      },
    ],
  },
];

/** Questions per Would You Rather session. */
export const WOULD_YOU_RATHER_ROUNDS = 4;

/** The profile answers Guess Me asks about. */
export type GuessMeField = "firstHangout" | "campusRhythm" | "vibes" | "interests" | "intention";

export interface GuessMeQuestion {
  id: string;
  field: GuessMeField;
  /** "{name}" is replaced with the partner's name. */
  prompt: string;
  /** Everything the answer could be; wrong options are drawn from here. */
  pool: readonly string[];
}

export const GUESS_ME_QUESTIONS: readonly GuessMeQuestion[] = [
  {
    id: "gm-hangout",
    field: "firstHangout",
    prompt: "What would {name} pick for a first hangout?",
    pool: HANGOUTS,
  },
  {
    id: "gm-rhythm",
    field: "campusRhythm",
    prompt: "Which part of campus life is most {name}?",
    pool: CAMPUS_RHYTHMS,
  },
  { id: "gm-vibe", field: "vibes", prompt: "Which vibe did {name} pick?", pool: ONBOARDING_VIBES },
  {
    id: "gm-interest",
    field: "interests",
    prompt: "What's {name} into?",
    pool: ONBOARDING_INTERESTS,
  },
  {
    id: "gm-intention",
    field: "intention",
    prompt: "What brings {name} to Campus Crush?",
    pool: INTENTS.map((intent) => intent.label),
  },
];

/** Questions per Guess Me session, and options per question. */
export const GUESS_ME_ROUNDS = 3;
export const GUESS_ME_OPTIONS = 4;

/** Used when a partner has no Two Truths script of their own. */
export const FALLBACK_TWO_TRUTHS = {
  statements: [
    "I've fallen asleep in the library at least once.",
    "I've never had canteen chai.",
    "I once got lost on my way to my own classroom.",
  ],
  lieIndex: 1,
} as const;

// ------------------------------------------------------------ Campus room

export interface BingoItem {
  id: string;
  text: string;
  /** Opener when both of you have done it. */
  starter: string;
  /** Profile answers that make someone likely to have done it (the mock partner uses them). */
  leans: readonly string[];
}

export const CAMPUS_BINGO: readonly BingoItem[] = [
  {
    id: "bingo-chai",
    text: "Had chai after 10 PM",
    starter: "Where's the best late-night chai around here?",
    leans: ["Labs & late nights", "Hostel chill", "Café & conversations", "Chill", "Coffee"],
  },
  {
    id: "bingo-library",
    text: "Stayed in the library way too long",
    starter: "Longest library session? Be honest.",
    leans: ["Library regular", "Books", "Ambitious", "Thoughtful"],
  },
  {
    id: "bingo-fest",
    text: "Went to the college fest",
    starter: "Okay, what happened at the fest?",
    leans: ["Clubs & events", "Dance", "Social", "Campus event", "Music"],
  },
  {
    id: "bingo-missed",
    text: "Missed a morning class",
    starter: "What was worth missing it for?",
    leans: ["Hostel chill", "Chill", "Gaming", "Spontaneous", "Funny"],
  },
  {
    id: "bingo-allnighter",
    text: "Pulled an all-nighter",
    starter: "What was the all-nighter for?",
    leans: ["Labs & late nights", "Coding", "Ambitious", "Music production", "Photography"],
  },
  {
    id: "bingo-lost",
    text: "Got lost on campus",
    starter: "Where did you end up?",
    leans: ["Always exploring", "Curious", "Spontaneous", "Adventurous"],
  },
  {
    id: "bingo-canteen",
    text: "Ate at the canteen after class",
    starter: "Canteen order. Go.",
    leans: ["Food", "Canteen date", "Social", "Food hunt", "Cooking"],
  },
  {
    id: "bingo-night-before",
    text: "Studied the night before an exam",
    starter: "Night-before survival tips?",
    leans: ["Labs & late nights", "Funny", "Chill", "Hostel chill"],
  },
  {
    id: "bingo-quiet-spot",
    text: "Found a secret quiet spot",
    starter: "Okay, where's the secret spot?",
    leans: ["Introverted", "Calm", "Nature", "Photography", "Books"],
  },
];

/** Campus Memories: prompts only people from the same campus can really answer. */
export const CAMPUS_MEMORY_PROMPTS: readonly OurQuestion[] = [
  {
    id: "cm-never-forget",
    text: "What's one campus moment you'll never forget?",
    starter: "Okay, I need the full story.",
  },
  {
    id: "cm-first-day",
    text: "Where would you take someone on their first day here?",
    starter: "Take me there sometime?",
  },
  {
    id: "cm-survival",
    text: "What's your first-year survival story?",
    starter: "How did you get through that?",
  },
  {
    id: "cm-snack",
    text: "What's the best snack on campus, and where do you get it?",
    starter: "Okay, we're getting that together.",
  },
  {
    id: "cm-chaos",
    text: "What's the most chaotic college moment you've been part of?",
    starter: "Wait, how did that even happen?",
  },
];
