import { z } from "zod";
import { jobOutbox } from "@core/database/schema";
import type { Transaction } from "@core/database";
import { generateId } from "@utils/id-generator";

const noArgs = z.strictObject({});
export const jobInput = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("ledger.verify"), payload: noArgs }),
  z.strictObject({ kind: z.literal("learn.sync"), payload: noArgs }),
  z.strictObject({ kind: z.literal("leases.recover"), payload: noArgs }),
  z.strictObject({ kind: z.literal("operations.retain"), payload: noArgs }),
  z.strictObject({
    kind: z.literal("operations.erase"),
    payload: z.strictObject({ memberId: z.string().min(1) }),
  }),
  z.strictObject({
    kind: z.literal("talent.followup"),
    payload: z.strictObject({ profileId: z.uuid() }),
  }),
  z.strictObject({
    kind: z.literal("agents.notify"),
    payload: z.strictObject({
      notificationId: z.string().min(1),
      keyId: z.string().min(1),
    }),
  }),
]);
export type JobInput = z.infer<typeof jobInput>;

export async function enqueueJob(
  tx: Pick<Transaction, "insert">,
  job: JobInput & { sourceKey: string },
) {
  const { sourceKey, ...body } = job;
  const { kind, payload } = jobInput.parse(body);
  if (!sourceKey || sourceKey.length > 512)
    throw new Error("Job needs a stable source key");
  // In particular, the Talent intake login has INSERT only.
  await tx
    .insert(jobOutbox)
    .values({ id: generateId(), sourceKey, kind, payload })
    .onConflictDoNothing();
}
