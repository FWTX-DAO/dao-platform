// This repository is public. Keep the meeting link and PIN in the web server's
// environment, and pass them only to callers that `canJoinRoundtable` accepts.
export interface RoundtableMeeting {
  url: string;
  phone: string;
  pin: string;
  phonesUrl: string;
}

const TITLE = "DAO Roundtable";
const TIME_ZONE = "America/Chicago";

export function canJoinRoundtable(
  access: { paidTier: boolean; admin: boolean } | null | undefined,
) {
  return !!access && (access.paidTier || access.admin);
}

export function roundtableMeeting(): RoundtableMeeting | null {
  const url = process.env.ROUNDTABLE_MEET_URL;
  const phone = process.env.ROUNDTABLE_PHONE;
  const pin = process.env.ROUNDTABLE_PIN;
  const phonesUrl = process.env.ROUNDTABLE_PHONES_URL;
  return url && phone && pin && phonesUrl
    ? { url, phone, pin, phonesUrl }
    : null;
}

/** The next Wednesday in Chicago as YYYYMMDD, counting today. */
function nextWednesday(now: Date) {
  const [year, month, day] = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(now)
    .split("-")
    .map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(day + ((3 - date.getUTCDay() + 7) % 7));
  return date.toISOString().slice(0, 10).replaceAll("-", "");
}

function dialIn(meeting: RoundtableMeeting) {
  return [
    `Join: ${meeting.url}`,
    `Phone: ${meeting.phone} PIN: ${meeting.pin}`,
    `More phone numbers: ${meeting.phonesUrl}`,
  ];
}

export function googleCalendarUrl(
  meeting: RoundtableMeeting,
  now = new Date(),
) {
  const date = nextWednesday(now);
  const url = new URL("https://calendar.google.com/calendar/render");
  url.search = new URLSearchParams({
    action: "TEMPLATE",
    text: TITLE,
    dates: `${date}T120000/${date}T130000`,
    ctz: TIME_ZONE,
    recur: "RRULE:FREQ=WEEKLY;BYDAY=WE",
    location: meeting.url,
    details: dialIn(meeting).join("\n"),
  }).toString();
  return url.toString();
}

// iCalendar lines hold at most 75 octets; continuations start with a space.
// Every value here is ASCII.
const fold = (line: string) =>
  line.replace(/^.{75}|.{74}/g, (part, offset: number) =>
    offset + part.length < line.length ? `${part}\r\n ` : part,
  );
const escapeText = (text: string) =>
  text.replace(/[\;,]/g, "\\$&").replaceAll("\n", "\\n");

export function roundtableCalendar(
  meeting: RoundtableMeeting,
  now = new Date(),
) {
  const date = nextWednesday(now);
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, "");
  return (
    [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Fort Worth DAO//Roundtable//EN",
      "BEGIN:VTIMEZONE",
      `TZID:${TIME_ZONE}`,
      "BEGIN:DAYLIGHT",
      "DTSTART:20070311T020000",
      "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU",
      "TZOFFSETFROM:-0600",
      "TZOFFSETTO:-0500",
      "TZNAME:CDT",
      "END:DAYLIGHT",
      "BEGIN:STANDARD",
      "DTSTART:20071104T020000",
      "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU",
      "TZOFFSETFROM:-0500",
      "TZOFFSETTO:-0600",
      "TZNAME:CST",
      "END:STANDARD",
      "END:VTIMEZONE",
      "BEGIN:VEVENT",
      "UID:weekly-roundtable@dao.fwtx.city",
      `DTSTAMP:${stamp}`,
      `DTSTART;TZID=${TIME_ZONE}:${date}T120000`,
      `DTEND;TZID=${TIME_ZONE}:${date}T130000`,
      "RRULE:FREQ=WEEKLY;BYDAY=WE",
      `SUMMARY:${TITLE}`,
      `LOCATION:${escapeText(meeting.url)}`,
      `DESCRIPTION:${escapeText(dialIn(meeting).join("\n"))}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${TITLE}`,
      "TRIGGER:-PT10M",
      "END:VALARM",
      "END:VEVENT",
      "END:VCALENDAR",
    ]
      .map(fold)
      .join("\r\n") + "\r\n"
  );
}
