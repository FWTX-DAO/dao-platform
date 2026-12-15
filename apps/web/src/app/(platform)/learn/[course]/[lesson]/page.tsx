import Link from "next/link";
import { readLearning } from "../../_components/read";
import { LessonMarkdown } from "../../_components/lesson-markdown";
import { Enroll } from "../../_components/enroll";
import { Assessment } from "../../_components/assessment";
export default async function LessonPage({
  params,
}: {
  params: Promise<{ course: string; lesson: string }>;
}) {
  const input = await params;
  const [course, lesson] = await readLearning((c) =>
    Promise.all([c.course({ course: input.course }), c.lesson(input)]),
  );
  const i = course.lessons.findIndex((l) => l.slug === lesson.slug);
  const next = course.lessons[i + 1];
  return (
    <article className="mx-auto max-w-3xl min-w-0 space-y-6 py-4">
      <Link href={`/learn/${course.slug}`} className="text-sm underline">
        {course.title}
      </Link>
      <header>
        <p className="mb-1 text-sm text-gray-600">
          Lesson {i + 1} of {course.totalLessons}
        </p>
        <h1 className="font-display text-3xl">{lesson.title}</h1>
      </header>
      <LessonMarkdown body={lesson.body} />
      {lesson.externalUrl && (
        <a
          className="inline-block font-medium underline"
          href={lesson.externalUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open original source
        </a>
      )}
      {course.enrolled ? (
        <Assessment key={lesson.slug} course={course.slug} lesson={lesson} />
      ) : (
        <Enroll course={course.slug} />
      )}
      <nav className="flex flex-wrap justify-between gap-3 border-t pt-4 text-sm">
        <Link className="underline" href={`/learn/${course.slug}`}>
          Course overview
        </Link>
        <Link
          className="font-semibold underline"
          href={
            next ? `/learn/${course.slug}/${next.slug}` : "/learn/transcript"
          }
        >
          {next ? `Next · ${next.title}` : "My transcript"}
        </Link>
      </nav>
    </article>
  );
}
