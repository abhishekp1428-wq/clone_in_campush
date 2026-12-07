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
  | "who_more_likely"
  | "never_have_i_ever"
  | "stone_paper_scissors"
  | "name_place_animal_thing"
  | "book_cricket"
  | "tic_tac_toe"
  | "dots_and_boxes"
  | "drop_four"
  | "petals"
  | "rough_sketch"
  // Desk games and more (from Abhishek's Campus Games)
  | "chess"
  | "ludo"
  | "quiz_battle"
  | "word_battle"
  // After dark: listed only while both members have it switched on
  | "who_more_likely_after_dark"
  | "never_have_i_ever_after_dark"
  | "truth_or_dare"
  | "egg_race"
  | "swim_team"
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
  /**
   * Completed without being played out: either of you chose End game, or it sat two
   * weeks untouched. It has no result and no moment, and doesn't count as played.
   */
  ended: boolean;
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

/** Who's More Likely: one of the two of you. */
export interface LikelyRound {
  questionId: string;
  mine: Participant;
  theirs: Participant;
}

/** The viewer's own point on a question the other person hasn't answered yet. */
export interface SealedLikely {
  questionId: string;
  mine: Participant;
}

/** Never Have I Ever: whether each of you has. */
export interface NeverRound {
  questionId: string;
  mine: boolean;
  theirs: boolean;
}

export interface SealedNever {
  questionId: string;
  mine: boolean;
}

export interface WhoMoreLikelyRun extends RunBase {
  kind: "who_more_likely" | "who_more_likely_after_dark";
  questionIds: string[];
  /** The After Dark pack's own cards, by id (the app has no copy of that deck); empty otherwise. */
  prompts?: Readonly<Record<string, string>>;
  /** Revealed rounds: both pointed. */
  rounds: LikelyRound[];
  sealed: SealedLikely[];
  partnerAnswered: string[];
}

export interface NeverHaveIEverRun extends RunBase {
  kind: "never_have_i_ever" | "never_have_i_ever_after_dark";
  questionIds: string[];
  /** As for Who's More Likely. */
  prompts?: Readonly<Record<string, string>>;
  /** Revealed rounds: both answered. */
  rounds: NeverRound[];
  sealed: SealedNever[];
  partnerAnswered: string[];
}

export type Throw = "stone" | "paper" | "scissors";

/** One thrown round of Stone Paper Scissors; `winner` is null on a draw. */
export interface SpsRound {
  mine: Throw;
  theirs: Throw;
  winner: Participant | null;
}

export interface StonePaperScissorsRun extends RunBase {
  kind: "stone_paper_scissors";
  rounds: SpsRound[];
  score: { mine: number; theirs: number };
  /** The viewer's throw this round, hidden from the other person until both have thrown. */
  sealed: Throw | null;
  partnerThrew: boolean;
  /** Set once the match is over. */
  winner: Participant | "draw" | null;
}

export type NameField = "name" | "place" | "animal" | "thing";

/** What each wrote for one field, and what it scored. */
export interface NameFieldResult {
  mine: string;
  mineScore: number;
  theirs: string;
  theirsScore: number;
}

export interface NameRound {
  letter: string;
  fields: Record<NameField, NameFieldResult>;
}

export interface NameGameRun extends RunBase {
  kind: "name_place_animal_thing";
  /** Revealed rounds: both answered. */
  rounds: NameRound[];
  /** Round numbers the viewer answered that the other person hasn't. */
  sealed: number[];
  /** Round numbers the other person answered that the viewer hasn't. */
  partnerAnswered: number[];
  /** The round the viewer has opened and not answered; null when none. */
  openRound: number | null;
  /** Its letter; shown only to the viewer who opened it. */
  openLetter: string | null;
  /** Epoch ms when they opened it: their clock starts here. */
  openedAt: number | null;
  /** Points over the revealed rounds. */
  totals: { mine: number; theirs: number };
  /** Set once the game is over. */
  winner: Participant | "draw" | null;
}

export type CricketResult = "runs" | "noBall" | "out";

