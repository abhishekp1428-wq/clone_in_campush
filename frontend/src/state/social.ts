// The student's Duos, as pure transitions (Discover, passes, undo, blocks,
// preferences, likes, the quota, matches, the conversation and activities are
// the server's; the rooms are still kept on this device). Every function takes
// the current state and an explicit `now` and returns the next state, so the
// rules can be reasoned about (and tested) without React. AppProvider owns the
// timers and calls into these. Duo-level rules live in state/duo/ (model,
// activities, rooms, scheduler); this file is their entry point.
import { isActivityKind } from "@/config/activities";
import { afterDarkOn, isAfterDark } from "@/lib/duo";
import { isRecord } from "@/lib/parse";
import type { DuoMemberState, ServerMoment } from "@/services/duos/DuoService";
import type {
  DuoNaming,
  ActivitySummary,
  AfterDark,
  ConversationStarter,
  ConversationSummary,
  Duo,
  DuoActivityRun,
  DuoEvent,
  DuoGames,
  DuoId,
  Message,
  MessageReactionEmoji,
  MessageSender,
  ProfileId,
} from "@/types";
import { withServerRun, withServerRuns } from "./duo/activities";
import { withServerMoments } from "./duo/moments";
import {
  AFTER_DARK_OFF,
  NO_NAMING,
  EMPTY_ACTIVITY,
  EMPTY_CONVERSATION,
  EMPTY_MOVIE,
  EMPTY_MUSIC,
  newDuo,
} from "./duo/model";

export interface SocialFlags {
  /** The plan step after onboarding is done (plans themselves are the server's). */
  planStepDone: boolean;
  /** The "You're all set" moment has played on Discover. */
  discoverIntroSeen: boolean;
  /** The first-ever Duo has shown its welcome. */
  firstDuoWelcomeSeen: boolean;
  /** The first-ever match has introduced Duos. */
  firstMatchSeen: boolean;
}

export interface SocialState {
  duos: Duo[];
  flags: SocialFlags;
}

export const DEFAULT_FLAGS: SocialFlags = {
  planStepDone: false,
  discoverIntroSeen: false,
  firstDuoWelcomeSeen: false,
  firstMatchSeen: false,
};

export function initialSocialState(): SocialState {
  return {
    duos: [],
    flags: DEFAULT_FLAGS,
  };
}

export function findDuo(state: SocialState, duoId: DuoId): Duo | undefined {
  return state.duos.find((duo) => duo.id === duoId);
}

/** Applies `update` to one Duo; unchanged state is returned as is. */
export function updateDuo(
  state: SocialState,
  duoId: DuoId,
  update: (duo: Duo) => Duo,
): SocialState {
  let changed = false;
  const duos = state.duos.map((duo) => {
    if (duo.id !== duoId) return duo;
    const next = update(duo);
    if (next !== duo) changed = true;
    return next;
  });
  return changed ? { ...state, duos } : state;
}

/** Like updateDuo, for transitions that also return a value (e.g. a new run's id). */
export function updateDuoWith<T>(
  state: SocialState,
  duoId: DuoId,
  update: (duo: Duo) => { duo: Duo; value: T },
): { state: SocialState; value: T | null } {
  const duo = findDuo(state, duoId);
  if (!duo || duo.status !== "active") return { state, value: null };
  const result = update(duo);
  return { state: updateDuo(state, duoId, () => result.duo), value: result.value };
}

// ---------------------------------------------------------------- matches

/** One of the student's Duos, as the server has it (the matches list, a like, a snapshot). */
export interface ServerDuo {
  /** The match's id, which is the Duo's. */
  duoId: DuoId;
  profileId: ProfileId;
  createdAt: number;
  /** The student's own state there; null when the answer didn't include it (a like). */
  me: DuoMemberState | null;
  /** Its activities at a glance; null when the answer didn't include it (a like). */
  activity: ActivitySummary | null;
  /** What it has played of each game; absent when the answer didn't include it. */
  games?: DuoGames;
  /** Both After dark switches; absent when the answer didn't include them. */
  afterDark?: AfterDark;
  naming?: DuoNaming;
}

/** How Duos were keyed on this device before the server had them. */
const legacyDuoId = (profileId: ProfileId) => `duo-${profileId}`;

