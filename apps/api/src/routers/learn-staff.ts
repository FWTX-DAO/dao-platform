import { z } from "zod";
import * as c from "@dao/contract/learning-staff";
import * as staff from "@core/learn/staff";
import {
  adminProcedure as admin,
  learningReviewerProcedure as reviewer,
} from "../procedures";

export const staffRouter = {
  overview: reviewer
    .route({ method: "GET", path: "/learn/staff/overview" })
    .input(c.pageInput)
    .output(c.overview)
    .handler(({ context, input }) =>
      staff.staffOverview(context.db, context.actor, input),
    ),
  report: reviewer
    .route({ method: "GET", path: "/learn/staff/members/{memberId}" })
    .input(c.subject)
    .output(c.reportCard)
    .handler(({ context, input }) =>
      staff.staffReport(context.db, context.actor, input.memberId),
    ),
  note: reviewer
    .route({ method: "POST", path: "/learn/staff/members/{memberId}/notes" })
    .input(c.noteInput)
    .output(z.object({ saved: z.boolean() }))
    .handler(({ context, input }) =>
      staff.addNote(context.db, context.actor, input.memberId, input.body),
    ),
  publication: admin
    .route({ method: "PUT", path: "/learn/staff/courses/{course}/publication" })
    .input(c.publishInput)
    .output(z.object({ status: z.enum(["published", "retired"]) }))
    .handler(({ context, input }) =>
      staff.publish(context.db, context.actor, input.course, input.status),
    ),
  reverseStamp: admin
    .route({ method: "POST", path: "/learn/staff/stamps/{stampId}/reversal" })
    .input(c.reversalInput)
    .output(z.object({ reversed: z.boolean() }))
    .handler(({ context, input }) =>
      staff.reverseStamp(
        context.db,
        context.actor,
        input.stampId,
        input.reason,
      ),
    ),
  export: admin
    .route({ method: "GET", path: "/learn/staff/members/{memberId}/export" })
    .input(c.exportInput)
    .output(z.object({ content: z.string(), format: z.enum(["csv", "json"]) }))
    .handler(({ context, input }) =>
      staff.exportReport(
        context.db,
        context.actor,
        input.memberId,
        input.format,
      ),
    ),
};
