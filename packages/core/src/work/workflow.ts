import type { z } from "zod";
import { transitionInput } from "@dao/contract/work";
import { availableCommands, destinations } from "@dao/contract/workflow";
import { ForbiddenError } from "@core/errors";
import {
  asTask,
  type WorkRepository,
  type BoardAccess,
  type StoredTask,
} from "./repository";
import type { WorkActor } from "./service";

export async function applyTaskTransition(
  repo: WorkRepository,
  board: BoardAccess,
  task: StoredTask,
  actor: WorkActor,
  input: z.infer<typeof transitionInput>,
) {
  const { command, note, beforeTaskId } = input;
  if (
    actor.kind === "agent" &&
    (!task.agentEligible ||
      !(
        ["claim", "release", "submit"].includes(command) ||
        (command === "start" && task.openForClaim)
      ))
  )
    throw new ForbiddenError("This command requires a human member");
  if (
    !availableCommands(asTask(task), actor.memberId, board.role).includes(
      command,
    )
  )
    throw new ForbiddenError(
      "This transition is unavailable for this task and role",
    );
  const status = destinations[command];
  if (
    (command === "start" || command === "claim") &&
    task.requiredCourseId &&
    !(await repo.completedCourse(task.requiredCourseId, actor.memberId))
  )
    throw new ForbiddenError(
      "Complete the required course before starting this task",
    );
  const ownerMemberId =
    command === "claim" ? actor.memberId : task.ownerMemberId;
  if (command === "claim")
    await repo.assign(task.id, ownerMemberId, actor.memberId);
  if (command === "approve" || command === "request_changes") {
    await repo.review(
      task,
      actor.memberId,
      command === "approve" ? "approved" : "changes_requested",
      note,
    );
    if (command === "approve") await repo.awardCompletion(task, actor.memberId);
  }
  if (command === "submit" && note) {
    await repo.insertAttachment(task.id, actor.memberId, {
      kind: "evidence",
      body: note,
    });
  }
  if (command === "cancel" || command === "release" || command === "submit")
    await repo.closeLeases(task.id);
  return repo.change(
    task,
    {
      status,
      ownerMemberId,
      openForClaim: command === "release",
      position: await repo.nextPosition(
        board.id,
        status,
        task.id,
        beforeTaskId,
      ),
    },
    actor.memberId,
    "task." + command,
    { from: task.status, to: status, ownerMemberId, ...(note ? { note } : {}) },
  );
}
