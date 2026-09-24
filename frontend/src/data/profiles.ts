// Fictional students shown in Discover. Every field uses the onboarding answer
// vocabulary, so shared context compares like with like. The set is deliberately
// varied: some share interests with most viewers, some a year, a program or a
// hangout idea, and a few share very little. Seven already like the viewer, so
// liking them creates a match.
import { CAMPUS_CITY, COLLEGE_NAME } from "@/config/campus";
import type {
  CampusLocation,
  CampusRhythm,
  Hangout,
  OnboardingInterest,
  OnboardingVibe,
  Program,
  Year,
} from "@/config/onboarding";
import type { DiscoveryProfile, IntentId, Prompt } from "@/types";
import { facePhoto, lifestylePhoto } from "./demoPhotos";

/**
 * Authoring shape. Literal types make a typo in any answer fail compilation;
 * photos come from `faceImage` (main photo) plus `lifestyleSeeds`.
 * `faceImage` is a pravatar.cc image number: pick one whose person plausibly
 * is this student (their gender, college age), and never one already used by
 * another student or by the demo photo pools in demoPhotos.ts.
 */
interface ProfileSeed {
  id: string;
  name: string;
  username: string;
  age: number;
  gender: DiscoveryProfile["gender"];
  program: Program;
  year: Year;
  bio: string;
  prompts: [Prompt, Prompt];
  interests: OnboardingInterest[];
  vibes: OnboardingVibe[];
  campusRhythm: CampusRhythm[];
  intention: IntentId;
  campusLocation: CampusLocation;
  firstHangout: Hangout[];
  verified: boolean;
  likesUser: boolean;
  faceImage: number;
  lifestyleSeeds: number[];
}

function defineProfile({
  faceImage,
  lifestyleSeeds,
  ...seed
}: ProfileSeed): DiscoveryProfile {
  return {
    ...seed,
    college: COLLEGE_NAME,
    city: CAMPUS_CITY,
    prompts: [...seed.prompts],
    photos: [
      facePhoto(faceImage),
      ...lifestyleSeeds.map((n) => lifestylePhoto(`${seed.id}-${n}`)),
    ],
  };
}

