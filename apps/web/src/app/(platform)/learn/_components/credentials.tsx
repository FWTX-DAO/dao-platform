import type { Transcript } from "@dao/contract/learning";
export function Credentials({ data }: { data: Transcript }) {
  return (
    <div className="space-y-6">
      <section>
        <h2 className="mb-3 font-display text-xl">Course credentials</h2>
        {data.credentials.length ? (
          <ul className="divide-y rounded-lg border bg-white">
            {data.credentials.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 p-4"
              >
                <span className="font-medium">{c.title}</span>
                <time
                  className="text-sm text-gray-600"
                  dateTime={new Date(c.earnedAt).toISOString()}
                >
                  {new Intl.DateTimeFormat("en-US", {
                    dateStyle: "medium",
                    timeZone: "UTC",
                  }).format(new Date(c.earnedAt))}
                </time>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-gray-600">
            Complete a course to earn your first credential.
          </p>
        )}
      </section>
      <section>
        <h2 className="mb-3 font-display text-xl">Earned skills</h2>
        {data.skills.length ? (
          <ul className="flex flex-wrap gap-2">
            {data.skills.map((s) => (
              <li
                key={s.slug}
                className="rounded-md border bg-white px-3 py-1 text-sm"
              >
                {s.name}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-gray-600">
            Your course and work skills will appear here.
          </p>
        )}
      </section>
    </div>
  );
}
