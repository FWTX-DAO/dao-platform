import { PrivyClient } from "@privy-io/node";
import { z } from "zod";
import * as schema from "@dao/contract/connections";
import * as service from "@core/connections/service";
import {
  activeMemberProcedure as member,
  adminProcedure as admin,
  type Bindings,
} from "../procedures";
async function proof(did: string, env: Bindings) {
  const privy = new PrivyClient({
    appId: env.NEXT_PUBLIC_PRIVY_APP_ID,
    appSecret: env.PRIVY_APP_SECRET,
  });
  return service.providerProof(did, await privy.users()._get(did));
}
export const connections = {
  status: member
    .route({ method: "GET", path: "/connections" })
    .input(z.strictObject({}))
    .output(schema.status)
    .handler(async ({ context }) =>
      service.connectionStatus(
        context.db,
        context.actor,
        await proof(context.actor.privyDid, context.env),
      ),
    ),
  confirm: member
    .route({ method: "POST", path: "/connections" })
    .input(schema.confirm)
    .output(z.object({ connected: z.boolean() }))
    .handler(async ({ input, context }) =>
      service.confirmConnection(
        context.db,
        context.actor,
        await proof(context.actor.privyDid, context.env),
        input,
      ),
    ),
  review: admin
    .route({ method: "GET", path: "/connections/talent/{profileId}" })
    .input(schema.profileInput)
    .output(schema.review)
    .handler(({ context, input }) =>
      service.reviewProfile(context.db, context.actor, input.profileId),
    ),
  importSkill: admin
    .route({ method: "POST", path: "/connections/talent/{profileId}/skills" })
    .input(schema.mapping)
    .output(z.object({ imported: z.boolean() }))
    .handler(({ context, input }) =>
      service.importSkill(context.db, context.actor, input),
    ),
};
