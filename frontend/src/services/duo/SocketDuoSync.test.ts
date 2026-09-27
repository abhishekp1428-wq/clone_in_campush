import { describe, expect, it } from "vitest";
import type { RealtimeClient, ServerEvent } from "@/services/realtime/RealtimeClient";
import type { DuoEvent } from "@/types";
import { SocketDuoSync } from "./SocketDuoSync";

const DUO = "0b7c2d1e-9f8a-4c6b-8d5e-3a2b1c0d9e8f";
const AT = "2026-09-26T10:00:00Z";

/** Just enough of RealtimeClient: a test plays the server's events. */
function fakeRealtime() {
  const listeners = new Set<(event: ServerEvent) => void>();
  const realtime = {
    on: (listener: (event: ServerEvent) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  } as unknown as RealtimeClient;
  const server = (event: ServerEvent) => listeners.forEach((listener) => listener(event));
  return { realtime, server };
}

describe("SocketDuoSync", () => {
  it("delivers the app's own events to the Duo's listeners only", () => {
    const { realtime } = fakeRealtime();
    const sync = new SocketDuoSync(realtime);
    const heard: DuoEvent[] = [];
    const stop = sync.subscribe(DUO, (event) => heard.push(event));
    sync.subscribe("other", () => {
      throw new Error("wrong Duo");
    });
    const event: DuoEvent = { type: "duo:message_sent", duoId: DUO, who: "me", messageId: "m1", at: 1 };
    sync.publish(event);
    stop();
    sync.publish(event);
    expect(heard).toEqual([event]);
  });

  it("turns the partner's room changes from the server into joined and left", () => {
    const { realtime, server } = fakeRealtime();
    const sync = new SocketDuoSync(realtime);
    const heard: DuoEvent[] = [];
    sync.subscribe(DUO, (event) => heard.push(event));
    server({ type: "presence:update", duoId: DUO, state: "online", room: null, at: AT });
    server({ type: "presence:update", duoId: DUO, state: "in_activity", room: "music", at: AT });
    server({ type: "presence:update", duoId: DUO, state: "in_activity", room: "music", at: AT });
    server({ type: "presence:update", duoId: DUO, state: "in_activity", room: "games", at: AT });
    server({ type: "presence:update", duoId: DUO, state: "offline", room: null, at: AT });
    const at = Date.parse(AT);
    expect(heard).toEqual([
      { type: "duo:joined", duoId: DUO, who: "them", room: "music", at },
      { type: "duo:left", duoId: DUO, who: "them", room: "music", at },
      { type: "duo:joined", duoId: DUO, who: "them", room: "games", at },
      { type: "duo:left", duoId: DUO, who: "them", room: "games", at },
    ]);
  });
});
