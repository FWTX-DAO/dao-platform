"use client";
import { useEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import type { BoardSnapshot, CreateTaskInput, Task } from "@dao/contract/work";
import { cn } from "@utils/cn";
import {
  control,
  normalizeWorkstream,
  primary,
  suggestedWorkstreams,
  workstreamName,
  workstreamTone,
} from "./presentation";

const field = "block text-sm font-medium text-dao-charcoal";
const input = control + " mt-1 block w-full";

export function TaskEditor({
  data,
  task,
  workstreams = [],
  defaultWorkstream,
  save,
  close,
}: {
  data: BoardSnapshot;
  task?: Task;
  /** Workstream tags already used on the board, offered as quick picks. */
  workstreams?: string[];
  defaultWorkstream?: string;
  save: (input: CreateTaskInput) => Promise<void>;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const saving = useRef(false);
  const [requestId] = useState(() => crypto.randomUUID());
  const [pending, setPending] = useState(false),
    [error, setError] = useState("");
  const [tags, setTags] = useState<string[]>(
    () => task?.labels ?? (defaultWorkstream ? [defaultWorkstream] : []),
  );
  const [draft, setDraft] = useState("");
  const steward = data.board.role === "steward";
  const choices = [
    ...new Set([...suggestedWorkstreams, ...workstreams, ...tags]),
  ];
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  function toggle(tag: string) {
    setTags((current) =>
      current.includes(tag)
        ? current.filter((t) => t !== tag)
        : [...current, tag].slice(0, 20),
    );
  }
  function addDraft() {
    const tag = normalizeWorkstream(draft);
    if (tag && !tags.includes(tag)) setTags([...tags, tag].slice(0, 20));
    setDraft("");
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    const form = new FormData(event.currentTarget);
    const val = (name: string) => String(form.get(name) ?? "").trim();
    const dueDate = val("dueAt");
    const pendingTag = normalizeWorkstream(draft);
    saving.current = true;
    setPending(true);
    setError("");
    try {
      const input: CreateTaskInput = {
        board: data.board.slug,
        title: val("title"),
        requestId,
        description: val("description"),
        acceptanceCriteria: val("acceptanceCriteria"),
        priority: val("priority") as Task["priority"],
        labels: [...new Set([...tags, ...(pendingTag ? [pendingTag] : [])])],
        dueAt: dueDate ? new Date(dueDate + "T23:59:59Z").toISOString() : null,
        ...(form.has("course") && { requiredCourseId: val("course") || null }),
        agentEligible: form.has("agentEligible"),
      };
      if (steward) {
        if (form.has("owner")) input.ownerMemberId = val("owner");
        input.rewardPoints = Number(val("reward"));
        input.skillSlugs = val("skills")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        if (task?.status === "ready") input.openForClaim = form.has("open");
      }
      await save(input);
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the task");
    } finally {
      saving.current = false;
      setPending(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-2xl overflow-auto rounded-xl bg-white p-0 text-dao-charcoal shadow-xl backdrop:bg-dao-charcoal/50"
      onCancel={(e) => {
        if (saving.current) e.preventDefault();
        else close();
      }}
      aria-labelledby="task-editor-title"
    >
      <form onSubmit={submit} className="space-y-5 p-5 sm:p-7">
        <header className="flex items-center justify-between gap-4">
          <h2 id="task-editor-title" className="font-display text-3xl">
            {task ? "Edit task" : "New task"}
          </h2>
          <button
            type="button"
            disabled={pending}
            onClick={close}
            aria-label="Close"
            className="grid size-8 place-items-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-dao-charcoal focus-visible:outline-2 focus-visible:outline-violet-600"
          >
            <X size={18} aria-hidden />
          </button>
        </header>
        <label className={field}>
          Title
          <input
            autoFocus
            required
            maxLength={240}
            name="title"
            defaultValue={task?.title}
            className={input}
          />
        </label>
        <fieldset>
          <legend className={field}>
            Workstreams{" "}
            <span className="font-normal text-gray-500">
              (tags that group this task)
            </span>
          </legend>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {choices.map((tag) => {
              const on = tags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(tag)}
                  className={cn(
                    "inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium ring-1 ring-inset transition-[color,background-color,box-shadow] duration-150",
                    on
                      ? workstreamTone(tag).chip
                      : "bg-white text-gray-600 ring-gray-200 hover:ring-gray-300",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "size-1.5 rounded-full",
                      on ? workstreamTone(tag).dot : "bg-gray-300",
                    )}
                  />
                  {workstreamName(tag)}
                </button>
              );
            })}
            <span className="relative inline-flex items-center">
              <Plus
                size={12}
                aria-hidden
                className="pointer-events-none absolute left-2.5 text-gray-400"
              />
              <input
                aria-label="Add a workstream"
                value={draft}
                maxLength={48}
                placeholder="Add workstream"
                onChange={(e) => setDraft(e.target.value)}
                onBlur={addDraft}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === ",") {
                    e.preventDefault();
                    addDraft();
                  }
                }}
                className="h-7 w-36 rounded-full border-dashed border-gray-300 py-0 pl-7 pr-3 text-xs placeholder:text-gray-400 focus:border-dao-gold focus:ring-dao-gold"
              />
            </span>
          </div>
        </fieldset>
        <label className={field}>
          Description
          <textarea
            name="description"
            rows={3}
            maxLength={20000}
            defaultValue={task?.description}
            className={input}
          />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={field}>
            Owner
            <select
              className={input}
              name="owner"
              disabled={
                !steward ||
                (!!task && !["ready", "backlog"].includes(task.status))
              }
              defaultValue={task?.ownerMemberId ?? data.memberId}
            >
              {data.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label className={field}>
            Priority
            <select
              className={cn(input, "capitalize")}
              name="priority"
              defaultValue={task?.priority ?? "normal"}
            >
              {["low", "normal", "high", "urgent"].map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
          <label className={field}>
            Due date
            <input
              type="date"
              name="dueAt"
              defaultValue={task?.dueAt?.slice(0, 10)}
              className={input}
            />
          </label>
          <label className={field}>
            Required course
            <select
              name="course"
              disabled={
                !!task &&
                (!steward || !["backlog", "ready"].includes(task.status))
              }
              defaultValue={task?.requiredCourseId ?? ""}
              className={input}
            >
              <option value="">None</option>
              {data.courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className={field}>
          Acceptance criteria
          <textarea
            name="acceptanceCriteria"
            rows={2}
            maxLength={12000}
            defaultValue={task?.acceptanceCriteria}
            className={input}
          />
        </label>
        {steward && (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={field}>
              Reward points
              <input
                type="number"
                min="0"
                max="500"
                step="1"
                name="reward"
                defaultValue={task?.rewardPoints ?? 0}
                className={input}
              />
            </label>
            <label className={field}>
              Skill slugs{" "}
              <span className="font-normal text-gray-500">
                (comma-separated)
              </span>
              <input
                name="skills"
                defaultValue={task?.skillSlugs.join(", ")}
                className={input}
              />
            </label>
          </div>
        )}
        <div className="space-y-2 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="agentEligible"
              defaultChecked={task?.agentEligible}
              className="rounded border-gray-300 text-dao-dark focus:ring-dao-gold"
            />
            Eligible for member agents
          </label>
          {steward && task?.status === "ready" && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                name="open"
                defaultChecked={task.openForClaim}
                className="rounded border-gray-300 text-dao-dark focus:ring-dao-gold"
              />
              Open for claim
            </label>
          )}
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <footer className="flex justify-end gap-2 border-t border-gray-100 pt-4">
          <button
            type="button"
            disabled={pending}
            onClick={close}
            className={control}
          >
            Cancel
          </button>
          <button disabled={pending} className={primary}>
            {pending ? "Saving…" : task ? "Save changes" : "Create task"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
