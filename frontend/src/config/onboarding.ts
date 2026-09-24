// Central configuration for the onboarding questions. All question content lives
// here so the flow can be retuned without touching UI.
import type {
  IdentityValue,
  IntentId,
  OnboardingMultiSelectField,
  OnboardingStep,
  OnboardingStepKey,
  RedFlagId,
} from "@/types";

export const STEPS = [
  {
    key: "name",
    title: "What should people call you?",
    support: "Your name is what people see; your username is how they find you.",
  },
  {
    key: "dob",
    title: "When were you born?",
    support: "We use this to show your age. Your exact birthday stays private.",
  },
  {
    key: "gender",
    title: "How do you identify?",
    support: "Choose what feels right for you.",
  },
  {
    key: "study",
    title: "Where are you in college?",
    support: "Your campus, course and year — the common ground people look for.",
  },
  {
    key: "based",
    title: "Where are you based?",
    support: "Your city — and, if you'd like to say, where you stay around campus.",
  },
  {
    key: "intention",
    title: "What brings you here?",
    support: "Pick what feels closest right now. No pressure, no perfect answer.",
  },
  {
    key: "interests",
    title: "What are you into?",
    support: "Pick 3–8 things that feel like you.",
  },
  { key: "vibes", title: "What's your vibe?", support: "Pick up to 3." },
  {
    key: "rhythm",
    title: "What's your campus rhythm?",
    support: "Pick the parts of campus life that feel most like you.",
  },
  {
    key: "redFlags",
    title: "What's a red flag for you?",
    support: "Everyone has a few. Pick the things that don't work for you.",
  },
  {
    key: "hangout",
    title: "What would make a great first hangout?",
    support: "Pick up to 2.",
  },
  {
    key: "prompt1",
    title: "Say something people can start a conversation with.",
    support: "Choose one, then tell your version.",
  },
  {
    key: "prompt2",
    title: "One more thing worth knowing.",
    support: "Pick a different one — another side of you.",
  },
  {
    key: "photos",
    title: "Show us your world.",
    support:
      "Add 2–6 photos. Your first photo will be your main profile photo.",
  },
  {
    key: "bio",
    title: "Tell people something they'll remember.",
    support: "Keep it short. Give them something to reply to.",
  },
  {
    key: "preview",
    title: "Here's how you'll appear on Campus Crush.",
    support: "This is what other students will see.",
  },
] as const satisfies readonly OnboardingStep[];

export const TOTAL_STEPS = STEPS.length;

export function stepIndexOf(key: OnboardingStepKey): number {
  return STEPS.findIndex((step) => step.key === key);
}

/** Answering these steps plays a chapter transition before the next question. */
export const CHAPTER_BREAKS = [
  { after: "based", text: "Now let's make it feel like you." },
  { after: "hangout", text: "Now give people something to remember." },
] as const satisfies readonly { after: OnboardingStepKey; text: string }[];

/** Rows of the preview's "Edit your profile" sheet, each jumping to a question. */
export const EDIT_SECTIONS = [
  { label: "Name & username", step: "name" },
  { label: "Birthday", step: "dob" },
  { label: "Identity", step: "gender" },
  { label: "College & course", step: "study" },
  { label: "Where you're based", step: "based" },
  { label: "What brings you here", step: "intention" },
  { label: "Interests", step: "interests" },
  { label: "Vibe", step: "vibes" },
  { label: "Campus rhythm", step: "rhythm" },
  { label: "Red flags · only you see these", step: "redFlags" },
  { label: "First hangout", step: "hangout" },
  { label: "Prompts", step: "prompt1" },
  { label: "Photos", step: "photos" },
  { label: "Bio", step: "bio" },
] as const satisfies readonly { label: string; step: OnboardingStepKey }[];

export const IDENTITIES: readonly { value: IdentityValue; label: string }[] = [
  { value: "woman", label: "Woman" },
  { value: "man", label: "Man" },
  { value: "non-binary", label: "Non-binary" },
  { value: "self-describe", label: "Prefer to self-describe" },
  { value: "private", label: "Prefer not to say" },
];

// The current college's programs — swap here when targeting another campus.
export const PROGRAMS = [
  "Mathematics & Computing",
  "Computer Science",
  "Electronics",
  "Electrical",
  "Mechanical",
  "Civil",
  "Other",
] as const;
export type Program = (typeof PROGRAMS)[number];

export const YEARS = [
  "1st year",
  "2nd year",
  "3rd year",
  "4th year",
  "Postgraduate",
] as const;
export type Year = (typeof YEARS)[number];

