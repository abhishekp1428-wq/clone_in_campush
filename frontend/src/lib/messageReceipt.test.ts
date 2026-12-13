import { describe, expect, it } from "vitest";
import type { Message } from "@/types";
import { editOpen } from "./messageReceipt";

const mine = (seq: number | null): Message => ({
  id: "m1",
  clientId: "c1",
  seq,
  from: "me",
  text: "hi",
  time: 0,
  status: "sent",
  reactions: [],
  editedAt: null,
  deleted: false,
});

describe("whether a message of yours can still be changed", () => {
  it("is always so on a plan with no message limit", () => {
    expect(editOpen(mine(5), { partnerReadUpTo: 5, partnerDeliveredUpTo: 5 }, false)).toBe(true);
  });

  it("closes on Free at the second tick when the other person's receipts are hidden", () => {
    expect(editOpen(mine(5), { partnerReadUpTo: null, partnerDeliveredUpTo: 4 }, true)).toBe(true);
    expect(editOpen(mine(5), { partnerReadUpTo: null, partnerDeliveredUpTo: 5 }, true)).toBe(false);
  });

  it("closes on Free at the read, not the delivery, when receipts show it", () => {
    expect(editOpen(mine(5), { partnerReadUpTo: 4, partnerDeliveredUpTo: 5 }, true)).toBe(true);
    expect(editOpen(mine(5), { partnerReadUpTo: 5, partnerDeliveredUpTo: 5 }, true)).toBe(false);
  });

  it("is open for a message the server doesn't have yet", () => {
    expect(editOpen(mine(null), { partnerReadUpTo: null, partnerDeliveredUpTo: 9 }, true)).toBe(true);
  });
});
