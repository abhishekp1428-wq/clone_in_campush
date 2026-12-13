import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CONNECT_TIMEOUT_MS,
  PING_MS,
  RealtimeClient,
  SERVER_CLOSE_RETRY_MS,
  TYPING_EVERY_MS,
  WAKE_ANSWER_MS,
  type RealtimeStatus,
  type ServerEvent,
} from "./RealtimeClient";

/** A stand-in for the browser's WebSocket: records what's sent, and lets a test
 * play the server (open, send events, close with a code). */
class FakeSocket {
  readyState: number = WebSocket.CONNECTING;
  sent: unknown[] = [];
  onmessage: ((message: MessageEvent) => void) | null = null;
  onclose: ((close: CloseEvent) => void) | null = null;
  closedWith: number | null = null;

  send(data: string) {
    this.sent.push(JSON.parse(data));
  }

  close(code: number) {
    this.closedWith = code;
    this.readyState = WebSocket.CLOSED;
  }

  /** The server accepted and said it's ready. */
  ready() {
    this.readyState = WebSocket.OPEN;
    this.emit({ type: "ready", at: "2026-09-26T10:00:00Z" });
  }

  emit(event: ServerEvent) {
    this.onmessage?.(new MessageEvent("message", { data: JSON.stringify(event) }));
  }

  drop(code: number) {
    this.readyState = WebSocket.CLOSED;
    this.onclose?.(new CloseEvent("close", { code }));
  }
}

const DUO = "0b7c2d1e-9f8a-4c6b-8d5e-3a2b1c0d9e8f";

