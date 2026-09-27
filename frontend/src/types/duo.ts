import type { ProfileId } from "./profile";

/**
 * A Duo is the private space two matched students share: rooms to spend time
 * in together, the conversation, and the shared moments all of it leaves
 * behind. One Duo exists per match; the match itself is the Duo's creation.
 *
 *   Duo
 *   ├── connection   (who, and what they share — derived, never stored)
 *   ├── rooms        (music, movie, games, questions, hangout, campus)
 *   ├── conversation (messages, reactions, suggested starters)
 *   └── moments      (the shared history)
 */
export type DuoId = string;

/** The viewer ("me") or the other person in the Duo ("them"). */
export type Participant = "me" | "them";

/** A person in a Duo, as the UI shows them. */
export interface DuoParticipant {
  role: Participant;
  name: string;
  photo: string | undefined;
}

/** The rooms of a Duo; each is a different way to spend time together. */
export type DuoRoomId = "music" | "movie" | "games" | "questions" | "hangout" | "campus" | "moments";

/** Everything two people can do together. Rooms hold one or more of these. */
export type ActivityKind =
  // Games room
  | "this_or_that"
  | "would_you_rather"
  | "two_truths"
  | "guess_me"
  // Questions room
  | "our_questions"
  // First hangout room
  | "first_hangout"
  // Campus room
  | "campus_bingo"
  | "campus_memory"
  // Music room: "Pick a song for each other"
  | "song_swap"
  // Movie room: "What should we watch?"
  | "movie_pick";

/** Where one play of an activity stands. */
export type ActivityRunStatus =
  | "inProgress"
  | "waitingForPartner"
  | "readyToReveal"
  | "completed";

/** An activity's state within a Duo, including never played. */
export type ActivityStatus = "notStarted" | ActivityRunStatus;

// ------------------------------------------------------------ conversation

export type MessageSender = Participant;
/** "sending" until the server has it; "read" once the other person has (if receipts). */
export type MessageStatus = "sending" | "sent" | "read" | "failed";

/** Reactions anyone can leave on a message. */
export type MessageReactionEmoji = "❤️" | "😂" | "✨" | "👍";

export interface MessageReaction {
  emoji: MessageReactionEmoji;
  from: Participant;
  at: number;
}

export interface Message {
  /** The server's id; while it's being sent, the app's own (`clientId`). */
  id: string;
  /** The viewer's own messages: the id the app gave it (a retry resends it). */
  clientId: string | null;
  /** Its place in the Duo's conversation; null until the server has it. */
  seq: number | null;
  from: MessageSender;
  text: string;
  /** Epoch ms. */
  time: number;
  status: MessageStatus;
  /** At most one per person. */
  reactions: MessageReaction[];
}

/** An optional opener an activity suggests; never sent automatically. */
export interface ConversationStarter {
  /** What happened, e.g. "You both picked late-night chai." */
  context: string;
  /** Suggested message text. */
  text: string;
}

/** A Duo's conversation at a glance, as the server last said (Matches, the Duo home). */
export interface ConversationSummary {
  /** The Duo's last message seq; 0 = nothing said yet. */
  lastSeq: number;
  last: { from: MessageSender; text: string; time: number } | null;
  /** Messages from the other person the viewer hasn't read. */
  unread: number;
  /** How far the other person has read; null when either has read receipts off. */
  partnerReadUpTo: number | null;
}

// -------------------------------------------------------------- activities

/** Index of the option picked in a two-option question. */
export type Choice = 0 | 1;

/** One question of This or That or Would You Rather: both picks, revealed together. */
export interface ChoiceRound {
  questionId: string;
  mine: Choice;
  theirs: Choice;
}

/** Kept for readability where only This or That is meant. */
export type ThisOrThatRound = ChoiceRound;

interface RunBase {
  id: string;
  startedAt: number;
  updatedAt: number;
  status: ActivityRunStatus;
  completedAt: number | null;
}

