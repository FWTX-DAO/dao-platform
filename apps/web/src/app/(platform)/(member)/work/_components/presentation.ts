import type { Task, TaskCommand, TaskStatus } from "@dao/contract/work";
export const statusNames: Record<TaskStatus, string> = {
  backlog: "Backlog",
  ready: "Ready",
  in_progress: "In progress",
  review: "In review",
  done: "Done",
  cancelled: "Cancelled",
};
export const statusDot: Record<TaskStatus, string> = {
  backlog: "bg-slate-400",
  ready: "bg-sky-600",
  in_progress: "bg-amber-500",
  review: "bg-violet-500",
  done: "bg-green-700",
  cancelled: "bg-gray-400",
};
export const priorityBadge: Record<Task["priority"], string> = {
  urgent: "bg-red-50 text-red-800 ring-1 ring-inset ring-red-600/20",
  high: "bg-amber-50 text-amber-900 ring-1 ring-inset ring-amber-600/25",
  normal: "text-gray-600",
  low: "text-gray-500",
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

export function initials(name: string) {
  const parts = name
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean);
  return (
    (parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "")
  ).toUpperCase();
}

const dueFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
export function dueLabel(task: Pick<Task, "dueAt" | "status">) {
  if (!task.dueAt) return null;
  const at = new Date(task.dueAt);
  return {
    text: dueFormat.format(at),
    overdue:
      at.getTime() < Date.now() &&
      task.status !== "done" &&
      task.status !== "cancelled",
  };
}

export { MASTER_BOARD } from "@dao/contract/work";
export const suggestedWorkstreams = [
  "operations",
  "curriculum",
  "platform",
  "research",
  "events",
];
type Tone = { chip: string; dot: string };
const knownTones: Record<string, Tone> = {
  operations: {
    chip: "bg-amber-50 text-amber-900 ring-amber-600/20",
    dot: "bg-amber-500",
  },
  curriculum: {
    chip: "bg-violet-50 text-violet-800 ring-violet-600/15",
    dot: "bg-violet-500",
  },
  platform: {
    chip: "bg-sky-50 text-sky-800 ring-sky-600/15",
    dot: "bg-sky-600",
  },
  research: {
    chip: "bg-emerald-50 text-emerald-800 ring-emerald-600/15",
    dot: "bg-emerald-600",
  },
  events: {
    chip: "bg-rose-50 text-rose-800 ring-rose-600/15",
    dot: "bg-rose-500",
  },
};
const tones: Tone[] = [
  {
    chip: "bg-indigo-50 text-indigo-800 ring-indigo-600/15",
    dot: "bg-indigo-500",
  },
  { chip: "bg-teal-50 text-teal-800 ring-teal-600/15", dot: "bg-teal-600" },
  {
    chip: "bg-orange-50 text-orange-800 ring-orange-600/20",
    dot: "bg-orange-500",
  },
  {
    chip: "bg-fuchsia-50 text-fuchsia-800 ring-fuchsia-600/15",
    dot: "bg-fuchsia-500",
  },
  { chip: "bg-lime-50 text-lime-900 ring-lime-600/20", dot: "bg-lime-600" },
  { chip: "bg-cyan-50 text-cyan-800 ring-cyan-600/15", dot: "bg-cyan-600" },
];
export function workstreamTone(tag: string): Tone {
  const known = knownTones[tag];
  if (known) return known;
  let hash = 0;
  for (const ch of tag) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return tones[hash % tones.length]!;
}
export function workstreamName(tag: string) {
  return tag
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(" ");
}
export function normalizeWorkstream(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, "-").slice(0, 48);
}
