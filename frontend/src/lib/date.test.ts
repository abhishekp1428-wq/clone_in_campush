import { afterEach, describe, expect, it, vi } from "vitest";
import { formatShortDate } from "./date";

describe("formatShortDate", () => {
  afterEach(() => vi.restoreAllMocks());

  it("says the day and the short month, as the locale writes them", () => {
    const at = Date.UTC(2026, 10, 21, 12);
    expect(formatShortDate(at)).toBe(new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" }));
  });

  it("builds its date format once, however many dates it words", () => {
    formatShortDate(0);
    const built = vi.spyOn(Intl, "DateTimeFormat");
    formatShortDate(Date.UTC(2026, 0, 1));
    formatShortDate(Date.UTC(2026, 5, 1));
    expect(built).not.toHaveBeenCalled();
  });
});
