import Link from "next/link";
import { LockKeyhole, BookOpen } from "lucide-react";
import { readLearning } from "./_components/read";

export default async function LearningCatalog() {
  const courses = await readLearning(
    (client) => client.catalog({}),
    "/account-status",
  );
  return (
    <div className="mx-auto max-w-5xl space-y-6 py-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl text-gray-900">Learn</h1>
        <Link className="text-sm underline" href="/learn/transcript">
          My transcript
        </Link>
      </header>
      {courses.length === 0 ? (
        <p>No courses have been published yet.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {courses.map((c) => (
            <li
              key={c.id}
              className="flex min-w-0 flex-col gap-4 rounded-xl border border-gray-200 bg-white p-5"
            >
              <div className="flex justify-between gap-4 text-sm text-gray-600">
                <span className="flex items-center gap-2">
                  <BookOpen size={16} />
                  {c.totalLessons} lessons
                </span>
                <span>{c.tier === "paid" ? "Paid membership" : "Free"}</span>
              </div>
              <div>
                <h2 className="font-display text-2xl">{c.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-gray-700">
                  {c.summary}
                </p>
              </div>
              {c.enrolled && (
                <div>
                  <p className="text-sm">
                    {c.completed
                      ? "Completed"
                      : `${c.completedLessons} of ${c.totalLessons} complete`}
                  </p>
                  <progress
                    value={c.completedLessons}
                    max={Math.max(1, c.totalLessons)}
                    aria-label={c.title + " progress"}
                    className="w-full accent-dao-gold"
                  />
                </div>
              )}
              <div className="mt-auto flex items-center justify-between gap-4 border-t pt-3">
                <span className="text-sm text-gray-600">{c.points} points</span>
                {c.locked ? (
                  <Link
                    href="/billing"
                    className="inline-flex items-center gap-2 text-sm font-semibold"
                  >
                    <LockKeyhole size={16} />
                    View membership
                  </Link>
                ) : (
                  <Link
                    href={
                      c.resumeLesson
                        ? `/learn/${c.slug}/${c.resumeLesson}`
                        : `/learn/${c.slug}`
                    }
                    className="text-sm font-semibold underline"
                  >
                    {c.resumeLesson ? "Continue learning" : "View course"}
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
