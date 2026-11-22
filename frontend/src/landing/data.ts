import type { SampleId } from "./art/PaperPortrait";

/** The sections the navbar and footer link to, in page order. */
export const NAV_LINKS = [
  { id: "why", label: "Why it's different" },
  { id: "duo", label: "Duo" },
  { id: "safety", label: "Safety" },
  { id: "plans", label: "Plans" },
] as const;

export interface SampleProfile {
  id: SampleId;
  name: string;
  age: number;
  /** Read aloud in place of the drawing. */
  drawing: string;
  /** In the words Discover itself uses (lib/sharedContext.ts). */
  reasons: readonly [string, string];
  prompt: { question: string; answer: string };
}

/**
 * Made-up people, used only on this page to show how a card works. They are
 * never shown in the app, which has real students or nobody.
 */
export const SAMPLE_PROFILES: readonly SampleProfile[] = [
  {
    id: "kavya",
    name: "Kavya",
    age: 20,
    drawing: "Cut-paper drawing of Kavya, a made-up student with long hair and a gold hoop earring",
    reasons: ["You both chose Campus walk", "3 shared interests"],
    prompt: { question: "My ideal Sunday is…", answer: "Chai, a long walk and absolutely no plans." },
  },
  {
    id: "arjun",
    name: "Arjun",
    age: 22,
    drawing: "Cut-paper drawing of Arjun, a made-up student with curly hair and a beard",
    reasons: ["You're both library regulars", "You both like Football"],
    prompt: { question: "I'm surprisingly good at…", answer: "Fixing cycles. Bring yours." },
  },
  {
    id: "meher",
    name: "Meher",
    age: 20,
    drawing: "Cut-paper drawing of Meher, a made-up student with her hair in a high bun",
    reasons: ["Looking for the same thing", "2 shared interests"],
    prompt: { question: "The way to my heart is…", answer: "Sketchbook, window seat, rain." },
  },
  {
    id: "harman",
    name: "Harman",
    age: 22,
    drawing: "Cut-paper drawing of Harman, a made-up student in a marigold turban with a beard",
    reasons: ["You both chose Late-night chai", "Similar campus rhythm"],
    prompt: { question: "Ask me about…", answer: "The shortest route to anywhere on campus." },
  },
  {
    id: "zoya",
    name: "Zoya",
    age: 21,
    drawing: "Cut-paper drawing of Zoya, a made-up student wearing a teal hijab",
    reasons: ["You're both into clubs & events", "You both like Movies"],
    prompt: { question: "My ideal Sunday is…", answer: "Recovering from the fest." },
  },
];

/** Real This or That questions and their starters (data/duoActivities.json). */
export const SAMPLE_ROUNDS = [
  {
    prompt: "Late-night chai or morning coffee?",
    options: [
      { label: "Late-night chai", starter: "Which chai spot is your favourite?" },
      { label: "Morning coffee", starter: "Black, or with milk and sugar?" },
    ],
    /** The sample person's own answer. */
    theirs: 0,
  },
  {
    prompt: "Movie night or campus walk?",
    options: [
      { label: "Movie night", starter: "Movie night it is. What are we watching?" },
      { label: "Campus walk", starter: "Which route are we taking?" },
    ],
    theirs: 1,
  },
] as const;
