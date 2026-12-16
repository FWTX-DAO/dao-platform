import { requireAuth } from "@/app/_lib/auth";
import {
  canJoinRoundtable,
  roundtableCalendar,
  roundtableMeeting,
} from "@/app/_lib/roundtable";

// Layouts do not guard route handlers, so check paid access here.
export async function GET() {
  const { access } = await requireAuth();
  const headers = { "cache-control": "private, no-store" };
  if (!canJoinRoundtable(access))
    return new Response("Members only", { status: 403, headers });
  const meeting = roundtableMeeting();
  if (!meeting)
    return new Response("Meeting details unavailable", {
      status: 503,
      headers,
    });
  return new Response(roundtableCalendar(meeting), {
    headers: {
      ...headers,
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": 'attachment; filename="dao-roundtable.ics"',
    },
  });
}