/**
 * Keeps this device's Duo for one of the server's in step with it:
 * - the server's id is the Duo's; one saved under the old `duo-<profileId>` id is
 *   renamed, keeping what's on this device;
 * - one that ended here while the server has it open (a suspension lifted, or the
 *   two matched again after a block was undone) starts afresh;
 * - mute is the server's; seen times only move forward (the device may have seen
 *   more since it last told the server).
 */
export function withServerDuo(state: SocialState, server: ServerDuo): SocialState {
  const index = state.duos.findIndex(
    (duo) => duo.id === server.duoId || duo.id === legacyDuoId(server.profileId),
  );
  const found = index === -1 ? undefined : state.duos[index];
  let duo: Duo =
    found && found.status === "active"
      ? { ...found, id: server.duoId }
      : newDuo(server.duoId, server.profileId, server.createdAt);
  if (server.me) {
    duo = {
      ...duo,
      muted: server.me.muted,
      lastSeenAt: Math.max(duo.lastSeenAt, server.me.lastSeenAt ?? 0),
      momentsSeenAt: Math.max(duo.momentsSeenAt, server.me.momentsSeenAt ?? 0),
    };
  }
  if (server.activity) duo = { ...duo, activity: server.activity };
  if (server.games) duo = { ...duo, games: server.games };
  if (server.afterDark) duo = withoutAfterDarkUnlessOn({ ...duo, afterDark: server.afterDark });
  if (server.naming) duo = { ...duo, naming: server.naming };
  const dropped = found !== undefined && (duo.runs !== found.runs || duo.moments !== found.moments || duo.invitations !== found.invitations);
  if (found && !dropped && sameDuo(found, duo)) return state;
  if (index === -1) return { ...state, duos: [duo, ...state.duos] };
  return { ...state, duos: state.duos.map((existing, i) => (i === index ? duo : existing)) };
}

/**
 * The Duo's games summary as the server has it now (read again after a game
 * finished): how often each game was played and how the last one went.
 */
export function withServerGames(state: SocialState, duoId: DuoId, games: DuoGames): SocialState {
  return updateDuo(state, duoId, (duo) =>
    duo.status !== "active" || sameValue(duo.games, games) ? duo : { ...duo, games },
  );
}

/** Whether `next` changes nothing withServerDuo can change. */
function sameDuo(prev: Duo, next: Duo): boolean {
  return (
    prev.id === next.id &&
    prev.status === next.status &&
    prev.muted === next.muted &&
    prev.afterDark?.mine === next.afterDark?.mine &&
    prev.afterDark?.theirs === next.afterDark?.theirs &&
    sameValue(prev.naming, next.naming) &&
    prev.lastSeenAt === next.lastSeenAt &&
    prev.momentsSeenAt === next.momentsSeenAt &&
    prev.messages === next.messages &&
    prev.activity.runs === next.activity.runs &&
    prev.activity.readyAt === next.activity.readyAt &&
    sameValue(prev.games, next.games)
  );
}

/** The same plain data (what the server sent), whatever order its keys came in. */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, i) => sameValue(item, b[i]));
  }
  if (!isRecord(a) || !isRecord(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && sameValue(a[key], b[key]))
  );
}

/**
 * After the server blocked someone: their Duo is removed on this device (its
 * conversation, rooms and moments included).
 */
export function applyBlock(state: SocialState, profileId: ProfileId): SocialState {
  return { ...state, duos: state.duos.filter((duo) => duo.profileId !== profileId) };
}


// --------------------------------------------------------------------- duos

/** Ends a Duo. Both people lose its conversation, rooms and moments. */
export function applyUnmatch(state: SocialState, duoId: DuoId, now: number): SocialState {
  return updateDuo(state, duoId, (duo) => ({
    ...duo,
    status: "ended",
    endedAt: now,
    messages: [],
    conversation: EMPTY_CONVERSATION,
    runs: [],
    activity: EMPTY_ACTIVITY,
    games: {},
    afterDark: AFTER_DARK_OFF,
    naming: NO_NAMING,
    moments: [],
    starter: null,
    savedPlanRunId: null,
    music: EMPTY_MUSIC,
    movie: EMPTY_MOVIE,
    invitations: [],
    roomVisits: {},
  }));
}

