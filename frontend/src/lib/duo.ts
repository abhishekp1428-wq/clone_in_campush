// Read-only views over Duos: what needs the viewer's attention, which section of
// Matches a Duo belongs to, what's in progress, where the partner is, and the
// Duo home's words for how things are going. Nothing here is stored.
import { ACTIVITIES, isActivityKind } from "@/config/activities";
import { ROOMS } from "@/config/rooms";
import type {
  ActivityKind,
  Duo,
  DuoActivityRun,
  DuoInvitation,
  DuoPresence,
  DuoRoomId,
  SharedMoment,
  ProfileId,
  Participant,
} from "@/types";
import { formatTimeAgo } from "./date";
import { partnerMoved } from "./games/moves";
import { formatDuration, movieById, trackById } from "./media";
import { positionNow } from "./playback";

export interface DuoAttention {
  /** Matched but never opened. */
  isNew: boolean;
  unreadMessages: number;
  /** A partner answered an activity since the viewer last looked. */
  activityReady: boolean;
  /** An invitation from the partner that's waiting for an answer. */
  invitation: DuoInvitation | null;
  any: boolean;
}

/** The newest message: the loaded conversation's, else the server's summary. */
export function lastMessageOf(duo: Duo): { from: Participant; text: string; time: number } | null {
  const loaded = duo.messages[duo.messages.length - 1];
  if (loaded) return { from: loaded.from, text: loaded.text, time: loaded.time };
  return duo.conversation.last;
}

/** The open Duo with that person, if there is one. */
export function activeDuoWith(duos: readonly Duo[], profileId: ProfileId): Duo | undefined {
  return duos.find((duo) => duo.profileId === profileId && duo.status === "active");
}

/** Invitations are kept newest first, as the server sends them. */
export function pendingInvitation(duo: Duo): DuoInvitation | null {
  return duo.invitations.find((inv) => inv.from === "them" && inv.status === "pending") ?? null;
}

/** The invitation the viewer sent last: the one whose outcome they're waiting on. */
export function latestSentInvitation(duo: Duo): DuoInvitation | null {
  return duo.invitations.find((inv) => inv.from === "me") ?? null;
}

export function duoAttention(duo: Duo): DuoAttention {
  const seen = duo.lastSeenAt;
  const active = duo.status === "active";
  const isNew = active && seen === 0;
  // The server counts them (messages from the other person after the viewer's read point).
  const unreadMessages = active ? duo.conversation.unread : 0;
  const activityReady = active && (readyAt(duo) ?? 0) > seen;
  const invitation = active ? pendingInvitation(duo) : null;
  return {
    isNew,
    unreadMessages,
    activityReady,
    invitation,
    any: isNew || unreadMessages > 0 || activityReady || invitation !== null,
  };
}

/**
 * When a run last became ready to reveal and is still waiting: from the runs the
 * Duo has loaded, else the server's summary. Null when nothing is waiting.
 */
function readyAt(duo: Duo): number | null {
  const loaded = duo.runs.filter((run) => run.status === "readyToReveal");
  if (duo.runs.length > 0) {
    return loaded.length > 0 ? Math.max(...loaded.map((run) => run.updatedAt)) : null;
  }
  return duo.activity.readyAt;
}

/** Duos that should badge the Matches tab: active, not muted, with something new. */
export function matchesBadgeCount(duos: readonly Duo[]): number {
  return duos.filter((duo) => !duo.muted && duoAttention(duo).any).length;
}

export interface MatchSections {
  /** Nothing has happened yet. */
  newMatches: Duo[];
  /** Doing things together (may also be talking). */
  activeDuos: Duo[];
  /** Talking, nothing done together yet. */
  conversations: Duo[];
  past: Duo[];
}

const byRecent = (a: Duo, b: Duo) => b.lastActivityAt - a.lastActivityAt;

const hasDoneSomething = (duo: Duo) =>
  duo.runs.length > 0 ||
  duo.activity.runs > 0 ||
  duo.moments.length > 0 ||
  duo.invitations.length > 0;

/** Sorts Duos into the Matches sections. Each Duo appears in exactly one. */
export function matchSections(duos: readonly Duo[]): MatchSections {
  const sections: MatchSections = {
    newMatches: [],
    activeDuos: [],
    conversations: [],
    past: [],
  };
  for (const duo of duos) {
    if (duo.status === "ended") sections.past.push(duo);
    else if (hasDoneSomething(duo)) sections.activeDuos.push(duo);
    else if (duo.conversation.lastSeq > 0 || duo.messages.length > 0) {
      sections.conversations.push(duo);
    }
    else sections.newMatches.push(duo);
  }
  sections.newMatches.sort(byRecent);
  sections.activeDuos.sort(byRecent);
  sections.conversations.sort(byRecent);
  sections.past.sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0));
  return sections;
}

