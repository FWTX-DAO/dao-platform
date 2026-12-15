import { z } from "zod";
import {
  boardRef,
  boardSnapshot,
  boardSummary,
  createTaskInput,
  editTaskInput,
  taskRecord,
  transitionInput,
  taskRef,
  workHome,
} from "@dao/contract/work";
import {
  attachInput,
  configureBoardInput,
  createBoardInput,
  reorderInput,
  setBoardRoleInput,
  taskDetail,
} from "@dao/contract/work-detail";
import { WorkService } from "@core/work/service";
import { memberAreaProcedure } from "../procedures";

export const workProcedure = memberAreaProcedure.use(({ context, next }) =>
  next({ context: { work: new WorkService(context.db, context.actor) } }),
);
export const workRouter = {
  home: workProcedure
    .route({ method: "GET", path: "/work" })
    .input(z.strictObject({}))
    .output(workHome)
    .handler(({ context }) => context.work.home()),
  board: workProcedure
    .route({ method: "GET", path: "/work/boards/{board}" })
    .input(boardRef)
    .output(boardSnapshot)
    .handler(({ context, input }) => context.work.board(input.board)),
  task: workProcedure
    .route({ method: "GET", path: "/work/tasks/{taskId}" })
    .input(taskRef)
    .output(taskDetail)
    .handler(({ context, input }) => context.work.detail(input.taskId)),
  create: workProcedure
    .route({ method: "POST", path: "/work/boards/{board}/tasks" })
    .input(createTaskInput)
    .output(taskRecord)
    .handler(({ context, input }) => context.work.create(input)),
  edit: workProcedure
    .route({ method: "PATCH", path: "/work/tasks/{taskId}" })
    .input(editTaskInput)
    .output(taskRecord)
    .handler(({ context, input }) => context.work.edit(input)),
  attach: workProcedure
    .route({ method: "POST", path: "/work/tasks/{taskId}/attachments" })
    .input(attachInput)
    .output(taskRecord)
    .handler(({ context, input }) => context.work.attach(input)),
  transition: workProcedure
    .route({ method: "POST", path: "/work/tasks/{taskId}/transition" })
    .input(transitionInput)
    .output(taskRecord)
    .handler(({ context, input }) => context.work.transition(input)),
  reorder: workProcedure
    .route({ method: "POST", path: "/work/tasks/{taskId}/position" })
    .input(reorderInput)
    .output(taskRecord)
    .handler(({ context, input }) => context.work.reorder(input)),
  createBoard: workProcedure
    .route({ method: "POST", path: "/work/boards" })
    .input(createBoardInput)
    .output(boardSummary)
    .handler(({ context, input }) => context.work.createBoard(input)),
  configure: workProcedure
    .route({ method: "PATCH", path: "/work/boards/{board}" })
    .input(configureBoardInput)
    .output(boardSummary)
    .handler(({ context, input }) => context.work.configure(input)),
  setMemberRole: workProcedure
    .route({ method: "POST", path: "/work/boards/{board}/members" })
    .input(setBoardRoleInput)
    .output(z.object({ ok: z.boolean() }))
    .handler(({ context, input }) => context.work.setMemberRole(input)),
};
