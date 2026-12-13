// The one realtime connection a signed-in app keeps (GET /v1/realtime, a WebSocket).
// The session cookie authenticates it; nothing secret goes in the URL.
//
// - It reconnects on its own (backoff with jitter, sooner when the device comes
//   back online), except when the server says the student must sign in (4401)
//   or isn't allowed (4403). When the server is what closed it (a deploy closes
//   every connection at once), the first retry waits a random 1 to 20 s, so the
//   phones don't all come back in the same second.
// - It pings every 25 s (the server closes a silent connection after 75 s).
// - It remembers what the app asked for (the Duo that's open, the room it's in,
//   whether the app is visible) and says it again after every reconnect, so a
//   reconnect is invisible to screens. What was missed while disconnected is
//   re-read from REST by whoever listens to `ready`.
import type { RunDto } from "@/services/activities/HttpActivityService";
import type { components } from "@/services/api/schema.gen";
import type { MediaCommand } from "@/services/rooms/RoomsService";
import type {
  ActivityKind,
  DuoId,
  DuoPresenceState,
  DuoRoomId,
  MessageReactionEmoji,
  Participant,
} from "@/types";

export type RealtimeStatus =
  | "idle" // not started (signed out)
  | "connecting" // the first connection
  | "open"
  | "reconnecting" // it dropped; trying again
  | "unauthorized"; // the server says: sign in again (it won't reconnect)

export type ServerEvent =
  | { type: "ready"; at: string }
  | { type: "pong"; at: string }
  | { type: "duo:joined"; duoId: DuoId; version: number; at: string }
  | {
      type: "presence:update";
      duoId: DuoId;
      state: DuoPresenceState;
      room: DuoRoomId | null;
      /** The game they're in, when it's one. */
      activity?: ActivityKind | null;
      at: string;
    }
  | { type: "match:new"; duoId: DuoId; at: string }
  | { type: "duo:ended"; duoId: DuoId; at: string }
  /** A member's After dark switch changed: re-read the Duo and its runs. */
  | { type: "duo:after-dark"; duoId: DuoId; at: string }
  | { type: "duo:named"; duoId: DuoId; at: string }
  /** Swim Team: both phones are ready; the swim starts at `startAt` (server time). */
  | { type: "game:start"; duoId: DuoId; runId: string; seed: number; startAt: string; serverTime: string; at: string }
  /** Swim Team: the other phone's steer, stamped with the server's time. */
  | { type: "game:input"; duoId: DuoId; runId: string; tick: number; steer: 0 | 1; serverTime: string; at: string }
  /** Swim Team: the other phone left the swim. */
  | { type: "game:ended"; duoId: DuoId; runId: string; reason: "left"; at: string }
  | { type: "session:revoked"; at: string }
  | { type: "error"; code: string; command: string; duoId?: DuoId; at: string }
  | { type: "typing" | "typing:stop"; duoId: DuoId; at: string }
  | { type: "movie:reaction"; duoId: DuoId; emoji: MovieEmoji; at: string }
  | { type: "message:new"; duoId: DuoId; message: components["schemas"]["MessageOut"]; at: string }
  | {
      type: "message:reaction";
      duoId: DuoId;
      messageId: string;
      emoji: MessageReactionEmoji | null;
      from: Participant;
      at: string;
    }
  | { type: "message:read"; duoId: DuoId; upToSeq: number; at: string }
  // Their device has it: the second tick.
  | { type: "message:delivered"; duoId: DuoId; upToSeq: number; at: string }
  // The sender edited it or took it back: re-read that one message.
  | { type: "message:changed"; duoId: DuoId; messageId: string; at: string }
  | { type: "message:removed"; duoId: DuoId; messageId: string; at: string }
  // Who answered which part of a run: never what.
  | {
      type: "activity:answered";
      duoId: DuoId;
      runId: string;
      kind: ActivityKind;
      roundKey: string | null;
      by: Participant;
      at: string;
    }
  | { type: "activity:ready"; duoId: DuoId; runId: string; kind: ActivityKind; at: string }
  // The run as the viewer sees it (the other person's answers only once revealed).
  | {
      type: "activity:started" | "activity:revealed" | "activity:completed" | "activity:updated";
      duoId: DuoId;
      run: RunDto;
      at: string;
    }
  | {
      type: "invitation:new" | "invitation:updated";
      duoId: DuoId;
      invitation: components["schemas"]["InvitationOut"];
      at: string;
    }
  | { type: "queue:added"; duoId: DuoId; items: components["schemas"]["QueueItemOut"][]; at: string }
  | ({ type: "track:reaction"; duoId: DuoId; at: string } & components["schemas"]["TrackReactionsOut"])
  | ({ type: "scene:reaction"; duoId: DuoId; at: string } & components["schemas"]["SceneReactionsOut"])
  | { type: "media:state"; duoId: DuoId; state: components["schemas"]["MediaStateOut"]; at: string }
  // Campus: a post's new like count (to its author only, never who liked it)…
  | { type: "campus:post:likes"; postId: string; likeCount: number; at: string }
  // …someone asking the viewer to play, and invitations closing…
  | {
      type: "campus:invite";
      inviteId: string;
      postId: string;
      expiresAt: string;
      inviter: components["schemas"]["CampusPersonOut"];
      at: string;
    }
  | { type: "campus:invite:declined" | "campus:invite:cancelled"; inviteId: string; at: string }
  // …and a game starting or changing (re-read it).
  | { type: "campus:game:started"; gameId: string; inviteId: string; at: string }
  | { type: "campus:game:updated"; gameId: string; at: string };

