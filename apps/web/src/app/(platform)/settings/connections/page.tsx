"use client";
import Link from "next/link";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { usePrivy, useLinkAccount } from "@privy-io/react-auth";
import { useAuthReady } from "@shared/hooks/useAuthReady";
import { usePlatformClient } from "@shared/hooks/usePlatformClient";
import { Button } from "@components/ui/button";

export default function ConnectionsPage() {
  const client = usePlatformClient(),
    ready = useAuthReady(),
    cache = useQueryClient();
  const { user } = usePrivy();
  const key = ["connections", user?.id];
  const info = useQuery({
    queryKey: key,
    queryFn: () => client.connections.status({}),
    enabled: ready,
  });
  const [providerError, setProviderError] = useState("");
  const { linkGithub, linkEmail } = useLinkAccount({
    onSuccess: () => {
      setProviderError("");
      void info.refetch();
    },
    onError: () =>
      setProviderError(
        "Account verification could not be completed. Try again.",
      ),
  });
  const confirm = useMutation({
    mutationFn: (input: Parameters<typeof client.connections.confirm>[0]) =>
      client.connections.confirm(input),
    onSettled: () => cache.invalidateQueries({ queryKey: key }),
  });
  return (
    <article className="mx-auto max-w-3xl space-y-6 py-4">
      <Link className="text-sm underline" href="/settings">
        Settings
      </Link>
      <h1 className="font-display text-3xl">Connections</h1>
      {info.isError ? (
        <p role="alert">
          Could not load your connections.{" "}
          <button className="underline" onClick={() => info.refetch()}>
            Try again
          </button>
        </p>
      ) : !info.data ? (
        <p role="status">Loading connected accounts…</p>
      ) : (
        <>
          <section className="space-y-3 rounded-xl border bg-white p-5">
            <h2 className="font-display text-xl">Talent Network</h2>
            {info.data.talent ? (
              <p>
                {info.data.talentMatches.find((p) => p.id === info.data.talent)
                  ?.name ?? "Talent profile"}{" "}
                connected.
              </p>
            ) : info.data.talentMatches.length ? (
              info.data.talentMatches.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap justify-between gap-2"
                >
                  <span>
                    {p.name} · {p.email}
                  </span>
                  <Button
                    size="sm"
                    disabled={confirm.isPending}
                    onClick={() =>
                      confirm.mutate({ provider: "talent", profileId: p.id })
                    }
                  >
                    Confirm Talent profile
                  </Button>
                </div>
              ))
            ) : (
              <>
                <p className="text-sm text-gray-700">
                  Verify the email you used for your questionnaire to match a
                  Talent profile.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => linkEmail()}
                  >
                    Verify an email
                  </Button>
                  <a
                    href="https://talent.fwtx.city"
                    className="text-sm underline"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open Talent Network
                  </a>
                </div>
              </>
            )}
          </section>
          <section className="space-y-3 rounded-xl border bg-white p-5">
            <h2 className="font-display text-xl">GitHub</h2>
            {info.data.github ? (
              <p>
                Connected account ·{" "}
                {info.data.githubMatches.find(
                  (g) => g.subject === info.data.github,
                )?.username ?? info.data.github}
              </p>
            ) : info.data.githubMatches.length ? (
              info.data.githubMatches.map((g) => (
                <div
                  key={g.subject}
                  className="flex flex-wrap justify-between gap-2"
                >
                  <span>@{g.username}</span>
                  <Button
                    size="sm"
                    disabled={confirm.isPending}
                    onClick={() =>
                      confirm.mutate({ provider: "github", subject: g.subject })
                    }
                  >
                    Confirm GitHub account
                  </Button>
                </div>
              ))
            ) : (
              <Button size="sm" onClick={() => linkGithub()}>
                Verify with GitHub
              </Button>
            )}
          </section>
        </>
      )}
      {(providerError || confirm.error) && (
        <p role="alert" className="text-sm text-red-700">
          {providerError || confirm.error?.message}
        </p>
      )}
    </article>
  );
}