/** One ball: the page opened and what it scored. */
export interface CricketBall {
  page: number;
  result: CricketResult;
  runs: number;
}

export interface CricketInnings {
  batter: Participant;
  balls: CricketBall[];
  done: boolean;
  legalBalls: number;
  out: boolean;
  total: number;
}

export interface BookCricketRun extends RunBase {
  kind: "book_cricket";
  /** Who bats now; null once it's over. */
  batting: Participant | null;
  innings: CricketInnings[];
  /** The runs the chaser needs, once the second innings begins. */
  target: number | null;
  winner: Participant | "draw" | null;
}

/** A turn-based move as the server recorded it. */
export interface TurnMove {
  by: Participant;
  at: number;
  /** Epoch ms. */
  madeAt: number;
}

export type TttMark = "x" | "o";

export interface TicTacToeRun extends RunBase {
  kind: "tic_tac_toe";
  mark: TttMark;
  board: (Participant | null)[];
  moves: TurnMove[];
  turn: Participant | null;
  line: number[] | null;
  winner: Participant | "draw" | null;
}

export interface DotsMove extends TurnMove {
  closed: number[];
}

export interface DotsAndBoxesRun extends RunBase {
  kind: "dots_and_boxes";
  lines: (Participant | null)[];
  boxes: (Participant | null)[];
  moves: DotsMove[];
  turn: Participant | null;
  score: { mine: number; theirs: number };
  winner: Participant | "draw" | null;
}

export interface DropFourRun extends RunBase {
  kind: "drop_four";
  columns: Participant[][];
  moves: TurnMove[];
  turn: Participant | null;
  line: { column: number; row: number }[] | null;
  winner: Participant | "draw" | null;
}

export interface PetalsOffer {
  word: string;
  hint: string;
}

export interface PetalsGuess {
  letter: string;
  hit: boolean;
}

export interface PetalsRun extends RunBase {
  kind: "petals";
  setter: Participant;
  offers: PetalsOffer[] | null;
  word: string | null;
  hint: string | null;
  pattern: (string | null)[] | null;
  guesses: PetalsGuess[];
  wrong: number;
  turn: Participant | null;
  winner: Participant | null;
}

export type SketchPoint = [x: number, y: number, t: number];

export interface SketchStroke {
  points: SketchPoint[];
}

export interface SketchGuess {
  text: string;
  right: boolean;
}

export interface RoughSketchRun extends RunBase {
  kind: "rough_sketch";
  drawer: Participant;
  word: string | null;
  hasDrawing: boolean;
  strokes: SketchStroke[] | null;
  guesses: SketchGuess[];
  turn: Participant | null;
  guessed: boolean | null;
}

/** One turn of Truth or Dare, from its pick on (the card is shown to both). */
export interface TodTurn {
  number: number;
  by: Participant;
  choice: "truth" | "dare";
  card: string;
  outcome: "answered" | "done" | "skipped" | null;
  /** A truth's answer, shown to the other once sent. */
  text: string | null;
}

export interface TruthOrDareRun extends RunBase {
  kind: "truth_or_dare";
  turns: TodTurn[];
  /** Whose turn it is; null once all six are in. */
  turn: Participant | null;
  turnNumber: number;
}

export interface RaceResult {
  moves: string;
  timeMs: number;
}

export interface EggRaceRun extends RunBase {
  kind: "egg_race";
  cols: number;
  rows: number;
  /** One hex digit of walls a cell, row by row (1 up, 2 right, 4 down, 8 left). */
  walls: string;
  start: readonly [number, number];
  egg: readonly [number, number];
  mine: RaceResult | null;
  /** Only once both of you have finished. */
  theirs: RaceResult | null;
  partnerFinished: boolean;
  winner: Participant | "draw" | null;
}

export interface SwimTeamRun extends RunBase {
  kind: "swim_team";
  /** The side the viewer steers: the starter steers left. */
  role: "left" | "right";
  /** Where the lanes come from (the server's). */
  seed: number;
  submitted: boolean;
  /** How far the two of you swam (mm), once it's complete. */
  distance: number | null;
}

