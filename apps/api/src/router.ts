import { connections } from "./routers/connections";
import { jobsRouter } from "./routers/jobs";
import { learnRouter } from "./routers/learn";
import { workRouter } from "./routers/work";
import { ticketProcedure } from "./boards/access";
import { content } from "./platform/content";
import { account } from "./platform/account";
import { z } from "zod";
import { actorSchema } from "@dao/contract/identity";
import { activeMemberProcedure } from "./procedures";

export const router = {
  connections,
  jobs: jobsRouter,
  learn: learnRouter,
  work: { ...workRouter, ticket: ticketProcedure },
  content,
  account,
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
