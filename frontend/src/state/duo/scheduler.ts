// The simulated partner's clock: everything due by `now` is applied to the Duo
// and reported as the DuoEvents a real partner's app would have sent.
import { newId } from "@/lib/ids";
import type { Duo, DuoActivityRun, DuoEvent, Message, PartnerEvent } from "@/types";
import { isTimedRun } from "./model";
import { INVITATION_TTL_MS, partnerQueues, partnerReactsToMessage, partnerReactsToTrack } from "./rooms";

/** The earliest thing this Duo is waiting on, or null. */
export function nextDueForDuo(duo: Duo, now: number): number | null {
  if (duo.status !== "active") return null;
  let next: number | null = null;
  const consider = (time: number | null | undefined) => {
    if (time != null && time > now && (next === null || time < next)) next = time;
  };
  consider(duo.pendingReply?.typingAt);
  consider(duo.pendingReply?.dueAt);
  for (const run of duo.runs) {
    if (isTimedRun(run) && run.status === "waitingForPartner") consider(run.partnerDueAt);
  }
  for (const event of duo.partnerEvents) consider(event.dueAt);
  for (const invitation of duo.invitations) {
    if (invitation.status === "sent" || invitation.status === "pending") consider(invitation.expiresAt);
  }
  return next;
}

function deliverReply(duo: Duo, now: number, events: DuoEvent[]): Duo {
  const pending = duo.pendingReply;
  if (!pending) return duo;
  let next = duo;
  if (now >= pending.typingAt && next.messages.some((m) => m.from === "me" && m.status === "sent")) {
    next = {
      ...next,
      messages: next.messages.map(
        (m): Message => (m.from === "me" && m.status === "sent" ? { ...m, status: "read" } : m),
      ),
    };
  }
  if (now >= pending.dueAt) {
    const message: Message = {
      id: newId("msg", pending.dueAt),
      from: "them",
      text: pending.text,
      time: pending.dueAt,
      status: "read",
      reactions: [],
    };
    next = {
      ...next,
      pendingReply: null,
      lastActivityAt: pending.dueAt,
      messages: [...next.messages, message],
    };
    events.push({ type: "duo:message_sent", duoId: duo.id, who: "them", messageId: message.id, at: pending.dueAt });
  }
  return next;
}

function answerRuns(duo: Duo, now: number, events: DuoEvent[]): Duo {
  let latest = duo.lastActivityAt;
  let changed = false;
  const runs = duo.runs.map((run): DuoActivityRun => {
    if (!isTimedRun(run) || run.status !== "waitingForPartner") return run;
    if (run.partnerDueAt === null || now < run.partnerDueAt) return run;
    changed = true;
    latest = Math.max(latest, run.partnerDueAt);
    events.push({
      type: "duo:activity_response",
      duoId: duo.id,
      who: "them",
      kind: run.kind,
      runId: run.id,
      at: run.partnerDueAt,
    });
    return { ...run, status: "readyToReveal", partnerAnsweredAt: run.partnerDueAt, updatedAt: run.partnerDueAt };
  });
  return changed ? { ...duo, runs, lastActivityAt: latest } : duo;
}

function applyPartnerEvent(duo: Duo, event: PartnerEvent, events: DuoEvent[]): Duo {
  const at = event.dueAt;
  switch (event.type) {
    case "join_room":
      events.push({ type: "duo:joined", duoId: duo.id, who: "them", room: event.room, at });
      return { ...duo, partnerRoom: event.room };
    case "media_follow": {
      events.push({
        type: event.playing ? "duo:media_play" : "duo:media_pause",
        duoId: duo.id,
        who: "them",
        media: event.media,
        at,
      });
      return event.media === "music"
        ? { ...duo, music: { ...duo.music, partnerListening: event.playing } }
        : { ...duo, movie: { ...duo.movie, partnerWatching: event.playing } };
    }
    case "track_reaction":
      events.push({
        type: "duo:reaction_added",
        duoId: duo.id,
        who: "them",
        target: { kind: "track", trackId: event.trackId },
        emoji: event.emoji,
        at,
      });
      return partnerReactsToTrack(duo, event.trackId, event.emoji, at);
    case "queue_add":
      return partnerQueues(duo, event.trackId, at);
    case "message_reaction":
      events.push({
        type: "duo:reaction_added",
        duoId: duo.id,
        who: "them",
        target: { kind: "message", messageId: event.messageId },
        emoji: event.emoji,
        at,
      });
      return partnerReactsToMessage(duo, event.messageId, event.emoji, at);
    case "invite": {
      const id = newId("inv", at);
      events.push({ type: "duo:invitation", duoId: duo.id, who: "them", invitationId: id, room: event.room, status: "pending", at });
      return {
        ...duo,
        lastActivityAt: at,
        invitations: [
          ...duo.invitations,
          {
            id,
            from: "them",
            room: event.room,
            activity: event.activity,
            createdAt: at,
            status: "pending",
            respondedAt: null,
            expiresAt: at + INVITATION_TTL_MS,
          },
        ],
      };
    }
    case "invitation_seen":
      return {
        ...duo,
        invitations: duo.invitations.map((inv) =>
          inv.id === event.invitationId && inv.status === "sent" ? { ...inv, status: "pending" } : inv,
        ),
      };
    case "invitation_response": {
      const invitation = duo.invitations.find((inv) => inv.id === event.invitationId);
      if (!invitation || (invitation.status !== "sent" && invitation.status !== "pending")) return duo;
      events.push({
        type: "duo:invitation",
        duoId: duo.id,
        who: "them",
        invitationId: invitation.id,
        room: invitation.room,
        status: event.accept ? "accepted" : "declined",
        at,
      });
      return {
        ...duo,
        lastActivityAt: at,
        partnerRoom: event.accept ? invitation.room : duo.partnerRoom,
        invitations: duo.invitations.map((inv) =>
          inv.id === invitation.id
            ? { ...inv, status: event.accept ? "accepted" : "declined", respondedAt: at }
            : inv,
        ),
      };
    }
  }
}

function expireInvitations(duo: Duo, now: number): Duo {
  if (!duo.invitations.some((inv) => (inv.status === "sent" || inv.status === "pending") && inv.expiresAt <= now)) {
    return duo;
  }
  return {
    ...duo,
    invitations: duo.invitations.map((inv) =>
      (inv.status === "sent" || inv.status === "pending") && inv.expiresAt <= now
        ? { ...inv, status: "expired" }
        : inv,
    ),
  };
}

/** Applies everything due by `now` to one Duo. */
export function dueForDuo(duo: Duo, now: number): { duo: Duo; events: DuoEvent[] } {
  if (duo.status !== "active") return { duo, events: [] };
  const events: DuoEvent[] = [];
  let next = deliverReply(duo, now, events);
  next = answerRuns(next, now, events);
  const due = next.partnerEvents.filter((event) => event.dueAt <= now);
  if (due.length > 0) {
    next = { ...next, partnerEvents: next.partnerEvents.filter((event) => event.dueAt > now) };
    for (const event of due) next = applyPartnerEvent(next, event, events);
  }
  next = expireInvitations(next, now);
  return { duo: next, events };
}