/** A chess move: squares 0-63 from a8 (0) to h1 (63). */
export interface ChessMove {
  by: Participant;
  from: number;
  to: number;
  promotion: ChessPromotion | null;
  /** The piece it took ("bP"…), if any. */
  captured: string | null;
  check: boolean;
  madeAt: number;
}

export type ChessPromotion = "q" | "r" | "b" | "n";
export type ChessResult = "checkmate" | "stalemate" | "repetition" | "fifty_moves" | "material" | "resigned";

export interface ChessRun extends RunBase {
  kind: "chess";
  color: "white" | "black";
  /** 64 squares from a8 to h1: a piece ("wK", "bP"…) or null. */
  board: (string | null)[];
  moves: ChessMove[];
  turn: Participant | null;
  /** The viewer's moves now (their turn only). */
  legal: { from: number; to: number; promotes: boolean }[];
  inCheck: boolean;
  result: ChessResult | null;
  winner: Participant | "draw" | null;
}

/** One Ludo roll: who, what, and what it did (positions are the roller's own). */
export interface LudoStep {
  by: Participant;
  dice: number;
  token: number | null;
  from: number | null;
  to: number | null;
  captured: number;
  auto: boolean;
  passed: "no_move" | "three_sixes" | null;
}

export interface LudoRun extends RunBase {
  kind: "ludo";
  color: "red" | "yellow";
  /** Four positions each: -1 base, 0-50 track, 51-55 home column, 56 home. */
  mine: number[];
  theirs: number[];
  turn: Participant | null;
  /** The roll waiting for a choice. */
  dice: number | null;
  /** Tokens the viewer may move with it. */
  choices: number[];
  /** The round key the viewer's choice is sent with. */
  key: string | null;
  steps: LudoStep[];
  winner: Participant | "draw" | null;
}

export interface QuizQuestion {
  category: string;
  prompt: string;
  options: string[];
}

export interface QuizRound {
  question: QuizQuestion;
  correct: number;
  mine: number | null;
  theirs: number | null;
  minePoints: number;
  theirsPoints: number;
}

export interface QuizBattleRun extends RunBase {
  kind: "quiz_battle";
  roundsTotal: number;
  seconds: number;
  openRound: number | null;
  openQuestion: QuizQuestion | null;
  /** Epoch ms: the viewer's clock starts here. */
  openedAt: number | null;
  rounds: QuizRound[];
  sealed: number[];
  partnerAnswered: number[];
  totals: { mine: number; theirs: number };
  winner: Participant | "draw" | null;
}

export interface WordPlay {
  word: string;
  points: number;
}

export interface WordRound {
  rack: string[];
  /** The seven-letter word the rack was made from. */
  best: string;
  mine: WordPlay[];
  theirs: WordPlay[];
  minePoints: number;
  theirsPoints: number;
}

export interface WordBattleRun extends RunBase {
  kind: "word_battle";
  roundsTotal: number;
  seconds: number;
  openRound: number | null;
  openRack: string[] | null;
  openedAt: number | null;
  rounds: WordRound[];
  sealed: number[];
  /** The viewer's accepted words for each round in `sealed`. */
  sealedPlays: WordPlay[][];
  partnerAnswered: number[];
  totals: { mine: number; theirs: number };
  winner: Participant | "draw" | null;
}

/** A Duo's name: both agree on it (one proposes, the other accepts). */
export interface DuoNaming {
  name: string | null;
  proposal: { name: string; by: Participant; at: number } | null;
  board: { hiddenMine: boolean; hiddenTheirs: boolean; showNameMine: boolean; showNameTheirs: boolean };
}

/** The weekly leaderboard's kinds: playing together, and the scoring games. */
export type BoardKind = "together" | "quiz_battle" | "word_battle" | "swim_team" | "egg_race";

export interface BoardEntry {
  rank: number;
  duoId: DuoId;
  name: string;
  /** Both first names, only while both show theirs. */
  people: string[] | null;
  score: number;
  you: boolean;
}

