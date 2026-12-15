import type { BoardRole, TaskCommand, TaskStatus } from "./work";

export const destinations: Record<TaskCommand, TaskStatus> = {
  ready: "ready",
  backlog: "backlog",
  start: "in_progress",
  claim: "in_progress",
  release: "ready",
  submit: "review",
  request_changes: "in_progress",
  approve: "done",
  cancel: "cancelled",
};
export function availableCommands(
  task: { status: TaskStatus; ownerMemberId: string; openForClaim: boolean },
  memberId: string,
  role: BoardRole,
): TaskCommand[] {
  if (
    role === "viewer" ||
    task.status === "done" ||
    task.status === "cancelled"
  )
    return [];
  const owner = task.ownerMemberId === memberId,
    steward = role === "steward";
  const commands: TaskCommand[] = [];
  switch (task.status) {
    case "backlog":
      if (owner || steward) commands.push("ready");
      break;
    case "ready":
      if (owner || steward) commands.push("backlog");
      if (owner) commands.push("start");
      else if (task.openForClaim) commands.push("claim");
      break;
    case "in_progress":
      if (owner) commands.push("submit", "release");
      break;
    case "review":
      if (steward && !owner) commands.push("approve", "request_changes");
      break;
  }
  if (steward) commands.push("cancel");
  return commands;
}