/** Semesters, as stored and shown ("Semester 3"). */
export const SEMESTERS: readonly string[] = Array.from(
  { length: 10 },
  (_, i) => `Semester ${i + 1}`,
);

/** The two semesters a year covers; postgraduate and typed-in years get more. */
const SEMESTERS_BY_YEAR: Readonly<Partial<Record<string, readonly number[]>>> = {
  "1st year": [1, 2],
  "2nd year": [3, 4],
  "3rd year": [5, 6],
  "4th year": [7, 8],
  Postgraduate: [1, 2, 3, 4],
};

/**
 * The semesters worth offering for a year. Narrowing the list is the whole
 * point: a 2nd-year student picks between two chips, not ten.
 */
export function semestersForYear(year: string): readonly string[] {
  const numbers = SEMESTERS_BY_YEAR[year];
  if (!numbers) return SEMESTERS;
  return numbers.map((n) => `Semester ${n}`);
}

/** Years left after the current one, by where someone is in a 4-year course. */
const YEARS_REMAINING: Readonly<Partial<Record<string, number>>> = {
  "1st year": 4,
  "2nd year": 3,
  "3rd year": 2,
  "4th year": 1,
  Postgraduate: 2,
};

/** How many graduation years to offer, starting from this one. */
const GRADUATION_YEAR_COUNT = 7;

/** This year and the next few, as strings. */
export function graduationYearOptions(now = new Date()): string[] {
  const start = now.getFullYear();
  return Array.from({ length: GRADUATION_YEAR_COUNT }, (_, i) => String(start + i));
}

/** The year we pre-select from someone's year of study, or "" if we can't tell. */
export function suggestedGraduationYear(year: string, now = new Date()): string {
  const remaining = YEARS_REMAINING[year];
  return remaining === undefined ? "" : String(now.getFullYear() + remaining);
}

/** Where someone lives relative to campus. "Add your own" covers the rest. */
export const CAMPUS_LOCATIONS = [
  "Hostel",
  "PG nearby",
  "Day scholar",
  "Off-campus flat",
] as const;
export type CampusLocation = (typeof CAMPUS_LOCATIONS)[number];

interface IntentCopy {
  label: string;
  sub: string;
  /** Said when two people chose it: "You're both up for a slow burn." */
  together: string;
}

/**
 * "What brings you here?" The order runs from clearer to more open-ended; it's
 * not a ranking, and every card looks the same until it's chosen.
 */
export const INTENT_ORDER: readonly IntentId[] = [
  "something_real",
  "slow_burn",
  "talking_stage",
  "friends_first",
  "study_buddy_maybe_more",
  "casual_dating",
  "open_to_seeing_where_it_goes",
  "just_exploring",
];

/** Every intent's words. A `Record`, so an id without copy fails to compile. */
const INTENT_COPY: Readonly<Record<IntentId, IntentCopy>> = {
  something_real: {
    label: "Something real",
    sub: "Looking for a genuine connection with long-term potential.",
    together: "You're both here for something real.",
  },
  slow_burn: {
    label: "Slow burn",
    sub: "Take it slow and let something real build.",
    together: "You're both up for a slow burn.",
  },
  talking_stage: {
    label: "Talking stage",
    sub: "Talk, flirt, vibe, and see where it goes.",
    together: "You're both up for the talking stage.",
  },
  friends_first: {
    label: "Friends first",
    sub: "Start with a friendship and let the chemistry decide.",
    together: "You'd both start as friends first.",
  },
  study_buddy_maybe_more: {
    label: "Study buddy → maybe more",
    sub: "Classes, coffee, conversations — see what happens.",
    together: "You're both open to study buddy → maybe more.",
  },
  casual_dating: {
    label: "Casual dating",
    sub: "Fun dates, spontaneous plans, and low pressure.",
    together: "You're both keeping it casual.",
  },
  open_to_seeing_where_it_goes: {
    label: "Open to seeing where it goes",
    sub: "No fixed expectations — just meet someone interesting.",
    together: "You're both open to seeing where it goes.",
  },
  just_exploring: {
    label: "Just exploring",
    sub: "Curious, open-minded, and figuring things out.",
    together: "You're both just exploring.",
  },
};

export const INTENTS: readonly ({ id: IntentId } & IntentCopy)[] = INTENT_ORDER.map((id) => ({
  id,
  ...INTENT_COPY[id],
}));

export function intentCopy(id: IntentId): IntentCopy {
  return INTENT_COPY[id];
}

