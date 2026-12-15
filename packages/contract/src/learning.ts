import { z } from "zod";
import { recordId } from "./work";

export const slug = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const courseRef = z.strictObject({ course: slug });
export const lessonRef = courseRef.extend({ lesson: slug });
export const lessonKind = z.enum(["reading", "lab", "quiz", "external"]);
export const courseTier = z.enum(["free", "paid"]);
export const quizQuestion = z.object({
  id: slug,
  prompt: z.string().min(1),
  choices: z.array(z.object({ id: slug, text: z.string().min(1) })).min(2),
});
export const quizResponse = lessonRef.extend({ answers: z.record(slug, slug) });
export const labSubmission = lessonRef.extend({
  evidence: z.string().trim().min(1).max(20000),
});
export const labDecision = z.strictObject({
  submissionId: recordId,
  approve: z.boolean(),
  feedback: z.string().trim().max(4000),
});
export const lessonSummary = z.object({
  slug,
  title: z.string(),
  kind: lessonKind,
  completed: z.boolean(),
  bestScore: z.number().nullable(),
});
export const courseSummary = z.object({
  id: recordId,
  slug,
  title: z.string(),
  summary: z.string(),
  tier: courseTier,
  points: z.number().int(),
  locked: z.boolean(),
  enrolled: z.boolean(),
  completed: z.boolean(),
  completedLessons: z.number().int(),
  totalLessons: z.number().int(),
  resumeLesson: slug.nullable(),
});
export const courseDetail = courseSummary.extend({
  lessons: z.array(lessonSummary),
  skillSlugs: z.array(slug),
});
export const lessonDetail = lessonSummary.extend({
  body: z.string(),
  externalUrl: z.httpUrl().nullable(),
  reviewRequired: z.boolean(),
  questions: z.array(quizQuestion),
  passPercent: z.number().nullable(),
  labStatus: z
    .enum(["pending", "approved", "changes_requested", "submitted"])
    .nullable(),
  feedback: z.string().nullable(),
});
export type CourseSummary = z.infer<typeof courseSummary>;
export type CourseDetail = z.infer<typeof courseDetail>;
export type LessonDetail = z.infer<typeof lessonDetail>;
export const quizResult = z.object({
  score: z.number().int(),
  passed: z.boolean(),
  feedback: z.array(
    z.object({ id: slug, correct: z.boolean(), explanation: z.string() }),
  ),
});
export const credential = z.object({
  id: recordId,
  title: z.string(),
  course: slug.nullable(),
  earnedAt: z.string(),
});
export const transcript = z.object({
  credentials: z.array(credential),
  skills: z.array(z.object({ slug, name: z.string() })),
  courses: z.array(courseSummary),
});
export type Transcript = z.infer<typeof transcript>;
