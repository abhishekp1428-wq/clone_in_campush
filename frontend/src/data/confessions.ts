// The confessions wall as it looks before anyone on this device has posted.
// First person, campus life, nobody named or described — the same standard the
// composer asks of everyone. Authors are campus handles, not the students in
// Discover, so nothing here can be traced to a card.

export interface ConfessionSeed {
  id: string;
  username: string;
  text: string;
  /** How long before the wall was first opened it was posted. */
  hoursAgo: number;
  /** Loves from other people. */
  loves: number;
}

export const CONFESSION_SEEDS: readonly ConfessionSeed[] = [
  {
    id: "cf-chai",
    username: "chai.at.7.45",
    hoursAgo: 1,
    loves: 38,
    text: "I only make it to the 8am lecture because the chai stall outside opens at 7:45. Attendance: 100%. Learning: debatable.",
  },
  {
    id: "cf-canteen",
    username: "backbencher.b",
    hoursAgo: 3,
    loves: 64,
    text: "Still haven't found the courage to say hi to someone I see at the canteen every single day. Maybe this app is my sign.",
  },
  {
    id: "cf-terrace",
    username: "terrace.sunsets",
    hoursAgo: 5,
    loves: 91,
    text: "The sunset from the old block's terrace is the most underrated thing on this campus. Go before exams take it away from you.",
  },
  {
    id: "cf-deadline",
    username: "lab.rat.24",
    hoursAgo: 8,
    loves: 23,
    text: "Submitted my project at 3:58am, two minutes before the deadline. It worked. I still don't know why it worked.",
  },
  {
    id: "cf-paneer",
    username: "mess.paneer.fan",
    hoursAgo: 12,
    loves: 47,
    text: "Sunday's mess paneer is the only thing getting me through Monday's lab. I have planned my entire week around it.",
  },
  {
    id: "cf-club",
    username: "quiet.in.row.3",
    hoursAgo: 20,
    loves: 56,
    text: "I joined the photography club for the photos and stayed for the people. Please don't tell them, I'd never live it down.",
  },
  {
    id: "cf-jokes",
    username: "not.a.morning.person",
    hoursAgo: 26,
    loves: 29,
    text: "I laugh at my own jokes in the group chat before I send them. Every. Single. Time.",
  },
  {
    id: "cf-library",
    username: "library.window.seat",
    hoursAgo: 34,
    loves: 72,
    text: "When the library AC gives up, I pretend I'm reading in a café in Paris in July. It helps. A little.",
  },
  {
    id: "cf-first-sem",
    username: "first.sem.feels",
    hoursAgo: 48,
    loves: 85,
    text: "First-semester confession: I was scared nobody would talk to me here. Then someone asked to borrow a pen, and we've been friends ever since.",
  },
  {
    id: "cf-long-way",
    username: "long.way.round",
    hoursAgo: 60,
    loves: 41,
    text: "Four years in and I still take the long way past the ground in the evening, just to hear the hostel cricket commentary.",
  },
  {
    id: "cf-hoodie",
    username: "hoodie.in.may",
    hoursAgo: 75,
    loves: 18,
    text: "I wear a hoodie in May because the lecture halls are freezing, and I refuse to be defeated by an air conditioner.",
  },
  {
    id: "cf-fest",
    username: "fest.volunteer",
    hoursAgo: 96,
    loves: 33,
    text: "Volunteered at the fest for the free T-shirt. Ended up running the stage. Best week of college so far.",
  },
];

/** Handles already on the wall; nobody else can sign up as them. */
export const CONFESSION_AUTHORS: readonly string[] = [
  ...new Set(CONFESSION_SEEDS.map((seed) => seed.username)),
];