/** The "Say it your way" field on "What brings you here?". */
export const CUSTOM_INTENT_COPY = {
  trigger: "Something else? Say it your way",
  title: "Say it your way",
  /** Shown as the card's title once they've written one. */
  chosenTitle: "Something else",
  placeholder: "e.g. Looking for someone who wants to take things slow.",
} as const;

interface RedFlagCopy {
  label: string;
  sub: string;
}

/** Behaviour, not identity: nothing here is about who someone is. */
export const RED_FLAG_ORDER: readonly RedFlagId[] = [
  "doesnt_respect_boundaries",
  "hot_and_cold",
  "never_takes_accountability",
  "one_sided_effort",
  "too_controlling",
  "puts_others_down",
  "flaky",
  "constant_negativity",
  "small_lies",
  "rushes_everything",
];

const RED_FLAG_COPY: Readonly<Record<RedFlagId, RedFlagCopy>> = {
  doesnt_respect_boundaries: {
    label: "Doesn't respect boundaries",
    sub: "Keeps pushing after you've said no.",
  },
  hot_and_cold: { label: "Hot & cold", sub: "Inconsistent one day, distant the next." },
  never_takes_accountability: {
    label: "Never takes accountability",
    sub: "Everything is always someone else's fault.",
  },
  one_sided_effort: {
    label: "One-sided effort",
    sub: "You feel like you're the only one trying.",
  },
  too_controlling: {
    label: "Too controlling",
    sub: "Wants to decide what you do or who you see.",
  },
  puts_others_down: {
    label: "Always puts others down",
    sub: "Makes fun of people to feel bigger.",
  },
  flaky: { label: "Flaky", sub: "Cancels plans without caring about your time." },
  constant_negativity: {
    label: "Constant negativity",
    sub: "Every conversation becomes a complaint.",
  },
  small_lies: {
    label: "Lies about small things",
    sub: "Trust gets harder when honesty isn't there.",
  },
  rushes_everything: { label: "Rushes everything", sub: "Wants too much, too soon." },
};

export const RED_FLAGS: readonly ({ id: RedFlagId } & RedFlagCopy)[] = RED_FLAG_ORDER.map(
  (id) => ({ id, ...RED_FLAG_COPY[id] }),
);

/** Red flags to continue, and at most (a written one counts too). */
export const RED_FLAG_LIMITS = { min: 1, max: 5 } as const;

/** The "Something else?" field on the red flags step. */
export const CUSTOM_RED_FLAG_COPY = {
  trigger: "Something else?",
  title: "Something else?",
  support: "Tell us in your own words.",
  chosenTitle: "Something else",
  placeholder: "e.g. Disappearing for days without saying anything.",
} as const;

export const ONBOARDING_INTERESTS = [
  "Music",
  "Travel",
  "Fitness",
  "Movies",
  "Gaming",
  "Books",
  "Food",
  "Photography",
  "Technology",
  "Startups",
  "Art",
  "Fashion",
  "Cricket",
  "Football",
  "Coffee",
  "Cooking",
  "Anime",
  "Dance",
  "Design",
  "Coding",
  "Entrepreneurship",
  "Hiking",
  "Music production",
  "Theatre",
  "Nature",
] as const;
export type OnboardingInterest = (typeof ONBOARDING_INTERESTS)[number];

export const ONBOARDING_VIBES = [
  "Calm",
  "Curious",
  "Funny",
  "Adventurous",
  "Ambitious",
  "Creative",
  "Introverted",
  "Social",
  "Spontaneous",
  "Thoughtful",
  "Chill",
  "Competitive",
] as const;
export type OnboardingVibe = (typeof ONBOARDING_VIBES)[number];

export const CAMPUS_RHYTHMS = [
  "Café & conversations",
  "Library regular",
  "Sports & fitness",
  "Clubs & events",
  "Labs & late nights",
  "Music & creative stuff",
  "Hostel chill",
  "Always exploring",
] as const;
export type CampusRhythm = (typeof CAMPUS_RHYTHMS)[number];

export const HANGOUTS = [
  "Coffee & conversation",
  "Campus walk",
  "Canteen date",
  "Study together",
  "Watch a movie",
  "Try something new",
  "Campus event",
  "Food hunt",
  "Sports / game",
  "Sunset & talk",
] as const;
export type Hangout = (typeof HANGOUTS)[number];

export type MultiSelectStepKey = "interests" | "vibes" | "rhythm" | "hangout";

export interface MultiSelectStepConfig {
  field: OnboardingMultiSelectField;
  options: readonly string[];
  /** Selections needed to continue. */
  min: number;
  max: number;
  /** Hint shown while nothing is selected. */
  emptyHint: string;
}

