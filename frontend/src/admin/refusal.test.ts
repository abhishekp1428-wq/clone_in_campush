import { describe, expect, it } from "vitest";
import { ApiError } from "@/services/api";
import { isGateRefusal, refusal } from "./refusal";

const http = (status: number, code: string, retryAfter?: number) =>
  new ApiError({ kind: "http", status, code, title: "refused", retryAfter });

describe("what the console says when it refuses a sign-in", () => {
  it("doesn't call a wrong code an ended session, or say which half was wrong", () => {
    const message = refusal(http(401, "invalid_admin_credentials"));
    expect(message).toMatch(/address and code don't match/);
    expect(message).not.toMatch(/session/i);
  });

  it("says how long to wait once the address is locked", () => {
    expect(refusal(http(429, "admin_sign_in_locked", 600))).toBe(
      "Too many wrong codes. Try again in 10 minutes.",
    );
    expect(refusal(http(429, "admin_sign_in_locked", 20))).toBe(
      "Too many wrong codes. Try again in 1 minute.",
    );
  });

  it("falls back to the usual wording for anything else", () => {
    expect(
      refusal(
        new ApiError({
          kind: "network",
          status: 0,
          code: "network_error",
          title: "x",
        }),
      ),
    ).toMatch(/offline/);
  });
});

describe("the password prompt in front of the console", () => {
  it("is told apart from the API's own refusals by the missing problem body", () => {
    expect(isGateRefusal(http(401, "http_error"))).toBe(true);
    expect(isGateRefusal(http(401, "invalid_admin_credentials"))).toBe(false);
    expect(isGateRefusal(http(401, "admin_authentication_required"))).toBe(false);
    expect(isGateRefusal(http(429, "admin_sign_in_locked"))).toBe(false);
  });

  it("isn't reported as a wrong code", () => {
    expect(refusal(http(401, "http_error"))).toBe("This page is private.");
  });
});
