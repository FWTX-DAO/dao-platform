import Link from "next/link";
import { notFound } from "next/navigation";
import { ORPCError } from "@orpc/client";
import { getPlatformClient } from "@/app/_lib/platform-server";
import { Note, ReportControls, Reversal } from "../controls";
const date = (value: string) =>
  new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(value));
export default async function ReportPage({
  params,
}: {
  params: Promise<{ member: string }>;
}) {
  const { member } = await params;
  const client = await getPlatformClient();
  const [actor, data] = await Promise.all([
    client.identity.me({}),
    client.learn.staff.report({ memberId: member }).catch((e) => {
      if (e instanceof ORPCError && e.code === "NOT_FOUND") notFound();
      throw e;
    }),
  ]);
  return (
    <article className="mx-auto max-w-3xl space-y-6 py-4 print:max-w-none">
      <Link className="text-sm underline print:hidden" href="/admin/learn">
        Learning administration
      </Link>
      <header>
        <p className="text-sm text-gray-600">Learner report card</p>
        <h1 className="font-display text-3xl">{data.member.name}</h1>
      </header>
      <ReportControls memberId={member} admin={actor.admin} />
      <section>
        <h2 className="mb-2 font-display text-xl">Courses</h2>
        {data.courses.length ? (
          <ul className="divide-y">
            {data.courses.map((c) => (
              <li
                key={c.slug}
                className="flex flex-wrap justify-between gap-2 py-2"
              >
                <strong>{c.title}</strong>
                <span>
                  {c.completedAt
                    ? "Completed " + date(c.completedAt)
                    : "Enrolled " + date(c.startedAt)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p>No enrollments.</p>
        )}
      </section>
      <section>
        <h2 className="mb-2 font-display text-xl">
          Lesson progress and scores
        </h2>
        {data.scores.length ? (
          <ul className="divide-y">
            {data.scores.map((s, i) => (
              <li
                key={i}
                className="flex flex-wrap justify-between gap-2 py-2 text-sm"
              >
                <div>
                  <span className="block font-medium">
                    {s.lesson}
                    {s.retired ? " (retired)" : ""}
                  </span>
                  {s.course}
                </div>
                <span>
                  {s.completedAt ? "Complete" : "In progress"}
                  {s.bestScore !== null ? ` · Best ${s.bestScore}%` : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p>No scores yet.</p>
        )}
      </section>
      <section>
        <h2 className="mb-2 font-display text-xl">Work history</h2>
        {data.work.length ? (
          <ul className="divide-y">
            {data.work.map((t) => (
              <li key={t.id} className="py-2 text-sm">
                <strong>{t.title}</strong> · {t.board} · {t.status} ·{" "}
                {t.relationship}
              </li>
            ))}
          </ul>
        ) : (
          <p>No work recorded.</p>
        )}
      </section>
      <section>
        <h2 className="mb-2 font-display text-xl">Stamps</h2>
        {data.stamps.length ? (
          <ul className="divide-y">
            {data.stamps.map((s) => (
              <li key={s.id} className="space-y-1 py-2 text-sm">
                <strong>{s.title}</strong> · {date(s.createdAt)}
                {s.reversedAt ? (
                  <p>
                    Reversed {date(s.reversedAt)} · {s.reason}
                  </p>
                ) : (
                  actor.admin && <Reversal stampId={s.id} />
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p>No stamps issued.</p>
        )}
      </section>
      <section className="space-y-3 print:hidden">
        <h2 className="font-display text-xl">Staff notes</h2>
        {data.notes.length > 0 && (
          <ul className="space-y-2">
            {data.notes.map((n) => (
              <li key={n.id} className="rounded border bg-white p-3">
                <p className="whitespace-pre-wrap">{n.body}</p>
                <p className="mt-2 text-xs">
                  {n.author} · {date(n.createdAt)}
                </p>
              </li>
            ))}
          </ul>
        )}
        <Note memberId={member} />
      </section>
    </article>
  );
}
