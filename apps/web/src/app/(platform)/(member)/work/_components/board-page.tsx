"use client";
import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUp, ArrowDown, Columns3, List, Plus } from "lucide-react";
import { useAuthReady } from "@hooks/useAuthReady";
import { usePlatformClient } from "@hooks/usePlatformClient";
import {
  taskStatus,
  type Task,
  type TaskCommand,
  type BoardSnapshot,
  type CreateTaskInput,
} from "@dao/contract/work";
import { useBoardRoom } from "./use-board-room";
import { TaskEditor } from "./task-editor";
import {
  availableCommands,
  commandNames,
  destinations,
  statusNames,
  control,
  primary,
} from "./presentation";

const priorityRank = { urgent: 0, high: 1, normal: 2, low: 3 };
export function BoardPage({ slug }: { slug: string }) {
  const client = usePlatformClient(),
    ready = useAuthReady(),
    cache = useQueryClient();
  const params = useSearchParams(),
    view = params.get("view") === "list" ? "list" : "board";
  const key = ["work", "board", slug] as const;
  const room = useBoardRoom(
    slug,
    cache.getQueryData<BoardSnapshot>(key)?.sequence,
  );
  const board = useQuery({
    queryKey: key,
    queryFn: () => client.work.board({ board: slug }),
    enabled: ready,
    refetchInterval: room.connected ? false : 5000,
  });
  const [editor, setEditor] = useState<Task | "create" | null>(null);
  const [error, setError] = useState("");
  const writing = useRef(false);
  const dragging = useRef<Task | null>(null);
  function param(name: string, value: string) {
    const q = new URLSearchParams(window.location.search);
    if (value) q.set(name, value);
    else q.delete(name);
    window.history.replaceState(null, "", "?" + q);
  }
  const refresh = useCallback(async () => {
    await cache.invalidateQueries({ queryKey: ["work"] });
  }, [cache]);
  if (board.isError && !board.data)
    return (
      <p role="alert">
        Could not load the board.{" "}
        <button className="underline" onClick={() => board.refetch()}>
          Try again
        </button>
      </p>
    );
  if (!board.data) return <p role="status">Loading board…</p>;
  const data = board.data;
  const owner = params.get("owner") ?? "",
    status = params.get("status") ?? "",
    label = params.get("label") ?? "",
    sort = params.get("sort") ?? "position";
  const tasks = data.tasks.filter(
    (t) =>
      (!owner || t.ownerMemberId === owner) &&
      (!status || t.status === status) &&
      (!label || t.labels.includes(label)),
  );
  const ordered = tasks.toSorted((a, b) => {
    if (sort === "title") return a.title.localeCompare(b.title);
    if (sort === "priority")
      return priorityRank[a.priority] - priorityRank[b.priority];
    if (sort === "due")
      return (a.dueAt ?? "9999").localeCompare(b.dueAt ?? "9999");
    return Number(a.position) - Number(b.position) || a.id.localeCompare(b.id);
  });
  const orderedByStatus = Map.groupBy(
    data.tasks.toSorted(
      (a, b) =>
        Number(a.position) - Number(b.position) || a.id.localeCompare(b.id),
    ),
    (task) => task.status,
  );
  const columnTasks = (status: Task["status"]) =>
    orderedByStatus.get(status) ?? [];
  function editable(task: Task) {
    return (
      data.board.role !== "viewer" &&
      task.status !== "done" &&
      task.status !== "cancelled"
    );
  }
  const ownerName = (id: string) =>
    data.members.find((m) => m.id === id)?.name ?? "Former member";
  async function move(
    task: Task,
    command: TaskCommand | undefined,
    beforeTaskId?: string,
  ) {
    if (writing.current) return;
    writing.current = true;
    setError("");
    const note =
      command === "request_changes"
        ? window.prompt("What needs to change?")?.trim()
        : undefined;
    if (command === "request_changes" && !note) {
      writing.current = false;
      return;
    }
    await cache.cancelQueries({ queryKey: key });
    const snapshot = cache.getQueryData<BoardSnapshot>(key);
    const latest = snapshot?.tasks.find((t) => t.id === task.id);
    if (!latest || latest.version !== task.version) {
      writing.current = false;
      setError("This task changed. Review the latest version and try again.");
      await refresh();
      return;
    }
    const target = command ? destinations[command] : task.status;
    const siblings = columnTasks(target).filter((t) => t.id !== task.id);
    const anchor = siblings.findIndex((t) => t.id === beforeTaskId);
    const position =
      anchor < 0
        ? Number(siblings.at(-1)?.position ?? 0) + 1024
        : (Number(siblings[anchor]!.position) +
            Number(
              siblings[anchor - 1]?.position ??
                Number(siblings[anchor]!.position) - 2048,
            )) /
          2;
    cache.setQueryData<BoardSnapshot>(
      key,
      (old) =>
        old && {
          ...old,
          tasks: old.tasks.map((t) =>
            t.id === task.id
              ? {
                  ...t,
                  status: target,
                  position: String(position),
                  version: t.version + 1,
                }
              : t,
          ),
        },
    );
    try {
      if (command)
        await client.work.transition({
          taskId: task.id,
          version: task.version,
          command,
          beforeTaskId,
          note,
        });
      else
        await client.work.reorder({
          taskId: task.id,
          version: task.version,
          beforeTaskId,
        });
    } catch (err) {
      cache.setQueryData(key, snapshot);
      setError(err instanceof Error ? err.message : "Could not move task");
    } finally {
      writing.current = false;
      await refresh();
    }
  }
  async function save(input: CreateTaskInput) {
    try {
      if (editor && editor !== "create") {
        const { board: _board, requestId: _request, ...changes } = input;
        await client.work.edit({
          taskId: editor.id,
          version: editor.version,
          changes,
        });
      } else await client.work.create(input);
    } finally {
      await refresh();
    }
  }
  function drop(
    e: React.DragEvent,
    target: Task["status"],
    beforeTaskId?: string,
  ) {
    e.preventDefault();
    e.stopPropagation();
    const task = dragging.current;
    dragging.current = null;
    if (!task || task.id === beforeTaskId) return;
    if (task.status === target) {
      void move(task, undefined, beforeTaskId);
      return;
    }
    const command = availableCommands(
      task,
      data.memberId,
      data.board.role,
    ).find((c) => destinations[c] === target);
    if (command) void move(task, command, beforeTaskId);
    else
      setError(
        "This workflow move is unavailable for your role or task status.",
      );
  }
  function controls(task: Task) {
    const commands = availableCommands(task, data.memberId, data.board.role);
    const siblings = columnTasks(task.status);
    const index = siblings.findIndex((t) => t.id === task.id);
    return (
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {editable(task) &&
          (view === "board" || sort === "position") &&
          siblings.length > 1 && (
            <>
              <button
                type="button"
                aria-label={"Move " + task.title + " up"}
                disabled={index === 0}
                className="p-1 disabled:opacity-30"
                onClick={() =>
                  void move(task, undefined, siblings[index - 1]?.id)
                }
              >
                <ArrowUp size={14} />
              </button>
              <button
                type="button"
                aria-label={"Move " + task.title + " down"}
                disabled={index === siblings.length - 1}
                className="p-1 disabled:opacity-30"
                onClick={() =>
                  void move(task, undefined, siblings[index + 2]?.id)
                }
              >
                <ArrowDown size={14} />
              </button>
            </>
          )}
        {editable(task) && (
          <button
            className="underline decoration-gray-300 underline-offset-2"
            onClick={() => setEditor(task)}
          >
            Edit
          </button>
        )}
        {!!commands.length && (
          <select
            aria-label={"Move " + task.title}
            value=""
            onChange={(e) => {
              const cmd = e.target.value as TaskCommand;
              if (cmd) void move(task, cmd);
            }}
            className="max-w-36 rounded border-gray-200 py-1 pl-2 pr-6 text-xs"
          >
            <option value="">Move task…</option>
            {commands.map((c) => (
              <option key={c} value={c}>
                {commandNames[c]}
              </option>
            ))}
          </select>
        )}
      </div>
    );
  }
  return (
    <section className="min-w-0 space-y-5 pb-8 text-dao-charcoal">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link className="text-sm text-gray-600 underline" href="/work">
            All boards
          </Link>
          <h1 className="mt-2 font-display text-5xl">{data.board.name}</h1>
          {data.board.description && (
            <p className="mt-1 text-gray-600">{data.board.description}</p>
          )}
        </div>
        {data.board.role !== "viewer" && (
          <button
            className={primary + " inline-flex items-center gap-2"}
            onClick={() => setEditor("create")}
          >
            <Plus size={16} />
            New task
          </button>
        )}
      </header>
      <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-white p-2.5">
        <div
          role="group"
          aria-label="Task view"
          className="mr-2 flex rounded-md bg-gray-100 p-1"
        >
          {(["board", "list"] as const).map((v) => (
            <button
              key={v}
              aria-pressed={v === view}
              onClick={() => param("view", v)}
              className={
                "flex items-center gap-2 rounded px-3 py-1.5 text-sm capitalize " +
                (view === v
                  ? "bg-white font-semibold shadow-xs"
                  : "text-gray-600")
              }
            >
              {v === "board" ? <Columns3 size={15} /> : <List size={15} />} {v}
            </button>
          ))}
        </div>
        <select
          aria-label="Filter by owner"
          value={owner}
          className={control}
          onChange={(e) => param("owner", e.target.value)}
        >
          <option value="">All owners</option>
          {data.members.map((m) => (
            <option value={m.id} key={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by status"
          value={status}
          className={control}
          onChange={(e) => param("status", e.target.value)}
        >
          <option value="">All statuses</option>
          {taskStatus.options.map((s) => (
            <option value={s} key={s}>
              {statusNames[s]}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by label"
          value={label}
          className={control}
          onChange={(e) => param("label", e.target.value)}
        >
          <option value="">All labels</option>
          {Array.from(new Set(data.tasks.flatMap((t) => t.labels)))
            .sort()
            .map((l) => (
              <option key={l}>{l}</option>
            ))}
        </select>
        {view === "list" && (
          <select
            aria-label="Sort tasks"
            className={control}
            value={sort}
            onChange={(e) => param("sort", e.target.value)}
          >
            <option value="position">Board order</option>
            <option value="title">Title A–Z</option>
            <option value="due">Due date</option>
            <option value="priority">Priority</option>
          </select>
        )}
        <span aria-live="polite" className="ml-auto px-2 text-xs text-gray-600">
          {room.connected
            ? room.present.length + " online"
            : "Updating every 5s"}
        </span>
      </div>
      {error && (
        <p role="alert" className="rounded-md bg-red-50 p-3 text-red-800">
          {error}
        </p>
      )}
      {view === "board" ? (
        <div className="flex max-w-full snap-x items-stretch gap-3 overflow-x-auto pb-3">
          {taskStatus.options
            .filter(
              (s) =>
                (!status || s === status) &&
                (s !== "cancelled" ||
                  status === "cancelled" ||
                  tasks.some((t) => t.status === s)),
            )
            .map((s, index) => (
              <section
                key={s}
                aria-label={statusNames[s]}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => drop(e, s)}
                className="min-h-48 w-[min(78vw,16rem)] shrink-0 snap-start rounded-lg border border-gray-200 bg-dao-warm/65 p-2.5"
              >
                <h2 className="mb-3 flex items-center gap-2 px-1 text-sm font-semibold">
                  <span
                    className={
                      "size-2 rounded-full " +
                      [
                        "bg-slate-400",
                        "bg-sky-600",
                        "bg-amber-500",
                        "bg-violet-500",
                        "bg-green-700",
                        "bg-gray-400",
                      ][index]
                    }
                  />
                  {statusNames[s]}
                  <span className="ml-auto text-gray-500">
                    {tasks.filter((t) => t.status === s).length}
                  </span>
                </h2>
                {tasks
                  .filter((t) => t.status === s)
                  .toSorted(
                    (a, b) =>
                      Number(a.position) - Number(b.position) ||
                      a.id.localeCompare(b.id),
                  )
                  .map((t) => (
                    <article
                      key={t.id}
                      draggable={editable(t)}
                      onDragStart={(e) => {
                        dragging.current = t;
                        e.dataTransfer.setData("text/plain", t.id);
                      }}
                      onDrop={(e) => drop(e, s, t.id)}
                      className="mb-2 space-y-3 rounded-md border border-gray-200 bg-white p-3 shadow-xs"
                    >
                      <Link
                        className="block break-words font-semibold hover:underline"
                        href={"/work/tasks/" + t.id}
                      >
                        {t.title}
                      </Link>
                      <div className="flex flex-wrap items-center gap-1">
                        {t.labels.map((l) => (
                          <span
                            key={l}
                            className="rounded bg-violet-50 px-1.5 py-0.5 text-xs text-violet-800"
                          >
                            {l}
                          </span>
                        ))}
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs text-gray-600">
                        <span>{ownerName(t.ownerMemberId)}</span>
                        <span className="capitalize">{t.priority}</span>
                      </div>
                      {controls(t)}
                    </article>
                  ))}
              </section>
            ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-dao-warm text-xs">
              <tr>
                {["Task", "Owner", "Status", "Priority", "Due", "Actions"].map(
                  (n) => (
                    <th className="px-4 py-3" key={n}>
                      {n}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody className="divide-y">
              {ordered.map((t) => (
                <tr key={t.id}>
                  <td className="min-w-44 px-4 py-3 font-medium">
                    <Link
                      href={"/work/tasks/" + t.id}
                      className="hover:underline"
                    >
                      {t.title}
                    </Link>
                  </td>
                  <td className="px-4">{ownerName(t.ownerMemberId)}</td>
                  <td className="whitespace-nowrap px-4">
                    {statusNames[t.status]}
                  </td>
                  <td className="px-4 capitalize">{t.priority}</td>
                  <td className="whitespace-nowrap px-4">
                    {t.dueAt?.slice(0, 10) ?? "—"}
                  </td>
                  <td className="px-4 py-2">{controls(t)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!ordered.length && (
            <p className="p-4 text-gray-600">No matching tasks.</p>
          )}
        </div>
      )}
      {editor && (
        <TaskEditor
          data={data}
          task={editor === "create" ? undefined : editor}
          close={() => setEditor(null)}
          save={save}
        />
      )}
    </section>
  );
}
