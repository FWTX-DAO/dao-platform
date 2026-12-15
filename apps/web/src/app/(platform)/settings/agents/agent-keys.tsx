"use client";
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePrivy } from "@privy-io/react-auth";
import { useAuthReady } from "@hooks/useAuthReady";
import { usePlatformClient } from "@hooks/usePlatformClient";
import { agentScope, keyInput, type Scope } from "@dao/contract/agents";
import { PageHeader } from "@components/ui/page-header";

const permissions: Record<Scope, string> = {
  read: "Read eligible tasks",
  replay: "Replay task events",
  claim: "Claim open work",
  heartbeat: "Renew leases",
  release: "Release tasks",
  comment: "Add comments",
  subtask: "Manage subtasks",
  submit: "Submit evidence",
};
const field =
  "block w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900";
const panel = "space-y-4 rounded-xl border border-gray-200 bg-white p-5";
export function AgentKeys() {
  const client = usePlatformClient(),
    ready = useAuthReady();
  const { user } = usePrivy();
  const cache = useQueryClient();
  const queryKey = ["agent-keys", user?.id];
  const keys = useQuery({
    queryKey,
    queryFn: async () =>
      (await client.agents.list({})).map((key) => ({
        ...key,
        expired: Date.parse(key.expiresAt) <= Date.now(),
      })),
    refetchInterval: 60000,
    enabled: ready,
  });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [issued, setIssued] = useState<{
    owner: string;
    name: string;
    token: string;
    verificationSecret: string | null;
  } | null>(null);
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || busy) return;
    const form = event.currentTarget,
      values = new FormData(form);
    const parsed = keyInput.safeParse({
      name: values.get("name"),
      scopes: values.getAll("scopes"),
      dailyBudget: Number(values.get("dailyBudget")),
      perMinuteLimit: Number(values.get("perMinuteLimit")),
      expiresInDays: Number(values.get("expiresInDays")),
      notificationUrl: values.get("notificationUrl") || null,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the key settings");
      return;
    }
    setBusy(true);
    setError("");
    setIssued(null);
    try {
      const result = await client.agents.issue(parsed.data);
      setIssued({
        owner: user.id,
        name: result.key.name,
        token: result.token,
        verificationSecret: result.key.notificationUrl
          ? result.verificationSecret
          : null,
      });
      form.reset();
      await keys.refetch();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Key creation failed");
    } finally {
      setBusy(false);
    }
  }
  async function revoke(id: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setIssued(null);
    await cache.cancelQueries({ queryKey });
    const previous = cache.getQueryData<typeof keys.data>(queryKey);
    cache.setQueryData(
      queryKey,
      previous?.map((key) =>
        key.id === id ? { ...key, revokedAt: new Date().toISOString() } : key,
      ),
    );
    try {
      await client.agents.revoke({ id });
      await keys.refetch();
    } catch (e) {
      cache.setQueryData(queryKey, previous);
      setError(e instanceof Error ? e.message : "Revocation failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="Agent keys"
        subtitle="Connect an MCP client to https://dao.fwtx.city/mcp using a bearer key."
      />
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {issued && issued.owner === user?.id && (
        <section className={panel} aria-labelledby="issued-title">
          <h2 id="issued-title" className="font-semibold">
            Save the key for {issued.name}
          </h2>
          <p className="text-sm">
            Copy these credentials before closing this panel.
          </p>
          <label className="block text-sm">
            Bearer key
            <input
              readOnly
              className={field}
              value={issued.token}
              onFocus={(e) => e.target.select()}
            />
          </label>
          {issued.verificationSecret && (
            <label className="block text-sm">
              Notification verification secret
              <input
                readOnly
                className={field}
                value={issued.verificationSecret}
                onFocus={(e) => e.target.select()}
              />
            </label>
          )}
          <button
            className="text-sm font-medium text-violet-700 underline"
            onClick={() => setIssued(null)}
          >
            Done
          </button>
        </section>
      )}
      <form onSubmit={create} className={panel}>
        <h2 className="font-semibold">Create a key</h2>
        <label className="block text-sm">
          Key name
          <input
            name="name"
            className={field}
            required
            maxLength={100}
            autoComplete="off"
          />
        </label>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Permissions</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {agentScope.options.map((scope) => (
              <label key={scope} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="scopes"
                  value={scope}
                  defaultChecked={scope === "read"}
                />
                {permissions[scope]}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="text-sm">
            Daily call budget
            <input
              className={field}
              name="dailyBudget"
              type="number"
              required
              min={1}
              max={10000}
              defaultValue={100}
            />
          </label>
          <label className="text-sm">
            Calls per minute
            <input
              className={field}
              name="perMinuteLimit"
              type="number"
              required
              min={1}
              max={120}
              defaultValue={10}
            />
          </label>
          <label className="text-sm">
            Expires in days
            <input
              className={field}
              name="expiresInDays"
              type="number"
              required
              min={1}
              max={365}
              defaultValue={30}
            />
          </label>
        </div>
        <label className="block text-sm">
          Notification URL (optional)
          <input
            name="notificationUrl"
            type="url"
            className={field}
            maxLength={2048}
            placeholder="https://"
          />
        </label>
        <button
          disabled={busy || !ready}
          className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          Create key
        </button>
      </form>
      <section className={panel}>
        <h2 className="font-semibold">Your keys</h2>
        {keys.isLoading && <p role="status">Loading keys…</p>}
        {keys.isError && (
          <p role="alert">
            Could not load your keys.{" "}
            <button className="underline" onClick={() => keys.refetch()}>
              Retry
            </button>
          </p>
        )}
        {keys.data?.length === 0 && (
          <p className="text-sm">You have no agent keys.</p>
        )}
        <ul className="divide-y divide-gray-200">
          {keys.data?.map((key) => {
            const state = key.revokedAt
              ? "Revoked"
              : key.expired
                ? "Expired"
                : "Active";
            return (
              <li
                key={key.id}
                className="flex flex-wrap items-start justify-between gap-2 py-3"
              >
                <div className="space-y-1">
                  <p className="text-sm font-medium">
                    {key.name} · {state}
                  </p>
                  <p className="text-xs text-gray-600">
                    {key.scopes.map((s) => permissions[s]).join(", ")}
                  </p>
                  <p className="text-xs text-gray-600">
                    {key.dailyBudget} calls/day · {key.perMinuteLimit}/minute ·
                    Expires {new Date(key.expiresAt).toLocaleDateString()}
                  </p>
                </div>
                {state === "Active" && (
                  <button
                    disabled={busy}
                    onClick={() => revoke(key.id)}
                    className="text-sm text-red-700 underline"
                    aria-label={"Revoke " + key.name}
                  >
                    Revoke
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
