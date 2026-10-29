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
  /** Epoch ms when the sender changed the words; null if never edited. */
  editedAt: number | null;
  /** The sender took it back for both. `text` is empty and nothing can be done to it. */
  deleted: boolean;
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
  /** How far their device has the conversation: the second tick. Never gated. */
  partnerDeliveredUpTo: number;
  /** Epoch ms of their last read, for "Seen 1m ago"; null when receipts are off. */
  partnerReadAt: number | null;
}

// -------------------------------------------------------------- activities

/** Index of the option picked in a two-option question. */
export type Choice = 0 | 1;

/**
 * A run is always as the server shows it to the viewer: their own answers, and
 * the other person's only once revealed. Before that, all the viewer learns is
 * *that* the other person answered (`partnerAnswered`), never what.
 */
interface RunBase {
  id: string;
  /** From the viewer's side: their move, waiting for the other person, both in, or done. */
  status: ActivityRunStatus;
  startedBy: Participant;
  startedAt: number;
  updatedAt: number;
  completedAt: number | null;
  /** The server's version: of two copies of a run, the higher is newer. */
  version: number;
  /** The moment it left in the Duo, once done (worded from the run). */
  moment: { id: string; createdAt: number } | null;
}

/** One question of This or That or Would You Rather, once both have picked. */
export interface ChoiceRound {
  questionId: string;
  mine: Choice;
  theirs: Choice;
}

/** Kept for readability where only This or That is meant. */
export type ThisOrThatRound = ChoiceRound;

/** The viewer's pick on a question the other person hasn't answered yet. */
export interface SealedChoice {
  questionId: string;
  mine: Choice;
}

interface ChoiceRunFields {
  questionIds: string[];
  /** Revealed rounds: both picked. */
  rounds: ChoiceRound[];
  sealed: SealedChoice[];
  /** Questions the other person has picked on that the viewer hasn't (no pick shown). */
  partnerAnswered: string[];
}

export interface ThisOrThatRun extends RunBase, ChoiceRunFields {
  kind: "this_or_that";
}

export interface WouldYouRatherRun extends RunBase, ChoiceRunFields {
  kind: "would_you_rather";
}

/**
 * The author writes three statements, one of which isn't true; the other person
 * finds it. The guesser sees the statements, never the lie until they've guessed.
 */
export interface TwoTruthsRun extends RunBase {
  kind: "two_truths";
  author: Participant;
  /** Null until the author has written them. */
  statements: string[] | null;
  lieIndex: number | null;
  guess: number | null;
}

/** A Guess Me question about the other person: their real answer among ones they didn't pick. */
export interface GuessMePrompt {
  questionId: string;
  options: string[];
}

/** A guess made, and what the other person really answered. */
export interface GuessMeRound {
  questionId: string;
  options: string[];
  guess: number;
  answer: number;
}

/** "What would I choose?": each guesses the other's own onboarding answers. */
export interface GuessMeRun extends RunBase {
  kind: "guess_me";
  questionIds: string[];
  prompts: GuessMePrompt[];
  rounds: GuessMeRound[];
  partnerAnswered: string[];
}

interface OneAnswerEach<T> {
  mine: T | null;
  /** Hidden until the reveal. */
  theirs: T | null;
  partnerAnswered: boolean;
}

/** One written question, answered separately and revealed side by side. */
export interface OurQuestionsRun extends RunBase, OneAnswerEach<string> {
  kind: "our_questions";
  questionId: string;
}

/** A campus memory prompt: like Our Questions, but about the place you share. */
export interface CampusMemoryRun extends RunBase, OneAnswerEach<string> {
  kind: "campus_memory";
  questionId: string;
}

export type HangoutCategory = "where" | "mood" | "when";
export type HangoutPicks = Record<HangoutCategory, string[]>;

export interface FirstHangoutRun extends RunBase, OneAnswerEach<HangoutPicks> {
  kind: "first_hangout";
  /** Pinned to the Duo as "our plan". */
  saved: boolean;
}

