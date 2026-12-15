import { sql } from "drizzle-orm";
import {
  text,
  integer,
  pgSchema,
  unique,
  primaryKey,
  boolean,
  jsonb,
  index,
  check,
  foreignKey,
} from "drizzle-orm/pg-core";
import { id, member, createdAt, instant } from "./common";

export const learnSchema = pgSchema("learn");
export const courses = learnSchema.table(
  "courses",
  {
    id: id(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    tier: text("tier").notNull().default("free"),
    status: text("status").notNull().default("draft"),
    points: integer("points").notNull().default(25),
    skillSlugs: text("skill_slugs")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    sourceId: text("source_id").notNull(),
    sourceRevision: text("source_revision").notNull(),
    license: text("license").notNull(),
    attribution: text("attribution").notNull(),
    sourceUrl: text("source_url").notNull(),
    createdAt: createdAt(),
    updatedAt: instant("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("course_status", sql`${t.status} in ('draft','published','retired')`),
    check("course_points", sql`${t.points} >= 0`),
    check("course_tier", sql`${t.tier} in ('free','paid')`),
  ],
);

export const lessons = learnSchema.table(
  "lessons",
  {
    id: id(),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    kind: text("kind").notNull(),
    position: integer("position").notNull(),
    body: text("body").notNull().default(""),
    externalUrl: text("external_url"),
    quiz: jsonb("quiz"),
    reviewRequired: boolean("review_required").notNull().default(false),
    retiredAt: instant("retired_at"),
  },
  (t) => [
    unique().on(t.courseId, t.slug),
    unique().on(t.courseId, t.id),
    index("lessons_course_position").on(t.courseId, t.position),
    check("lesson_kind", sql`${t.kind} in ('reading','quiz','lab','external')`),
  ],
);

export const enrollments = learnSchema.table(
  "enrollments",
  {
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id),
    memberId: member().notNull(),
    startedAt: instant("started_at").notNull().defaultNow(),
    completedAt: instant("completed_at"),
  },
  (t) => [
    primaryKey({ columns: [t.courseId, t.memberId] }),
    index("enrollments_member").on(t.memberId),
  ],
);

export const lessonProgress = learnSchema.table(
  "lesson_progress",
  {
    lessonId: text("lesson_id").notNull(),
    courseId: text("course_id").notNull(),
    memberId: member().notNull(),
    bestScore: integer("best_score"),
    completedAt: instant("completed_at"),
    updatedAt: instant("updated_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.lessonId, t.memberId] }),
    foreignKey({
      columns: [t.courseId, t.lessonId],
      foreignColumns: [lessons.courseId, lessons.id],
    }),
    foreignKey({
      columns: [t.courseId, t.memberId],
      foreignColumns: [enrollments.courseId, enrollments.memberId],
    }),
    check("lesson_best_score", sql`${t.bestScore} between 0 and 100`),
  ],
);

export const quizAttempts = learnSchema.table(
  "quiz_attempts",
  {
    id: id(),
    lessonId: text("lesson_id")
      .notNull()
      .references(() => lessons.id),
    memberId: member().notNull(),
    score: integer("score").notNull(),
    answers: jsonb("answers").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("quiz_attempts_member_lesson").on(t.memberId, t.lessonId),
    check("quiz_attempt_score", sql`${t.score} between 0 and 100`),
  ],
);

export const labSubmissions = learnSchema.table(
  "lab_submissions",
  {
    id: id(),
    lessonId: text("lesson_id")
      .notNull()
      .references(() => lessons.id),
    memberId: member().notNull(),
    evidence: text("evidence").notNull(),
    status: text("status").notNull().default("pending"),
    reviewerMemberId: member("reviewer_member_id"),
    feedback: text("feedback"),
    createdAt: createdAt(),
    reviewedAt: instant("reviewed_at"),
  },
  (t) => [
    index("lab_review_queue").on(t.status, t.createdAt),
    check(
      "lab_review_state",
      sql`(${t.status}='pending' and ${t.reviewedAt} is null and ${t.reviewerMemberId} is null) or
   (${t.status} in ('approved','changes_requested') and ${t.reviewedAt} is not null and ${t.reviewerMemberId} is not null and ${t.reviewerMemberId} <> ${t.memberId})`,
    ),
  ],
);

export const staffNotes = learnSchema.table(
  "staff_notes",
  {
    id: id(),
    memberId: member().notNull(),
    authorMemberId: member("author_member_id").notNull(),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("staff_notes_member").on(t.memberId, t.createdAt)],
);