describe("RealtimeClient", () => {
  let sockets: FakeSocket[];
  let client: RealtimeClient;
  let statuses: RealtimeStatus[];
  // What the retry's dice show: the middle, which adds no jitter to the backoff.
  let roll = 0.5;
  let online: boolean;

  const latest = () => {
    const socket = sockets.at(-1);
    if (!socket) throw new Error("no socket");
    return socket;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    sockets = [];
    client = new RealtimeClient({
      url: "ws://test/v1/realtime",
      socket: () => {
        const socket = new FakeSocket();
        sockets.push(socket);
        return socket as unknown as WebSocket;
      },
      random: () => roll,
    });
    roll = 0.5; // no jitter
    online = true;
    vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
    statuses = [];
    client.onStatus((status) => statuses.push(status));
  });

  afterEach(() => {
    client.stop();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("opens, joins the Duo the app has open, and pings", () => {
    client.start();
    client.joinDuo(DUO); // asked before the socket is ready: sent once it is
    expect(latest().sent).toEqual([]);
    latest().ready();
    expect(client.status).toBe("open");
    expect(latest().sent).toEqual([{ type: "duo:join", duoId: DUO }]);
    client.enterRoom(DUO, "music");
    vi.advanceTimersByTime(PING_MS);
    expect(latest().sent.slice(1)).toEqual([
      { type: "room:enter", duoId: DUO, room: "music" },
      { type: "ping" },
    ]);
  });

  it("reconnects with backoff, and says again what the app had asked for", () => {
    online = false; // the phone's own signal went: it retries after the usual second
    client.start();
    latest().ready();
    client.joinDuo(DUO);
    client.enterRoom(DUO, "games");
    client.setVisible(false);
    latest().drop(1006);
    expect(client.status).toBe("reconnecting");
    expect(sockets).toHaveLength(1);
    vi.advanceTimersByTime(999);
    expect(sockets).toHaveLength(1);
    vi.advanceTimersByTime(1); // the first retry after 1 s
    expect(sockets).toHaveLength(2);
    latest().drop(1006); // still down: the next wait is longer (2 s)
    vi.advanceTimersByTime(1_999);
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(1);
    latest().ready();
    expect(latest().sent).toEqual([
      { type: "visibility", visible: false },
      { type: "duo:join", duoId: DUO },
      { type: "room:enter", duoId: DUO, room: "games" },
    ]);
    expect(statuses).toEqual(["connecting", "open", "reconnecting", "open"]);
  });

  describe("when the server closes the connection", () => {
    // A deploy closes every phone's connection in the same moment; if each came back
    // after the same second, the server would be asked by all of them at once.
    it.each([1001, 1006, 1012])("waits somewhere from 1 to 20 s before the first retry, after a %i", (code) => {
      client.start();
      latest().ready();
      roll = 0;
      latest().drop(code);
      vi.advanceTimersByTime(SERVER_CLOSE_RETRY_MS.min - 1);
      expect(sockets).toHaveLength(1);
      vi.advanceTimersByTime(1);
      expect(sockets).toHaveLength(2);

      latest().ready();
      roll = 0.5;
      latest().drop(code);
      vi.advanceTimersByTime(10_499);
      expect(sockets).toHaveLength(2);
      vi.advanceTimersByTime(1);
      expect(sockets).toHaveLength(3);

      latest().ready();
      roll = 0.999999;
      latest().drop(code);
      vi.advanceTimersByTime(SERVER_CLOSE_RETRY_MS.max - 1);
      expect(sockets).toHaveLength(3);
      vi.advanceTimersByTime(1);
      expect(sockets).toHaveLength(4);
    });

    it("goes back to the usual backoff for the retries after it", () => {
      client.start();
      latest().ready();
      latest().drop(1012);
      vi.advanceTimersByTime(10_500);
      expect(sockets).toHaveLength(2);
      latest().drop(1012); // still down: not a first retry any more
      vi.advanceTimersByTime(1_999);
      expect(sockets).toHaveLength(2);
      vi.advanceTimersByTime(1);
      expect(sockets).toHaveLength(3);
    });

    describe("on a phone that switches networks", () => {
      // Walking from the hostel's Wi-Fi onto mobile data kills the socket with a 1006 while
      // `navigator.onLine` stays true. That is the phone's own doing, not a deploy.
      class Connection extends EventTarget {
        type: string | undefined = "wifi";
        switchTo(type: string | undefined) {
          this.type = type;
          this.dispatchEvent(new Event("change"));
        }
      }
      let connection: Connection;

      beforeEach(() => {
        connection = new Connection();
        Object.defineProperty(navigator, "connection", { configurable: true, value: connection });
      });
      afterEach(() => {
        client.stop();
        Reflect.deleteProperty(navigator, "connection");
      });

      it("retries after the usual second when the socket died just after the switch", () => {
        client.start();
        latest().ready();
        connection.switchTo("cellular");
        latest().drop(1006);
        vi.advanceTimersByTime(999);
        expect(sockets).toHaveLength(1);
        vi.advanceTimersByTime(1);
        expect(sockets).toHaveLength(2);
      });

      it("connects at once when the switch is announced after the socket died", () => {
        client.start();
        latest().ready();
        latest().drop(1006); // a server-side close, as far as it can tell: the spread begins
        expect(sockets).toHaveLength(1);
        connection.switchTo("cellular");
        expect(sockets).toHaveLength(2);
      });

      it("checks a connection that is still open when the network changes under it", () => {
        client.start();
        latest().ready();
        connection.switchTo("cellular");
        expect(latest().sent.at(-1)).toEqual({ type: "ping" });
      });

      it("keeps the spread when the network only changed in speed, not in kind", () => {
        client.start();
        latest().ready();
        connection.switchTo("wifi");
        latest().drop(1006);
        vi.advanceTimersByTime(1_000);
        expect(sockets).toHaveLength(1);
        vi.advanceTimersByTime(9_500);
        expect(sockets).toHaveLength(2);
      });

      it("keeps the spread for a server-side close some time after the last switch", () => {
        client.start();
        latest().ready();
        connection.switchTo("cellular");
        latest().emit({ type: "pong", at: "2026-09-26T10:00:00Z" }); // the connection survived it
        vi.advanceTimersByTime(11_000);
        latest().drop(1012);
        vi.advanceTimersByTime(1_000);
        expect(sockets).toHaveLength(1);
        vi.advanceTimersByTime(9_500);
        expect(sockets).toHaveLength(2);
      });

      it("stops listening when the connection is stopped", () => {
        const remove = vi.spyOn(connection, "removeEventListener");
        client.start();
        client.stop();
        expect(remove).toHaveBeenCalledWith("change", expect.any(Function));
      });
    });

    it("leaves a phone that was offline to retry after the usual second", () => {
      client.start();
      latest().ready();
      online = false;
      latest().drop(1006);
      vi.advanceTimersByTime(999);
      expect(sockets).toHaveLength(1);
      vi.advanceTimersByTime(1);
      expect(sockets).toHaveLength(2);
    });

    it("leaves a connection the app gave up on itself to the usual second", () => {
      client.start();
      latest().ready();
      vi.advanceTimersByTime(PING_MS * 2); // silent: the app drops it
      expect(client.status).toBe("reconnecting");
      vi.advanceTimersByTime(1_000);
      expect(sockets).toHaveLength(2);
    });

    it("keeps the usual second after a close that isn't the server going away", () => {
      client.start();
      latest().ready();
      latest().drop(1011);
      vi.advanceTimersByTime(1_000);
      expect(sockets).toHaveLength(2);
    });

    it("comes back at once when the app is brought to the front, without waiting out the spread", () => {
      client.start();
      latest().ready();
      latest().drop(1012);
      expect(sockets).toHaveLength(1);
      client.wake();
      expect(sockets).toHaveLength(2);
    });

    it("says which Duo is joined, until it's left", () => {
      client.start();
      latest().ready();
      client.joinDuo(DUO);
      expect(client.isJoined(DUO)).toBe(true);
      expect(client.isJoined("other-duo")).toBe(false);
      client.leaveDuo(DUO);
      expect(client.isJoined(DUO)).toBe(false);
    });
  });

  it("says which game it's in, and says it again after a reconnect", () => {
    client.start();
    latest().ready();
    client.joinDuo(DUO);
    client.enterRoom(DUO, "games", "book_cricket");
    expect(latest().sent.at(-1)).toEqual({ type: "room:enter", duoId: DUO, room: "games", activity: "book_cricket" });
    latest().drop(1006);
    vi.advanceTimersByTime(SERVER_CLOSE_RETRY_MS.max);
    latest().ready();
    expect(latest().sent).toEqual([
      { type: "duo:join", duoId: DUO },
      { type: "room:enter", duoId: DUO, room: "games", activity: "book_cricket" },
    ]);
  });

  it("says which room it's in again once the Duo is joined", () => {
    client.start();
    latest().ready();
    client.enterRoom(DUO, "games"); // the room screen's effect ran before the Duo's
    client.joinDuo(DUO);
    expect(latest().sent).toEqual([
      { type: "room:enter", duoId: DUO, room: "games" },
      { type: "duo:join", duoId: DUO },
      { type: "room:enter", duoId: DUO, room: "games" },
    ]);
  });

  it("says typing at most every few seconds per Duo", () => {
    client.start();
    latest().ready();
    client.typing(DUO, 0);
    client.typing(DUO, 1_000); // too soon: not sent
    client.typing("other-duo", 1_000);
    client.typing(DUO, TYPING_EVERY_MS);
    expect(latest().sent).toEqual([
      { type: "typing", duoId: DUO },
      { type: "typing", duoId: "other-duo" },
      { type: "typing", duoId: DUO },
    ]);
  });

  it("stops when the server says to sign in again, and never reconnects", () => {
    client.start();
    latest().ready();
    latest().emit({ type: "session:revoked", at: "2026-09-26T10:00:00Z" });
    latest().drop(4401);
    expect(client.status).toBe("unauthorized");
    vi.advanceTimersByTime(120_000);
    expect(sockets).toHaveLength(1);
  });

  it("passes the server's events on, and forgets a Duo it may not join", () => {
    const events: ServerEvent[] = [];
    client.on((event) => events.push(event));
    client.start();
    latest().ready();
    client.joinDuo(DUO);
    latest().emit({
      type: "error",
      code: "duo_ended",
      command: "duo:join",
      duoId: DUO,
      at: "2026-09-26T10:00:01Z",
    });
    latest().drop(1006);
    vi.advanceTimersByTime(SERVER_CLOSE_RETRY_MS.max);
    latest().ready();
    expect(latest().sent).toEqual([]); // not joined again
    expect(events.map((event) => event.type)).toEqual(["ready", "error", "ready"]);
  });

  it("ignores frames that aren't the server's events", () => {
    const events: ServerEvent[] = [];
    client.on((event) => events.push(event));
    client.start();
    latest().ready();
    latest().onmessage?.(new MessageEvent("message", { data: "not json" }));
    latest().onmessage?.(new MessageEvent("message", { data: JSON.stringify({ type: "x" }) }));
    expect(events.map((event) => event.type)).toEqual(["ready"]);
  });

  it("passes on a change to After dark, so the Duo is read again", () => {
    const events: ServerEvent[] = [];
    client.on((event) => events.push(event));
    client.start();
    latest().ready();
    const changed = { type: "duo:after-dark", duoId: DUO, at: "2026-11-26T10:00:00Z" };
    latest().onmessage?.(new MessageEvent("message", { data: JSON.stringify(changed) }));
    expect(events.at(-1)).toEqual(changed);
  });

  it("plays Swim Team over the connection: ready, steering and leaving", () => {
    client.start();
    latest().ready();
    const RUN = "9d1c2b3a-4f5e-4a6b-8c7d-1e2f3a4b5c6d";
    client.gameReady(DUO, RUN);
    client.gameInput(DUO, RUN, 94, 1);
    client.gameLeave(DUO, RUN);
    expect(latest().sent.slice(-3)).toEqual([
      { type: "game:ready", duoId: DUO, runId: RUN },
      { type: "game:input", duoId: DUO, runId: RUN, tick: 94, steer: 1 },
      { type: "game:leave", duoId: DUO, runId: RUN },
    ]);
  });

  it("passes on Swim Team's events", () => {
    const events: ServerEvent[] = [];
    client.on((event) => events.push(event));
    client.start();
    latest().ready();
    const start = { type: "game:start", duoId: DUO, runId: "r", seed: 7, startAt: "x", serverTime: "y", at: "z" };
    const input = { type: "game:input", duoId: DUO, runId: "r", tick: 3, steer: 0, serverTime: "y", at: "z" };
    const ended = { type: "game:ended", duoId: DUO, runId: "r", reason: "left", at: "z" };
    for (const event of [start, input, ended]) {
      latest().onmessage?.(new MessageEvent("message", { data: JSON.stringify(event) }));
    }
    expect(events.slice(-3)).toEqual([start, input, ended]);
  });

  it("keeps trying however long the outage lasts", () => {
    // A phone goes through dead spots all day. Giving up after a few tries left
    // chat and the Duo silently frozen until the app was reopened.
    client.start();
    latest().ready();
    latest().drop(1006);
    for (let outage = 0; outage < 12; outage += 1) {
      vi.advanceTimersByTime(60_000);
      expect(client.status).toBe("reconnecting");
      latest().drop(1006);
    }
    client.wake(); // the signal is back
    latest().ready();
    expect(client.status).toBe("open");
  });

  it("notices a connection that died without saying so", () => {
    client.start();
    latest().ready();
    const dead = latest();
    // The first ping goes unanswered; by the second it's clearly gone.
    vi.advanceTimersByTime(PING_MS * 2);
    expect(client.status).toBe("reconnecting");
    vi.advanceTimersByTime(1_000);
    expect(latest()).not.toBe(dead);
  });

  it("keeps a connection that answers", () => {
    client.start();
    latest().ready();
    for (let i = 0; i < 6; i += 1) {
      vi.advanceTimersByTime(PING_MS);
      latest().emit({ type: "pong", at: "2026-09-26T10:00:00Z" });
    }
    expect(client.status).toBe("open");
    expect(sockets).toHaveLength(1);
  });

  it("checks the connection the moment the app comes back to the front", () => {
    client.start();
    latest().ready();
    const asleep = latest();
    client.wake();
    expect(asleep.sent.at(-1)).toEqual({ type: "ping" });
    vi.advanceTimersByTime(WAKE_ANSWER_MS - 1);
    expect(client.status).toBe("open");
    vi.advanceTimersByTime(1);
    expect(client.status).toBe("reconnecting");
  });

  it("leaves alone a connection that answers on waking", () => {
    client.start();
    latest().ready();
    client.wake();
    latest().emit({ type: "pong", at: "2026-09-26T10:00:00Z" });
    vi.advanceTimersByTime(WAKE_ANSWER_MS * 2);
    expect(client.status).toBe("open");
    expect(sockets).toHaveLength(1);
  });

  it("doesn't wait out the backoff once the app or the network is back", () => {
    client.start();
    latest().ready();
    latest().drop(1006);
    expect(sockets).toHaveLength(1);
    client.wake();
    expect(sockets).toHaveLength(2);
    client.wake(); // already trying: not a second socket
    expect(sockets).toHaveLength(2);
  });

  it("gives up on a connection attempt that goes nowhere", () => {
    client.start();
    vi.advanceTimersByTime(CONNECT_TIMEOUT_MS);
    expect(client.status).toBe("reconnecting");
    vi.advanceTimersByTime(1_000);
    expect(sockets).toHaveLength(2);
  });

  it("says when typing stopped, once, and can start again at once", () => {
    client.start();
    latest().ready();
    client.joinDuo(DUO);
    client.typing(DUO, 1_000);
    client.stopTyping(DUO);
    client.stopTyping(DUO);
    client.typing(DUO, 1_100);
    const said = latest().sent.filter((frame) => /^typing/.test((frame as { type: string }).type));
    expect(said).toEqual([
      { type: "typing", duoId: DUO },
      { type: "typing:stop", duoId: DUO },
      { type: "typing", duoId: DUO },
    ]);
  });

  it("closes for good when stopped", () => {
    client.start();
    latest().ready();
    const socket = latest();
    client.stop();
    expect(socket.closedWith).toBe(1000);
    expect(client.status).toBe("idle");
    vi.advanceTimersByTime(60_000);
    expect(sockets).toHaveLength(1);
  });
});
