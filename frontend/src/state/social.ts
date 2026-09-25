// The student's Duos, as pure transitions (Discover, passes, undo, blocks,
// preferences, likes, the quota and matches are the server's; the Duo itself
// is still a local preview). Every function takes the current
// state and an explicit `now` and returns the next state, so the rules can be
// reasoned about (and later tested) without React. AppProvider owns the timers
// and the partner service and calls into these. Duo-level rules live in
// state/duo/ (model, activities, rooms, scheduler); this file is their entry point.
import { newId } from "@/lib/ids";
import type { PartnerReply } from "@/services/duo/DuoPartnerService";
import type {
  ConversationStarter,
  Duo,
  DuoEvent,
  DuoId,
  Message,
  MessageReactionEmoji,
  ProfileId,
} from "@/types";
import { EMPTY_MOVIE, EMPTY_MUSIC, newDuo, schedule } from "./duo/model";
import { dueForDuo, nextDueForDuo } from "./duo/scheduler";

export { duoIdFor } from "./duo/model";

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

/** A Duo on this device for a match the server made (never twice for one person). */
export function withDuoFor(state: SocialState, profileId: ProfileId, now: number): SocialState {
  if (state.duos.some((duo) => duo.profileId === profileId)) return state;
  return { ...state, duos: [newDuo(profileId, now), ...state.duos] };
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
    runs: [],
    moments: [],
    starter: null,
    savedPlanRunId: null,
    pendingReply: null,
    music: EMPTY_MUSIC,
    movie: EMPTY_MOVIE,
    invitations: [],
    partnerEvents: [],
    partnerRoom: null,
    roomVisits: {},
  }));
}

export function applyMute(state: SocialState, duoId: DuoId, muted: boolean): SocialState {
  return updateDuo(state, duoId, (duo) => (duo.muted === muted ? duo : { ...duo, muted }));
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

export interface SendOptions {
  online: boolean;
  reply: PartnerReply | null;
  /** How the partner reacts to this message, if at all. */
  reaction: (message: Message) => MessageReactionEmoji | null;
}

/**
 * Sends a message. Offline sends are kept as "failed" so they can be retried.
 * When a reply plan is given (and none is already on its way), the partner
 * starts typing and answers after a short delay, and may react to it.
 */
export function applySendMessage(
  state: SocialState,
  duoId: DuoId,
  text: string,
  now: number,
  options: SendOptions,
): SocialState {
  return updateDuo(state, duoId, (duo) => {
    const message: Message = {
      id: newId("msg", now),
      from: "me",
      text,
      time: now,
      status: options.online ? "sent" : "failed",
      reactions: [],
    };
    return withReply(
      {
        ...duo,
        messages: [...duo.messages, message],
        starter: null,
        lastActivityAt: now,
        lastSeenAt: now,
      },
      message,
      now,
      options,
    );
  });
}

export function applyRetryMessage(
  state: SocialState,
  duoId: DuoId,
  messageId: string,
  now: number,
  options: SendOptions,
): SocialState {
  if (!options.online) return state;
  return updateDuo(state, duoId, (duo) => {
    const message = duo.messages.find((m) => m.id === messageId);
    if (!message) return duo;
    const retried: Message = { ...message, status: "sent", time: now };
    return withReply(
      {
        ...duo,
        messages: duo.messages.map((m) => (m.id === messageId ? retried : m)),
        lastActivityAt: now,
      },
      retried,
      now,
      options,
    );
  });
}

function withReply(duo: Duo, message: Message, now: number, { online, reply, reaction }: SendOptions): Duo {
  if (!online) return duo;
  let next = duo;
  const emoji = reaction(message);
  if (emoji) {
    // They react just before their reply lands (or on its own, if they're done replying).
    const dueAt = reply && !duo.pendingReply ? now + reply.replyAfterMs - 250 : now + 1600;
    next = schedule(next, { type: "message_reaction", messageId: message.id, emoji, dueAt });
  }
  if (!reply || next.pendingReply) return next;
  return {
    ...next,
    pendingReply: {
      typingAt: now + reply.typingAfterMs,
      dueAt: now + reply.replyAfterMs,
      text: reply.text,
    },
    partnerReplies: next.partnerReplies + 1,
  };
}

// ---------------------------------------------------------------- scheduler

/** The earliest simulated event still in the future, or null. */
export function nextDueAt(state: SocialState, now: number): number | null {
  let next: number | null = null;
  for (const duo of state.duos) {
    const due = nextDueForDuo(duo, now);
    if (due !== null && (next === null || due < next)) next = due;
  }
  return next;
}

/**
 * Applies every simulated partner event due by `now` and returns them as the
 * DuoEvents a real partner's app would have sent.
 */
export function applyDue(state: SocialState, now: number): { state: SocialState; events: DuoEvent[] } {
  let changed = false;
  const events: DuoEvent[] = [];
  const duos = state.duos.map((duo) => {
    const result = dueForDuo(duo, now);
    if (result.duo !== duo) changed = true;
    events.push(...result.events);
    return result.duo;
  });
  return { state: changed ? { ...state, duos } : state, events };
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