export interface Board {
  board: BoardKind;
  unit: "points" | "millimetres" | "milliseconds";
  weekStart: number;
  weekEnd: number;
  entries: BoardEntry[];
  you: { rank: number | null; score: number; onBoard: boolean; missing: "name" | "hidden" | null };
  lastWeek: BoardEntry[];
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
  | MoviePickRun
  | WhoMoreLikelyRun
  | NeverHaveIEverRun
  | StonePaperScissorsRun
  | NameGameRun
  | BookCricketRun
  | TicTacToeRun
  | DotsAndBoxesRun
  | DropFourRun
  | PetalsRun
  | RoughSketchRun
  | TruthOrDareRun
  | EggRaceRun
  | SwimTeamRun
  | ChessRun
  | LudoRun
  | QuizBattleRun
  | WordBattleRun;

/** An answer, as the app sends it: what it is depends on the activity. */
export type ActivityAnswer =
  | { type: "choice"; choice: Choice }
  | { type: "guess"; guess: number }
  | { type: "statements"; statements: string[]; lieIndex: number }
  | { type: "text"; text: string }
  | ({ type: "hangout" } & HangoutPicks)
  | { type: "bingo"; marks: string[] }
  | { type: "track"; trackId: string }
  | { type: "tod_pick"; choice: "truth" | "dare" }
  | { type: "tod_reply"; outcome: "answered" | "done" | "skipped"; text?: string }
  | { type: "race"; moves: string; timeMs: number }
  | { type: "swim_result"; distance: number; ticks: number; dropped: boolean }
  | { type: "movie"; movieId: string }
  | { type: "point"; at: Participant }
  | { type: "have"; have: boolean }
  | { type: "throw"; throw: Throw }
  | { type: "open" }
  | { type: "names"; name: string; place: string; animal: string; thing: string }
  | { type: "ball" }
  | { type: "move"; at: number }
  | { type: "word_pick"; choice: number }
  | { type: "letter"; letter: string }
  | { type: "sketch"; strokes: SketchStroke[] }
  | { type: "word_guess"; text: string }
  | { type: "chess_move"; fromSquare: number; toSquare: number; promotion?: ChessPromotion }
  | { type: "resign" }
  | { type: "token"; token: number }
  | { type: "quiz"; choice: number }
  | { type: "words"; words: string[] };

/** A Duo's activities at a glance, as the server last said (Matches, the Duo home). */
export interface ActivitySummary {
  /** Runs ever started in the Duo. */
  runs: number;
  /** When a run last became ready to reveal and is still waiting; null if none. */
  readyAt: number | null;
}

/** How a Duo's last play of a game ended. */
export interface LastResult {
  winner: Participant | "draw" | null;
  summary: string | null;
  /** The score as numbers, the viewer's first; null for games without one. */
  score: { mine: number; theirs: number } | null;
  at: number;
}

/** What the Duo has played of each game; a kind that's absent hasn't been played. */
export type DuoGames = Partial<
  Record<ActivityKind, { played: number; last: LastResult | null }>
>;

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
  /** An Epidemic Sound song's details (its id starts "es:"); catalogue songs have none. */
  stream?: { title: string; artist: string; durationMs: number };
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
  /** The game they're in, when it's one. */
  activity: ActivityKind | null;
  /** This app's connection is down: the state above may be out of date. */
  reconnecting?: boolean;
}

// ---------------------------------------------------------------- the Duo

export type DuoStatus = "active" | "ended";

/**
 * Each member's After dark switch, as the server has them. The shelf shows only
 * while both are on; `theirs` is the quiet hint in Duo settings.
 */
export interface AfterDark {
  mine: boolean;
  theirs: boolean;
}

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
  /** Both After dark switches (the server's; never saved on the device). */
  afterDark: AfterDark;
  /** The Duo's name, a name waiting for an answer, and both leaderboard switches (the server's). */
  naming: DuoNaming;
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
  /** What the Duo has played of each game (the server's). */
  games: DuoGames;
  music: DuoMusicState;
  movie: DuoMovieState;
  invitations: DuoInvitation[];
  /** When each room was last opened, for "Continue" and rotation. */
  roomVisits: Partial<Record<DuoRoomId, number>>;
}
