// Read-only views over Duos: what needs the viewer's attention, which section of
// Matches a Duo belongs to, what's waiting on the viewer, where the partner is,
// and the Duo home's words for them. Nothing here is stored.
import { ACTIVITIES, isActivityKind } from "@/config/activities";
import { ROOMS } from "@/config/rooms";
import type {
  ActivityKind,
  AfterDark,
  Duo,
  DuoActivityRun,
  DuoInvitation,
  DuoPresence,
  DuoRoomId,
  SharedMoment,
  ProfileId,
  Participant,
} from "@/types";
import { formatShortDate, formatTimeAgo } from "./date";
import { partnerMoved } from "./games/moves";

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

/**
 * Still out: not answered, and not run out by `now` (the app's clock, the
 * same for every screen that asks, so none offers what another has let go).
 */
function waiting(invitation: DuoInvitation, now: number): boolean {
  return (invitation.status === "sent" || invitation.status === "pending") && invitation.expiresAt > now;
}

/** Their invitation waiting on your answer. Invitations are kept newest first, as the server sends them. */
export function pendingInvitation(duo: Duo, now: number): DuoInvitation | null {
  return duo.invitations.find((inv) => inv.from === "them" && waiting(inv, now)) ?? null;
}

/** Whether one of your invitations to game `kind` is still waiting on them, whatever you've sent since. */
export function invitedToGame(duo: Duo, kind: ActivityKind, now: number): boolean {
  return duo.invitations.some((inv) => inv.from === "me" && inv.activity === kind && waiting(inv, now));
}

/** The invitation the viewer sent last: the one whose outcome they're waiting on. */
export function latestSentInvitation(duo: Duo): DuoInvitation | null {
  return duo.invitations.find((inv) => inv.from === "me") ?? null;
}

/** How long a sent invitation's outcome stays on the Duo home (ms). */
const OUTCOME_VISIBLE_MS = 10 * 60 * 1000;

/**
 * What an invitation is to, as a sentence says it: the game ("Book Cricket"),
 * or the room ("the Music Room"). Never "Games Room": games invite to themselves.
 */
export function invitedTo(invitation: Pick<DuoInvitation, "room" | "activity">): string {
  return invitation.activity ? ACTIVITIES[invitation.activity].title : `the ${ROOMS[invitation.room].title}`;
}

/**
 * How the viewer's latest invitation is going, as one line: sent, seen, joined
 * (with a way in), not now, expired. Null once an outcome is old news.
 */
export function sentInvitationLine(
  invitation: DuoInvitation | null,
  partnerName: string,
  now: number,
): { text: string; joined: boolean } | null {
  if (!invitation) return null;
  const waiting = invitation.status === "sent" || invitation.status === "pending";
  if (!waiting && now - (invitation.respondedAt ?? invitation.createdAt) >= OUTCOME_VISIBLE_MS) return null;
  const where = invitedTo(invitation);
  switch (invitation.status) {
    case "sent":
      return { text: `Invitation to ${where} sent`, joined: false };
    case "pending":
      return { text: `Waiting for ${partnerName}…`, joined: false };
    case "accepted":
      return { text: `${partnerName} joined you in ${where}`, joined: true };
    case "declined":
      return { text: `${partnerName} can't right now. Maybe later.`, joined: false };
    case "expired":
      return { text: `Your invitation to ${where} expired`, joined: false };
  }
}

/**
 * Whether a room's tile on the Duo home offers to invite them in:
 * - `here`: they're in it now (open it and you're together);
 * - `theirs`: they've invited you there, waiting on your answer (Your move has Join);
 * - `sent`: yours is out, not yet answered or run out;
 * - `open`: invite them.
 */
export type RoomInvite = "here" | "theirs" | "sent" | "open";

