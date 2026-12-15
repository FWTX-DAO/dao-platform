import { z } from "zod";
import { keyInput, keySummary, issuedKey } from "@dao/contract/agents";
import { recordId } from "@dao/contract/work";
import {
  issueKey,
  listKeys,
  requirePepper,
  revokeKey,
} from "@core/agents/keys";
import { activeMemberProcedure, memberAreaProcedure } from "../procedures";

const keys = memberAreaProcedure.use(({ context, next }) =>
  next({ context: { pepper: requirePepper(context.env.API_KEY_PEPPER) } }),
);
export const agentsRouter = {
  capabilities: activeMemberProcedure
    .route({ method: "GET", path: "/agents/capabilities" })
    .input(z.strictObject({}))
    .output(z.object({ enabled: z.boolean() }))
    .handler(({ context }) => ({
      enabled: context.actor.memberArea && !!context.env.API_KEY_PEPPER,
    })),
  list: keys
    .route({ method: "GET", path: "/agents/keys" })
    .input(z.strictObject({}))
    .output(z.array(keySummary))
    .handler(({ context }) => listKeys(context.db, context.actor.memberId)),
  issue: keys
    .route({ method: "POST", path: "/agents/keys" })
    .input(keyInput)
    .output(issuedKey)
    .handler(({ context, input }) =>
      issueKey(context.db, context.actor.memberId, context.pepper, input),
    ),
  revoke: keys
    .route({ method: "DELETE", path: "/agents/keys/{id}" })
    .input(z.strictObject({ id: recordId }))
    .output(z.object({ ok: z.boolean() }))
    .handler(({ context, input }) =>
      revokeKey(context.db, context.actor.memberId, input.id),
    ),
};