export function applyMute(state: SocialState, duoId: DuoId, muted: boolean): SocialState {
  return updateDuo(state, duoId, (duo) => (duo.muted === muted ? duo : { ...duo, muted }));
}

/** Both After dark switches, as the server answered (or the viewer's own, ahead of it). */
/** The Duo's name, a proposal, or a board switch, as the server last said. */
export function applyNaming(state: SocialState, duoId: DuoId, naming: DuoNaming): SocialState {
  return updateDuo(state, duoId, (duo) => (sameValue(duo.naming, naming) ? duo : { ...duo, naming }));
}

export function applyAfterDark(state: SocialState, duoId: DuoId, afterDark: AfterDark): SocialState {
  return updateDuo(state, duoId, (duo) =>
    duo.afterDark?.mine === afterDark.mine && duo.afterDark?.theirs === afterDark.theirs
      ? withoutAfterDarkUnlessOn(duo)
      : withoutAfterDarkUnlessOn({ ...duo, afterDark }),
  );
}

/**
 * While either of you has After dark off, this phone keeps nothing of it either:
 * its runs, moments and invitations go (the server keeps them, and sends them
 * again once both are on). Unchanged lists stay the same objects.
 */
export function withoutAfterDarkUnlessOn(duo: Duo): Duo {
  if (afterDarkOn(duo)) return duo;
  const runs = duo.runs.filter((run) => !isAfterDark(run.kind));
  const moments = duo.moments.filter((moment) => !(isActivityKind(moment.type) && isAfterDark(moment.type)));
  const invitations = duo.invitations.filter((invitation) => !invitation.activity || !isAfterDark(invitation.activity));
  if (runs.length === duo.runs.length && moments.length === duo.moments.length && invitations.length === duo.invitations.length) {
    return duo;
  }
  return {
    ...duo,
    runs: runs.length === duo.runs.length ? duo.runs : runs,
    moments: moments.length === duo.moments.length ? duo.moments : moments,
    invitations: invitations.length === duo.invitations.length ? duo.invitations : invitations,
  };
}

export function applyMarkSeen(state: SocialState, duoId: DuoId, now: number): SocialState {
  return updateDuo(state, duoId, (duo) => ({ ...duo, lastSeenAt: now }));
}

/** The Duo home has shown its newest moments. */
export function applyMarkMomentsSeen(state: SocialState, duoId: DuoId, now: number): SocialState {
  return updateDuo(state, duoId, (duo) =>
    duo.moments.some((moment) => moment.createdAt > duo.momentsSeenAt)
      ? { ...duo, momentsSeenAt: now }
      : duo,
  );
}

export function applySetStarter(
  state: SocialState,
  duoId: DuoId,
  starter: ConversationStarter | null,
): SocialState {
  return updateDuo(state, duoId, (duo) =>
    duo.starter === starter ? duo : { ...duo, starter },
  );
}

// ------------------------------------------------------------ conversation
//
// The conversation is the server's. These keep the loaded part of it (and the
// viewer's own messages still on their way) in step with what the server says.

/** A message's place: by the server's seq, the viewer's pending ones after. */
function inOrder(messages: Message[]): Message[] {
  return [...messages].sort((a, b) => {
    if (a.seq !== null && b.seq !== null) return a.seq - b.seq;
    if (a.seq !== null) return -1;
    if (b.seq !== null) return 1;
    return a.time - b.time;
  });
}

/** Own messages the other person has read show as "read" (only with receipts). */
function withReadMarks(messages: Message[], partnerReadUpTo: number | null): Message[] {
  if (partnerReadUpTo === null) return messages;
  return messages.map((message) =>
    message.from === "me" && message.seq !== null && message.seq <= partnerReadUpTo && message.status === "sent"
      ? { ...message, status: "read" }
      : message,
  );
}

function lastOf(messages: Message[]): ConversationSummary["last"] {
  const last = [...messages].reverse().find((message) => message.seq !== null);
  return last ? { from: last.from, text: last.text, time: last.time } : null;
}

