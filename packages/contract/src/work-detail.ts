import { z } from "zod";
import {
  boardRef,
  boardRole,
  boardSummary,
  recordId,
  taskRecord,
  memberChoice,
  courseChoice,
  versionedTask,
  attachmentInput,
} from "./work";

export const attachInput = versionedTask.extend({
  attachment: attachmentInput,
});
export const reorderInput = versionedTask.extend({
  beforeTaskId: recordId.optional(),
});
export const configureBoardInput = boardRef.extend({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().max(4000).optional(),
  defaultRole: z.enum(["viewer", "contributor"]).nullable().optional(),
});
export const setBoardRoleInput = boardRef.extend({
  memberId: recordId,
  role: boardRole.nullable(),
});
export const createBoardInput = z.strictObject({
  slug: z.string().regex(/^[a-z][a-z0-9-]{0,79}$/),
  name: z.string().trim().min(1).max(100),
  description: z.string().max(4000).default(""),
});
const authored = {
  id: recordId,
  authorMemberId: recordId,
  body: z.string(),
  createdAt: z.string(),
};
export const taskDetail = z.object({
  task: taskRecord,
  board: boardSummary,
  memberId: recordId,
  members: z.array(memberChoice),
  courses: z.array(courseChoice),
  comments: z.array(z.object({ ...authored, mentions: z.array(recordId) })),
  links: z.array(
    z.object({ id: recordId, url: z.string(), label: z.string().nullable() }),
  ),
  subtasks: z.array(
    z.object({ id: recordId, title: z.string(), completed: z.boolean() }),
  ),
  evidence: z.array(z.object({ ...authored, url: z.string().nullable() })),
  reviews: z.array(
    z.object({
      id: recordId,
      reviewerMemberId: recordId,
      decision: z.enum(["approved", "changes_requested"]),
      feedback: z.string().nullable(),
      createdAt: z.string(),
    }),
  ),
  history: z.array(
    z.object({
      sequence: z.string(),
      actorMemberId: recordId.nullable(),
      kind: z.string(),
      payload: z.record(z.string(), z.unknown()),
      createdAt: z.string(),
    }),
  ),
  assignments: z.array(
    z.object({
      memberId: recordId,
      assignedBy: recordId,
      assignedAt: z.string(),
      endedAt: z.string().nullable(),
    }),
  ),
});
export type TaskDetail = z.infer<typeof taskDetail>;