/** The reactions a screening offers; the server takes no others. */
export type MovieEmoji = "😂" | "❤️" | "😮";

type Command =
  | { type: "ping" }
  | { type: "visibility"; visible: boolean }
  | { type: "duo:join"; duoId: DuoId }
  | { type: "duo:leave"; duoId: DuoId }
  // A game says which one: the other person sees "Kavya's in Book Cricket".
  | { type: "room:enter"; duoId: DuoId; room: DuoRoomId; activity?: ActivityKind }
  | { type: "room:leave"; duoId: DuoId; room: DuoRoomId }
  | { type: "typing" | "typing:stop"; duoId: DuoId }
  | { type: "movie:reaction"; duoId: DuoId; emoji: MovieEmoji }
  | ({ type: "media:command"; duoId: DuoId; media: "music" | "movie" } & MediaCommand)
  // Swim Team (After dark, live): ready, a steer (or the once-a-second keepalive), leaving.
  | { type: "game:ready"; duoId: DuoId; runId: string }
  | { type: "game:input"; duoId: DuoId; runId: string; tick: number; steer: 0 | 1 }
  | { type: "game:leave"; duoId: DuoId; runId: string };

export const PING_MS = 25_000;
/** "Typing" is said at most this often per Duo (the server drops anything more). */
export const TYPING_EVERY_MS = 3_000;
/**
 * A phone's connection can die without saying so: a lift, a change of network.
 * Heard nothing for this long, even with pings going out, and it's gone.
 */
const SILENCE_MS = PING_MS + 10_000;
/** How long a connection gets to answer when the app comes back to the front. */
export const WAKE_ANSWER_MS = 4_000;
/** How long an attempt to connect gets before it counts as failed. */
export const CONNECT_TIMEOUT_MS = 10_000;
const BACKOFF_MS = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000];
/**
 * How long the first retry waits after the server closed the connection (not
 * the phone losing its signal): somewhere in this range, the same for every
 * code below. Every connected phone is closed at the same moment on a deploy.
 */
export const SERVER_CLOSE_RETRY_MS = { min: 1_000, max: 20_000 } as const;
/**
 * A close within this long of the phone's network changing kind (Wi-Fi to mobile
 * data) is the phone's own doing, whatever the code says: it isn't spread out.
 */
const NETWORK_SWITCH_MS = 10_000;
const CLOSE_GOING_AWAY = 1001;
const CLOSE_ABNORMAL = 1006;
const CLOSE_SERVICE_RESTART = 1012;
/** Closes that mean the server (or the path to it) went away. */
const SERVER_CLOSES: ReadonlySet<number> = new Set([CLOSE_GOING_AWAY, CLOSE_ABNORMAL, CLOSE_SERVICE_RESTART]);
const CLOSE_UNAUTHORIZED = 4401;
const CLOSE_FORBIDDEN = 4403;