export const PROFILES: readonly DiscoveryProfile[] = [
  defineProfile({
    id: "cc-aarushi",
    name: "Aarushi",
    username: "aarushi",
    age: 20,
    gender: "woman",
    program: "Mathematics & Computing",
    year: "2nd year",
    bio: "I can turn a 10-minute chai break into a two-hour conversation.",
    prompts: [
      {
        q: "One thing I'll never say no to…",
        a: "Canteen chai when it's raining. Non-negotiable.",
      },
      {
        q: "I'm surprisingly good at…",
        a: "Solving a Rubik's cube while pretending I'm not showing off.",
      },
    ],
    interests: ["Photography", "Coffee", "Music", "Books", "Travel"],
    vibes: ["Curious", "Thoughtful"],
    campusRhythm: ["Café & conversations", "Library regular"],
    intention: "something_real",
    campusLocation: "Hostel",
    firstHangout: ["Coffee & conversation", "Campus walk"],
    verified: true,
    likesUser: true,
    faceImage: 5,
    lifestyleSeeds: [1, 2, 3],
  }),
  defineProfile({
    id: "cc-kabir",
    name: "Kabir",
    username: "kabir.builds",
    age: 21,
    gender: "man",
    program: "Computer Science",
    year: "3rd year",
    bio: "Hackathon regular. I'll debug your code and your playlist, in that order.",
    prompts: [
      {
        q: "You should message me if…",
        a: "You know a night-canteen order better than egg bhurji. I'm open to being wrong.",
      },
      {
        q: "One thing I could talk about for hours…",
        a: "Why the best ideas always show up at 3am on the last night of a hackathon.",
      },
    ],
    interests: ["Coding", "Music production", "Startups", "Gaming", "Coffee"],
    vibes: ["Ambitious", "Funny"],
    campusRhythm: ["Labs & late nights", "Clubs & events"],
    intention: "talking_stage",
    campusLocation: "Hostel",
    firstHangout: ["Food hunt", "Campus event"],
    verified: true,
    likesUser: true,
    faceImage: 12,
    lifestyleSeeds: [1, 2],
  }),
  defineProfile({
    id: "cc-meher",
    name: "Meher",
    username: "meher.sketches",
    age: 19,
    gender: "woman",
    program: "Electronics",
    year: "1st year",
    bio: "New to campus and already have strong opinions about the best sunset spot.",
    prompts: [
      {
        q: "My ideal Sunday is…",
        a: "A sketchbook, a long walk, and a sunset I pretend I'm not photographing.",
      },
      {
        q: "My most harmless obsession is…",
        a: "Collecting stickers for a laptop I'm too scared to cover.",
      },
    ],
    interests: ["Art", "Design", "Photography", "Nature", "Music"],
    vibes: ["Creative", "Calm"],
    campusRhythm: ["Music & creative stuff", "Always exploring"],
    intention: "friends_first",
    campusLocation: "Day scholar",
    firstHangout: ["Sunset & talk", "Campus walk"],
    verified: true,
    likesUser: true,
    faceImage: 32,
    lifestyleSeeds: [1, 2, 3],
  }),
  defineProfile({
    id: "cc-vihaan",
    name: "Vihaan",
    username: "vihaan.kicks",
    age: 22,
    gender: "man",
    program: "Mechanical",
    year: "4th year",
    bio: "Football captain by evening, unofficial chef for my entire hostel floor by night.",
    prompts: [
      {
        q: "The fastest way to win me over is…",
        a: "Come to a match and cheer louder than my own teammates.",
      },
      {
        q: "I'll always make time for…",
        a: "A late-night food run, whatever the deadline says.",
      },
    ],
    interests: ["Football", "Cooking", "Fitness", "Food", "Travel"],
    vibes: ["Social", "Competitive"],
    campusRhythm: ["Sports & fitness", "Hostel chill"],
    intention: "casual_dating",
    campusLocation: "Hostel",
    firstHangout: ["Sports / game", "Food hunt"],
    verified: true,
    likesUser: true,
    faceImage: 14,
    lifestyleSeeds: [1, 2, 3],
  }),
  defineProfile({
    id: "cc-ishita",
    name: "Ishita",
    username: "ishita.reads",
    age: 21,
    gender: "woman",
    program: "Civil",
    year: "3rd year",
    bio: "I sketch buildings in my class margins and dream up cities that don't exist yet.",
    prompts: [
      {
        q: "A random fact about me…",
        a: "I've tried every chai stall within walking distance. I ranked them, too.",
      },
      {
        q: "The best recommendation I've received…",
        a: "A book about city design that changed how I look at every street.",
      },
    ],
    interests: ["Design", "Books", "Travel", "Photography", "Coffee"],
    vibes: ["Thoughtful", "Introverted"],
    campusRhythm: ["Library regular", "Café & conversations"],
    intention: "slow_burn",
    campusLocation: "PG nearby",
    firstHangout: ["Coffee & conversation", "Study together"],
    verified: true,
    likesUser: false,
    faceImage: 47,
    lifestyleSeeds: [1, 2],
  }),
  defineProfile({
    id: "cc-rohan",
    name: "Rohan",
    username: "rohan.beats",
    age: 20,
    gender: "man",
    program: "Electrical",
    year: "2nd year",
    bio: "Guitar in the hostel, circuits in the lab, and a very strong chai opinion.",
    prompts: [
      {
        q: "One thing I'll never say no to…",
        a: "An open mic, even if I only know the chorus.",
      },
      {
        q: "I'm surprisingly good at…",
        a: "Fixing things with tape and optimism.",
      },
    ],
    interests: ["Music", "Music production", "Technology", "Movies", "Cricket"],
    vibes: ["Chill", "Funny"],
    campusRhythm: ["Music & creative stuff", "Labs & late nights"],
    intention: "just_exploring",
    campusLocation: "Day scholar",
    firstHangout: ["Watch a movie", "Canteen date"],
    verified: false,
    likesUser: false,
    faceImage: 11,
    lifestyleSeeds: [1, 2, 3],
  }),
  defineProfile({
    id: "cc-tara",
    name: "Tara",
    username: "tara.dances",
    age: 22,
    gender: "woman",
    program: "Computer Science",
    year: "4th year",
    bio: "Survived placement season. Now looking for someone to split the canteen's last samosa with.",
    prompts: [
      {
        q: "You should message me if…",
        a: "You have a podcast recommendation that isn't about productivity.",
      },
      {
        q: "I'll always make time for…",
        a: "Dance practice. Yes, even during exams.",
      },
    ],
    interests: ["Dance", "Coding", "Movies", "Food", "Travel"],
    vibes: ["Spontaneous", "Social"],
    campusRhythm: ["Clubs & events", "Café & conversations"],
    intention: "talking_stage",
    campusLocation: "Off-campus flat",
    firstHangout: ["Food hunt", "Try something new"],
    verified: true,
    likesUser: true,
    faceImage: 16,
    lifestyleSeeds: [1, 2],
  }),
  defineProfile({
    id: "cc-arnav",
    name: "Arnav",
    username: "arnav.pages",
    age: 19,
    gender: "man",
    program: "Mathematics & Computing",
    year: "1st year",
    bio: "Chess club, astronomy nights, and an unreasonable love for a good proof.",
    prompts: [
      {
        q: "A random fact about me…",
        a: "I can name every constellation you can see from the hostel roof.",
      },
      {
        q: "One thing I could talk about for hours…",
        a: "Why maths is secretly the most creative subject on campus.",
      },
    ],
    interests: ["Books", "Coding", "Nature", "Photography", "Anime"],
    vibes: ["Curious", "Introverted"],
    campusRhythm: ["Library regular", "Always exploring"],
    intention: "study_buddy_maybe_more",
    campusLocation: "Hostel",
    firstHangout: ["Sunset & talk", "Study together"],
    verified: true,
    likesUser: true,
    faceImage: 60,
    lifestyleSeeds: [1, 2, 3],
  }),
  defineProfile({
    id: "cc-sana",
    name: "Sana",
    username: "sana.cooks",
    age: 23,
    gender: "woman",
    program: "Computer Science",
    year: "Postgraduate",
    bio: "M.Tech, mentor to three juniors, and the reason our lab has fairy lights.",
    prompts: [
      {
        q: "My ideal Sunday is…",
        a: "Brunch with friends and one very long phone call home.",
      },
      {
        q: "The best recommendation I've received…",
        a: "Start journaling. Five years later, I still haven't missed a week.",
      },
    ],
    interests: ["Books", "Cooking", "Art", "Travel", "Music"],
    vibes: ["Calm", "Thoughtful"],
    campusRhythm: ["Labs & late nights", "Hostel chill"],
    intention: "something_real",
    campusLocation: "PG nearby",
    firstHangout: ["Coffee & conversation", "Sunset & talk"],
    verified: true,
    likesUser: false,
    faceImage: 45,
    lifestyleSeeds: [1, 2, 3],
  }),
  defineProfile({
    id: "cc-dev",
    name: "Dev",
    username: "dev.plays",
    age: 20,
    gender: "man",
    program: "Electronics",
    year: "2nd year",
    bio: "Robotics club by day, anime marathons by night. Balance, basically.",
    prompts: [
      {
        q: "My most harmless obsession is…",
        a: "Building tiny robots that do absolutely nothing useful.",
      },
      {
        q: "The fastest way to win me over is…",
        a: "Recommend an anime I haven't seen. Good luck.",
      },
    ],
    interests: ["Anime", "Technology", "Gaming", "Coding", "Movies"],
    vibes: ["Funny", "Chill"],
    campusRhythm: ["Clubs & events", "Labs & late nights"],
    intention: "friends_first",
    campusLocation: "Hostel",
    firstHangout: ["Watch a movie", "Campus event"],
    verified: true,
    likesUser: false,
    faceImage: 8,
    lifestyleSeeds: [1, 2],
  }),
  defineProfile({
    id: "cc-naina",
    name: "Naina",
    username: "naina.moves",
    age: 20,
    gender: "woman",
    program: "Mechanical",
    year: "2nd year",
    bio: "Badminton at 6am, thermodynamics by 9, and a very serious playlist for both.",
    prompts: [
      {
        q: "One thing I'll never say no to…",
        a: "A 6am badminton match. I will win, politely.",
      },
      {
        q: "I'll always make time for…",
        a: "Calling my grandmother every Sunday.",
      },
    ],
    interests: ["Fitness", "Music", "Travel", "Food", "Photography"],
    vibes: ["Adventurous", "Competitive"],
    campusRhythm: ["Sports & fitness", "Always exploring"],
    intention: "slow_burn",
    campusLocation: "Day scholar",
    firstHangout: ["Sports / game", "Campus walk"],
    verified: true,
    likesUser: true,
    faceImage: 26,
    lifestyleSeeds: [1, 2, 3],
  }),
  defineProfile({
    id: "cc-yash",
    name: "Yash",
    username: "yash.trails",
    age: 21,
    gender: "man",
    program: "Civil",
    year: "3rd year",
    bio: "I trek every semester break. Currently planning the next one. You could come.",
    prompts: [
      {
        q: "My ideal Sunday is…",
        a: "A sunrise trek and parathas at a dhaba on the way back.",
      },
      {
        q: "A random fact about me…",
        a: "I've camped in the rain four times. By choice.",
      },
    ],
    interests: ["Hiking", "Travel", "Photography", "Nature", "Fitness"],
    vibes: ["Adventurous", "Spontaneous"],
    campusRhythm: ["Always exploring", "Sports & fitness"],
    intention: "casual_dating",
    campusLocation: "Off-campus flat",
    firstHangout: ["Try something new", "Campus walk"],
    verified: false,
    likesUser: false,
    faceImage: 53,
    lifestyleSeeds: [1, 2, 3],
  }),
  defineProfile({
    id: "cc-riya",
    name: "Riya",
    username: "riya.onstage",
    age: 19,
    gender: "woman",
    program: "Electrical",
    year: "1st year",
    bio: "Debate society, theatre club, and I will absolutely argue with you about movies.",
    prompts: [
      {
        q: "You should message me if…",
        a: "You think the book is always better. Let's argue.",
      },
      {
        q: "My most harmless obsession is…",
        a: "Rewatching the same three comfort shows on a loop.",
      },
    ],
    interests: ["Theatre", "Movies", "Books", "Fashion", "Dance"],
    vibes: ["Social", "Funny"],
    campusRhythm: ["Clubs & events", "Café & conversations"],
    intention: "open_to_seeing_where_it_goes",
    campusLocation: "Hostel",
    firstHangout: ["Campus event", "Watch a movie"],
    verified: true,
    likesUser: false,
    faceImage: 28,
    lifestyleSeeds: [1, 2],
  }),
  defineProfile({
    id: "cc-aditya",
    name: "Aditya",
    username: "aditya.brews",
    age: 22,
    gender: "man",
    program: "Computer Science",
    year: "4th year",
    bio: "Building a startup from my hostel room. Also a surprisingly decent cook.",
    prompts: [
      {
        q: "I'm surprisingly good at…",
        a: "Making dal that tastes like home. Ask anyone on my floor.",
      },
      {
        q: "One thing I could talk about for hours…",
        a: "Tiny businesses that do one thing really, really well.",
      },
    ],
    interests: ["Startups", "Entrepreneurship", "Cooking", "Coffee", "Books"],
    vibes: ["Ambitious", "Thoughtful"],
    campusRhythm: ["Café & conversations", "Labs & late nights"],
    intention: "something_real",
    campusLocation: "PG nearby",
    firstHangout: ["Coffee & conversation", "Food hunt"],
    verified: true,
    likesUser: false,
    faceImage: 59,
    lifestyleSeeds: [1, 2, 3],
  }),
];