/** For activities where the partner's side can arrive later. */
interface PartnerTiming {
  /** When the partner's answer arrives (epoch ms); null once it has, or if it was there at once. */
  partnerDueAt: number | null;
  partnerAnsweredAt: number | null;
}

export interface ThisOrThatRun extends RunBase {
  kind: "this_or_that";
  questionIds: string[];
  rounds: ChoiceRound[];
}

export interface WouldYouRatherRun extends RunBase {
  kind: "would_you_rather";
  questionIds: string[];
  rounds: ChoiceRound[];
}

/** The viewer guesses which of the partner's three statements isn't true. */
export interface TwoTruthsRun extends RunBase {
  kind: "two_truths";
  /** The partner's statements, as they were when the game started. */
  statements: string[];
  lieIndex: number;
  /** The viewer's guess, once made. */
  guess: number | null;
}

/** "What would I choose?": the viewer guesses the partner's own onboarding answers. */
export interface GuessMeRound {
  questionId: string;
  options: string[];
  guess: number;
  answer: number;
}

export interface GuessMeRun extends RunBase {
  kind: "guess_me";
  questionIds: string[];
  rounds: GuessMeRound[];
}

/** One written question, answered separately and revealed side by side. */
export interface OurQuestionsRun extends RunBase, PartnerTiming {
  kind: "our_questions";
  questionId: string;
  mine: string;
  /** Hidden from the viewer until the reveal. Null while the partner hasn't answered. */
  theirs: string | null;
}

/** A campus memory prompt: like Our Questions, but about the place you share. */
export interface CampusMemoryRun extends RunBase, PartnerTiming {
  kind: "campus_memory";
  questionId: string;
  mine: string;
  theirs: string | null;
}

export type HangoutCategory = "where" | "mood" | "when";
export type HangoutPicks = Record<HangoutCategory, string[]>;

export interface FirstHangoutRun extends RunBase, PartnerTiming {
  kind: "first_hangout";
  mine: HangoutPicks;
  theirs: HangoutPicks | null;
}

/** Campus Bingo: each marks what they've done; the overlap is the reveal. */
export interface CampusBingoRun extends RunBase, PartnerTiming {
  kind: "campus_bingo";
  /** Bingo item ids. */
  mine: string[];
  theirs: string[] | null;
}

/** "Pick a song for each other." Track ids: mine is for them, theirs is for me. */
export interface SongSwapRun extends RunBase, PartnerTiming {
  kind: "song_swap";
  mine: string;
  theirs: string | null;
}

/** One round of "What should we watch?". Movie ids. */
export interface MoviePickRound {
  optionIds: string[];
  mine: string;
  theirs: string;
}

export interface MoviePickRun extends RunBase {
  kind: "movie_pick";
  rounds: MoviePickRound[];
  /** The movie you'll watch, once agreed. */
  chosenId: string | null;
}

export type DuoActivityRun =
  | ThisOrThatRun
  | WouldYouRatherRun
  | TwoTruthsRun
  | GuessMeRun
  | OurQuestionsRun
  | CampusMemoryRun
  | FirstHangoutRun
  | CampusBingoRun
  | SongSwapRun
  | MoviePickRun;

/** Runs whose partner side may arrive later: they can wait for, then be ready to reveal. */
export type TimedRun =
  | OurQuestionsRun
  | CampusMemoryRun
  | FirstHangoutRun
  | CampusBingoRun
  | SongSwapRun;

// ------------------------------------------------------------------ moments

/** What a moment records: a finished activity, or something that happened in a room. */
export type MomentKind = ActivityKind | "song_loved" | "movie_night";

/** A meaningful thing you did together, kept as the Duo's shared history. */
export interface SharedMoment {
  id: string;
  room: DuoRoomId;
  type: MomentKind;
  title: string;
  detail: string;
  createdAt: number;
  /** What it came from (a run id, `song:<trackId>`…); one moment per source. */
  runId: string;
}

// ------------------------------------------------------------ music & movie

export type MusicReactionEmoji = "♥" | "✨" | "😂" | "🔥";

