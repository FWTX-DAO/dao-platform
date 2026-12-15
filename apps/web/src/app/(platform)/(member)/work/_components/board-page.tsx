"use client";
import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  Columns3,
  List,
  Plus,
  Search,
  X,
} from "lucide-react";
import { useAuthReady } from "@hooks/useAuthReady";
import { usePlatformClient } from "@hooks/usePlatformClient";
import {
  taskStatus,
  type Task,
  type TaskCommand,
  type BoardSnapshot,
  type CreateTaskInput,
} from "@dao/contract/work";
import { cn } from "@utils/cn";
import { useBoardRoom } from "./use-board-room";
import { TaskEditor } from "./task-editor";
import { TaskMenu } from "./task-menu";
import {
  MASTER_BOARD,
  availableCommands,
  destinations,
  dueLabel,
  initials,
  primary,
  priorityBadge,
  statusDot,
  statusNames,
  workstreamName,
  workstreamTone,
} from "./presentation";

type View = "board" | "list";
type SortKey = "position" | "title" | "owner" | "status" | "priority" | "due";
const sortKeys: SortKey[] = ["title", "owner", "status", "priority", "due"];
const priorityRank = { urgent: 0, high: 1, normal: 2, low: 3 } as const;
const statusRank = Object.fromEntries(
  taskStatus.options.map((s, i) => [s, i]),
) as Record<Task["status"], number>;
const byPosition = (a: Task, b: Task) =>
  Number(a.position) - Number(b.position) || a.id.localeCompare(b.id);

const select =
  "h-8 max-w-44 rounded-md border-gray-300 bg-white py-0 pl-3 pr-8 text-sm text-dao-charcoal shadow-xs focus:border-dao-gold focus:ring-dao-gold";
const activeSelect = "border-dao-gold-muted/60 bg-dao-warm/70 font-medium";

function setParams(updates: Record<string, string>) {
  const q = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(updates)) {
    if (v) q.set(k, v);
    else q.delete(k);
  }
  const search = q.toString();
  window.history.replaceState(
    null,
    "",
    search ? "?" + search : window.location.pathname,
  );
}

