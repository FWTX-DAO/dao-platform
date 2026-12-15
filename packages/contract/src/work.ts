import { z } from "zod";

/** Work runs on one DAO Ops board. Workstreams are task labels. */
export const MASTER_BOARD = "dao-ops";
export const boardRole = z.enum(["viewer", "contributor", "steward"]);
export const taskStatus = z.enum([
  "backlog",
  "ready",
  "in_progress",
  "review",
  "done",
  "cancelled",
]);
export const taskPriority = z.enum(["low", "normal", "high", "urgent"]);
export const taskCommand = z.enum([
  "ready",
  "backlog",
  "start",
  "claim",
  "release",
  "submit",
  "request_changes",
  "approve",
  "cancel",
]);
export type TaskStatus = z.infer<typeof taskStatus>;
export type TaskCommand = z.infer<typeof taskCommand>;
export type BoardRole = z.infer<typeof boardRole>;

// Existing member identifiers are opaque text, including records created before UUIDv7.
export const recordId = z.string().trim().min(1).max(128);
export const boardRef = z.strictObject({ board: recordId });
export const taskRef = z.strictObject({ taskId: recordId });
export const versionedTask = taskRef.extend({
  version: z.number().int().positive(),
});
export const memberChoice = z.object({ id: recordId, name: z.string() });
export const courseChoice = z.object({ id: recordId, title: z.string() });
const labels = z.array(z.string().trim().min(1).max(48)).max(20);
const fields = {
  title: z.string().trim().min(1).max(240),
  description: z.string().max(20000),
  acceptanceCriteria: z.string().max(12000),
  priority: taskPriority,
  labels,
  dueAt: z.iso.datetime({ offset: true }).nullable(),
  requiredCourseId: recordId.nullable(),
  agentEligible: z.boolean(),
  openForClaim: z.boolean(),
  ownerMemberId: recordId,
  rewardPoints: z.number().int().min(0).max(500),
  skillSlugs: labels,
};
export const taskFields = z.strictObject(fields);
export const createTaskInput = boardRef.extend({
  ...taskFields.partial().shape,
  title: fields.title,
  requestId: z.uuid(),
});
export const editTaskInput = versionedTask.extend({
  changes: taskFields.partial(),
});
export const transitionInput = versionedTask.extend({
  command: taskCommand,
  note: z.string().trim().max(12000).optional(),
  beforeTaskId: recordId.optional(),
});
export const taskRecord = taskFields.extend({
  id: recordId,
  boardId: recordId,
  creatorMemberId: recordId,
  status: taskStatus,
  version: z.number().int().positive(),
  position: z.string(),
});
export type Task = z.infer<typeof taskRecord>;
export type CreateTaskInput = z.infer<typeof createTaskInput>;
export const boardSummary = z.object({
  id: recordId,
  slug: z.string(),
  name: z.string(),
  description: z.string(),
  role: boardRole,
});
export const boardSnapshot = z.object({
  board: boardSummary,
  memberId: recordId,
  tasks: z.array(taskRecord),
  members: z.array(memberChoice),
  courses: z.array(courseChoice),
  sequence: z.string(),
});
export type BoardSnapshot = z.infer<typeof boardSnapshot>;
export const workHome = z.object({
  boards: z.array(boardSummary),
  tasks: z.array(taskRecord),
});
export const evidenceUrl = z.url({ protocol: /^https?$/ });
export const attachmentInput = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("comment"),
    body: z.string().trim().min(1).max(8000),
    mentions: z.array(recordId).max(30).default([]),
  }),
  z.strictObject({
    kind: z.literal("link"),
    url: evidenceUrl,
    label: z.string().trim().min(1).max(240),
  }),
  z.strictObject({ kind: z.literal("subtask"), title: fields.title }),
  z.strictObject({
    kind: z.literal("check_subtask"),
    id: recordId,
    completed: z.boolean(),
  }),
  z.strictObject({
    kind: z.literal("evidence"),
    body: z.string().trim().min(1).max(12000),
    url: evidenceUrl.optional(),
  }),
]);
