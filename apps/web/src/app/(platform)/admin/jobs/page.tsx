"use client";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuthReady } from "@hooks/useAuthReady";
import { usePlatformClient } from "@hooks/usePlatformClient";
import { scheduledJobKind } from "@dao/contract/jobs";

export default function JobsPage() {
  const client = usePlatformClient(),
    ready = useAuthReady(),
    cache = useQueryClient();
  const [page, setPage] = useState(0),
    [member, setMember] = useState(""),
    [message, setMessage] = useState("");
  const key = ["admin", "jobs", page];
  const status = useQuery({
    queryKey: key,
    enabled: ready,
    queryFn: () => client.jobs.status({ offset: page * 50 }),
    refetchInterval: 15000,
  });
  const mutation = useMutation({
    mutationFn: (action: () => Promise<{ ok: boolean }>) => action(),
    onSuccess: () => {
      setMessage("Job queue updated.");
      void cache.invalidateQueries({ queryKey: ["admin", "jobs"] });
    },
    onError: (error: Error) => setMessage(error.message),
  });
  const disabled = !ready || mutation.isPending;
  const run = (action: () => Promise<{ ok: boolean }>) => {
    setMessage("");
    mutation.mutate(action);
  };
  const button =
    "rounded border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold disabled:opacity-50";
  return (
    <main className="space-y-6">
      <h1 className="text-3xl font-bold">Background jobs</h1>
      {status.isPending && <p role="status">Loading jobs…</p>}
      {status.isError && <p role="alert">{status.error.message}</p>}
      {status.data && (
        <>
          <p>
            {status.data.pending} pending · {status.data.running} running ·{" "}
            {status.data.failed} failed · {status.data.driftCount} member
            balances with ledger drift
          </p>
          <div className="flex flex-wrap gap-2">
            {scheduledJobKind.options.map((kind, i) => (
              <button
                type="button"
                className={button}
                key={kind}
                disabled={disabled}
                onClick={() =>
                  run(() =>
                    client.jobs.run({ kind, requestId: crypto.randomUUID() }),
                  )
                }
              >
                {
                  [
                    "Check ledger",
                    "Sync courses",
                    "Recover leases",
                    "Run retention",
                  ][i]
                }
              </button>
            ))}
          </div>
          <section aria-label="Operational data erasure">
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const id = member.trim();
                if (
                  !id ||
                  !window.confirm(
                    "Erase operational events and agent usage for this member?",
                  )
                )
                  return;
                run(() =>
                  client.jobs.run({
                    kind: "operations.erase",
                    memberId: id,
                    requestId: crypto.randomUUID(),
                  }),
                );
              }}
            >
              <label className="text-sm">
                Member ID
                <input
                  className="block rounded border border-gray-300 px-2 py-1.5"
                  value={member}
                  onChange={(e) => setMember(e.target.value)}
                  required
                />
              </label>
              <button className={button} disabled={disabled || !member.trim()}>
                Erase operational data
              </button>
            </form>
          </section>
          <p role="status" className="text-sm">
            {message}
          </p>
          <ul className="divide-y rounded-lg border border-gray-200 bg-white">
            {status.data.jobs.map((job) => (
              <li
                key={job.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3"
              >
                <div>
                  <strong>{job.kind}</strong> · {job.state}
                  <div className="text-sm text-gray-600">
                    {new Date(job.createdAt).toLocaleString()} · {job.attempts}{" "}
                    attempts
                  </div>
                  {job.error && <p className="text-sm">{job.error}</p>}
                  {job.contactEmail && (
                    <a
                      href={"mailto:" + encodeURIComponent(job.contactEmail)}
                      className="text-sm underline"
                    >
                      {job.contactEmail}
                    </a>
                  )}
                </div>
                <div className="flex gap-2">
                  {job.state === "pending" &&
                    job.kind === "talent.followup" && (
                      <button
                        className={button}
                        disabled={disabled}
                        onClick={() =>
                          run(() =>
                            client.jobs.control({
                              id: job.id,
                              action: "acknowledge",
                            }),
                          )
                        }
                      >
                        Mark followed up
                      </button>
                    )}
                  {job.state === "pending" && (
                    <button
                      className={button}
                      disabled={disabled}
                      onClick={() =>
                        run(() =>
                          client.jobs.control({ id: job.id, action: "cancel" }),
                        )
                      }
                    >
                      Cancel
                    </button>
                  )}
                  {job.state === "failed" && (
                    <button
                      className={button}
                      disabled={disabled}
                      onClick={() =>
                        run(() =>
                          client.jobs.control({ id: job.id, action: "retry" }),
                        )
                      }
                    >
                      Retry
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {!status.data.jobs.length && <p>No jobs on this page.</p>}
          {(page > 0 || status.data.total > 50) && (
            <nav aria-label="Job pages" className="flex gap-2">
              <button
                className={button}
                disabled={page === 0}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </button>
              <button
                className={button}
                disabled={(page + 1) * 50 >= status.data.total}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </nav>
          )}
        </>
      )}
    </main>
  );
}
