import { z } from "zod";
import { recordId } from "./work";

export const agentScope = z.enum([
  "read",
  "replay",
  "claim",
  "heartbeat",
  "release",
  "comment",
  "subtask",
  "submit",
]);
export const keyInput = z.strictObject({
  name: z.string().trim().min(1).max(100),
  scopes: z
    .array(agentScope)
    .min(1)
    .max(8)
    .refine((a) => new Set(a).size === a.length),
  expiresInDays: z.number().int().min(1).max(365),
  dailyBudget: z.number().int().min(1).max(10000),
  perMinuteLimit: z.number().int().min(1).max(120),
  notificationUrl: z
    .url({ protocol: /^https$/ })
    .max(2048)
    .nullable(),
});
export const keySummary = z.object({
  id: recordId,
  name: z.string(),
  scopes: z.array(agentScope),
  expiresAt: z.string(),
  revokedAt: z.string().nullable(),
  createdAt: z.string(),
  dailyBudget: z.number(),
  perMinuteLimit: z.number(),
  notificationUrl: z.string().nullable(),
});
export const issuedKey = z.object({
  key: keySummary,
  token: z.string(),
  verificationSecret: z.string(),
});
export type AgentKeyInput = z.infer<typeof keyInput>;
export type Scope = z.infer<typeof agentScope>;

const request = z.strictObject({
  requestId: z
    .uuid()
    .describe("Use a new UUID per logical call and reuse it for retries."),
});
const task = request.extend({ taskId: recordId });
const change = task.extend({ version: z.number().int().positive() });
const body = z.string().trim().min(1).max(8000);
export const agentTools = {
  list_tasks: {
    scope: "read",
    description: "List eligible tasks you own or can claim.",
    input: request.extend({
      board: recordId.optional(),
      after: recordId.optional(),
      limit: z.number().int().min(1).max(100).default(50),
    }),
  },
  get_task: {
    scope: "read",
    description: "Read a visible eligible task and its subtasks.",
    input: task,
  },
  replay_events: {
    scope: "replay",
    description: "Replay visible task events after a board sequence.",
    input: request.extend({
      board: recordId,
      after: z.string().regex(/^\d{1,18}$/),
      limit: z.number().int().min(1).max(100).default(50),
    }),
  },
  claim_task: {
    scope: "claim",
    description: "Claim an open Ready task with a two-hour lease.",
    input: change,
  },
  heartbeat: {
    scope: "heartbeat",
    description: "Renew this key's live task lease for two hours.",
    input: task,
  },
  release_task: {
    scope: "release",
    description: "Release this key's task to Ready.",
    input: change,
  },
  add_comment: {
    scope: "comment",
    description: "Comment on a task leased to this key.",
    input: change.extend({ body }),
  },
  add_subtask: {
    scope: "subtask",
    description: "Add a subtask to leased work.",
    input: change.extend({ title: z.string().trim().min(1).max(240) }),
  },
  check_subtask: {
    scope: "subtask",
    description: "Update a subtask of leased work.",
    input: change.extend({ subtaskId: recordId, completed: z.boolean() }),
  },
  submit_task: {
    scope: "submit",
    description:
      "Submit leased work and evidence for independent human review.",
    input: change.extend({ evidence: body }),
  },
} as const;
export type ToolName = keyof typeof agentTools;
export const isTool = (value: string): value is ToolName =>
  Object.hasOwn(agentTools, value);