type SocketFactory = (url: string) => WebSocket;

/** The browser's network information (not in every browser, nor in the DOM's types). */
interface NetworkInformation extends EventTarget {
  /** "wifi", "cellular"…, where the browser says. */
  type?: string;
}

const networkInformation = () => (navigator as Navigator & { connection?: NetworkInformation }).connection;

export interface RealtimeOptions {
  url?: string;
  socket?: SocketFactory;
  random?: () => number;
}

const SERVER_EVENTS: ReadonlySet<string> = new Set([
  "ready",
  "pong",
  "duo:joined",
  "presence:update",
  "match:new",
  "duo:ended",
  "duo:after-dark",
  "duo:named",
  "game:start",
  "game:input",
  "game:ended",
  "session:revoked",
  "error",
  "typing",
  "typing:stop",
  "movie:reaction",
  "message:new",
  "message:reaction",
  "message:read",
  "message:removed",
  "message:delivered",
  "message:changed",
  "activity:started",
  "activity:answered",
  "activity:ready",
  "activity:revealed",
  "activity:completed",
  "activity:updated",
  "invitation:new",
  "invitation:updated",
  "queue:added",
  "track:reaction",
  "scene:reaction",
  "media:state",
  "campus:post:likes",
  "campus:invite",
  "campus:invite:declined",
  "campus:invite:cancelled",
  "campus:game:started",
  "campus:game:updated",
]);

function isServerEvent(value: unknown): value is ServerEvent {
  return (
    typeof value === "object" &&
    value !== null &&
    "type" in value &&
    typeof value.type === "string" &&
    SERVER_EVENTS.has(value.type)
  );
}

/** The realtime endpoint next to the API (the app's own origin in development). */
export function realtimeUrl(): string {
  const api = (import.meta.env.VITE_API_ORIGIN ?? "").replace(/\/+$/, "");
  const base = api || `${window.location.protocol}//${window.location.host}`;
  return `${base.replace(/^http/, "ws")}/v1/realtime`;
}

export class RealtimeClient {
  private socket: WebSocket | null = null;
  private wanted = false;
  private attempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private pingTimer: ReturnType<typeof setInterval> | undefined;
  private connectTimer: ReturnType<typeof setTimeout> | undefined;
  private wakeTimer: ReturnType<typeof setTimeout> | undefined;
  private lastHeard = 0;
  private currentStatus: RealtimeStatus = "idle";
  private readonly statusListeners = new Set<(status: RealtimeStatus) => void>();
  private readonly eventListeners = new Set<(event: ServerEvent) => void>();
  // What the app asked for, said again after every reconnect.
  private readonly duos = new Set<DuoId>();
  private room: { duoId: DuoId; room: DuoRoomId; activity?: ActivityKind } | null = null;
  private visible = true;
  private readonly typedAt = new Map<DuoId, number>();
  private networkType: string | undefined;
  private networkSwitchedAt = -Infinity;

  private readonly options: RealtimeOptions;

  constructor(options: RealtimeOptions = {}) {
    this.options = options;
  }

  get status(): RealtimeStatus {
    return this.currentStatus;
  }

