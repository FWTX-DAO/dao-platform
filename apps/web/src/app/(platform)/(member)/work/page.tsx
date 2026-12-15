"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Columns3, ArrowUpRight } from "lucide-react";
import { useAuthReady } from "@hooks/useAuthReady";
import { usePlatformClient } from "@hooks/usePlatformClient";
import { statusNames } from "./_components/presentation";
export default function Work() {
  const client = usePlatformClient(),
    ready = useAuthReady();
  const home = useQuery({
    queryKey: ["work", "home"],
    enabled: ready,
    queryFn: () => client.work.home({}),
  });
  return (
    <section className="mx-auto max-w-7xl space-y-8 pb-10 text-dao-charcoal">
      <header>
        <h1 className="font-display text-5xl">Work</h1>
      </header>
      {home.isError ? (
        <p role="alert">
          Could not load your boards.{" "}
          <button onClick={() => home.refetch()} className="underline">
            Try again
          </button>
        </p>
      ) : !home.data ? (
        <p role="status">Loading work…</p>
      ) : (
        <>
          <section>
            <h2 className="mb-3 font-display text-3xl">Boards</h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {home.data.boards.map((b) => (
                <Link
                  key={b.id}
                  href={"/work/" + b.slug + "?view=board"}
                  className="group rounded-xl border border-gray-200 bg-white p-5 shadow-xs hover:border-dao-gold"
                >
                  <div className="mb-4 flex justify-between">
                    <Columns3 className="size-5 text-dao-gold-muted" />
                    <ArrowUpRight className="size-4 text-gray-500" />
                  </div>
                  <h3 className="text-lg font-semibold">{b.name}</h3>
                  <p className="mt-1 text-sm text-gray-600">{b.description}</p>
                </Link>
              ))}
            </div>
            {!home.data.boards.length && <p>No boards available.</p>}
          </section>
          <section id="my-tasks" className="scroll-mt-20">
            <h2 className="mb-3 font-display text-3xl">My tasks</h2>
            <ul className="divide-y rounded-xl border bg-white">
              {home.data.tasks.map((t) => (
                <li key={t.id}>
                  <Link
                    href={"/work/tasks/" + t.id}
                    className="flex flex-wrap justify-between gap-3 p-4 hover:bg-gray-50"
                  >
                    <span>{t.title}</span>
                    <span className="text-sm text-gray-600">
                      {statusNames[t.status]}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {!home.data.tasks.length && (
              <p className="py-3 text-sm text-gray-600">
                You have no assigned tasks.
              </p>
            )}
          </section>
        </>
      )}
    </section>
  );
}
