import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "@core/database";
import { awardPoints } from "@core/database/points";
import {
  AppError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@core/errors";
import { generateId } from "@utils/id-generator";
import { quizQuestion, slug } from "../../../contract/src/learning";
import {
  accessibleCourse,
  findLesson,
  lockEnrollment,
  type CourseRow,
  type Learner,
} from "./repository";

const keySchema = z.object({
  passPercent: z.number().int().min(1).max(100),
  questions: z
    .array(
      quizQuestion.extend({
        correctChoiceId: slug,
        explanation: z.string(),
      }),
    )
    .min(1),
});

export function enroll(db: Database, actor: Learner, courseSlug: string) {
  return db.transaction(async (tx) => {
    const course = await accessibleCourse(tx, actor, courseSlug, true);
    await tx.execute(sql`INSERT INTO learn.enrollments(course_id,member_id)
      VALUES (${course.id},${actor.memberId}) ON CONFLICT DO NOTHING`);
    return { enrolled: true };
  });
}

async function markProgress(
  tx: Transaction,
  memberId: string,
  course: CourseRow,
  lessonId: string,
  completed: boolean,
  score: number | null = null,
) {
  await tx.execute(sql`
    INSERT INTO learn.lesson_progress AS p(lesson_id,course_id,member_id,completed_at,best_score)
    VALUES(${lessonId},${course.id},${memberId},CASE WHEN ${completed} THEN now() END,${score})
    ON CONFLICT(lesson_id,member_id) DO UPDATE SET completed_at=coalesce(p.completed_at,excluded.completed_at),
      best_score=greatest(p.best_score,excluded.best_score),updated_at=now()`);
  if (!completed) return;
  // Every path changing progress holds the same learner/course enrollment lock.
  const { rows } = await tx.execute(sql`
    UPDATE learn.enrollments e SET completed_at=now()
    WHERE course_id=${course.id} AND member_id=${memberId} AND e.completed_at IS NULL
    AND NOT EXISTS(SELECT 1 FROM learn.lessons l WHERE l.course_id=e.course_id AND l.retired_at IS NULL
      AND NOT EXISTS(SELECT 1 FROM learn.lesson_progress p WHERE p.lesson_id=l.id AND p.member_id=e.member_id AND p.completed_at IS NOT NULL))
    RETURNING course_id`);
  if (!rows.length) return;
  const sourceKey = `course:${course.id}:${memberId}:done`;
  await awardPoints(tx, {
    memberId,
    sourceKey,
    kind: "course",
    points: course.points,
    resourceType: "course",
    resourceId: course.id,
  });
  for (const skill of course.skill_slugs) {
    await tx.execute(sql`INSERT INTO public.member_skills(member_id,skill_slug,source_key)
      VALUES(${memberId},${skill},${sourceKey}) ON CONFLICT DO NOTHING`);
  }
  await tx.execute(sql`INSERT INTO public.passport_stamps(id,member_id,source_key,event_name,event_date,event_type,points_awarded,metadata)
    VALUES(${generateId()},${memberId},${sourceKey},${course.title},now(),'course',0,
      jsonb_build_object('courseId',${course.id}::text,'courseSlug',${course.slug}::text))
    ON CONFLICT(source_key) DO NOTHING`);
}

type LessonCommand = { course: string; lesson: string };
async function lessonMutation<T>(
  db: Database,
  actor: Learner,
  input: LessonCommand,
  handler: (
    tx: Transaction,
    course: CourseRow,
    lesson: Awaited<ReturnType<typeof findLesson>>,
  ) => Promise<T>,
) {
  return db.transaction(async (tx) => {
    const course = await accessibleCourse(tx, actor, input.course, true);
    await lockEnrollment(tx, course.id, actor.memberId);
    const lesson = await findLesson(
      tx,
      course.id,
      input.lesson,
      actor.memberId,
    );
    return handler(tx, course, lesson);
  });
}

export function completeReading(
  db: Database,
  actor: Learner,
  input: LessonCommand,
) {
  return lessonMutation(db, actor, input, async (tx, course, lesson) => {
    if (lesson.kind !== "reading" && lesson.kind !== "external")
      throw new ValidationError("Complete this lesson through its assessment");
    await markProgress(tx, actor.memberId, course, lesson.id, true);
    return { completed: true };
  });
}
export function submitQuiz(
  db: Database,
  actor: Learner,
  input: LessonCommand & { answers: Record<string, string> },
) {
  return lessonMutation(db, actor, input, async (tx, course, lesson) => {
    if (lesson.kind !== "quiz")
      throw new ValidationError("This lesson has no quiz");
    const quiz = keySchema.parse(lesson.quiz);
    if (
      Object.keys(input.answers).length !== quiz.questions.length ||
      !quiz.questions.every((q) =>
        q.choices.some((c) => c.id === input.answers[q.id]),
      )
    )
      throw new ValidationError("Select one listed answer for each question");
    const feedback = quiz.questions.map((q) => ({
      id: q.id,
      correct: q.correctChoiceId === input.answers[q.id],
      explanation: q.explanation,
    }));
    const correct = feedback.filter((f) => f.correct).length;
    const score = Math.floor((correct * 100) / quiz.questions.length);
    const passed = score >= quiz.passPercent;
    await tx.execute(sql`INSERT INTO learn.quiz_attempts(id,lesson_id,member_id,score,answers)
      VALUES(${generateId()},${lesson.id},${actor.memberId},${score},${JSON.stringify(input.answers)}::jsonb)`);
    await markProgress(tx, actor.memberId, course, lesson.id, passed, score);
    return { score, passed, feedback };
  });
}

export function submitLab(
  db: Database,
  actor: Learner,
  input: LessonCommand & { evidence: string },
) {
  return lessonMutation(db, actor, input, async (tx, course, lesson) => {
    if (lesson.kind !== "lab")
      throw new ValidationError("This lesson has no lab");
    const existing = (
      await tx.execute<{ id: string; status: string; evidence: string }>(sql`
      SELECT id,status,evidence FROM learn.lab_submissions WHERE lesson_id=${lesson.id} AND member_id=${actor.memberId}
      ORDER BY created_at DESC,id DESC LIMIT 1`)
    ).rows[0];
    if (
      existing?.status === "approved" ||
      (existing?.status === "pending" && existing.evidence === input.evidence)
    )
      return {
        id: existing.id,
        status: lesson.reviewRequired ? existing.status : "submitted",
      };
    if (existing?.status === "pending")
      throw new AppError(409, "Your evidence is awaiting review");
    const id = generateId();
    await tx.execute(sql`INSERT INTO learn.lab_submissions(id,lesson_id,member_id,evidence)
      VALUES(${id},${lesson.id},${actor.memberId},${input.evidence})`);
    if (!lesson.reviewRequired)
      await markProgress(tx, actor.memberId, course, lesson.id, true);
    return { id, status: lesson.reviewRequired ? "pending" : "submitted" };
  });
}

type ReviewActor = {
  memberId: string;
  active: boolean;
  reviewLearning: boolean;
};
export function decideLab(
  db: Database,
  reviewer: ReviewActor,
  input: { submissionId: string; approve: boolean; feedback: string },
) {
  if (!reviewer.active || !reviewer.reviewLearning) throw new ForbiddenError();
  return db.transaction(async (tx) => {
    const subject = (
      await tx.execute<{
        member_id: string;
        lesson_id: string;
        slug: string;
        active: boolean;
        paid: boolean;
      }>(sql`
      SELECT s.member_id,s.lesson_id,c.slug,(m.status='active' AND (m.expires_at IS NULL OR m.expires_at>now())) AS active,
        coalesce(t.price_cents>0 AND t.is_active,false) AS paid
      FROM learn.lab_submissions s JOIN learn.lessons l ON l.id=s.lesson_id JOIN learn.courses c ON c.id=l.course_id
      JOIN public.members m ON m.id=s.member_id LEFT JOIN public.membership_tiers t ON t.id=m.current_tier_id
      WHERE s.id=${input.submissionId} AND l.retired_at IS NULL AND l.review_required`)
    ).rows[0];
    if (!subject) throw new NotFoundError("Lab submission");
    if (subject.member_id === reviewer.memberId)
      throw new ForbiddenError("Another reviewer must decide this lab");
    const course = await accessibleCourse(
      tx,
      {
        memberId: subject.member_id,
        active: subject.active,
        paidTier: subject.paid,
      },
      subject.slug,
      true,
    );
    await lockEnrollment(tx, course.id, subject.member_id);
    const status = input.approve ? "approved" : "changes_requested";
    const result =
      await tx.execute(sql`UPDATE learn.lab_submissions SET status=${status},feedback=${input.feedback},
      reviewer_member_id=${reviewer.memberId},reviewed_at=now() WHERE id=${input.submissionId} AND status='pending' RETURNING id`);
    if (!result.rows.length)
      throw new AppError(409, "This lab already has a decision");
    if (input.approve)
      await markProgress(
        tx,
        subject.member_id,
        course,
        subject.lesson_id,
        true,
      );
    return { status };
  });
}
