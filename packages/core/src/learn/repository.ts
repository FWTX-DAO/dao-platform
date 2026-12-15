import { sql } from "drizzle-orm";
import type { Database, Transaction } from "@core/database";
import { ForbiddenError, NotFoundError } from "@core/errors";
import type { PlatformAccess } from "@core/access";
import {
  courseSummary,
  lessonSummary,
  lessonDetail,
  transcript,
} from "../../../contract/src/learning";

export type Learner = Pick<PlatformAccess, "memberId" | "active" | "paidTier">;
type Reader = Pick<Database, "execute">;
export type CourseRow = {
  id: string;
  slug: string;
  title: string;
  points: number;
  skill_slugs: string[];
  tier: string;
};

export async function catalog(db: Reader, actor: Learner, selected?: string) {
  if (!actor.active) throw new ForbiddenError();
  const result = await db.execute(sql`
    SELECT c.id,c.slug,c.title,c.summary,c.tier,c.points,(c.tier='paid' AND NOT ${actor.paidTier}) AS locked,
      (e.course_id IS NOT NULL) AS enrolled,(e.completed_at IS NOT NULL) AS completed,
      progress.done AS "completedLessons",progress.total AS "totalLessons",
      CASE WHEN e.course_id IS NOT NULL AND e.completed_at IS NULL THEN progress.resume END AS "resumeLesson"
    FROM learn.courses c
    LEFT JOIN learn.enrollments e ON e.course_id=c.id AND e.member_id=${actor.memberId}
    CROSS JOIN LATERAL (
      SELECT count(*)::int AS total,count(p.completed_at)::int AS done,
        (array_agg(l.slug ORDER BY l.position,l.id) FILTER (WHERE p.completed_at IS NULL))[1] AS resume
      FROM learn.lessons l LEFT JOIN learn.lesson_progress p ON p.lesson_id=l.id AND p.member_id=${actor.memberId}
      WHERE l.course_id=c.id AND l.retired_at IS NULL
    ) progress
    WHERE c.status='published' ${selected ? sql`AND c.slug=${selected}` : sql``}
    ORDER BY c.title,c.id`);
  return courseSummary.array().parse(result.rows);
}

export async function accessibleCourse(
  db: Reader,
  actor: Learner,
  slug: string,
  lock = false,
) {
  if (!actor.active) throw new ForbiddenError();
  const {
    rows: [course],
  } = await db.execute<CourseRow>(sql`
    SELECT id,slug,title,points,skill_slugs,tier FROM learn.courses
    WHERE status='published' AND slug=${slug} ${lock ? sql`FOR SHARE` : sql``}`);
  if (!course) throw new NotFoundError("Course");
  if (course.tier === "paid" && !actor.paidTier)
    throw new ForbiddenError("This course requires a paid membership");
  return course;
}

export function courseDetail(db: Database, actor: Learner, slug: string) {
  return db.transaction(
    async (tx) => {
      const course = await accessibleCourse(tx, actor, slug);
      const [summary] = await catalog(tx, actor, slug);
      const result = await tx.execute(sql`
      SELECT l.slug,l.title,l.kind,p.best_score AS "bestScore",p.completed_at IS NOT NULL AS completed
      FROM learn.lessons l LEFT JOIN learn.lesson_progress p ON l.id=p.lesson_id AND p.member_id=${actor.memberId}
      WHERE l.course_id=${course.id} AND l.retired_at IS NULL ORDER BY l.position,l.id`);
      return {
        ...summary!,
        lessons: lessonSummary.array().parse(result.rows),
        skillSlugs: course.skill_slugs,
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function findLesson(
  db: Reader,
  courseId: string,
  slug: string,
  memberId: string,
) {
  const {
    rows: [row],
  } = await db.execute<{
    id: string;
    slug: string;
    title: string;
    kind: string;
    body: string;
    externalUrl: string | null;
    quiz: unknown;
    reviewRequired: boolean;
    bestScore: number | null;
    completed: boolean;
    labStatus: string | null;
    feedback: string | null;
  }>(sql`
    SELECT l.id,l.slug,l.title,l.kind,l.body,l.external_url AS "externalUrl",l.quiz,l.review_required AS "reviewRequired",
      p.best_score AS "bestScore",p.completed_at IS NOT NULL AS completed,CASE WHEN NOT l.review_required AND s.status IS NOT NULL THEN 'submitted' ELSE s.status END AS "labStatus",s.feedback
    FROM learn.lessons l LEFT JOIN learn.lesson_progress p ON p.lesson_id=l.id AND p.member_id=${memberId}
    LEFT JOIN LATERAL (SELECT status,feedback FROM learn.lab_submissions WHERE lesson_id=l.id AND member_id=${memberId}
      ORDER BY created_at DESC,id DESC LIMIT 1) s ON true
    WHERE l.course_id=${courseId} AND l.slug=${slug} AND l.retired_at IS NULL`);
  if (!row) throw new NotFoundError("Lesson");
  return row;
}

export function lesson(
  db: Database,
  actor: Learner,
  courseSlug: string,
  lessonSlug: string,
) {
  return db.transaction(
    async (tx) => {
      const course = await accessibleCourse(tx, actor, courseSlug);
      const row = await findLesson(tx, course.id, lessonSlug, actor.memberId);
      // Only quizQuestion's public fields cross the API boundary.
      const quiz = row.quiz as {
        questions: unknown[];
        passPercent: number;
      } | null;
      return lessonDetail.parse({
        ...row,
        questions: quiz?.questions ?? [],
        passPercent: quiz?.passPercent ?? null,
      });
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function lockEnrollment(
  tx: Transaction,
  courseId: string,
  memberId: string,
) {
  const { rows } = await tx.execute(sql`SELECT course_id FROM learn.enrollments
    WHERE course_id=${courseId} AND member_id=${memberId} FOR UPDATE`);
  if (!rows.length) throw new ForbiddenError("Enroll in this course first");
}

export async function learnerTranscript(db: Database, actor: Learner) {
  if (!actor.active) throw new ForbiddenError();
  return db.transaction(
    async (tx) => {
      const credentials = await tx.execute(sql`
      SELECT s.id,s.event_name AS title,s.metadata->>'courseSlug' AS course,s.created_at::text AS "earnedAt"
      FROM public.passport_stamps s WHERE s.member_id=${actor.memberId} AND s.event_type='course'
        AND NOT EXISTS(SELECT 1 FROM public.stamp_reversals r WHERE r.stamp_id=s.id)
      ORDER BY s.created_at DESC,s.id`);
      const skills =
        await tx.execute(sql`SELECT DISTINCT s.slug,s.name FROM public.skills s JOIN public.member_skills ms
      ON ms.skill_slug=s.slug AND ms.member_id=${actor.memberId} ORDER BY s.name,s.slug`);
      return transcript.parse({
        credentials: credentials.rows,
        skills: skills.rows,
        courses: (await catalog(tx, actor)).filter((c) => c.enrolled),
      });
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