/** The server's summary of a Duo's conversation (the matches list, a snapshot). */
export function withConversation(
  state: SocialState,
  duoId: DuoId,
  summary: ConversationSummary,
): SocialState {
  return updateDuo(state, duoId, (duo) => ({
    ...duo,
    conversation: summary,
    messages: withReadMarks(duo.messages, summary.partnerReadUpTo),
  }));
}

/**
 * Messages from the server (a page, a send's answer, a live message): each
 * replaces the copy with the same id, or the viewer's pending copy with the same
 * client id; the rest are added in order. `partnerReadUpTo`: from a page (undefined
 * leaves it as it was).
 */
export function withServerMessages(
  state: SocialState,
  duoId: DuoId,
  incoming: readonly Message[],
  partnerReadUpTo?: number | null,
): SocialState {
  if (incoming.length === 0 && partnerReadUpTo === undefined) return state;
  return updateDuo(state, duoId, (duo) => {
    let messages = [...duo.messages];
    for (const message of incoming) {
      const index = messages.findIndex(
        (m) => m.id === message.id || (message.clientId !== null && m.clientId === message.clientId),
      );
      const kept = index >= 0 ? messages[index] : undefined;
      // A copy already marked read stays read.
      const merged: Message = kept?.status === "read" ? { ...message, status: "read" } : message;
      if (index >= 0) messages[index] = merged;
      else messages.push(merged);
    }
    const readUpTo = partnerReadUpTo === undefined ? duo.conversation.partnerReadUpTo : partnerReadUpTo;
    messages = withReadMarks(inOrder(messages), readUpTo);
    const lastSeq = Math.max(duo.conversation.lastSeq, ...messages.map((m) => m.seq ?? 0));
    const newest = messages.reduce((latest, m) => Math.max(latest, m.time), duo.lastActivityAt);
    return {
      ...duo,
      messages,
      starter: incoming.some((m) => m.from === "me") ? null : duo.starter,
      lastActivityAt: newest,
      conversation: {
        ...duo.conversation,
        lastSeq,
        last: lastOf(messages) ?? duo.conversation.last,
        partnerReadUpTo: readUpTo,
      },
    };
  });
}

/** A message from the other person arrived live: one more unread (until the chat reads it). */
export function withUnreadFromThem(state: SocialState, duoId: DuoId): SocialState {
  return updateDuo(state, duoId, (duo) => ({
    ...duo,
    conversation: { ...duo.conversation, unread: duo.conversation.unread + 1 },
  }));
}

/** The viewer's own message, on its way to the server. */
export function withPendingMessage(
  state: SocialState,
  duoId: DuoId,
  message: Message,
): SocialState {
  return updateDuo(state, duoId, (duo) => ({
    ...duo,
    messages: inOrder([...duo.messages.filter((m) => m.clientId !== message.clientId), message]),
    starter: null,
    lastActivityAt: message.time,
    lastSeenAt: message.time,
  }));
}

/** A message of the viewer's changes state before the server has it ("sending" or "failed"). */
export function withMessageStatus(
  state: SocialState,
  duoId: DuoId,
  clientId: string,
  status: "sending" | "failed",
): SocialState {
  return updateDuo(state, duoId, (duo) => ({
    ...duo,
    messages: duo.messages.map((m) => (m.clientId === clientId && m.seq === null ? { ...m, status } : m)),
  }));
}

/** The other person has read the viewer's messages up to `upToSeq`. */
export function withPartnerRead(
  state: SocialState,
  duoId: DuoId,
  upToSeq: number,
  at: number = Date.now(),
): SocialState {
  return updateDuo(state, duoId, (duo) => {
    const readUpTo = Math.max(duo.conversation.partnerReadUpTo ?? 0, upToSeq);
    return {
      ...duo,
      messages: withReadMarks(duo.messages, readUpTo),
      conversation: { ...duo.conversation, partnerReadUpTo: readUpTo, partnerReadAt: at },
    };
  });
}

/** Their device has the conversation up to `upToSeq`: the second tick. */
export function withPartnerDelivered(
  state: SocialState,
  duoId: DuoId,
  upToSeq: number,
): SocialState {
  return updateDuo(state, duoId, (duo) => ({
    ...duo,
    conversation: {
      ...duo.conversation,
      partnerDeliveredUpTo: Math.max(duo.conversation.partnerDeliveredUpTo, upToSeq),
    },
  }));
}

