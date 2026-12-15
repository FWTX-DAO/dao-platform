import type { TaskCommand, TaskStatus } from "@dao/contract/work";
export const statusNames: Record<TaskStatus, string> = {
  backlog: "Backlog",
  ready: "Ready",
  in_progress: "In progress",
  review: "In review",
  done: "Done",
  cancelled: "Cancelled",
};
export const commandNames: Record<TaskCommand, string> = {
  ready: "Move to Ready",
  backlog: "Return to Backlog",
  start: "Start work",
  claim: "Claim task",
  release: "Release to Ready",
  submit: "Submit for review",
  request_changes: "Request changes",
  approve: "Approve work",
  cancel: "Cancel task",
};
export { availableCommands, destinations } from "@dao/contract/workflow";
export const control =
  "rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-dao-charcoal focus-visible:outline-2 focus-visible:outline-violet-600";
export const primary =
  "rounded-md bg-dao-dark px-4 py-2 text-sm font-semibold text-white hover:bg-dao-surface disabled:opacity-50";
