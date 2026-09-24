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
  | { kind: "scene"; movieId: string };

/**
 * The events two people's apps would exchange in real time. The prototype
 * publishes them locally (the viewer's actions and the simulated partner's);
 * a real build sends and receives the same shapes over a socket, so screens
 * that listen for them don't change. See services/duo/DuoSync.ts.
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
