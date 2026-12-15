import { z } from "zod";
import {
  controlJobInput,
  jobPage,
  jobStatus,
  runJobInput,
} from "@dao/contract/jobs";
import { JobAdministration } from "@core/jobs/admin";
import { adminProcedure } from "../procedures";

const job = adminProcedure.use(({ context, next }) =>
  next({ context: { jobs: new JobAdministration(context.db) } }),
);
const ok = z.object({ ok: z.boolean() });
export const jobsRouter = {
  status: job
    .route({ method: "GET", path: "/admin/jobs" })
    .input(jobPage)
    .output(jobStatus)
    .handler(({ context, input }) => context.jobs.status(input)),
  run: job
    .route({ method: "POST", path: "/admin/jobs" })
    .input(runJobInput)
    .output(ok)
    .handler(({ context, input }) =>
      context.jobs.run(context.actor.memberId, input),
    ),
  control: job
    .route({ method: "POST", path: "/admin/jobs/{id}/control" })
    .input(controlJobInput)
    .output(ok)
    .handler(({ context, input }) => context.jobs.control(input)),
};
