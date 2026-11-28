const MS_PER_HOUR = 3_600_000;
const MS_PER_YEAR = 365.25 * 24 * MS_PER_HOUR;

/**
 * Whole years since a date typed as day / month / year digits.
 * Returns null while the date is incomplete, if it doesn't exist (e.g. 31/02),
 * or if it's in the future.
 */
export function ageFromDateParts(
  day: string,
  month: string,
  year: string,
  now: number = Date.now(),
): number | null {
  if (!day || !month || !year || year.length !== 4) return null;
  const d = Number(day);
  const m = Number(month);
  const y = Number(year);
  const date = new Date(y, m - 1, d);
  if (
    Number.isNaN(date.getTime()) ||
    date.getDate() !== d ||
    date.getMonth() !== m - 1 ||
    date.getFullYear() !== y
  ) {
    return null;
  }
  if (date.getTime() > now) return null;
  return Math.floor((now - date.getTime()) / MS_PER_YEAR);
}

/** A countdown in whole seconds as m:ss, e.g. 22 → "0:22". */
export function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

/** Clock time for a chat bubble, in the viewer's locale. */
export function formatMessageTime(time: number): string {
  return new Date(time).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Made once, on first use: building a date format is far costlier than using one.
let shortDate: Intl.DateTimeFormat | undefined;

/** "21 Sep" (or "Sep 21", by locale). */
export function formatShortDate(time: number): string {
  shortDate ??= new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
  return shortDate.format(time);
}

const startOfDay = (time: number) => {
  const date = new Date(time);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
};

/** How long ago, the way a feed says it: "Just now", "12m", "3h", "2d", then a date. */
export function formatTimeAgo(time: number, now: number = Date.now()): string {
  const minutes = Math.floor((now - time) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return formatShortDate(time);
}

/** India Standard Time: UTC+5:30 all year (India has no daylight saving). */
const CAMPUS_OFFSET_MS = 5.5 * MS_PER_HOUR;
const campusDayNumber = (time: number) =>
  Math.floor((time + CAMPUS_OFFSET_MS) / (24 * MS_PER_HOUR));
let campusWeekday: Intl.DateTimeFormat | undefined;

/**
 * The day `time` falls on, by the calendar in India (the campus's time, as the
 * server keeps it): "today", "tomorrow", or the weekday, e.g. "Monday".
 */
export function campusDay(time: number, now: number = Date.now()): string {
  const days = campusDayNumber(time) - campusDayNumber(now);
  if (days <= 0) return "today";
  if (days === 1) return "tomorrow";
  campusWeekday ??= new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    timeZone: "Asia/Kolkata",
  });
  return campusWeekday.format(time);
}

/** List timestamp: a clock time today, "Yesterday", a weekday this week, else a date. */
export function formatListTime(time: number, now: number = Date.now()): string {
  const days = Math.round((startOfDay(now) - startOfDay(time)) / (24 * MS_PER_HOUR));
  if (days <= 0) return formatMessageTime(time);
  if (days === 1) return "Yesterday";
  if (days < 7) return new Date(time).toLocaleDateString(undefined, { weekday: "short" });
  return formatShortDate(time);
}