/** One line for a Duo in Matches: the freshest thing, then its history. */
export function duoSummary(duo: Duo, partnerName: string): { text: string; flag: boolean } {
  const attention = duoAttention(duo);
  if (attention.invitation) {
    return { text: `${ROOMS[attention.invitation.room].title} invitation`, flag: true };
  }
  if (attention.unreadMessages > 0) return { text: "New message", flag: true };
  if (attention.activityReady) return { text: `${partnerName} answered`, flag: true };
  const moments = duo.moments.length;
  return {
    text:
      moments > 0
        ? `Your Duo · ${moments} shared ${moments === 1 ? "moment" : "moments"}`
        : "Your Duo · just getting started",
    flag: false,
  };
}

/** The most recent run of `kind`, if any. */
export function latestRun(duo: Duo, kind: ActivityKind): DuoActivityRun | undefined {
  let latest: DuoActivityRun | undefined;
  for (const run of duo.runs) {
    if (run.kind === kind && (!latest || run.startedAt >= latest.startedAt)) latest = run;
  }
  return latest;
}

export function completedCount(duo: Duo, kind: ActivityKind): number {
  return duo.runs.filter((run) => run.kind === kind && run.status === "completed").length;
}

/** "Question 3 of 5"-style progress for runs that have steps. */
function progressOf(run: DuoActivityRun): string | null {
  switch (run.kind) {
    case "this_or_that":
    case "would_you_rather": {
      const done = run.rounds.length + run.sealed.length;
      return `Question ${Math.min(done + 1, run.questionIds.length)} of ${run.questionIds.length}`;
    }
    case "guess_me":
      return `Question ${Math.min(run.rounds.length + 1, run.questionIds.length)} of ${run.questionIds.length}`;
    case "two_truths":
      return run.author === "me" ? "Write yours" : "Your guess";
    case "movie_pick": {
      const latest = run.rounds[run.rounds.length - 1];
      return latest?.theirs ? "Choose together" : "Pick a film";
    }
    default:
      return null;
  }
}

/** A one-line status for an activity, for the room screens. */
export function activityStatusLine(duo: Duo, kind: ActivityKind, partnerName: string): string {
  const run = latestRun(duo, kind);
  const info = ACTIVITIES[kind];
  if (!run) return `${info.tagline} · ${info.length}`;
  switch (run.status) {
    case "inProgress":
      return progressOf(run) ?? "In progress";
    case "waitingForPartner":
      return `Waiting for ${partnerName}`;
    case "readyToReveal":
      return `${partnerName} answered · ready to reveal`;
    case "completed":
      return `Done · play again any time`;
  }
}

/** Something to pick back up on the Duo home ("Continue your Duo"). */
export interface ResumeItem {
  key: string;
  room: DuoRoomId;
  activity: ActivityKind | null;
  title: string;
  detail: string;
  cta: string;
  /** The partner answered: this one leads. */
  urgent: boolean;
}

/**
 * What's actually in progress, most pressing first: answers ready to reveal,
 * then games part-way through, then a movie or song left mid-way.
 */
export function resumeItems(
  duo: Duo,
  partnerName: string,
  musicPlaying: boolean,
): ResumeItem[] {
  const items: ResumeItem[] = [];
  for (const run of [...duo.runs].sort((a, b) => b.updatedAt - a.updatedAt)) {
    const info = ACTIVITIES[run.kind];
    if (run.status === "readyToReveal") {
      items.push({
        key: run.id,
        room: info.room,
        activity: run.kind,
        title: info.title,
        detail: `${partnerName} answered · ready to reveal`,
        cta: "Reveal",
        urgent: true,
      });
    } else if (run.status === "inProgress") {
      items.push({
        key: run.id,
        room: info.room,
        activity: run.kind,
        title: info.title,
        detail: progressOf(run) ?? "In progress",
        cta: "Continue",
        urgent: false,
      });
    } else if (run.status === "waitingForPartner") {
      items.push({
        key: run.id,
        room: info.room,
        activity: run.kind,
        title: info.title,
        detail: `Waiting for ${partnerName}`,
        cta: "Open",
        urgent: false,
      });
    }
  }
  const track = trackById(duo.music.queue.find((item) => item.id === duo.music.currentItemId)?.trackId);
  if (musicPlaying && track) {
    items.push({
      key: "music",
      room: "music",
      activity: null,
      title: "Music Room",
      detail: `Playing · ${track.title}`,
      cta: "Return",
      urgent: false,
    });
  } else if (track && positionNow(duo.music.playback, track.durationMs) > 5000) {
    items.push({
      key: "music",
      room: "music",
      activity: null,
      title: "Music Room",
      detail: `${duo.music.queue.length} ${duo.music.queue.length === 1 ? "track" : "tracks"} queued`,
      cta: "Return",
      urgent: false,
    });
  }
  const movie = movieById(duo.movie.movieId);
  const watched = movie ? positionNow(duo.movie.playback, movie.screeningMs) : 0;
  if (movie && watched > 3000 && watched < movie.screeningMs - 3000) {
    items.push({
      key: "movie",
      room: "movie",
      activity: null,
      title: "Movie Room",
      detail: duo.movie.playback.playing
        ? `${movie.title} · playing`
        : `${movie.title} · paused at ${formatDuration(watched)}`,
      cta: "Return",
      urgent: false,
    });
  }
  return items.sort((a, b) => Number(b.urgent) - Number(a.urgent));
}

