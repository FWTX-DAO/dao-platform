"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronsUpDown,
  ListFilter,
  Search,
  X,
} from "lucide-react";
import type {
  MemberDirectoryInput,
  MemberDirectoryRow,
} from "@dao/contract/members";
import { useAuthReady } from "@hooks/useAuthReady";
import { usePlatformClient } from "@hooks/usePlatformClient";
import { MemberDetailSheet } from "@components/MemberDetailSheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@components/ui/dropdown-menu";
import { cn } from "@utils/cn";

type Standing = "all" | "member" | "observer";
type Sort = "points" | "name" | "joined";
const standings: Standing[] = ["all", "member", "observer"];
const sorts: Sort[] = ["points", "name", "joined"];
const pageSizes = [25, 50, 100];
const standingLabel: Record<Standing, string> = {
  all: "All",
  member: "Members",
  observer: "Observers",
};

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

const joinedFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
});

function displayName(m: MemberDirectoryRow) {
  const full = [m.firstName, m.lastName].filter(Boolean).join(" ");
  return full || m.username || "Anonymous member";
}

export default function MembersPage() {
  const client = usePlatformClient(),
    ready = useAuthReady(),
    cache = useQueryClient();
  const params = useSearchParams();
  const standing = (
    standings.includes(params.get("standing") as Standing)
      ? params.get("standing")
      : "all"
  ) as Standing;
  const sort = (
    sorts.includes(params.get("sort") as Sort) ? params.get("sort") : "points"
  ) as Sort;
  const descending =
    params.get("dir") === "asc"
      ? false
      : params.get("dir") === "desc" || sort !== "name";
  const page = Math.max(1, Number.parseInt(params.get("page") ?? "1", 10) || 1);
  const pageSize = pageSizes.includes(Number(params.get("size")))
    ? Number(params.get("size"))
    : 25;
  const [search, setSearch] = useState(() => params.get("q") ?? "");
  const query = params.get("q") ?? "";
  const [selected, setSelected] = useState<MemberDirectoryRow | null>(null);

  // Search as you type: settle for a moment, then query the first page.
  useEffect(() => {
    const value = search.trim();
    if (value === query) return;
    const timer = setTimeout(() => setParams({ q: value, page: "" }), 220);
    return () => clearTimeout(timer);
  }, [search, query]);

  const input: MemberDirectoryInput = {
    page,
    pageSize,
    query,
    standing,
    sort,
    descending,
  };
  const fetchPage = (i: MemberDirectoryInput) =>
    client.account.members.directory(i).then((r) => r.value);
  const directory = useQuery({
    queryKey: ["members", "directory", input],
    queryFn: async () => {
      const result = await fetchPage(input);
      // Warm the next page so paging feels instant.
      if (page * pageSize < result.total) {
        const next = { ...input, page: page + 1 };
        void cache.prefetchQuery({
          queryKey: ["members", "directory", next],
          queryFn: () => fetchPage(next),
          staleTime: 60_000,
        });
      }
      return result;
    },
    enabled: ready,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
  const data = directory.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / pageSize)) : 1;

  function sortBy(key: Sort) {
    if (sort !== key)
      setParams({ sort: key === "points" ? "" : key, dir: "", page: "" });
    else
      setParams({
        dir: descending ? "asc" : "desc",
        page: "",
      });
  }
  const filtered = !!query || standing !== "all";
  const first = data && data.total ? (page - 1) * pageSize + 1 : 0;
  const last = data ? Math.min(page * pageSize, data.total) : 0;

  return (
    <div className="space-y-5 text-dao-charcoal">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl leading-none sm:text-5xl">
            Members
          </h1>
          <p className="mt-2 text-sm text-gray-600">
            Browse and connect with DAO members.
          </p>
        </div>
        {data && (
          <p className="text-sm tabular-nums text-gray-600">
            <span className="font-medium text-dao-charcoal">
              {data.counts.member}
            </span>{" "}
            members ·{" "}
            <span className="font-medium text-dao-charcoal">
              {data.counts.observer}
            </span>{" "}
            observers
          </p>
        )}
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative w-full sm:w-80">
          <span className="sr-only">Search members</span>
          <Search
            aria-hidden
            className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-gray-400"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, title, employer, city…"
            className="h-9 w-full rounded-md border-gray-300 bg-white pl-8 pr-3 text-sm shadow-xs placeholder:text-gray-400 focus:border-dao-gold focus:ring-dao-gold"
          />
        </label>
        {standing !== "all" && (
          <button
            type="button"
            onClick={() => setParams({ standing: "", page: "" })}
            className="inline-flex h-7 items-center gap-1 rounded-full bg-dao-dark pl-3 pr-2 text-xs font-medium text-white"
          >
            Status: {standingLabel[standing]}
            <X size={12} aria-hidden />
            <span className="sr-only">Clear status filter</span>
          </button>
        )}
        {filtered && (
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setParams({ q: "", standing: "", page: "" });
            }}
            className="h-9 rounded-md px-2 text-sm text-gray-600 hover:bg-gray-100 hover:text-dao-charcoal"
          >
            Clear
          </button>
        )}
        <span
          aria-hidden={!directory.isFetching}
          className={cn(
            "ml-auto text-xs text-gray-500 transition-opacity",
            directory.isFetching && data ? "opacity-100" : "opacity-0",
          )}
        >
          Updating…
        </span>
      </div>

      {directory.isError && !data ? (
        <p
          role="alert"
          className="rounded-md bg-red-50 p-3 text-sm text-red-800"
        >
          Could not load members.{" "}
          <button className="underline" onClick={() => directory.refetch()}>
            Try again
          </button>
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table
              className={cn(
                "w-full min-w-[40rem] text-left text-sm transition-opacity",
                directory.isPlaceholderData && "opacity-60",
              )}
            >
              <thead className="bg-dao-warm text-xs text-gray-600 shadow-[inset_0_-1px_0] shadow-gray-200">
                <tr>
                  <SortHeader
                    label="Member"
                    active={sort === "name"}
                    descending={descending}
                    onClick={() => sortBy("name")}
                    className="pl-4"
                  />
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    Role
                  </th>
                  <th
                    scope="col"
                    className="hidden px-3 py-2.5 font-medium md:table-cell"
                  >
                    Location
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        className={cn(
                          "-mx-1 inline-flex items-center gap-1 rounded px-1 py-0.5 hover:text-dao-charcoal focus-visible:outline-2 focus-visible:outline-violet-600",
                          standing !== "all" && "text-dao-charcoal",
                        )}
                      >
                        Status
                        <ListFilter
                          size={13}
                          aria-hidden
                          className={
                            standing !== "all"
                              ? "text-dao-gold-muted"
                              : "text-gray-400"
                          }
                        />
                        <span className="sr-only">
                          , filter by status ({standingLabel[standing]})
                        </span>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="start"
                        className="min-w-44 border-gray-200 bg-white text-dao-charcoal shadow-lg"
                      >
                        <DropdownMenuLabel className="text-xs font-normal text-gray-500">
                          Membership status
                        </DropdownMenuLabel>
                        <DropdownMenuRadioGroup
                          value={standing}
                          onValueChange={(v) =>
                            setParams({
                              standing: v === "all" ? "" : v,
                              page: "",
                            })
                          }
                        >
                          {standings.map((s) => (
                            <DropdownMenuRadioItem
                              key={s}
                              value={s}
                              className="cursor-pointer data-highlighted:bg-gray-100"
                            >
                              {standingLabel[s]}
                              <span className="ml-auto pl-4 text-xs tabular-nums text-gray-400">
                                {data?.counts[s] ?? ""}
                              </span>
                            </DropdownMenuRadioItem>
                          ))}
                        </DropdownMenuRadioGroup>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </th>
                  <SortHeader
                    label="Points"
                    active={sort === "points"}
                    descending={descending}
                    onClick={() => sortBy("points")}
                    className="text-right"
                  />
                  <SortHeader
                    label="Joined"
                    active={sort === "joined"}
                    descending={descending}
                    onClick={() => sortBy("joined")}
                    className="hidden pr-4 lg:table-cell"
                  />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {!data
                  ? Array.from({ length: 8 }, (_, i) => (
                      <tr key={i} aria-hidden>
                        <td colSpan={6} className="px-4 py-3">
                          <div className="h-5 animate-pulse rounded bg-gray-100" />
                        </td>
                      </tr>
                    ))
                  : data.rows.map((m) => (
                      <tr
                        key={m.id}
                        onClick={() => setSelected(m)}
                        className="cursor-pointer hover:bg-gray-50/80"
                      >
                        <td className="py-2.5 pl-4 pr-3">
                          <div className="flex items-center gap-3">
                            <Avatar member={m} />
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelected(m);
                                }}
                                className="block max-w-56 truncate text-left font-medium hover:underline focus-visible:outline-2 focus-visible:outline-violet-600"
                              >
                                {displayName(m)}
                              </button>
                              {m.username && displayName(m) !== m.username && (
                                <p className="truncate text-xs text-gray-500">
                                  @{m.username}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="max-w-60 px-3 text-gray-700">
                          <p className="truncate">
                            {[m.jobTitle, m.employer]
                              .filter(Boolean)
                              .join(" · ") || (
                              <span className="text-gray-400">—</span>
                            )}
                          </p>
                          {m.industry && (
                            <p className="truncate text-xs text-gray-500">
                              {m.industry}
                            </p>
                          )}
                        </td>
                        <td className="hidden whitespace-nowrap px-3 text-gray-700 md:table-cell">
                          {[m.city, m.state].filter(Boolean).join(", ") || (
                            <span className="text-gray-400">—</span>
                          )}
                        </td>
                        <td className="px-3">
                          <StandingBadge member={m} />
                        </td>
                        <td className="px-3 text-right tabular-nums">
                          {m.contributionPoints.toLocaleString()}
                        </td>
                        <td className="hidden whitespace-nowrap pr-4 pl-3 tabular-nums text-gray-600 lg:table-cell">
                          {joinedFormat.format(new Date(m.joinedAt))}
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
          {data && !data.rows.length && (
            <p className="p-8 text-center text-sm text-gray-600">
              {filtered ? "No members match these filters." : "No members yet."}
            </p>
          )}
          {data && (
            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 px-4 py-2.5 text-sm text-gray-600">
              <p className="tabular-nums">
                {data.total ? `${first}–${last} of ${data.total}` : "0 results"}
              </p>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2">
                  <span className="hidden sm:inline">Rows</span>
                  <select
                    value={pageSize}
                    onChange={(e) =>
                      setParams({
                        size: e.target.value === "25" ? "" : e.target.value,
                        page: "",
                      })
                    }
                    className="h-8 rounded-md border-gray-300 py-0 pl-2 pr-7 text-sm"
                  >
                    {pageSizes.map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
                <nav
                  aria-label="Pagination"
                  className="flex items-center gap-1"
                >
                  <button
                    type="button"
                    aria-label="Previous page"
                    disabled={page <= 1}
                    onClick={() =>
                      setParams({ page: page - 1 > 1 ? String(page - 1) : "" })
                    }
                    className="grid size-8 place-items-center rounded-md hover:bg-gray-100 disabled:opacity-30 disabled:hover:bg-transparent"
                  >
                    <ChevronLeft size={16} aria-hidden />
                  </button>
                  <span className="px-1 tabular-nums">
                    {Math.min(page, pages)} / {pages}
                  </span>
                  <button
                    type="button"
                    aria-label="Next page"
                    disabled={page >= pages}
                    onClick={() => setParams({ page: String(page + 1) })}
                    className="grid size-8 place-items-center rounded-md hover:bg-gray-100 disabled:opacity-30 disabled:hover:bg-transparent"
                  >
                    <ChevronRight size={16} aria-hidden />
                  </button>
                </nav>
              </div>
            </footer>
          )}
        </div>
      )}

      <MemberDetailSheet
        member={selected}
        open={!!selected}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      />
    </div>
  );
}

function SortHeader({
  label,
  active,
  descending,
  onClick,
  className,
}: {
  label: string;
  active: boolean;
  descending: boolean;
  onClick: () => void;
  className?: string;
}) {
  const Icon = !active ? ChevronsUpDown : descending ? ChevronDown : ChevronUp;
  return (
    <th
      scope="col"
      aria-sort={active ? (descending ? "descending" : "ascending") : "none"}
      className={cn("px-3 py-2.5 font-medium", className)}
    >
      <button
        type="button"
        onClick={onClick}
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

function Avatar({ member }: { member: MemberDirectoryRow }) {
  const name = displayName(member);
  const letters = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return member.avatarUrl ? (
    <Image
      src={member.avatarUrl}
      alt=""
      width={32}
      height={32}
      className="size-8 shrink-0 rounded-full object-cover outline outline-1 -outline-offset-1 outline-black/10"
    />
  ) : (
    <span
      aria-hidden
      className="grid size-8 shrink-0 place-items-center rounded-full bg-dao-dark text-xs font-semibold text-white"
    >
      {letters}
    </span>
  );
}

function StandingBadge({ member }: { member: MemberDirectoryRow }) {
  return member.standing === "member" ? (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20">
      <span aria-hidden className="size-1.5 rounded-full bg-amber-500" />
      {member.tierDisplayName ?? "Member"}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-50 px-2 py-0.5 text-xs font-medium text-gray-600 ring-1 ring-inset ring-gray-500/15">
      <span aria-hidden className="size-1.5 rounded-full bg-gray-400" />
      Observer
    </span>
  );
}
