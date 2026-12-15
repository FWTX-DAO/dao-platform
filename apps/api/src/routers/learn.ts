import { staffRouter } from "./learn-staff";
import { z } from "zod";
import * as c from "@dao/contract/learning";
import * as repo from "@core/learn/repository";
import * as service from "@core/learn/service";
import {
  activeMemberProcedure as member,
  learningReviewerProcedure as reviewer,
} from "../procedures";

export const learnRouter = {
  staff: staffRouter,
  catalog: member
    .route({ method: "GET", path: "/learn/courses" })
    .input(z.strictObject({}))
    .output(c.courseSummary.array())
    .handler(({ context }) => repo.catalog(context.db, context.actor)),
  course: member
    .route({ method: "GET", path: "/learn/courses/{course}" })
    .input(c.courseRef)
    .output(c.courseDetail)
    .handler(({ context, input }) =>
      repo.courseDetail(context.db, context.actor, input.course),
    ),
  lesson: member
    .route({ method: "GET", path: "/learn/courses/{course}/lessons/{lesson}" })
    .input(c.lessonRef)
    .output(c.lessonDetail)
    .handler(({ context, input }) =>
      repo.lesson(context.db, context.actor, input.course, input.lesson),
    ),
  transcript: member
    .route({ method: "GET", path: "/learn/transcript" })
    .input(z.strictObject({}))
    .output(c.transcript)
    .handler(({ context }) =>
      repo.learnerTranscript(context.db, context.actor),
    ),
  enroll: member
    .route({ method: "POST", path: "/learn/courses/{course}/enroll" })
    .input(c.courseRef)
    .output(z.object({ enrolled: z.boolean() }))
    .handler(({ context, input }) =>
      service.enroll(context.db, context.actor, input.course),
    ),
  completeReading: member
    .route({
      method: "POST",
      path: "/learn/courses/{course}/lessons/{lesson}/complete",
    })
    .input(c.lessonRef)
    .output(z.object({ completed: z.boolean() }))
    .handler(({ context, input }) =>
      service.completeReading(context.db, context.actor, input),
    ),
  submitQuiz: member
    .route({
      method: "POST",
      path: "/learn/courses/{course}/lessons/{lesson}/quiz",
    })
    .input(c.quizResponse)
    .output(c.quizResult)
    .handler(({ context, input }) =>
      service.submitQuiz(context.db, context.actor, input),
    ),
  submitLab: member
    .route({
      method: "POST",
      path: "/learn/courses/{course}/lessons/{lesson}/lab",
    })
    .input(c.labSubmission)
    .output(z.object({ id: z.string(), status: z.string() }))
    .handler(({ context, input }) =>
      service.submitLab(context.db, context.actor, input),
    ),
  decideLab: reviewer
    .route({ method: "POST", path: "/learn/labs/{submissionId}/decision" })
    .input(c.labDecision)
    .output(z.object({ status: z.string() }))
    .handler(({ context, input }) =>
      service.decideLab(context.db, context.actor, input),
    ),
};
