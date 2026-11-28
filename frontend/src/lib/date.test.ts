import { afterEach, describe, expect, it, vi } from "vitest";
import { campusDay, formatShortDate } from "./date";

describe("campusDay", () => {
  // Saturday 28 Nov 2026, 15:30 in India.
  const saturday = Date.parse("2026-11-28T10:00:00Z");

  it("says today and tomorrow by the calendar in India, not by 24 hours", () => {
    expect(campusDay(Date.parse("2026-11-28T17:00:00Z"), saturday)).toBe("today"); // 22:30
    expect(campusDay(Date.parse("2026-11-28T18:30:00Z"), saturday)).toBe("tomorrow"); // Sun 00:00
    // 23:50 Saturday in India, but Sunday by UTC: still today and tomorrow in India.
    const lateSaturday = Date.parse("2026-11-28T18:20:00Z");
    expect(campusDay(Date.parse("2026-11-29T18:00:00Z"), lateSaturday)).toBe("tomorrow");
  });

  it("names the weekday, in India, further out", () => {
    expect(campusDay(Date.parse("2026-11-29T18:30:00Z"), saturday)).toBe("Monday");
    // A week from a Monday morning is next Monday.
    const monday = Date.parse("2026-11-30T04:30:00Z");
    expect(campusDay(Date.parse("2026-12-06T18:30:00Z"), monday)).toBe("Monday");
  });
});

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
