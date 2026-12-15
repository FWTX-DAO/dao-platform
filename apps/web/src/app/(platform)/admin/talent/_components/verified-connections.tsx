"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { usePrivy } from "@privy-io/react-auth";
import { usePlatformClient } from "@shared/hooks/usePlatformClient";
import { useAuthReady } from "@shared/hooks/useAuthReady";
import { Button } from "@components/ui/button";

export function VerifiedConnections({ profileId }: { profileId: string }) {
  const client = usePlatformClient(),
    ready = useAuthReady(),
    cache = useQueryClient();
  const { user } = usePrivy();
  const key = ["talent-connection-review", user?.id, profileId];
  const result = useQuery({
    queryKey: key,
    queryFn: () => client.connections.review({ profileId }),
    enabled: ready,
  });
  const [message, setMessage] = useState("");
  const apply = useMutation({
    mutationFn: (input: Parameters<typeof client.connections.importSkill>[0]) =>
      client.connections.importSkill(input),
    onSuccess: (data) => {
      setMessage(
        data.imported
          ? "Skill added to the member’s Passport."
          : "This skill was already imported.",
      );
      void cache.invalidateQueries({ queryKey: key });
    },
  });
  if (!result.data)
    return result.isError ? (
      <p role="alert">
        Could not load connection details.{" "}
        <button className="underline" onClick={() => result.refetch()}>
          Try again
        </button>
      </p>
    ) : (
      <p role="status">Loading verification…</p>
    );
  const data = result.data;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 text-xs">
        <span className="rounded-full bg-gray-100 px-2 py-1">
          {data.memberId ? "Talent confirmed" : "Talent unconfirmed"}
        </span>
        {data.memberId && (
          <span className="rounded-full bg-gray-100 px-2 py-1">
            {data.githubLinked ? "GitHub verified" : "GitHub unlinked"}
          </span>
        )}
      </div>
      {data.memberId && data.active && data.skills.length > 0 && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (apply.isPending) return;
            const values = new FormData(e.currentTarget),
              rawSkill = String(values.get("rawSkill")),
              name = String(values.get("name")).trim();
            const existing = data.available.find(
              (s) => s.name === name || s.slug === name,
            );
            const skillSlug =
              existing?.slug ??
              name
                .toLowerCase()
                .normalize("NFKD")
                .replace(/[\u0300-\u036f]/g, "")
                .replace(/[^a-z0-9]+/g, "-")
                .replace(/^-|-$/g, "");
            if (!skillSlug) {
              setMessage("Enter a skill name with letters or digits.");
              return;
            }
            setMessage("");
            apply.mutate({
              profileId,
              rawSkill,
              name: existing?.name ?? name,
              skillSlug,
            });
          }}
        >
          <label className="block text-sm">
            Reported skill
            <select
              name="rawSkill"
              className="mt-1 block w-full rounded border p-2"
            >
              {data.skills.map((s, i) => (
                <option key={i}>{s}</option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Passport skill
            <input
              name="name"
              list={"known-" + profileId}
              placeholder="Choose or name a skill"
              required
              maxLength={150}
              className="mt-1 block w-full rounded border p-2"
            />
          </label>
          <datalist id={"known-" + profileId}>
            {data.available.map((s) => (
              <option key={s.slug} value={s.name}>
                {s.slug}
              </option>
            ))}
          </datalist>
          <Button size="sm" disabled={apply.isPending}>
            {apply.isPending ? "Importing…" : "Approve skill import"}
          </Button>
        </form>
      )}
      {data.imported.length > 0 && (
        <p className="text-xs">Imported · {data.imported.join(", ")}</p>
      )}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      {apply.error && (
        <p role="alert" className="text-sm text-red-700">
          {apply.error.message}
        </p>
      )}
    </div>
  );
}
