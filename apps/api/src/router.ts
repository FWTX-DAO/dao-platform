import { z } from "zod";
import { actorSchema } from "@dao/contract/identity";
import { activeMemberProcedure } from "./procedures";

export const router = {
  identity: {
    me: activeMemberProcedure
      .route({
        method: "GET",
        path: "/me",
        summary: "Current member and permissions",
      })
      .input(z.strictObject({}))
      .output(actorSchema)
      .handler(({ context }) => context.actor),
  },
};

export type PlatformRouter = typeof router;