/** The viewer has read up to `upToSeq`: what's left unread is what came after. */
export function withViewerRead(state: SocialState, duoId: DuoId, upToSeq: number): SocialState {
  return updateDuo(state, duoId, (duo) => {
    const unread = duo.messages.filter((m) => m.from === "them" && (m.seq ?? 0) > upToSeq).length;
    return unread === duo.conversation.unread
      ? duo
      : { ...duo, conversation: { ...duo.conversation, unread } };
  });
}

/** Someone's reaction on a message changed (null: taken back). */
export function withMessageReaction(
  state: SocialState,
  duoId: DuoId,
  messageId: string,
  from: MessageSender,
  emoji: MessageReactionEmoji | null,
  at: number,
): SocialState {
  return updateDuo(state, duoId, (duo) => ({
    ...duo,
    messages: duo.messages.map((message) => {
      if (message.id !== messageId) return message;
      const others = message.reactions.filter((r) => r.from !== from);
      return { ...message, reactions: emoji ? [...others, { emoji, from, at }] : others };
    }),
  }));
}

/** A message was taken out of the conversation (a moderator). */
export function withoutMessage(state: SocialState, duoId: DuoId, messageId: string): SocialState {
  return updateDuo(state, duoId, (duo) =>
    duo.messages.some((m) => m.id === messageId)
      ? { ...duo, messages: duo.messages.filter((m) => m.id !== messageId) }
      : duo,
  );
}

// ---------------------------------------------------------------- activities

/**
 * Runs the server just listed for a Duo (when it opens). A listing started before
 * After dark went off can land after it: its After dark runs stay off the phone.
 */
export function withActivityRuns(
  state: SocialState,
  duoId: DuoId,
  runs: readonly DuoActivityRun[],
  partnerName: string | null,
): SocialState {
  return updateDuo(state, duoId, (duo) =>
    duo.status === "active" ? withoutAfterDarkUnlessOn(withServerRuns(duo, runs, partnerName)) : duo,
  );
}

/** The Duo's shared history as the server keeps it (Phase 16). */
export function withSharedMoments(
  state: SocialState,
  duoId: DuoId,
  moments: readonly ServerMoment[],
  partnerName: string | null,
): SocialState {
  return updateDuo(state, duoId, (duo) =>
    duo.status === "active" ? withoutAfterDarkUnlessOn(withServerMoments(duo, moments, partnerName)) : duo,
  );
}

/**
 * One run as the server showed it (an answer's response, a live event). An answer
 * sent before After dark went off can come back after it: that run stays off the phone.
 */
export function withActivityRun(
  state: SocialState,
  duoId: DuoId,
  run: DuoActivityRun,
  partnerName: string | null,
): SocialState {
  return updateDuo(state, duoId, (duo) =>
    duo.status === "active" ? withoutAfterDarkUnlessOn(withServerRun(duo, run, partnerName)) : duo,
  );
}

/** The Duo's pinned plan, as the server says (a snapshot). */
export function withSavedPlan(state: SocialState, duoId: DuoId, runId: string | null): SocialState {
  return updateDuo(state, duoId, (duo) =>
    duo.savedPlanRunId === runId ? duo : { ...duo, savedPlanRunId: runId },
  );
}

/** `duo:moment_created` for every moment in `next` that `prev` didn't have. */
export function momentEvents(prev: SocialState, next: SocialState): DuoEvent[] {
  if (prev.duos === next.duos) return [];
  const events: DuoEvent[] = [];
  for (const duo of next.duos) {
    const before = prev.duos.find((d) => d.id === duo.id);
    if (before && before.moments === duo.moments) continue;
    const known = new Set(before?.moments.map((moment) => moment.id));
    for (const moment of duo.moments) {
      if (!known.has(moment.id)) {
        events.push({
          type: "duo:moment_created",
          duoId: duo.id,
          momentId: moment.id,
          title: moment.title,
          at: moment.createdAt,
        });
      }
    }
  }
  return events;
}

// -------------------------------------------------------------------- reset

/** Developer reset: clears this device's Duos (the plan step and tips stay seen). */
export function resetSocialState(state: SocialState): SocialState {
  return { ...initialSocialState(), flags: state.flags };
}
