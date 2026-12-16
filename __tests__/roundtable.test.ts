import { expect, test } from "bun:test";
import {
  canJoinRoundtable,
  googleCalendarUrl,
  roundtableCalendar,
} from "../apps/web/src/app/_lib/roundtable";

const meeting = {
  url: "https://meet.google.com/aaa-bbbb-ccc",
  phone: "+1 555-555-0100",
  pin: "123 456 789#",
  phonesUrl: "https://tel.meet/aaa-bbbb-ccc?pin=1234567890123",
};

test("only paid members and admins can join the roundtable", () => {
  expect(canJoinRoundtable(null)).toBe(false);
  expect(canJoinRoundtable({ paidTier: false, admin: false })).toBe(false);
  expect(canJoinRoundtable({ paidTier: true, admin: false })).toBe(true);
  expect(canJoinRoundtable({ paidTier: false, admin: true })).toBe(true);
});

test("calendar links repeat weekly at noon Central from the next Wednesday", () => {
  for (const [now, date] of [
    ["2026-12-16T16:00:00Z", "20261216"],
    // Still Wednesday evening in Chicago, then Thursday.
    ["2026-12-17T03:00:00Z", "20261216"],
    ["2026-12-17T16:00:00Z", "20261223"],
    ["2026-12-31T16:00:00Z", "20270106"],
  ] as const) {
    const google = new URL(googleCalendarUrl(meeting, new Date(now)));
    expect(google.searchParams.get("dates")).toBe(
      `${date}T120000/${date}T130000`,
    );
    expect(google.searchParams.get("ctz")).toBe("America/Chicago");
    expect(roundtableCalendar(meeting, new Date(now))).toContain(
      `DTSTART;TZID=America/Chicago:${date}T120000\r\n`,
    );
  }
});

test("the calendar file folds long lines and keeps the joining details", () => {
  const file = roundtableCalendar(meeting, new Date("2026-12-16T16:00:00Z"));
  for (const line of file.split("\r\n"))
    expect(line.length).toBeLessThanOrEqual(75);
  const unfolded = file.replaceAll("\r\n ", "");
  expect(unfolded).toContain("RRULE:FREQ=WEEKLY;BYDAY=WE");
  expect(unfolded).toContain("DTSTAMP:20261216T160000Z");
  expect(unfolded).toContain(
    `DESCRIPTION:Join: ${meeting.url}\\nPhone: ${meeting.phone} PIN: ${meeting.pin}\\nMore phone numbers: ${meeting.phonesUrl}\r\n`,
  );
});
