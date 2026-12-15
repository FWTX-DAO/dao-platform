"use client";
import { useEffect, useRef, useState } from "react";
import type { BoardSnapshot, CreateTaskInput, Task } from "@dao/contract/work";
import { control, primary } from "./presentation";

export function TaskEditor({
  data,
  task,
  save,
  close,
}: {
  data: BoardSnapshot;
  task?: Task;
  save: (input: CreateTaskInput) => Promise<void>;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const saving = useRef(false);
  const [requestId] = useState(() => crypto.randomUUID());
  const [pending, setPending] = useState(false),
    [error, setError] = useState("");
  const steward = data.board.role === "steward";
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current) return;
    const form = new FormData(event.currentTarget);
    const val = (name: string) => String(form.get(name) ?? "").trim();
    const dueDate = val("dueAt");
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
        labels: [
          ...new Set(
            val("labels")
              .split(",")
              .map((v) => v.trim())
              .filter(Boolean),
          ),
        ],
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
      <form onSubmit={submit} className="space-y-4 p-5 sm:p-7">
        <header className="flex items-center justify-between">
          <h2 id="task-editor-title" className="font-display text-3xl">
            {task ? "Edit task" : "New task"}
          </h2>
          <button
            type="button"
            disabled={pending}
            onClick={close}
            className={control}
          >
            Close
          </button>
        </header>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            Board
            <select
              className={control + " block w-full"}
              required
              name="board"
              defaultValue={data.board.slug}
            >
              <option value={data.board.slug}>{data.board.name}</option>
            </select>
          </label>
          <label>
            Owner
            <select
              className={control + " block w-full"}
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
        </div>
        <label className="block">
          Title
          <input
            autoFocus
            required
            maxLength={240}
            name="title"
            defaultValue={task?.title}
            className={control + " block w-full"}
          />
        </label>
        <label className="block">
          Description
          <textarea
            aria-label="Description"
            name="description"
            rows={3}
            maxLength={20000}
            defaultValue={task?.description}
            className={control + " block w-full"}
          />
        </label>
        <label className="block">
          Acceptance criteria
          <textarea
            aria-label="Acceptance criteria"
            name="acceptanceCriteria"
            rows={2}
            maxLength={12000}
            defaultValue={task?.acceptanceCriteria}
            className={control + " block w-full"}
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            Priority
            <select
              className={control + " block w-full"}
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
          <label>
            Due date
            <input
              type="date"
              name="dueAt"
              defaultValue={task?.dueAt?.slice(0, 10)}
              className={control + " block w-full"}
            />
          </label>
          <label>
            Labels{" "}
            <span className="text-xs text-gray-600">(comma-separated)</span>
            <input
              name="labels"
              defaultValue={task?.labels.join(", ")}
              className={control + " block w-full"}
            />
          </label>
          <label>
            Required course
            <select
              name="course"
              disabled={
                !!task &&
                (!steward || !["backlog", "ready"].includes(task.status))
              }
              defaultValue={task?.requiredCourseId ?? ""}
              className={control + " block w-full"}
            >
              <option value="">None</option>
              {data.courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
          {steward && (
            <>
              <label>
                Reward points
                <input
                  type="number"
                  min="0"
                  max="500"
                  step="1"
                  name="reward"
                  defaultValue={task?.rewardPoints ?? 0}
                  className={control + " block w-full"}
                />
              </label>
              <label>
                Skill slugs{" "}
                <span className="text-xs text-gray-600">(comma-separated)</span>
                <input
                  name="skills"
                  defaultValue={task?.skillSlugs.join(", ")}
                  className={control + " block w-full"}
                />
              </label>
            </>
          )}
        </div>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            name="agentEligible"
            defaultChecked={task?.agentEligible}
          />
          Eligible for member agents
        </label>
        {steward && task?.status === "ready" && (
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="open"
              defaultChecked={task.openForClaim}
            />
            Open for claim
          </label>
        )}
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <button disabled={pending} className={primary}>
          {pending ? "Saving…" : task ? "Save changes" : "Create task"}
        </button>
      </form>
    </dialog>
  );
}