/** The activity touched most recently. */
export function lastActivityTitle(duo: Duo): string | null {
  const [latest] = [...duo.runs].sort((a, b) => b.updatedAt - a.updatedAt);
  return latest ? ACTIVITIES[latest.kind].title : null;
}

/** Not heard from the server (yet): offline. */
/** Presence from a server event; a game this app doesn't know reads as none. */
export function presenceFromEvent(event: {
  state: DuoPresence["state"];
  room: DuoPresence["room"];
  activity?: string | null;
}): DuoPresence {
  const activity = event.activity ?? undefined;
  return {
    state: event.state,
    room: event.room,
    activity: isActivityKind(activity) ? activity : null,
  };
}

export const UNKNOWN_PRESENCE: DuoPresence = { state: "offline", room: null, activity: null };

export function presenceLine(presence: DuoPresence, name: string): string {
  if (presence.reconnecting) return "Reconnecting…";
  switch (presence.state) {
    case "in_activity":
      return presence.room ? `${name} is in the ${ROOMS[presence.room].title}` : `${name} is here`;
    case "online":
      return `${name} is online`;
    case "away":
      return `${name} is away · they'll catch up later`;
    case "offline":
      return `${name} is offline`;
  }
}

/** "This or That", "Music Room"…: what a moment came from. */
export function momentSource(moment: SharedMoment): string {
  return isActivityKind(moment.type) ? ACTIVITIES[moment.type].title : ROOMS[moment.room].title;
}

/** The Duo home's words for how things are going. Warm, never a score. */
export function duoMoodLine(duo: Duo): string {
  const moments = duo.moments.length;
  if (moments === 0) return "Start with something easy.";
  if (moments < 3) return "You're getting somewhere.";
  return "You've got a little history now.";
}

export interface YourMove {
  kind: "invitation" | "turn" | "owed" | "resume";
  title: string;
  detail: string;
  room: DuoRoomId;
  activity: ActivityKind | null;
  invitationId?: string;
}

/** Sealed games (each answers apart, then reveals) read as "owed", in their own words. */
const OWED: Readonly<Partial<Record<ActivityKind, (name: string) => { title: string; detail: string }>>> = {
  our_questions: (name) => ({ title: `${name} answered tonight's question`, detail: "Answer to see theirs" }),
  campus_memory: (name) => ({ title: `${name} shared a campus memory`, detail: "Write yours to see it" }),
  first_hangout: (name) => ({ title: `${name} made their hangout picks`, detail: "Pick yours to see where you meet" }),
  campus_bingo: (name) => ({ title: `${name} marked their Campus Bingo`, detail: "Mark yours to compare" }),
  song_swap: (name) => ({ title: `${name} picked a song for you`, detail: "Pick one for them to swap" }),
};

const MAX_MOVES = 3;

/**
 * What's waiting on the viewer, most pressing first: an invitation, then games
 * the other person has moved in, then the viewer's own games part-way through.
 */
export function yourMoves(duo: Duo, partnerName: string, now: number): YourMove[] {
  const moves: YourMove[] = [];
  const invitation = pendingInvitation(duo);
  if (invitation) {
    const what = invitation.activity ? ACTIVITIES[invitation.activity].title : ROOMS[invitation.room].title;
    const ago = formatTimeAgo(invitation.createdAt, now);
    const where = invitation.activity ? "the game" : ROOMS[invitation.room].title;
    moves.push({
      kind: "invitation",
      title: `${partnerName} invited you to ${what}.`,
      detail: `${ago === "Just now" ? ago : `${ago} ago`} · waiting in ${where}`,
      room: invitation.room,
      activity: invitation.activity,
      invitationId: invitation.id,
    });
  }
  const open = [...duo.runs]
    .filter((run) => run.status === "inProgress")
    .sort((a, b) => b.updatedAt - a.updatedAt);
  for (const run of open.filter(partnerMoved)) {
    const info = ACTIVITIES[run.kind];
    const owed = OWED[run.kind]?.(partnerName);
    moves.push(
      owed
        ? { kind: "owed", ...owed, room: info.room, activity: run.kind }
        : { kind: "turn", title: `Your turn in ${info.title}`, detail: "", room: info.room, activity: run.kind },
    );
  }
  for (const run of open.filter((candidate) => !partnerMoved(candidate))) {
    const info = ACTIVITIES[run.kind];
    moves.push({ kind: "resume", title: `${info.title} · in progress`, detail: "", room: info.room, activity: run.kind });
  }
  return moves.slice(0, MAX_MOVES);
}
