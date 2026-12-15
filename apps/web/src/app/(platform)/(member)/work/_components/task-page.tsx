"use client";
import Link from "next/link";
import { useState, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthReady } from "@hooks/useAuthReady";
import { usePlatformClient } from "@hooks/usePlatformClient";
import { type z } from "zod";
import {
  type attachmentInput,
  type TaskCommand,
  type CreateTaskInput,
} from "@dao/contract/work";
import { TaskEditor } from "./task-editor";
import {
  availableCommands,
  commandNames,
  statusNames,
  control,
  primary,
  workstreamName,
} from "./presentation";
type Attachment = z.output<typeof attachmentInput>;
const box = "min-w-0 space-y-3 rounded-lg border bg-white p-4 sm:p-5";
export function TaskPage({ id }: { id: string }) {
  const client = usePlatformClient(),
    ready = useAuthReady(),
    cache = useQueryClient();
  const query = useQuery({
    queryKey: ["work", "task", id],
    queryFn: () => client.work.task({ taskId: id }),
    enabled: ready,
    refetchInterval: 5000,
  });
  const [editing, setEditing] = useState(false),
    [error, setError] = useState(""),
    [pending, setPending] = useState(false);
  const [kind, setKind] = useState<"comment" | "evidence" | "link" | "subtask">(
    "comment",
  );
  const gate = useRef(false);
  if (query.isError && !query.data)
    return (
      <p role="alert">
        Could not load this task.{" "}
        <button className="underline" onClick={() => query.refetch()}>
          Try again
        </button>
      </p>
    );
  if (!query.data) return <p role="status">Loading task…</p>;
  const data = query.data,
    task = data.task,
    editable =
      data.board.role !== "viewer" &&
      !["done", "cancelled"].includes(task.status);
  const member = (value: string | null) =>
    data.members.find((m) => m.id === value)?.name ??
    (value ? "Former member" : "System");
  async function write(action: () => Promise<unknown>) {
    if (gate.current) return false;
    gate.current = true;
    setPending(true);
    setError("");
    try {
      await action();
      return true;
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not save. Review the latest task and try again.",
      );
      return false;
    } finally {
      await cache.invalidateQueries({ queryKey: ["work"] });
      gate.current = false;
      setPending(false);
    }
  }
  const attach = (attachment: Attachment) =>
    write(() =>
      client.work.attach({ taskId: id, version: task.version, attachment }),
    );
  async function add(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget,
      values = new FormData(form);
    const text = (key: string) => String(values.get(key) ?? "").trim();
    let item: Attachment;
    switch (kind) {
      case "comment":
        item = {
          kind,
          body: text("body"),
          mentions: values.getAll("mentions").map(String),
        };
        break;
      case "evidence":
        item = { kind, body: text("body"), url: text("url") || undefined };
        break;
      case "link":
        item = { kind, label: text("label"), url: text("url") };
        break;
      case "subtask":
        item = { kind, title: text("title") };
        break;
    }
    if (await attach(item)) form.reset();
  }
  async function transition(command: TaskCommand) {
    const note =
      command === "request_changes"
        ? window.prompt("What needs to change?")?.trim()
        : undefined;
    if (command === "request_changes" && !note) return;
    await write(() =>
      client.work.transition({
        taskId: id,
        version: task.version,
        command,
        note,
      }),
    );
  }
  async function save(input: CreateTaskInput) {
    const { board: _board, requestId: _request, ...changes } = input;
    await client.work.edit({ taskId: id, version: task.version, changes });
    await cache.invalidateQueries({ queryKey: ["work"] });
  }
  return (
    <article className="mx-auto max-w-6xl space-y-5 pb-12 text-dao-charcoal">
      <Link
        className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-dao-charcoal hover:underline"
        href="/work"
      >
        <span aria-hidden>←</span> Work
      </Link>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="mb-1 text-sm font-semibold text-violet-700">
            {statusNames[task.status]}
          </p>
          <h1 className="break-words font-display text-4xl md:text-5xl">
            {task.title}
          </h1>
        </div>
        {editable && (
          <button className={control} onClick={() => setEditing(true)}>
            Edit task
          </button>
        )}
      </header>
      {error && (
        <p role="alert" className="rounded bg-red-50 p-3 text-red-800">
          {error}
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(15rem,1fr)]">
        <div className="min-w-0 space-y-4">
          <section className={box}>
            <h2 className="font-display text-2xl">Description</h2>
            <p className="whitespace-pre-wrap break-words">
              {task.description || "No description."}
            </p>
            <h2 className="pt-2 font-display text-2xl">Acceptance criteria</h2>
            <p className="whitespace-pre-wrap break-words">
              {task.acceptanceCriteria || "No criteria specified."}
            </p>
          </section>
          <section className={box}>
            <h2 className="font-display text-2xl">Subtasks</h2>
            {data.subtasks.map((s) => (
              <label key={s.id} className="flex gap-2">
                <input
                  type="checkbox"
                  checked={s.completed}
                  disabled={!editable || pending}
                  onChange={() =>
                    attach({
                      kind: "check_subtask",
                      id: s.id,
                      completed: !s.completed,
                    })
                  }
                />
                {s.title}
              </label>
            ))}
            {!data.subtasks.length && (
              <p className="text-sm text-gray-500">No subtasks.</p>
            )}
          </section>
          <section className={box}>
            <h2 className="font-display text-2xl">Evidence and links</h2>
            {data.evidence.map((e) => (
              <div key={e.id}>
                <p className="whitespace-pre-wrap break-words">{e.body}</p>
                {e.url && (
                  <a
                    href={e.url}
                    rel="noreferrer"
                    target="_blank"
                    className="underline"
                  >
                    Open evidence
                  </a>
                )}
                <small className="ml-2 text-gray-600">
                  {member(e.authorMemberId)}
                </small>
              </div>
            ))}
            {data.links.map((l) => (
              <a
                className="block break-words text-violet-700 underline"
                href={l.url}
                target="_blank"
                rel="noreferrer"
                key={l.id}
              >
                {l.label || l.url}
              </a>
            ))}
            {!data.evidence.length && !data.links.length && (
              <p className="text-sm text-gray-500">No evidence or links.</p>
            )}
          </section>
          <section className={box}>
            <h2 className="font-display text-2xl">Discussion</h2>
            {data.comments.map((c) => (
              <div key={c.id} className="border-b pb-2">
                <strong className="text-sm">{member(c.authorMemberId)}</strong>
                <p className="whitespace-pre-wrap break-words">{c.body}</p>
                <p className="text-xs text-violet-700">
                  {c.mentions.map((id) => "@" + member(id)).join(" ")}
                </p>
              </div>
            ))}
            {editable && (
              <form onSubmit={add} className="space-y-3">
                <select
                  aria-label="Add to task"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as typeof kind)}
                  className={control}
                >
                  <option value="comment">Comment</option>
                  <option value="evidence">Evidence</option>
                  <option value="link">Link</option>
                  <option value="subtask">Subtask</option>
                </select>
                <div key={kind} className="space-y-2">
                  {(kind === "comment" || kind === "evidence") && (
                    <textarea
                      name="body"
                      aria-label={kind === "comment" ? "Comment" : "Evidence"}
                      required
                      maxLength={kind === "comment" ? 8000 : 12000}
                      rows={3}
                      className={control + " block w-full"}
                    />
                  )}
                  {kind === "comment" && (
                    <label className="block text-sm">
                      Mention members{" "}
                      <select
                        multiple
                        name="mentions"
                        className={control + " block w-full"}
                      >
                        {data.members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {kind === "subtask" && (
                    <input
                      required
                      name="title"
                      aria-label="Subtask title"
                      className={control + " w-full"}
                    />
                  )}
                  {kind === "link" && (
                    <input
                      name="label"
                      aria-label="Link label"
                      required
                      className={control + " w-full"}
                      placeholder="Link label"
                    />
                  )}
                  {(kind === "link" || kind === "evidence") && (
                    <input
                      type="url"
                      required={kind === "link"}
                      name="url"
                      aria-label="URL"
                      placeholder="https://"
                      className={control + " w-full"}
                    />
                  )}
                </div>
                <button disabled={pending} className={primary}>
                  Add {kind}
                </button>
              </form>
            )}
          </section>
        </div>
        <aside className="space-y-4">
          <section className={box}>
            <h2 className="font-display text-2xl">Task details</h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              {Object.entries({
                Owner: member(task.ownerMemberId),
                Creator: member(task.creatorMemberId),
                Priority: task.priority,
                Reward: task.rewardPoints + " points",
                Due: task.dueAt?.slice(0, 10) ?? "None",
                Workstreams:
                  task.labels.map(workstreamName).join(", ") || "None",
                Course:
                  data.courses.find((c) => c.id === task.requiredCourseId)
                    ?.title ?? "None",
                Agents: task.agentEligible ? "Eligible" : "Ineligible",
              }).map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-gray-600">{label}</dt>
                  <dd className="break-words">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap gap-2">
              {availableCommands(task, data.memberId, data.board.role).map(
                (c) => (
                  <button
                    key={c}
                    disabled={pending}
                    onClick={() => transition(c)}
                    className={control}
                  >
                    {commandNames[c]}
                  </button>
                ),
              )}
            </div>
          </section>
          <section className={box}>
            <h2 className="font-display text-2xl">Reviews</h2>
            {data.reviews.length ? (
              data.reviews.map((r) => (
                <div key={r.id}>
                  <strong>
                    {r.decision === "approved"
                      ? "Approved"
                      : "Changes requested"}
                  </strong>{" "}
                  by {member(r.reviewerMemberId)}
                  <p>{r.feedback}</p>
                </div>
              ))
            ) : (
              <p className="text-sm text-gray-500">No decisions yet.</p>
            )}
          </section>
          <section className={box}>
            <h2 className="font-display text-2xl">History</h2>
            <ul className="space-y-2 text-sm">
              {data.history.map((e) => (
                <li key={e.sequence}>
                  <span className="font-semibold">
                    {e.kind.replaceAll(".", " ").replaceAll("_", " ")}
                  </span>{" "}
                  · {member(e.actorMemberId)}
                  <time
                    className="block text-xs text-gray-600"
                    dateTime={e.createdAt}
                  >
                    {new Date(e.createdAt).toLocaleString()}
                  </time>
                </li>
              ))}
            </ul>
            <h3 className="font-semibold">Assignments</h3>
            {data.assignments.map((a) => (
              <p key={a.assignedAt} className="text-sm">
                {member(a.memberId)} · {a.endedAt ? "Previous" : "Current"}
              </p>
            ))}
          </section>
        </aside>
      </div>
      {editing && (
        <TaskEditor
          data={{
            board: data.board,
            memberId: data.memberId,
            members: data.members,
            courses: data.courses,
            tasks: [task],
            sequence: "0",
          }}
          task={task}
          close={() => setEditing(false)}
          save={save}
        />
      )}
    </article>
  );
}