/** Campus Bingo: each marks what they've done; the overlap is the reveal. Bingo item ids. */
export interface CampusBingoRun extends RunBase, OneAnswerEach<string[]> {
  kind: "campus_bingo";
}

/** "Pick a song for each other." Track ids: mine is for them, theirs is for me. */
export interface SongSwapRun extends RunBase, OneAnswerEach<string> {
  kind: "song_swap";
}

/** One round of "What should we watch?". Movie ids. */
export interface MoviePickRound {
  optionIds: string[];
  mine: string | null;
  /** Shown once both have picked. */
  theirs: string | null;
  partnerPicked: boolean;
}

export interface MoviePickRun extends RunBase {
  kind: "movie_pick";
  rounds: MoviePickRound[];
  /** The movie you'll watch, once one of you settles on it. */
  chosenId: string | null;
  /** You both picked it. */
  together: boolean | null;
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

/** Activities answered once each and revealed together ("Ready? Reveal"). */
export type RevealedTogetherRun =
  | OurQuestionsRun
  | CampusMemoryRun
  | FirstHangoutRun
  | CampusBingoRun
  | SongSwapRun;

/** An answer, as the app sends it: what it is depends on the activity. */
export type ActivityAnswer =
  | { type: "choice"; choice: Choice }
  | { type: "guess"; guess: number }
  | { type: "statements"; statements: string[]; lieIndex: number }
  | { type: "text"; text: string }
  | ({ type: "hangout" } & HangoutPicks)
  | { type: "bingo"; marks: string[] }
  | { type: "track"; trackId: string }
  | { type: "movie"; movieId: string };

/** A Duo's activities at a glance, as the server last said (Matches, the Duo home). */
export interface ActivitySummary {
  /** Runs ever started in the Duo. */
  runs: number;
  /** When a run last became ready to reveal and is still waiting; null if none. */
  readyAt: number | null;
}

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
  /** Null: one of the songs every Duo's queue starts with. */
  addedBy: Participant | null;
  addedAt: number;
}

export interface TrackReaction {
  trackId: string;
  from: Participant;
  emoji: MusicReactionEmoji;
  at: number;
}

/** What someone said about a film's big moment ("That scene…"). */
export type SceneReactionKind = "good" | "unexpected" | "talk";

export interface SceneReaction {
  movieId: string;
  from: Participant;
  reaction: SceneReactionKind;
  at: number;
}

/**
 * Where the Duo's music or film is, as the server last said: both members play
 * from it. While `playing`, the position moves on from `positionMs` at `at`
 * (this device's clock, corrected for the server's). Of two, the higher
 * `version` is newer.
 */
export interface SharedPlayback {
  playing: boolean;
  positionMs: number;
  at: number;
  version: number;
  /** Who last changed it; null before anyone has. */
  by: Participant | null;
}

/** The Music Room: the shared queue, reactions and playback (the server's). */
export interface DuoMusicState {
  queue: QueueItem[];
  /** The queue item that plays (or would play) now. */
  currentItemId: string | null;
  reactions: TrackReaction[];
  playback: SharedPlayback;
}

/** The Movie Room: the film you chose and its shared playback (the server's). */
export interface DuoMovieState {
  /** The film you picked together, once agreed. */
  movieId: string | null;
  playback: SharedPlayback;
  /** This device's own choice. */
  subtitles: boolean;
  sceneReactions: SceneReaction[];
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
  /** Activity runs as loaded from the server when the Duo opens (never saved here). */
  runs: DuoActivityRun[];
  moments: SharedMoment[];
  starter: ConversationStarter | null;
  /** A first-hangout run saved as "our plan" (the server's). */
  savedPlanRunId: string | null;
  /** The server's summary of the conversation. */
  conversation: ConversationSummary;
  /** The server's summary of the activities (the runs themselves load with the Duo). */
  activity: ActivitySummary;
  music: DuoMusicState;
  movie: DuoMovieState;
  invitations: DuoInvitation[];
  /** When each room was last opened, for "Continue" and rotation. */
  roomVisits: Partial<Record<DuoRoomId, number>>;
}
