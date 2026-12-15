import { z } from "zod";
import { recordId } from "./work";
import { slug } from "./learning";

export const pageInput = z.strictObject({
  page: z.number().int().min(1).max(100000).default(1),
  query: z.string().trim().max(120).default(""),
});
export const subject = z.strictObject({ memberId: recordId });
export const noteInput = subject.extend({
  body: z.string().trim().min(1).max(4000),
});
export const publishInput = z.strictObject({
  course: slug,
  status: z.enum(["published", "retired"]),
});
export const reversalInput = z.strictObject({
  stampId: recordId,
  reason: z.string().trim().min(1).max(1000),
});
export const courseMetrics = z.object({
  slug,
  title: z.string(),
  status: z.enum(["published", "draft", "retired"]),
  enrolled: z.number().int(),
  completed: z.number().int(),
  pendingLabs: z.number().int(),
  meanScore: z.number().nullable(),
});
export const rosterEntry = z.object({
  id: recordId,
  name: z.string(),
  enrolled: z.number().int(),
  completed: z.number().int(),
});
export const pendingLab = z.object({
  id: recordId,
  memberId: recordId,
  name: z.string(),
  course: z.string(),
  lesson: z.string(),
  evidence: z.string(),
  submittedAt: z.string(),
});
export const overview = z.object({
  courses: courseMetrics.array(),
  learners: rosterEntry.array(),
  moreLearners: z.boolean(),
  pending: pendingLab.array(),
  morePending: z.boolean(),
});
export const reportCard = z.object({
  member: z.object({ id: recordId, name: z.string() }),
  courses: z.array(
    z.object({
      slug,
      title: z.string(),
      startedAt: z.string(),
      completedAt: z.string().nullable(),
    }),
  ),
  scores: z.array(
    z.object({
      course: z.string(),
      lesson: z.string(),
      kind: z.string(),
      bestScore: z.number().nullable(),
      completedAt: z.string().nullable(),
      retired: z.boolean(),
    }),
  ),
  work: z.array(
    z.object({
      id: recordId,
      title: z.string(),
      board: z.string(),
      status: z.string(),
      relationship: z.string(),
      updatedAt: z.string(),
    }),
  ),
  notes: z.array(
    z.object({
      id: recordId,
      author: z.string(),
      body: z.string(),
      createdAt: z.string(),
    }),
  ),
  stamps: z.array(
    z.object({
      id: recordId,
      title: z.string(),
      awarded: z.number().int(),
      createdAt: z.string(),
      reversedAt: z.string().nullable(),
      reason: z.string().nullable(),
    }),
  ),
});
export const exportInput = z.strictObject({
  memberId: recordId,
  format: z.enum(["csv", "json"]),
});
export type StaffOverview = z.infer<typeof overview>;
export type ReportCard = z.infer<typeof reportCard>;
