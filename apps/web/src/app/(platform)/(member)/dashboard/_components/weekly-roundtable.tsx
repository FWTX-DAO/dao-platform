import Link from "next/link";
import { ArrowUpRight, CalendarPlus, Phone, Video } from "lucide-react";
import { requireAuth } from "@/app/_lib/auth";
import {
  canJoinRoundtable,
  googleCalendarUrl,
  roundtableMeeting,
} from "@/app/_lib/roundtable";

export async function WeeklyRoundtable() {
  const { access } = await requireAuth();
  const canJoin = canJoinRoundtable(access);
  const meeting = canJoin ? roundtableMeeting() : null;
  return (
    <section
      aria-labelledby="roundtable-title"
      className="rounded-lg border border-violet-200 bg-white p-5 sm:p-6"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-violet-50 p-3 text-violet-600">
            <Video className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2
              id="roundtable-title"
              className="text-lg font-semibold text-gray-900"
            >
              DAO Roundtable
            </h2>
            <p className="mt-1 text-sm text-gray-600">
              Wednesdays, 12–1 pm Central · Fort Worth DAO
            </p>
            <p className="mt-1 text-sm text-gray-500">
              Join the conversation from wherever you are.
            </p>
          </div>
        </div>
        {meeting ? (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <details className="text-sm text-gray-600">
              <summary className="min-h-11 cursor-pointer content-center rounded-sm focus-visible:outline-2 focus-visible:outline-violet-600">
                Join by phone
              </summary>
              <div className="space-y-1 py-2">
                <a
                  className="inline-flex items-center gap-2 text-violet-600 underline"
                  href={`tel:${meeting.phone.replace(/[^+\d]/g, "")}`}
                >
                  <Phone className="h-4 w-4" aria-hidden="true" />{" "}
                  {meeting.phone}
                </a>
                <p>PIN: {meeting.pin}</p>
                <a
                  className="block text-violet-600 underline"
                  href={meeting.phonesUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  More phone numbers
                </a>
              </div>
            </details>
            <details className="text-sm text-gray-600">
              <summary className="min-h-11 cursor-pointer content-center rounded-sm focus-visible:outline-2 focus-visible:outline-violet-600">
                <CalendarPlus
                  className="mr-1 inline h-4 w-4"
                  aria-hidden="true"
                />{" "}
                Add to calendar
              </summary>
              <div className="space-y-1 py-2">
                <a
                  className="block text-violet-600 underline"
                  href={googleCalendarUrl(meeting)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Google Calendar
                </a>
                <a
                  className="block text-violet-600 underline"
                  href="/dashboard/roundtable.ics"
                  download="dao-roundtable.ics"
                >
                  Apple or Outlook (.ics)
                </a>
              </div>
            </details>
            <a
              href={meeting.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-violet-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-violet-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600"
            >
              Join Google Meet{" "}
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        ) : canJoin ? (
          <p className="text-sm text-gray-600">
            Joining details are temporarily unavailable.
          </p>
        ) : (
          <p className="text-sm text-gray-600">
            Joining is open to paid members.{" "}
            <Link href="/billing" className="text-violet-600 underline">
              See membership plans
            </Link>
          </p>
        )}
      </div>
    </section>
  );
}
