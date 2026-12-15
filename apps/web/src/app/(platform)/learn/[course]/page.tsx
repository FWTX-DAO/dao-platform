import Link from "next/link";
import { CircleCheck, BookOpen, ClipboardCheck } from "lucide-react";
import { readLearning } from "../_components/read";
import { Enroll } from "../_components/enroll";

export default async function CoursePage({
  params,
}: {
  params: Promise<{ course: string }>;
}) {
  const input = await params;
  const course = await readLearning((client) => client.course(input));
  return (
    <article className="mx-auto max-w-3xl space-y-6 py-4">
      <Link className="text-sm underline" href="/learn">
        All courses
      </Link>
      <header className="space-y-3">
        <h1 className="font-display text-3xl">{course.title}</h1>
        <p className="text-gray-700">{course.summary}</p>
        <p className="text-sm text-gray-600">
          {course.totalLessons} lessons · {course.points} points ·{" "}
          {course.tier === "free" ? "Free" : "Paid membership"}
        </p>
      </header>
      {course.enrolled ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-gray-100 p-4">
          <span>
            {course.completed
              ? "Course completed"
              : `${course.completedLessons} of ${course.totalLessons} complete`}
          </span>
          <Link
            className="font-semibold underline"
            href={
              course.resumeLesson
                ? `/learn/${course.slug}/${course.resumeLesson}`
                : "/learn/transcript"
            }
          >
            {course.resumeLesson ? "Resume lesson" : "My transcript"}
          </Link>
        </div>
      ) : (
        <Enroll course={course.slug} lesson={course.lessons[0]?.slug} />
      )}
      <section>
        <h2 className="mb-3 font-display text-xl">Lessons</h2>
        <ol className="divide-y rounded-xl border bg-white">
          {course.lessons.map((l, index) => (
            <li key={l.slug}>
              <Link
                href={`/learn/${course.slug}/${l.slug}`}
                className="flex items-center gap-3 p-4 hover:bg-gray-50"
              >
                {l.completed ? (
                  <CircleCheck size={19} className="text-green-700" />
                ) : l.kind === "reading" ? (
                  <BookOpen size={19} />
                ) : (
                  <ClipboardCheck size={19} />
                )}
                <div className="flex-1">
                  <span className="block font-medium">{l.title}</span>
                  <span className="text-xs text-gray-600">
                    Lesson {index + 1} · {l.kind}
                    {l.completed ? " · Complete" : ""}
                    {l.bestScore !== null ? ` · Best ${l.bestScore}%` : ""}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ol>
      </section>
    </article>
  );
}