export function roomInvite(duo: Duo, room: DuoRoomId, presence: DuoPresence, now: number): RoomInvite {
  if (presence.state === "in_activity" && presence.room === room && !presence.reconnecting) return "here";
  const here = (invitation: DuoInvitation) => invitation.room === room && waiting(invitation, now);
  if (duo.invitations.some((invitation) => invitation.from === "them" && here(invitation))) return "theirs";
  if (duo.invitations.some((invitation) => invitation.from === "me" && here(invitation))) return "sent";
  return "open";
}

/** What needs the viewer's attention as of `now`, the app's clock (an invitation can run out). */
export function duoAttention(duo: Duo, now: number): DuoAttention {
  const seen = duo.lastSeenAt;
  const active = duo.status === "active";
  const isNew = active && seen === 0;
  // The server counts them (messages from the other person after the viewer's read point).
  const unreadMessages = active ? duo.conversation.unread : 0;
  const activityReady = active && (readyAt(duo) ?? 0) > seen;
  const invitation = active ? pendingInvitation(duo, now) : null;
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
export function matchesBadgeCount(duos: readonly Duo[], now: number): number {
  return duos.filter((duo) => !duo.muted && duoAttention(duo, now).any).length;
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
export function duoSummary(duo: Duo, partnerName: string, now: number): { text: string; flag: boolean } {
  const attention = duoAttention(duo, now);
  if (attention.invitation) {
    const { room, activity } = attention.invitation;
    return { text: `${activity ? ACTIVITIES[activity].title : ROOMS[room].title} invitation`, flag: true };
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

/** The activity touched most recently. */
export function lastActivityTitle(duo: Duo): string | null {
  const [latest] = [...duo.runs].sort((a, b) => b.updatedAt - a.updatedAt);
  return latest ? ACTIVITIES[latest.kind].title : null;
}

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

/** Not heard from the server (yet): offline. */
/**
 * Where the After dark switch stands, in words. The other person's switch is only
 * ever a quiet line here (spec decision 8): no badge, no nudge.
 */
export function afterDarkLine({ mine, theirs }: AfterDark, name: string): string {
  if (mine && theirs) return "On for both of you. Either of you can switch it off.";
  if (mine) return `On for you. It shows up once ${name} switches it on too.`;
  if (theirs) return `${name} turned this on.`;
  return "Flirty games, just for you two. They show up only once you've both switched this on.";
}

/** One of the After dark games (shown and played only while both have it on). */
export function isAfterDark(kind: ActivityKind): boolean {
  return ACTIVITIES[kind].group === "afterDark";
}

/** The After dark shelf shows only while both members have switched it on. */
export function afterDarkOn(duo: Pick<Duo, "afterDark">): boolean {
  // Missing reads as off: the safe way round, whatever sent it.
  return duo.afterDark?.mine === true && duo.afterDark?.theirs === true;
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

/** The masthead's line under the partner's name: "and you, since 19 Nov", or "and you, matched today". */
export function andYouSince(matchedAt: number, now: number): string {
  const today = new Date(matchedAt).toDateString() === new Date(now).toDateString();
  return today ? "and you, matched today" : `and you, since ${formatShortDate(matchedAt)}`;
}

/**
 * Whether they're here, as the Duo home's masthead says it beside the photos:
 * "Kavya's here now" (live, with the mor dot) or a quiet line when they aren't.
 */
export function herePresence(presence: DuoPresence, name: string): { line: string; live: boolean } {
  if (presence.reconnecting) return { line: "Reconnecting…", live: false };
  switch (presence.state) {
    case "online":
      return { line: `${name}'s here now`, live: true };
    case "in_activity": {
      if (presence.activity) return { line: `${name}'s in ${ACTIVITIES[presence.activity].title}`, live: true };
      // In the games room but in no game: on the Games screen, looking through them.
      if (presence.room === "games") return { line: `${name}'s picking a game`, live: true };
      if (presence.room) return { line: `${name}'s in the ${ROOMS[presence.room].title}`, live: true };
      return { line: `${name}'s here now`, live: true };
    }
    case "away":
      return { line: `${name} stepped away`, live: false };
    case "offline":
      return { line: `${name} isn't here right now`, live: false };
  }
}

/** "This or That", "Music Room"…: what a moment came from. */
export function momentSource(moment: SharedMoment): string {
  return isActivityKind(moment.type) ? ACTIVITIES[moment.type].title : ROOMS[moment.room].title;
}

/**
 * Where a moment's "Do it again" goes: the game or activity it came from (a
 * Book Cricket stub opens Book Cricket, not the Games list or a room nothing
 * links to), else the room (a song you both loved, a movie night).
 */
export function momentPlace(moment: SharedMoment): { room: DuoRoomId; activity: ActivityKind | null } {
  return isActivityKind(moment.type)
    ? { room: ACTIVITIES[moment.type].room, activity: moment.type }
    : { room: moment.room, activity: null };
}

export interface YourMove {
  /** `reveal`: both of you have answered a game revealed together, and it's waiting for one of you to reveal it. */
  kind: "invitation" | "turn" | "owed" | "reveal" | "resume";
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

/**
 * The same games once both have answered: ready, until one of you taps Reveal
 * (Matches says "<name> answered" meanwhile). Said as each game's own ready
 * screen says it.
 */
const READY: Readonly<Partial<Record<ActivityKind, (name: string) => { title: string; detail: string }>>> = {
  our_questions: (name) => ({ title: `${name} answered tonight's question too`, detail: "Reveal both answers together" }),
  campus_memory: (name) => ({ title: `${name} shared a campus memory too`, detail: "Reveal both memories together" }),
  first_hangout: (name) => ({ title: `${name} made their hangout picks too`, detail: "Reveal them to see where you meet" }),
  campus_bingo: (name) => ({ title: `${name} marked their Campus Bingo too`, detail: "Reveal both cards to compare" }),
  song_swap: (name) => ({ title: `${name} picked a song for you too`, detail: "Reveal both songs together" }),
};

const MAX_MOVES = 3;

/**
 * What's waiting on the viewer, most pressing first: an invitation, then games
 * the other person has moved in (or answered too, waiting to be revealed),
 * then the viewer's own games part-way through.
 */
export function yourMoves(duo: Duo, partnerName: string, now: number): YourMove[] {
  const moves: YourMove[] = [];
  // Run out, it's gone from here as it is from Hang out's tile (roomInvite), on the same clock.
  const invitation = pendingInvitation(duo, now);
  if (invitation) {
    const ago = formatTimeAgo(invitation.createdAt, now);
    const where = invitation.activity ? "the game" : invitedTo(invitation);
    moves.push({
      kind: "invitation",
      title: `${partnerName} invited you to ${invitedTo(invitation)}.`,
      detail: `${ago === "Just now" ? ago : `${ago} ago`} · waiting in ${where}`,
      room: invitation.room,
      activity: invitation.activity,
      invitationId: invitation.id,
    });
  }
  const open = [...duo.runs]
    .filter((run) => run.status === "inProgress" || run.status === "readyToReveal")
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const ready = (run: DuoActivityRun) => run.status === "readyToReveal";
  for (const run of open.filter((candidate) => ready(candidate) || partnerMoved(candidate))) {
    const info = ACTIVITIES[run.kind];
    if (ready(run)) {
      const words = READY[run.kind]?.(partnerName) ?? { title: `${partnerName} is in too`, detail: "Reveal them together" };
      moves.push({ kind: "reveal", ...words, room: info.room, activity: run.kind });
      continue;
    }
    const owed = OWED[run.kind]?.(partnerName);
    moves.push(
      owed
        ? { kind: "owed", ...owed, room: info.room, activity: run.kind }
        : { kind: "turn", title: `Your turn in ${info.title}`, detail: "", room: info.room, activity: run.kind },
    );
  }
  for (const run of open.filter((candidate) => !ready(candidate) && !partnerMoved(candidate))) {
    const info = ACTIVITIES[run.kind];
    moves.push({ kind: "resume", title: `${info.title} · in progress`, detail: "", room: info.room, activity: run.kind });
  }
  return moves.slice(0, MAX_MOVES);
}
