import type { ProfilePhoto } from "@/types";

/** Who posted, or who is playing: enough to recognise them. */
export interface CampusPerson {
  publicId: string;
  name: string;
  /** Their main profile photo's thumbnail; null while it reprocesses. */
  photoUrl: string | null;
}

/** Who watched the author's post. */
export interface PostViewers {
  total: number;
  /** Empty when the plan does not show names; `namesShown` says which it is. */
  people: CampusPerson[];
  namesShown: boolean;
}

/** One track in the catalogue an operator has licensed. */
export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  url: string;
  durationMs: number;
}

/** A track a post is set to, and where in it the post starts. */
export interface PostMusic {
  id: string;
  title: string;
  artist: string;
  /** Signed and short-lived, like a photo's. */
  url: string;
  durationMs: number;
  startMs: number;
}

export interface CampusSong {
  source: "itunes" | "youtube";
  id: string;
  title: string;
  artist: string;
  artworkUrl: string | null;
  link: string;
  startSec: number;
  /** Temporary iTunes preview URL returned only by the search endpoint. */
  previewUrl?: string | null;
}

export type CampusSongSelection = Pick<CampusSong, "source" | "id"> & { startSec?: number };

export interface CampusSongPlayback {
  source: "itunes" | "youtube";
  previewUrl: string | null;
  youtubeId: string | null;
  startSec: number;
  endSec: number;
}

export interface CampusPost {
  id: string;
  author: CampusPerson;
  photo: ProfilePhoto;
  caption: string;
  createdAt: number;
  /** Posts last a day; the feed drops them after this. */
  expiresAt: number;
  mine: boolean;
  /** What it is set to, or null. */
  music: PostMusic | null;
  /** Provider song selected for this post; metadata is cached by the server. */
  song: CampusSong | null;
  likedByMe: boolean;
  /** Only on the viewer's own posts; null on everyone else's. */
  likeCount: number | null;
}

export interface CampusFeedPage {
  posts: CampusPost[];
  /** Pass back for the next page; null on the last. */
  nextCursor: string | null;
}

export type CampusReportReason = "inappropriate" | "harassment" | "fake_or_spam" | "other";

export interface GameInvite {
  id: string;
  to: CampusPerson;
  expiresAt: number;
}

/** An invitation someone sent the viewer, as it arrives over the live connection. */
export interface IncomingInvite {
  id: string;
  from: CampusPerson;
  postId: string;
  expiresAt: number;
}

export interface GameRound {
  questionId: string;
  mine: number;
  theirs: number;
}

export type GameStatus = "playing" | "finished" | "left";

/**
 * A game of This or That as the viewer sees it. It lives on the server for a
 * few minutes and is never saved: once it ends, it is gone.
 */
export interface CampusGame {
  id: string;
  partner: CampusPerson;
  questionIds: string[];
  /** The round being played (`questionIds.length` once every round is revealed). */
  round: number;
  /** Revealed rounds: both picks show only once both are in. */
  results: GameRound[];
  myPick: number | null;
  theyPicked: boolean;
  status: GameStatus;
  leftBy: "me" | "them" | null;
  expiresAt: number;
}

/**
 * The Campus feed: day-long photo posts from the student's own college, and
 * quick games with the people who posted them.
 *
 * Failures are ApiErrors: `post_not_found` (gone, hidden or blocked),
 * `profile_required`, `rate_limited`; for games `invite_pending`,
 * `invite_cooldown`, `partner_busy`, `already_playing`, `invite_expired` (410),
 * `game_not_found`, `game_over`.
 */
export interface CampusService {
  feed(cursor?: string | null, signal?: AbortSignal): Promise<CampusFeedPage>;
  /** Records that the student watched a post; only its author is ever told. */
  markWatched(postId: string): Promise<void>;
  /** Who watched the student's own post (404 on anybody else's). */
  viewers(postId: string): Promise<PostViewers>;
  /** The music an operator has licensed into the app, for the composer's picker. */
  music(signal?: AbortSignal): Promise<MusicTrack[]>;
  searchSongs(query: string, signal?: AbortSignal): Promise<CampusSong[]>;
  resolveSong(input: { source: "youtube"; id: string }): Promise<CampusSong>;
  playback(postId: string): Promise<CampusSongPlayback>;
  /** Posts a photo that was uploaded with the `campus_post` purpose and processed. */
  post(
    mediaAssetId: string,
    caption: string,
    music?: { trackId: string; startMs: number },
    song?: CampusSongSelection,
  ): Promise<CampusPost>;
  remove(postId: string): Promise<void>;
  setLike(postId: string, liked: boolean): Promise<void>;
  /** Reports it to moderation; its author leaves this viewer's feed at once. */
  report(postId: string, reason: CampusReportReason): Promise<void>;

  invite(postId: string): Promise<GameInvite>;
  cancelInvite(inviteId: string): Promise<void>;
  accept(inviteId: string): Promise<CampusGame>;
  decline(inviteId: string): Promise<void>;
  game(gameId: string, signal?: AbortSignal): Promise<CampusGame>;
  /** The game the student is still in, if any: closing the app doesn't end one. */
  currentGame(): Promise<string | null>;
  pick(gameId: string, round: number, choice: number): Promise<CampusGame>;
  leave(gameId: string): Promise<void>;
}