  onStatus(listener: (status: RealtimeStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  on(listener: (event: ServerEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  /** Connects (for a signed-in student). Calling it again is harmless. */
  start(): void {
    if (this.wanted) return;
    this.wanted = true;
    this.attempt = 0;
    const network = networkInformation();
    this.networkType = network?.type;
    network?.addEventListener("change", this.networkChanged);
    this.connect("connecting");
  }

  /** Disconnects for good (signed out). Forgets what was joined. */
  stop(): void {
    this.wanted = false;
    this.duos.clear();
    this.room = null;
    networkInformation()?.removeEventListener("change", this.networkChanged);
    clearTimeout(this.reconnectTimer);
    this.teardown();
    this.setStatus("idle");
  }

  /**
   * The app came back to the front, or the network came back. If it's down, try
   * now instead of waiting out the backoff; if it looks up, find out, because a
   * socket that died while the phone slept can look open for minutes.
   */
  wake(): void {
    if (!this.wanted) return;
    if (this.currentStatus === "reconnecting") {
      if (this.socket) return; // already trying
      clearTimeout(this.reconnectTimer);
      this.connect("reconnecting");
    } else if (this.currentStatus === "open") {
      clearTimeout(this.wakeTimer);
      this.send({ type: "ping" });
      this.wakeTimer = setTimeout(() => this.drop(), WAKE_ANSWER_MS);
    }
  }

  joinDuo(duoId: DuoId): void {
    this.duos.add(duoId);
    this.send({ type: "duo:join", duoId });
    // A room screen may have said where it is before the Duo was joined (React runs a
    // child's effects first): say it again now that the server will accept it.
    if (this.room?.duoId === duoId) this.send({ type: "room:enter", ...this.room });
  }

  /** Whether this Duo is the one the app has joined: the one on screen. */
  isJoined(duoId: DuoId): boolean {
    return this.duos.has(duoId);
  }

  leaveDuo(duoId: DuoId): void {
    this.duos.delete(duoId);
    if (this.room?.duoId === duoId) this.room = null;
    this.send({ type: "duo:leave", duoId });
  }

  /** In a room, and in which game there, if it's one. */
  enterRoom(duoId: DuoId, room: DuoRoomId, activity: ActivityKind | null = null): void {
    this.room = activity ? { duoId, room, activity } : { duoId, room };
    this.send({ type: "room:enter", ...this.room });
  }

  leaveRoom(duoId: DuoId, room: DuoRoomId): void {
    if (this.room?.duoId === duoId && this.room.room === room) this.room = null;
    this.send({ type: "room:leave", duoId, room });
  }

  /** The student is typing in this Duo's chat (said at most every few seconds). */
  typing(duoId: DuoId, now: number = Date.now()): void {
    if (now - (this.typedAt.get(duoId) ?? -Infinity) < TYPING_EVERY_MS) return;
    this.typedAt.set(duoId, now);
    this.send({ type: "typing", duoId });
  }

  /**
   * The student stopped: emptied the box, paused, sent it, or left. Saying so
   * clears the dots at once, and the next keystroke is said straight away.
   */
  stopTyping(duoId: DuoId): void {
    if (this.typedAt.delete(duoId)) this.send({ type: "typing:stop", duoId });
  }

  /** A reaction during a screening: it floats up the other person's screen. */
  movieReaction(duoId: DuoId, emoji: MovieEmoji): void {
    this.send({ type: "movie:reaction", duoId, emoji });
  }

  /**
   * Play, pause, seek… for both members, over the open connection (the fastest
   * way). Returns false when there's no open connection to the Duo: send it by
   * REST instead.
   */
  mediaCommand(duoId: DuoId, media: "music" | "movie", command: MediaCommand): boolean {
    if (!this.duos.has(duoId)) return false;
    return this.send({ type: "media:command", duoId, media, ...command });
  }

  /** Swim Team: this phone is on the game screen and ready. */
  gameReady(duoId: DuoId, runId: string): boolean {
    return this.send({ type: "game:ready", duoId, runId });
  }

  /** Swim Team: this phone's steer from `tick` on (scheduled a few ticks ahead). */
  gameInput(duoId: DuoId, runId: string, tick: number, steer: 0 | 1): boolean {
    return this.send({ type: "game:input", duoId, runId, tick, steer });
  }

  /** Swim Team: this phone is leaving the swim (it ends for the other one too). */
  gameLeave(duoId: DuoId, runId: string): boolean {
    return this.send({ type: "game:leave", duoId, runId });
  }

  setVisible(visible: boolean): void {
    if (this.visible === visible) return;
    this.visible = visible;
    this.send({ type: "visibility", visible });
  }

  // ------------------------------------------------------------------ internals

  /**
   * The phone's network changed under the connection. Only a change of kind counts
   * (Wi-Fi to mobile data), not a new speed estimate: it kills the socket without
   * the server having closed anything, and the phone, not a deploy, is the reason.
   * A connection that looks open is checked, one that is down is retried at once.
   */
  private readonly networkChanged = (): void => {
    const type = networkInformation()?.type;
    if (type !== undefined && type === this.networkType) return;
    this.networkType = type;
    this.networkSwitchedAt = Date.now();
    this.wake();
  };

  private connect(status: RealtimeStatus): void {
    this.teardown();
    this.setStatus(status);
    const url = this.options.url ?? realtimeUrl();
    const socket = this.options.socket ? this.options.socket(url) : new WebSocket(url);
    this.socket = socket;
    this.connectTimer = setTimeout(() => this.drop(), CONNECT_TIMEOUT_MS);
    socket.onmessage = (message: MessageEvent) => {
      this.lastHeard = Date.now();
      clearTimeout(this.wakeTimer);
      if (typeof message.data !== "string") return;
      let parsed: unknown;
      try {
        parsed = JSON.parse(message.data);
      } catch {
        return;
      }
      if (isServerEvent(parsed)) this.receive(parsed);
    };
    socket.onclose = (close: CloseEvent) => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.stopTimers();
      this.closed(close.code, true);
    };
  }

  private receive(event: ServerEvent): void {
    if (event.type === "ready") {
      this.attempt = 0;
      this.setStatus("open");
      this.stopTimers();
      this.pingTimer = setInterval(() => {
        if (Date.now() - this.lastHeard > SILENCE_MS) this.drop();
        else this.send({ type: "ping" });
      }, PING_MS);
      // Say again what this app had asked for before the (re)connect.
      if (!this.visible) this.send({ type: "visibility", visible: false });
      for (const duoId of this.duos) this.send({ type: "duo:join", duoId });
      if (this.room) this.send({ type: "room:enter", ...this.room });
    }
    if (event.type === "error" && event.duoId && event.command === "duo:join") {
      this.duos.delete(event.duoId);
    }
    for (const listener of [...this.eventListeners]) listener(event);
  }

  /**
   * `byServer`: the browser said the connection closed, with `code`. Otherwise this
   * app gave up on it (it went quiet, or never answered), which is the phone's own
   * connection, not something every phone is told at once.
   */
  private closed(code: number, byServer: boolean): void {
    if (!this.wanted) return;
    if (code === CLOSE_UNAUTHORIZED || code === CLOSE_FORBIDDEN) {
      this.wanted = false;
      this.setStatus("unauthorized");
      return;
    }
    const roll = (this.options.random ?? Math.random)();
    // A phone that's offline, or that just switched networks, is the phone's own
    // trouble (and the `online` event or the switch brings it back at once): it
    // retries after the usual second.
    const spread =
      byServer &&
      this.attempt === 0 &&
      SERVER_CLOSES.has(code) &&
      navigator.onLine &&
      Date.now() - this.networkSwitchedAt > NETWORK_SWITCH_MS;
    const wait = spread
      ? SERVER_CLOSE_RETRY_MS.min + roll * (SERVER_CLOSE_RETRY_MS.max - SERVER_CLOSE_RETRY_MS.min)
      : (BACKOFF_MS[Math.min(this.attempt, BACKOFF_MS.length - 1)] ?? 30_000) * (0.7 + 0.6 * roll);
    this.attempt += 1;
    this.setStatus("reconnecting");
    this.reconnectTimer = setTimeout(() => this.connect("reconnecting"), Math.round(wait));
  }

  private send(command: Command): boolean {
    if (this.socket && this.socket.readyState === WebSocket.OPEN && this.currentStatus === "open") {
      this.socket.send(JSON.stringify(command));
      return true;
    }
    return false;
  }

  /** Gives up on this socket and takes the reconnect path, as if it had closed. */
  private drop(): void {
    this.teardown();
    this.closed(CLOSE_ABNORMAL, false);
  }

  private stopTimers(): void {
    clearInterval(this.pingTimer);
    clearTimeout(this.connectTimer);
    clearTimeout(this.wakeTimer);
  }

  private teardown(): void {
    this.stopTimers();
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.onmessage = null;
      socket.onclose = null;
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
        socket.close(1000);
      }
    }
  }

  private setStatus(status: RealtimeStatus): void {
    if (this.currentStatus === status) return;
    this.currentStatus = status;
    for (const listener of [...this.statusListeners]) listener(status);
  }
}
