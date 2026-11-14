import { describe, expect, it } from "vitest";
import { ApiError, describeError } from "./errors";

function problem(status: number, code: string, title: string, detail?: string): ApiError {
  return new ApiError({ kind: "http", status, code, title, detail });
}

describe("describeError", () => {
  it("says what the server said when the server named the problem", () => {
    // The whole point. A student who deleted their account and tried to come
    // back was told exactly why in the response body, and read "You can't do
    // that." on screen, because every 403 was overwritten with that line.
    const said = describeError(
      problem(403, "account_suspended", "This account is suspended.", "Email us to appeal."),
    );
    expect(said).toBe("This account is suspended. Email us to appeal.");
    expect(said).not.toContain("You can't do that.");
  });

  it("keeps a plain sentence plain when there is no detail", () => {
    expect(describeError(problem(409, "plan_already_active", "Your Crush plan is running."))).toBe(
      "Your Crush plan is running.",
    );
  });

  it("falls back to friendlier words when the server only sent a status", () => {
    // `forbidden`, `not_found` and friends are what the API sends when it has
    // nothing particular to say; its own title is bare, so ours is kinder.
    expect(describeError(problem(403, "forbidden", "You can't do that."))).toBe(
      "You can't do that.",
    );
    expect(describeError(problem(401, "unauthenticated", "Sign in to continue."))).toBe(
      "Your session has ended. Log in again.",
    );
    expect(describeError(problem(429, "rate_limited", "Too many requests."))).toBe(
      "Slow down a little and try again in a moment.",
    );
  });

  it("never shows a server fault's own words", () => {
    expect(describeError(problem(500, "internal_error", "Something went wrong on our side."))).toBe(
      "Something went wrong on our side. Try again.",
    );
    expect(describeError(problem(503, "api_unreachable", "The request failed."))).toBe(
      "Campus Crush can't be reached right now. Try again in a moment.",
    );
  });

  it("explains the connection, not the response, when there wasn't one", () => {
    expect(
      describeError(new ApiError({ kind: "network", status: 0, code: "network_error", title: "" })),
    ).toBe("You seem to be offline. Check your connection and try again.");
  });
});
