import Link from "next/link";
import { Credentials } from "../_components/credentials";
import { readLearning } from "../_components/read";
export default async function TranscriptPage() {
  const data = await readLearning((c) => c.transcript({}));
  return (
    <article className="mx-auto max-w-3xl space-y-7 py-4">
      <Link className="text-sm underline" href="/learn">
        All courses
      </Link>
      <h1 className="font-display text-3xl">My transcript</h1>
      <Credentials data={data} />
      <section>
        <h2 className="mb-3 font-display text-xl">Course progress</h2>
        {data.courses.length ? (
          <ul className="divide-y rounded-lg border bg-white">
            {data.courses.map((c) => (
              <li key={c.id} className="space-y-1 p-4">
                {c.locked ? (
                  <span>{c.title}</span>
                ) : (
                  <Link
                    href={
                      c.resumeLesson
                        ? `/learn/${c.slug}/${c.resumeLesson}`
                        : `/learn/${c.slug}`
                    }
                    className="font-semibold underline"
                  >
                    {c.title}
                  </Link>
                )}
                <p className="text-sm text-gray-600">
                  {c.completed
                    ? "Completed"
                    : `${c.completedLessons} of ${c.totalLessons} lessons complete`}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-gray-600">
            Enroll in a course to begin tracking progress.
          </p>
        )}
      </section>
    </article>
  );
}
