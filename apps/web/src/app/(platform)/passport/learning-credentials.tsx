"use client";
import { useQuery } from "@tanstack/react-query";
import { usePrivy } from "@privy-io/react-auth";
import { useAuthReady } from "@shared/hooks/useAuthReady";
import { usePlatformClient } from "@shared/hooks/usePlatformClient";
import { Credentials } from "../learn/_components/credentials";

export function LearningCredentials() {
  const authReady = useAuthReady(),
    client = usePlatformClient();
  const { user } = usePrivy();
  const query = useQuery({
    queryKey: ["learning", "transcript", user?.id],
    queryFn: () => client.learn.transcript({}),
    enabled: authReady,
  });
  if (query.isError)
    return (
      <p role="alert">
        Could not load course credentials.{" "}
        <button className="underline" onClick={() => query.refetch()}>
          Try again
        </button>
      </p>
    );
  if (!query.data) return <p role="status">Loading course credentials…</p>;
  return <Credentials data={query.data} />;
}
