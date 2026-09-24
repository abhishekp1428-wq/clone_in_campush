// The other side of each Duo, simulated. Only students who already like the
// viewer can match, so only they need scripts; everyone else falls back to the
// generic lines. MockDuoPartnerService turns these into timed responses.
import type { DuoRoomId } from "@/types";

/** "live" partners answer activities straight away; "later" ones answer after a while. */
export type PartnerPace = "live" | "later";

export interface PartnerScript {
  pace: PartnerPace;
  /** Written answers (Our Questions and Campus Memories), by question id. */
  answers: Readonly<Partial<Record<string, string>>>;
  /** Chat replies, used in order; the partner stops replying after the last one. */
  replies: readonly string[];
  /** Two true things and one that isn't, for Two Truths. */
  twoTruths?: { statements: readonly [string, string, string]; lieIndex: 0 | 1 | 2 };
  /** The room they invite the viewer to once the Duo gets going. */
  inviteRoom?: DuoRoomId;
  /** Rooms they'll say "not right now" to (shows the declined state). */
  declines?: readonly DuoRoomId[];
}

export const PARTNER_SCRIPTS: Readonly<Partial<Record<string, PartnerScript>>> = {
  "cc-aarushi": {
    pace: "live",
    answers: {
      "oq-small-thing": "When the canteen chai is exactly the right amount of strong. Rare, but it happens.",
      "oq-campus-spot": "The window seat on the library's top floor. Best light on campus, and nobody talks.",
      "oq-hours": "Books that made me cry, and why I'd still recommend every one of them.",
      "oq-weekend": "Sleeping in, a long walk with my camera, then chai with someone who talks as much as I do.",
      "oq-comfort": "Maggi with far too much cheese. I'm not apologising.",
      "oq-recent": "That you can be kind and still say no. Took me a while.",
      "oq-free-afternoon": "A new café, a book I've been saving, and my camera just in case the light is good.",
      "oq-excited": "I'm finally printing my photos for a small exhibition in the library. Terrified. Excited.",
      "cm-never-forget": "The first rain of my first year. The whole hostel ran out to dance in it.",
      "cm-first-day": "The library's top floor at 5pm. Golden light, total silence.",
      "cm-survival": "Surviving on canteen chai and borrowed notes for all of first semester.",
      "cm-snack": "Bread pakora from the stall by the main gate. Get it hot.",
      "cm-chaos": "A fire drill during the fest rehearsal. Nobody knew which alarm was real.",
    },
    replies: [
      "Okay, I like where this is going 😄",
      "Wait, tell me more. I'm curious now.",
      "Chai this week? I know the best spot.",
    ],
    twoTruths: {
      statements: [
        "I've pulled an all-nighter for a photography project.",
        "I don't like coffee.",
        "I've slept through an exam alarm.",
      ],
      lieIndex: 1,
    },
    inviteRoom: "music",
  },
  "cc-kabir": {
    pace: "live",
    answers: {
      "oq-small-thing": "A clean build on the first try. Happens maybe once a semester.",
      "oq-campus-spot": "The lab at 2am. Weirdly peaceful. Bring snacks.",
      "oq-hours": "Startups that failed in interesting ways.",
      "oq-weekend": "A hackathon if there's one. If not, food, friends and a very long game night.",
      "oq-comfort": "Egg bhurji from the night canteen. Nothing else comes close.",
      "oq-recent": "Shipping something small beats planning something perfect.",
      "oq-free-afternoon": "Building something useless but fun. Last time it was a chai-order bot.",
      "oq-excited": "Our team made it to the hackathon finals. I haven't slept, I'm fine.",
      "cm-never-forget": "Winning the inter-college hackathon at 6am with the whole lab cheering.",
      "cm-first-day": "The night canteen. That's where every good idea on campus starts.",
      "cm-survival": "Learning to debug with one eye open during exams.",
      "cm-snack": "Egg rolls from the night canteen. Non-negotiable.",
      "cm-chaos": "The server room flooded two hours before our demo. We demoed from a hotspot.",
    },
    replies: [
      "Ha, solid answer.",
      "Okay, you've got my attention. Go on.",
      "We should grab food once hackathon week is over.",
    ],
    twoTruths: {
      statements: [
        "I once coded for 30 hours straight.",
        "I've never lost a game of chess.",
        "My first app had exactly three users. All my cousins.",
      ],
      lieIndex: 1,
    },
    inviteRoom: "games",
    declines: ["movie"],
  },
  "cc-meher": {
    pace: "later",
    answers: {
      "oq-small-thing": "Finding a good sticker in a random shop. Tiny joy, big deal.",
      "oq-campus-spot": "The quiet steps behind the main block at sunset. Trust me on this.",
      "oq-hours": "Colour palettes. I will absolutely make you look at my Pinterest.",
      "oq-weekend": "Sketching outdoors, trying a new café, and calling my sister for an hour.",
      "oq-comfort": "Mom's rajma chawal. The hostel version doesn't count.",
      "oq-recent": "Drawing badly on purpose is how you get better.",
      "oq-free-afternoon": "Sketchbook, headphones, and the steps behind the main block.",
      "oq-excited": "I'm designing the poster for this year's fest. Top secret. Kind of.",
      "cm-never-forget": "Painting the fest backdrop until sunrise with people I'd just met.",
      "cm-first-day": "The steps behind the main block. Sunset, always.",
      "cm-survival": "Making friends by lending out my good pens.",
      "cm-snack": "Mango ice candy from the cart near the library.",
      "cm-chaos": "The paint spill before the art show. We called it an 'installation'.",
    },
    replies: [
      "Oh, I love that.",
      "Okay, now I have follow-up questions 🙈",
      "Sunset walk sometime? I'll show you my spot.",
    ],
    twoTruths: {
      statements: [
        "I've drawn a portrait of every friend I've made here.",
        "I've never missed a sunset from the main block steps this semester.",
        "I once painted a wall without permission. It's still there.",
      ],
      lieIndex: 1,
    },
    inviteRoom: "campus",
  },
  "cc-vihaan": {
    pace: "live",
    answers: {
      "oq-small-thing": "A perfect pass in football. Or a perfectly cooked omelette. Equal joy.",
      "oq-campus-spot": "The football ground in the evening. Everyone should watch one match there.",
      "oq-hours": "Football tactics. I'm sorry in advance.",
      "oq-weekend": "A match in the morning, then cooking for the whole floor at night.",
      "oq-comfort": "Paneer paratha with a lot of butter. Homemade if possible.",
      "oq-recent": "Being captain is mostly listening. Took me three seasons to figure that out.",
      "oq-free-afternoon": "A pickup game, then trying a recipe I definitely can't make yet.",
      "oq-excited": "The inter-college tournament. We might actually win this year.",
      "cm-never-forget": "Scoring in the final minute of my first inter-college match.",
      "cm-first-day": "The football ground at 6pm. You'll get it once you see it.",
      "cm-survival": "Cooking for my whole floor so they'd lend me notes.",
      "cm-snack": "Masala omelette from the hostel mess. Ask for extra chilli.",
      "cm-chaos": "The whole team missed the bus to a tournament and hitchhiked on a tractor.",
    },
    replies: [
      "Haha, fair enough.",
      "Okay, that's actually a great point.",
      "Come watch our next match. I'll make it worth it.",
    ],
    twoTruths: {
      statements: [
        "I've cooked dinner for 30 people at once.",
        "I've been captain for three seasons.",
        "I've never been shown a red card.",
      ],
      lieIndex: 2,
    },
    inviteRoom: "hangout",
    declines: ["music"],
  },
  "cc-tara": {
    pace: "live",
    answers: {
      "oq-small-thing": "When my song comes on at practice and I didn't even ask.",
      "oq-campus-spot": "Backstage at the auditorium. It's chaos and I love it.",
      "oq-hours": "Movies that should never have been remade.",
      "oq-weekend": "Dance practice, a spontaneous food trip, and zero plans after 8pm.",
      "oq-comfort": "Pani puri. Even in winter. Especially in winter.",
      "oq-recent": "A rejection email isn't a verdict. It's just an email.",
      "oq-free-afternoon": "A movie I've seen ten times and street food on the way back.",
      "oq-excited": "Our dance crew got a slot at the fest finale!",
      "cm-never-forget": "Performing at my first fest with a sprained ankle. Worth it.",
      "cm-first-day": "Backstage at the auditorium. That's where the real campus is.",
      "cm-survival": "Joining the dance club on day two. Best decision ever.",
      "cm-snack": "Pani puri outside the back gate. The uncle knows my order.",
      "cm-chaos": "The sound system died mid-performance, so the whole crowd sang the song.",
    },
    replies: [
      "Okay, you're funny. Noted.",
      "Wait, same!",
      "Food hunt this weekend? I have a list.",
    ],
    twoTruths: {
      statements: [
        "I've danced on stage with a sprained ankle.",
        "I've seen my favourite movie eleven times.",
        "I've never eaten street food.",
      ],
      lieIndex: 2,
    },
    inviteRoom: "movie",
  },
  "cc-arnav": {
    pace: "later",
    answers: {
      "oq-small-thing": "A clear night sky. Everything else can wait.",
      "oq-campus-spot": "The hostel roof after eleven. Best view of Orion on campus.",
      "oq-hours": "Why prime numbers feel so personal.",
      "oq-weekend": "A long book, a longer walk, and stargazing if the sky is clear.",
      "oq-comfort": "Hot chocolate. I know, I know.",
      "oq-recent": "Asking the 'dumb' question in class usually helps five other people.",
      "oq-free-afternoon": "The library's maths section and a notebook I'll never show anyone.",
      "oq-excited": "There's a meteor shower next week. I've already picked the spot.",
      "cm-never-forget": "Seeing Saturn's rings through the physics department telescope.",
      "cm-first-day": "The hostel roof, if the sky is clear. The library, if it isn't.",
      "cm-survival": "Finding the one quiet corner in the library nobody else knows about.",
      "cm-snack": "Hot chocolate from the vending machine on the third floor. Don't judge.",
      "cm-chaos": "A power cut during a lecture on electricity. The professor kept going.",
    },
    replies: [
      "That's a really thoughtful answer.",
      "I've been thinking about what you said, honestly.",
      "If the sky's clear this week, the roof has the best view.",
    ],
    twoTruths: {
      statements: [
        "I can name every constellation visible from campus.",
        "I've read the same book four times.",
        "I've never pulled an all-nighter.",
      ],
      lieIndex: 2,
    },
    inviteRoom: "questions",
  },
  "cc-naina": {
    pace: "live",
    answers: {
      "oq-small-thing": "Winning a badminton rally that went on far too long.",
      "oq-campus-spot": "The sports complex at 6am. Empty, cold, perfect.",
      "oq-hours": "Places I want to travel to before I turn 25.",
      "oq-weekend": "A morning match, an afternoon nap, and exploring somewhere new in the evening.",
      "oq-comfort": "Aloo paratha and curd. Every single time.",
      "oq-recent": "Rest is part of training. My coach finally got through to me.",
      "oq-free-afternoon": "A long walk to somewhere I've never been, then a very big lunch.",
      "oq-excited": "A trek in the hills next month. I've been training for it.",
      "cm-never-forget": "Winning the badminton final in front of the whole hostel.",
      "cm-first-day": "The sports complex at 6am. You'll thank me.",
      "cm-survival": "Early morning practice. It kept me sane in first year.",
      "cm-snack": "Sprout chaat from the stall near the sports complex.",
      "cm-chaos": "A monkey stole our shuttlecock mid-match. We lost the point.",
    },
    replies: [
      "Haha, respect.",
      "Okay, that's a green flag.",
      "Walk after class tomorrow?",
    ],
    twoTruths: {
      statements: [
        "I've won a badminton final.",
        "I've trekked above 4,000 metres.",
        "I've never missed an early practice.",
      ],
      lieIndex: 2,
    },
    inviteRoom: "campus",
  },
};

export const FALLBACK_SCRIPT: PartnerScript = {
  pace: "live",
  answers: {},
  replies: ["Haha, okay. Tell me more.", "I like that answer."],
};

/** Used when a script has no answer for a question. */
export const FALLBACK_ANSWER = "Honestly? Ask me in person. It's a better story.";
