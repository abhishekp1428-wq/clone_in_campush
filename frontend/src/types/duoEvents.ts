import type {
  ActivityKind,
  DuoId,
  DuoRoomId,
  InvitationStatus,
  Participant,
} from "./duo";

/** What a reaction was left on. */
export type ReactionTarget =
  | { kind: "message"; messageId: string }
  | { kind: "track"; trackId: string }
  | { kind: "scene"; movieId: string }
  | { kind: "screening" };

/**
 * The events two people's apps exchange in real time: the viewer's own actions,
 * published on this device, and the other person's, from the server's realtime
 * connection. See services/duo/DuoSync.ts.
 */
export type DuoEvent =
  | { type: "duo:joined"; duoId: DuoId; who: Participant; room: DuoRoomId; at: number }
  | { type: "duo:left"; duoId: DuoId; who: Participant; room: DuoRoomId; at: number }
  | {
      type: "duo:activity_started";
      duoId: DuoId;
      who: Participant;
      kind: ActivityKind;
      runId: string;
      at: number;
    }
  | {
      type: "duo:activity_response";
      duoId: DuoId;
      who: Participant;
      kind: ActivityKind;
      runId: string;
      at: number;
    }
  | { type: "duo:activity_completed"; duoId: DuoId; kind: ActivityKind; runId: string; at: number }
  | { type: "duo:message_sent"; duoId: DuoId; who: Participant; messageId: string; at: number }
  | {
      type: "duo:reaction_added";
      duoId: DuoId;
      who: Participant;
      target: ReactionTarget;
      emoji: string;
      at: number;
    }
  | { type: "duo:moment_created"; duoId: DuoId; momentId: string; title: string; at: number }
  | { type: "duo:media_play"; duoId: DuoId; who: Participant; media: "music" | "movie"; at: number }
  | { type: "duo:media_pause"; duoId: DuoId; who: Participant; media: "music" | "movie"; at: number }
  | {
      type: "duo:invitation";
      duoId: DuoId;
      who: Participant;
      invitationId: string;
      room: DuoRoomId;
      status: InvitationStatus;
      at: number;
    };