export function BoardPage() {
  const slug = MASTER_BOARD;
  const client = usePlatformClient(),
    ready = useAuthReady(),
    cache = useQueryClient();
  const params = useSearchParams();
  const view: View = params.get("view") === "list" ? "list" : "board";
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
  const [query, setQuery] = useState(() => params.get("q") ?? "");
  const [over, setOver] = useState<Task["status"] | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const writing = useRef(false);
  const dragging = useRef<Task | null>(null);
  const refresh = useCallback(async () => {
    await cache.invalidateQueries({ queryKey: ["work"] });
  }, [cache]);

  const data = board.data;
  const canContribute = !!data && data.board.role !== "viewer";

  const header = (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="font-display text-3xl leading-none sm:text-4xl">Work</h1>
        {data && (
          <p className="text-sm text-gray-600">
            <span className="font-medium text-dao-charcoal">
              {data.board.name}
            </span>
            {data.board.description && <> · {data.board.description}</>}
          </p>
        )}
      </div>
      <div className="flex items-center gap-3">
        {data && (
          <span
            aria-live="polite"
            className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-gray-600"
          >
            <span
              aria-hidden
              className={cn(
                "size-1.5 rounded-full",
                room.connected ? "bg-green-600" : "bg-amber-500",
              )}
            />
            {room.connected
              ? "Live · " + room.present.length + " online"
              : "Syncing every 5s"}
          </span>
        )}
        {canContribute && (
          <button
            className={cn(
              primary,
              "inline-flex h-8 items-center gap-1.5 px-3 py-0",
            )}
            onClick={() => setEditor("create")}
          >
            <Plus size={16} aria-hidden />
            New task
          </button>
        )}
      </div>
    </header>
  );

  if (!data)
    return (
      <section className="flex min-w-0 flex-col gap-3 text-dao-charcoal md:h-[calc(100dvh-121px)]">
        {header}
        {board.isError ? (
          <p role="alert" className="rounded-md bg-red-50 p-3 text-red-800">
            Could not load the board.{" "}
            <button className="underline" onClick={() => board.refetch()}>
              Try again
            </button>
          </p>
        ) : (
          <div role="status" aria-label="Loading board" className="space-y-3">
            <div className="h-8 w-80 max-w-full animate-pulse rounded-md bg-gray-200/70" />
            <div className="grid auto-cols-[minmax(15rem,1fr)] grid-flow-col gap-3 overflow-hidden">
              {taskStatus.options.slice(0, 5).map((s) => (
                <div
                  key={s}
                  className="h-72 animate-pulse rounded-xl bg-dao-warm/80"
                />
              ))}
            </div>
          </div>
        )}
      </section>
    );

  const owner = params.get("owner") ?? "",
    status = params.get("status") ?? "",
    workstream = params.get("workstream") ?? "";
  const requestedSort = params.get("sort") as SortKey;
  const sort: SortKey = sortKeys.includes(requestedSort)
    ? requestedSort
    : "position";
  const descending = sort !== "position" && params.get("dir") === "desc";
  const ownerId = owner === "me" ? data.memberId : owner;
  const ownerName = (id: string) =>
    data.members.find((m) => m.id === id)?.name ?? "Former member";
  const needle = query.trim().toLowerCase();
  const visible = data.tasks.filter(
    (t) =>
      (!ownerId || t.ownerMemberId === ownerId) &&
      (!workstream || t.labels.includes(workstream)) &&
      (!needle ||
        t.title.toLowerCase().includes(needle) ||
        t.labels.some((l) => l.includes(needle)) ||
        ownerName(t.ownerMemberId).toLowerCase().includes(needle)),
  );
  const filtered = !!(ownerId || workstream || needle || status);
  const workstreams = [
    ...Map.groupBy(
      data.tasks.flatMap((t) => t.labels),
      (l) => l,
    ),
  ]
    .map(([tag, uses]) => ({ tag, count: uses.length }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  const orderedByStatus = Map.groupBy(
    data.tasks.toSorted(byPosition),
    (task) => task.status,
  );
  const columnTasks = (s: Task["status"]) => orderedByStatus.get(s) ?? [];

  function editable(task: Task) {
    return (
      data!.board.role !== "viewer" &&
      task.status !== "done" &&
      task.status !== "cancelled"
    );
  }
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
  function endDrag() {
    dragging.current = null;
    setDraggingId(null);
    setOver(null);
  }
  function drop(
    e: React.DragEvent,
    target: Task["status"],
    beforeTaskId?: string,
  ) {
    e.preventDefault();
    e.stopPropagation();
    const task = dragging.current;
    endDrag();
    if (!task || task.id === beforeTaskId) return;
    if (task.status === target) {
      void move(task, undefined, beforeTaskId);
      return;
    }
    const command = availableCommands(
      task,
      data!.memberId,
      data!.board.role,
    ).find((c) => destinations[c] === target);
    if (command) void move(task, command, beforeTaskId);
    else
      setError(
        "This workflow move is unavailable for your role or task status.",
      );
  }
  function menu(task: Task, reorderable: boolean, className?: string) {
    const siblings = columnTasks(task.status);
    const index = siblings.findIndex((t) => t.id === task.id);
    return (
      <TaskMenu
        task={task}
        className={className}
        commands={availableCommands(task, data!.memberId, data!.board.role)}
        editable={editable(task)}
        reorder={
          reorderable && siblings.length > 1
            ? { up: index > 0, down: index < siblings.length - 1 }
            : undefined
        }
        onEdit={() => setEditor(task)}
        onReorder={(direction) =>
          void move(
            task,
            undefined,
            direction === "up"
              ? siblings[index - 1]?.id
              : siblings[index + 2]?.id,
          )
        }
        onCommand={(command) => void move(task, command)}
      />
    );
  }
  function sortBy(k: SortKey) {
    if (sort !== k) setParams({ sort: k, dir: "" });
    else if (!descending) setParams({ dir: "desc" });
    else setParams({ sort: "", dir: "" });
  }
  const clearFilters = () => {
    setQuery("");
    setParams({ owner: "", status: "", workstream: "", q: "" });
  };

  const toolbar = (
    <div className="flex flex-wrap items-center gap-2">
      <div
        role="group"
        aria-label="Task view"
        className="inline-flex h-8 shrink-0 rounded-lg bg-gray-200/70 p-0.5"
      >
        {(
          [
            ["board", "Board", Columns3],
            ["list", "List", List],
          ] as const
        ).map(([v, label, Icon]) => (
          <button
            key={v}
            type="button"
            aria-pressed={v === view}
            onClick={() => setParams({ view: v === "board" ? "" : v })}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-[color,background-color,box-shadow] duration-150",
              v === view
                ? "bg-white text-dao-charcoal shadow-xs"
                : "text-gray-600 hover:text-dao-charcoal",
            )}
          >
            <Icon size={15} aria-hidden />
            {label}
          </button>
        ))}
      </div>
      <label className="relative min-w-40 max-w-80 flex-1 @min-[54rem]:w-48 @min-[54rem]:flex-none">
        <span className="sr-only">Search tasks</span>
        <Search
          aria-hidden
          className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-gray-400"
        />
        <input
          type="search"
          value={query}
          placeholder="Search tasks"
          onChange={(e) => {
            setQuery(e.target.value);
            setParams({ q: e.target.value.trim() });
          }}
          className="h-8 w-full rounded-md border-gray-300 bg-white py-0 pl-8 pr-3 text-sm shadow-xs placeholder:text-gray-400 focus:border-dao-gold focus:ring-dao-gold"
        />
      </label>
      <select
        aria-label="Filter by owner"
        value={owner}
        className={cn(select, owner && activeSelect)}
        onChange={(e) => setParams({ owner: e.target.value })}
      >
        <option value="">Anyone</option>
        <option value="me">Assigned to me</option>
        <optgroup label="Members">
          {data.members.map((m) => (
            <option value={m.id} key={m.id}>
              {m.name}
            </option>
          ))}
        </optgroup>
      </select>
      {view === "list" && (
        <select
          aria-label="Filter by status"
          value={status}
          className={cn(select, status && activeSelect)}
          onChange={(e) => setParams({ status: e.target.value })}
        >
          <option value="">Any status</option>
          {taskStatus.options.map((s) => (
            <option value={s} key={s}>
              {statusNames[s]}
            </option>
          ))}
        </select>
      )}
      {filtered && (
        <button
          type="button"
          onClick={clearFilters}
          className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-sm text-gray-600 hover:bg-gray-100 hover:text-dao-charcoal"
        >
          <X size={14} aria-hidden />
          Clear
        </button>
      )}
    </div>
  );

  const workstreamBar = !!workstreams.length && (
    <div
      role="group"
      aria-label="Workstreams"
      className="-mx-4 -my-1 flex min-w-0 items-center gap-1.5 overflow-x-auto px-4 py-1 no-scrollbar sm:-mx-1 sm:px-1 @min-[54rem]:flex-1"
    >
      {[{ tag: "", count: data.tasks.length }, ...workstreams].map(
        ({ tag, count }) => {
          const active = workstream === tag;
          return (
            <button
              key={tag || "all"}
              type="button"
              aria-pressed={active}
              onClick={() =>
                setParams({ workstream: active && tag ? "" : tag })
              }
              className={cn(
                "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium ring-1 ring-inset transition-[color,background-color,box-shadow] duration-150",
                active
                  ? "bg-dao-dark text-white ring-dao-dark"
                  : "bg-white text-gray-700 ring-gray-200 hover:ring-gray-300",
              )}
            >
              {tag && (
                <span
                  aria-hidden
                  className={cn(
                    "size-1.5 rounded-full",
                    workstreamTone(tag).dot,
                  )}
                />
              )}
              {tag ? workstreamName(tag) : "All workstreams"}
              <span
                className={cn(
                  "tabular-nums",
                  active ? "text-white/70" : "text-gray-400",
                )}
              >
                {count}
              </span>
            </button>
          );
        },
      )}
    </div>
  );

  const columns = taskStatus.options.filter(
    (s) => s !== "cancelled" || visible.some((t) => t.status === s),
  );
  const boardView = (
    <div className="-mx-4 h-full snap-x overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0 md:snap-none">
      <div className="grid h-full auto-cols-[minmax(15rem,1fr)] grid-flow-col gap-3 md:grid-rows-[minmax(0,1fr)]">
        {columns.map((s) => {
          const cards = visible
            .filter((t) => t.status === s)
            .toSorted(byPosition);
          return (
            <section
              key={s}
              aria-labelledby={"column-" + s}
              onDragOver={(e) => {
                if (!dragging.current) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (over !== s) setOver(s);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null))
                  setOver((o) => (o === s ? null : o));
              }}
              onDrop={(e) => drop(e, s)}
              className={cn(
                "flex min-h-40 snap-start flex-col rounded-xl border bg-dao-warm/60 transition-[background-color,border-color] duration-150 md:min-h-0",
                over === s
                  ? "border-dao-gold bg-dao-warm"
                  : "border-gray-200/80",
              )}
            >
              <h2
                id={"column-" + s}
                className="flex items-center gap-2 px-3 pb-2 pt-3 text-sm font-semibold"
              >
                <span
                  aria-hidden
                  className={cn("size-2 rounded-full", statusDot[s])}
                />
                {statusNames[s]}
                <span className="ml-auto rounded-full bg-white/80 px-2 text-xs font-medium tabular-nums text-gray-600">
                  {cards.length}
                </span>
              </h2>
              <ol className="flex-1 space-y-2 overflow-y-auto px-2 pb-2 md:min-h-0">
                {cards.map((t) => {
                  const due = dueLabel(t);
                  return (
                    <li
                      key={t.id}
                      draggable={editable(t)}
                      onDragStart={(e) => {
                        dragging.current = t;
                        setDraggingId(t.id);
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", t.id);
                      }}
                      onDragEnd={endDrag}
                      onDrop={(e) => drop(e, s, t.id)}
                      className={cn(
                        "group rounded-lg border border-gray-200 bg-white p-3 shadow-xs transition-[border-color,box-shadow,opacity] duration-150 hover:border-gray-300 hover:shadow-sm",
                        editable(t) && "cursor-grab active:cursor-grabbing",
                        draggingId === t.id && "opacity-40",
                      )}
                    >
                      <div className="flex items-start gap-2">
                        <Link
                          className="min-w-0 flex-1 break-words text-sm font-medium leading-snug text-pretty hover:underline focus-visible:outline-2 focus-visible:outline-violet-600"
                          href={"/work/tasks/" + t.id}
                          draggable={false}
                        >
                          {t.title}
                        </Link>
                        {menu(
                          t,
                          true,
                          "-mr-1 -mt-1 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100",
                        )}
                      </div>
                      {!!t.labels.length && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {t.labels.map((l) => (
                            <WorkstreamChip key={l} tag={l} />
                          ))}
                        </div>
                      )}
                      <div className="mt-3 flex items-center gap-2 text-xs text-gray-600">
                        <Avatar name={ownerName(t.ownerMemberId)} />
                        <span className="min-w-0 truncate">
                          {ownerName(t.ownerMemberId)}
                        </span>
                        <span className="ml-auto flex shrink-0 items-center gap-2">
                          {t.priority !== "normal" && (
                            <Priority value={t.priority} />
                          )}
                          {due && (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 tabular-nums",
                                due.overdue && "font-medium text-red-700",
                              )}
                            >
                              <CalendarDays size={12} aria-hidden />
                              {due.text}
                              {due.overdue && (
                                <span className="sr-only">(overdue)</span>
                              )}
                            </span>
                          )}
                        </span>
                      </div>
                    </li>
                  );
                })}
                {!cards.length && (
                  <li className="rounded-lg border border-dashed border-gray-300/80 px-3 py-6 text-center text-xs text-gray-500">
                    {over === s ? "Drop here" : "No tasks"}
                  </li>
                )}
              </ol>
            </section>
          );
        })}
      </div>
    </div>
  );

  const rows = (
    status ? visible.filter((t) => t.status === status) : visible
  ).toSorted((a, b) => {
    if (sort === "due" && (!a.dueAt || !b.dueAt))
      return (
        Number(!a.dueAt) - Number(!b.dueAt) ||
        statusRank[a.status] - statusRank[b.status] ||
        byPosition(a, b)
      );
    const compare =
      sort === "title"
        ? a.title.localeCompare(b.title)
        : sort === "owner"
          ? ownerName(a.ownerMemberId).localeCompare(ownerName(b.ownerMemberId))
          : sort === "status"
            ? statusRank[a.status] - statusRank[b.status]
            : sort === "priority"
              ? priorityRank[a.priority] - priorityRank[b.priority]
              : sort === "due"
                ? a.dueAt!.localeCompare(b.dueAt!)
                : 0;
    return (
      (descending ? -compare : compare) ||
      statusRank[a.status] - statusRank[b.status] ||
      byPosition(a, b)
    );
  });
  const listView = (
    <div className="h-full overflow-auto rounded-xl border border-gray-200 bg-white shadow-xs">
      <table className="w-full min-w-[46rem] text-left text-sm">
        <thead className="sticky top-0 z-10 bg-dao-warm text-xs text-gray-600 shadow-[inset_0_-1px_0] shadow-gray-200">
          <tr>
            <SortHeader
              k="title"
              label="Task"
              {...{ sort, descending, sortBy }}
              className="pl-4"
            />
            <SortHeader
              k="owner"
              label="Owner"
              {...{ sort, descending, sortBy }}
            />
            <SortHeader
              k="status"
              label="Status"
              {...{ sort, descending, sortBy }}
            />
            <SortHeader
              k="priority"
              label="Priority"
              {...{ sort, descending, sortBy }}
            />
            <SortHeader k="due" label="Due" {...{ sort, descending, sortBy }} />
            <th scope="col" className="w-12 pr-2">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.map((t) => {
            const due = dueLabel(t);
            return (
              <tr key={t.id} className="group hover:bg-gray-50/80">
                <td className="max-w-md py-2.5 pl-4 pr-3">
                  <Link
                    href={"/work/tasks/" + t.id}
                    className="font-medium text-pretty hover:underline focus-visible:outline-2 focus-visible:outline-violet-600"
                  >
                    {t.title}
                  </Link>
                  {!!t.labels.length && (
                    <span className="ml-2 inline-flex flex-wrap gap-1 align-middle">
                      {t.labels.map((l) => (
                        <WorkstreamChip key={l} tag={l} />
                      ))}
                    </span>
                  )}
                </td>
                <td className="px-3">
                  <span className="inline-flex items-center gap-2 whitespace-nowrap">
                    <Avatar name={ownerName(t.ownerMemberId)} />
                    {ownerName(t.ownerMemberId)}
                  </span>
                </td>
                <td className="whitespace-nowrap px-3">
                  <span className="inline-flex items-center gap-2">
                    <span
                      aria-hidden
                      className={cn("size-2 rounded-full", statusDot[t.status])}
                    />
                    {statusNames[t.status]}
                  </span>
                </td>
                <td className="px-3">
                  <Priority value={t.priority} />
                </td>
                <td
                  className={cn(
                    "whitespace-nowrap px-3 tabular-nums",
                    due?.overdue ? "font-medium text-red-700" : "text-gray-600",
                  )}
                >
                  {due ? due.text : "—"}
                  {due?.overdue && <span className="sr-only"> (overdue)</span>}
                </td>
                <td className="py-1.5 pr-2 text-right">
                  {menu(
                    t,
                    sort === "position",
                    "ml-auto [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100",
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!rows.length && (
        <p className="p-6 text-center text-sm text-gray-600">
          {filtered ? "No tasks match these filters." : "No tasks yet."}
        </p>
      )}
    </div>
  );

  return (
    <section className="flex min-w-0 flex-col gap-3 text-dao-charcoal md:h-[calc(100dvh-121px)]">
      {header}
      {/* Filters and workstreams share one row once the content area is
          54rem wide (a 1200px window with the sidebar open); below that the
          workstreams take their own scrolling line. */}
      <div className="@container">
        <div className="flex flex-col gap-2 @min-[54rem]:flex-row @min-[54rem]:items-center @min-[54rem]:gap-3">
          {toolbar}
          {workstreamBar && (
            <span
              aria-hidden
              className="hidden h-5 w-px shrink-0 bg-gray-300 @min-[54rem]:block"
            />
          )}
          {workstreamBar}
        </div>
      </div>
      {error && (
        <p
          role="alert"
          className="flex items-start justify-between gap-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800"
        >
          {error}
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => setError("")}
            className="rounded p-0.5 hover:bg-red-100"
          >
            <X size={14} aria-hidden />
          </button>
        </p>
      )}
      <div className="min-h-0 flex-1">
        {view === "board" ? boardView : listView}
      </div>
      {editor && (
        <TaskEditor
          data={data}
          task={editor === "create" ? undefined : editor}
          workstreams={workstreams.map((w) => w.tag)}
          defaultWorkstream={editor === "create" ? workstream : undefined}
          close={() => setEditor(null)}
          save={save}
        />
      )}
    </section>
  );
}

function SortHeader({
  k,
  label,
  sort,
  descending,
  sortBy,
  className,
}: {
  k: SortKey;
  label: string;
  sort: SortKey;
  descending: boolean;
  sortBy: (k: SortKey) => void;
  className?: string;
}) {
  const active = sort === k;
  const Icon = !active ? ChevronsUpDown : descending ? ChevronDown : ChevronUp;
  return (
    <th
      scope="col"
      aria-sort={active ? (descending ? "descending" : "ascending") : undefined}
      className={cn("px-3 py-2.5 font-medium", className)}
    >
      <button
        type="button"
        onClick={() => sortBy(k)}
        className={cn(
          "-mx-1 inline-flex items-center gap-1 rounded px-1 py-0.5 hover:text-dao-charcoal focus-visible:outline-2 focus-visible:outline-violet-600",
          active && "text-dao-charcoal",
        )}
      >
        {label}
        <Icon
          size={13}
          aria-hidden
          className={active ? undefined : "text-gray-400"}
        />
      </button>
    </th>
  );
}

function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="grid size-5 shrink-0 place-items-center rounded-full bg-dao-dark text-[10px] font-semibold text-white"
    >
      {initials(name)}
    </span>
  );
}

function WorkstreamChip({ tag }: { tag: string }) {
  return (
    <span
      className={cn(
        "rounded px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset",
        workstreamTone(tag).chip,
      )}
    >
      {workstreamName(tag)}
    </span>
  );
}

function Priority({ value }: { value: Task["priority"] }) {
  return (
    <span
      className={cn(
        "rounded px-1.5 py-0.5 text-[11px] font-medium capitalize",
        priorityBadge[value],
      )}
    >
      {value}
    </span>
  );
}
