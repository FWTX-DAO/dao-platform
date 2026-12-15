import { z } from "zod";
import { recordId } from "./work";

export const actorSchema = z.object({
  userId: recordId,
  memberId: recordId,
  privyDid: z.string().startsWith("did:privy:"),
  active: z.boolean(),
  memberArea: z.boolean(),
  paidTier: z.boolean(),
  reviewLearning: z.boolean(),
  admin: z.boolean(),
  permissions: z.array(z.string()),
});
export type Actor = z.infer<typeof actorSchema>;