export const MULTI_SELECT_STEPS: Readonly<
  Record<MultiSelectStepKey, MultiSelectStepConfig>
> = {
  interests: {
    field: "interests",
    options: ONBOARDING_INTERESTS,
    min: 3,
    max: 8,
    emptyHint: "Pick a few things you're into.",
  },
  vibes: {
    field: "vibes",
    options: ONBOARDING_VIBES,
    min: 1,
    max: 3,
    emptyHint: "Pick what feels like you.",
  },
  rhythm: {
    field: "campusRhythm",
    options: CAMPUS_RHYTHMS,
    min: 1,
    max: 3,
    emptyHint: "Pick your parts of campus.",
  },
  hangout: {
    field: "firstHangout",
    options: HANGOUTS,
    min: 1,
    max: 2,
    emptyHint: "Pick at least one.",
  },
};

export function isMultiSelectStep(
  key: OnboardingStepKey,
): key is MultiSelectStepKey {
  return Object.hasOwn(MULTI_SELECT_STEPS, key);
}

export const PROMPT_SET_1 = [
  "My ideal Sunday is…",
  "The fastest way to win me over is…",
  "One thing I'll never say no to…",
  "You should message me if…",
  "A random fact about me…",
] as const;

export const PROMPT_SET_2 = [
  "I'm surprisingly good at…",
  "I'll always make time for…",
  "The best recommendation I've received…",
  "My most harmless obsession is…",
  "One thing I could talk about for hours…",
] as const;

type OnboardingPromptText =
  | (typeof PROMPT_SET_1)[number]
  | (typeof PROMPT_SET_2)[number];

// `satisfies` makes the compiler insist on a placeholder for every prompt.
const PROMPT_PLACEHOLDERS = {
  "My ideal Sunday is…": "Coffee, a long walk, and absolutely no plans.",
  "The fastest way to win me over is…":
    "Good music recommendations and better snacks.",
  "One thing I'll never say no to…": "Street food at 11pm. Obviously.",
  "You should message me if…":
    "You have strong opinions about the best spot on campus.",
  "A random fact about me…":
    "I've watched Interstellar more times than I'll admit.",
  "I'm surprisingly good at…":
    "Remembering birthdays. Terrible at karaoke though.",
  "I'll always make time for…": "A long conversation over chai.",
  "The best recommendation I've received…": "A book I finished in one sitting.",
  "My most harmless obsession is…":
    "Finding the perfect playlist for every mood.",
  "One thing I could talk about for hours…":
    "Why my department has the best fest.",
} satisfies Record<OnboardingPromptText, string>;

const placeholderLookup: Readonly<Partial<Record<string, string>>> =
  PROMPT_PLACEHOLDERS;

export function promptPlaceholder(prompt: string): string | undefined {
  return placeholderLookup[prompt];
}

/** Longest allowed answers, in characters. */
export const LIMITS = {
  selfDescription: 40,
  promptAnswer: 160,
  bio: 180,
  /** A typed-in option ("Add your own") for a chip list. */
  customOption: 30,
  /** "What brings you here?" in their own words. */
  customIntent: 100,
  /** A red flag in their own words. */
  customRedFlag: 100,
  /** A written prompt question. */
  customPrompt: 70,
  city: 40,
} as const;

/** The "Add your own" field on each step that offers one. */
export interface CustomAnswerCopy {
  /** Accessible name of the field. */
  fieldLabel: string;
  placeholder: string;
}

export const CUSTOM_ANSWER_COPY = {
  college: { fieldLabel: "Your college", placeholder: "e.g. Scindia Institute" },
  program: { fieldLabel: "Your program", placeholder: "e.g. Biotechnology" },
  year: { fieldLabel: "Your year", placeholder: "e.g. Dual degree, 5th year" },
  campusLocation: { fieldLabel: "Your campus location", placeholder: "e.g. Girls Hostel 2" },
  interests: { fieldLabel: "Your own interest", placeholder: "e.g. Chess" },
  vibes: { fieldLabel: "Your own vibe", placeholder: "e.g. Dreamy" },
  rhythm: { fieldLabel: "Your part of campus", placeholder: "e.g. Night canteen regular" },
  hangout: { fieldLabel: "Your idea for a first hangout", placeholder: "e.g. Chai at the tapri" },
  prompt: { fieldLabel: "Your own prompt", placeholder: "e.g. The song on repeat this week is…" },
} as const satisfies Record<string, CustomAnswerCopy>;

/** Profile photos: onboarding requires `min`; no profile holds more than `max`. */
export const PHOTO_LIMITS = { min: 2, max: 6 } as const;
