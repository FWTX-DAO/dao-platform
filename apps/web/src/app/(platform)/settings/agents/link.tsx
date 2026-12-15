"use client";
import { usePrivy } from "@privy-io/react-auth";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useAuthReady } from "@hooks/useAuthReady";
import { usePlatformClient } from "@hooks/usePlatformClient";
export function AgentSettingsLink() {
  const client = usePlatformClient(),
    ready = useAuthReady();
  const { user } = usePrivy();
  const { data } = useQuery({
    queryKey: ["agent-capabilities", user?.id],
    queryFn: () => client.agents.capabilities({}),
    enabled: ready,
  });
  if (!data?.enabled) return null;
  return (
    <Link
      className="inline-flex text-sm font-medium text-violet-700 underline"
      href="/settings/agents"
    >
      Manage agent keys
    </Link>
  );
}