export interface QueueItem {
  id: string;
  trackId: string;
  addedBy: Participant;
  addedAt: number;
}

export interface TrackReaction {
  trackId: string;
  from: Participant;
  emoji: MusicReactionEmoji;
  at: number;
}

/** The Music Room, as it's left between visits. Playback itself isn't stored. */
export interface DuoMusicState {
  queue: QueueItem[];
  /** The queue item that plays (or would play) now. */
  currentItemId: string | null;
  positionMs: number;
  reactions: TrackReaction[];
  /** Whether the partner is listening along right now (real once the server syncs
   * playback; until then never set). */
  partnerListening: boolean;
}

/** The Movie Room, as it's left between visits. */
export interface DuoMovieState {
  /** The movie you picked together, once agreed. */
  movieId: string | null;
  positionMs: number;
  subtitles: boolean;
  /** Whether the partner is watching along right now (real once the server syncs
   * playback; until then never set). */
  partnerWatching: boolean;
  /** The "That scene…" discussion has been had for this movie. */
  sceneDiscussed: boolean;
}

// ------------------------------------------------------------- invitations

export type InvitationStatus = "sent" | "pending" | "accepted" | "declined" | "expired";

/** "Aarushi invited you to Music Room." — or one the viewer sent. */
export interface DuoInvitation {
  id: string;
  from: Participant;
  room: DuoRoomId;
  /** A specific activity within the room, if any. */
  activity: ActivityKind | null;
  createdAt: number;
  status: InvitationStatus;
  respondedAt: number | null;
  /** Pending invitations expire at this time. */
  expiresAt: number;
}

// --------------------------------------------------------------- presence

export type DuoPresenceState = "online" | "in_activity" | "away" | "offline";

/** Where the other person is, as the server says (live, never stored). */
export interface DuoPresence {
  state: DuoPresenceState;
  /** The room they're in, when in an activity. */
  room: DuoRoomId | null;
  /** This app's connection is down: the state above may be out of date. */
  reconnecting?: boolean;
}

// --------------------------------------------------- simulated partner side

/**
 * Something the (simulated) partner will do at `dueAt`. The mock partner
 * schedules these; a real build would receive the same events over a
 * real-time channel instead (see services/duo/DuoSync.ts).
 */
export type PartnerEvent =
  | { type: "track_reaction"; trackId: string; emoji: MusicReactionEmoji; dueAt: number }
  | { type: "queue_add"; trackId: string; dueAt: number }
  | { type: "invite"; room: DuoRoomId; activity: ActivityKind | null; dueAt: number }
  | { type: "invitation_seen"; invitationId: string; dueAt: number }
  | { type: "invitation_response"; invitationId: string; accept: boolean; dueAt: number };

// ---------------------------------------------------------------- the Duo

export type DuoStatus = "active" | "ended";

export interface Duo {
  id: DuoId;
  /** The other participant; the viewer is implicit. */
  profileId: ProfileId;
  /** When the match happened. */
  createdAt: number;
  lastActivityAt: number;
  /** Last time the viewer had this Duo open; 0 = never opened. */
  lastSeenAt: number;
  /** Moments created after this are shown as new on the Duo home. */
  momentsSeenAt: number;
  status: DuoStatus;
  /** When the viewer unmatched; set only for ended Duos. */
  endedAt: number | null;
  muted: boolean;
  /** The conversation as loaded from the server (the chat loads it; never saved here). */
  messages: Message[];
  runs: DuoActivityRun[];
  moments: SharedMoment[];
  starter: ConversationStarter | null;
  /** A first-hangout run saved as "our plan". */
  savedPlanRunId: string | null;
  /** The server's summary of the conversation. */
  conversation: ConversationSummary;
  music: DuoMusicState;
  movie: DuoMovieState;
  invitations: DuoInvitation[];
  /** What the simulated partner will do next, in time order. */
  partnerEvents: PartnerEvent[];
  /** When each room was last opened, for "Continue" and rotation. */
  roomVisits: Partial<Record<DuoRoomId, number>>;
}
