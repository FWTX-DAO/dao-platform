import { z } from "zod";
export const scheduledJobKind = z.enum([
  "ledger.verify",
  "learn.sync",
  "leases.recover",
  "operations.retain",
]);
export const runJobInput = z.discriminatedUnion("kind", [
  z.strictObject({ kind: scheduledJobKind, requestId: z.uuid() }),
  z.strictObject({
    kind: z.literal("operations.erase"),
    memberId: z.string().min(1).max(128),
    requestId: z.uuid(),
  }),
]);
export const controlJobInput = z.strictObject({
  id: z.string().min(1).max(128),
  action: z.enum(["cancel", "retry", "acknowledge"]),
});
export const jobPage = z.strictObject({
  offset: z.number().int().min(0).max(1000000).default(0),
});
export const jobRow = z.object({
  id: z.string(),
  kind: z.string(),
  state: z.enum(["pending", "running", "completed", "failed", "cancelled"]),
  attempts: z.number(),
  createdAt: z.string(),
  error: z.string().nullable(),
  profileId: z.string().nullable(),
  contactEmail: z.string().nullable(),
});
export const jobStatus = z.object({
  driftCount: z.number(),
  pending: z.number(),
  running: z.number(),
  failed: z.number(),
  total: z.number(),
  jobs: z.array(jobRow),
});
