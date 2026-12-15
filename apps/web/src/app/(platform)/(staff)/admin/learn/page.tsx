import Link from "next/link";
import { getPlatformClient } from "@/app/_lib/platform-server";
import { LabControls, Publication } from "./controls";

export default async function StaffLearningPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; q?: string }>;
}) {
  const params = await searchParams;
  const page = Math.max(
    1,
    Math.min(100000, Number.parseInt(params.page ?? "1", 10) || 1),
  );
  const query = String(params.q ?? "").slice(0, 120);
  const client = await getPlatformClient();
  const [actor, data] = await Promise.all([
    client.identity.me({}),
    client.learn.staff.overview({ page, query }),
  ]);
  const href = (n: number) =>
    `/admin/learn?${new URLSearchParams({ page: String(n), q: query })}`;
  return (
    <div className="mx-auto max-w-5xl space-y-7 py-4">
      <header>
        <p className="text-sm text-gray-600">Admin</p>
        <h1 className="font-display text-3xl">Learning administration</h1>
      </header>
      <section>
        <h2 className="mb-3 font-display text-xl">Course analytics</h2>
        {data.courses.length ? (
          <ul className="grid gap-3 md:grid-cols-2">
            {data.courses.map((c) => (
              <li
                key={c.slug}
                className="space-y-2 rounded-lg border bg-white p-4"
              >
                <h3 className="font-medium">{c.title}</h3>
                <p className="text-sm">
                  {c.status} · {c.enrolled} enrolled · {c.completed} completed
                </p>
                <p className="text-sm">
                  {c.pendingLabs} pending labs · Mean best score{" "}
                  {c.meanScore === null ? "—" : c.meanScore + "%"}
                </p>
                {actor.admin && (
                  <Publication course={c.slug} status={c.status} />
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p>No courses yet.</p>
        )}
      </section>
      <form className="flex flex-wrap items-end gap-2">
        <label className="text-sm font-medium">
          Find a learner
          <input
            name="q"
            defaultValue={query}
            maxLength={120}
            className="mt-1 block rounded border p-2"
            placeholder="Name or member ID"
          />
        </label>
        <button className="rounded-md border px-4 py-2 text-sm">Search</button>
      </form>
      <section>
        <h2 className="mb-3 font-display text-xl">Labs awaiting review</h2>
        {data.pending.length ? (
          <ul className="space-y-3">
            {data.pending.map((s) => (
              <li
                key={s.id}
                className="space-y-3 rounded-lg border bg-white p-4"
              >
                <h3 className="font-semibold">{s.lesson}</h3>
                <p className="text-sm">
                  {s.course} ·{" "}
                  <Link
                    className="underline"
                    href={`/admin/learn/${s.memberId}`}
                  >
                    {s.name}
                  </Link>
                </p>
                <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words rounded bg-gray-50 p-3 text-sm">
                  {s.evidence}
                </pre>
                {s.memberId === actor.memberId ? (
                  <p>Another reviewer must decide this submission.</p>
                ) : (
                  <LabControls id={s.id} />
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-gray-600">No pending labs on this page.</p>
        )}
      </section>
      <section>
        <h2 className="mb-3 font-display text-xl">Learner reports</h2>
        {data.learners.length ? (
          <ul className="divide-y rounded-lg border bg-white">
            {data.learners.map((m) => (
              <li key={m.id}>
                <Link
                  href={`/admin/learn/${m.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 p-3"
                >
                  <span className="font-medium underline">{m.name}</span>
                  <span className="text-sm text-gray-600">
                    {m.enrolled} enrolled · {m.completed} completed
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p>No learners match this search.</p>
        )}
      </section>
      <nav className="flex gap-4 text-sm">
        {page > 1 && (
          <Link className="underline" href={href(page - 1)}>
            Previous page
          </Link>
        )}
        {(data.moreLearners || data.morePending) && (
          <Link className="underline" href={href(page + 1)}>
            Next page
          </Link>
        )}
      </nav>
    </div>
  );
}
