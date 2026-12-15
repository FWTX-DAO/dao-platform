import { notFound } from "next/navigation";
import { getPlatformClient } from "@/app/_lib/platform-server";
import { AgentKeys } from "./agent-keys";
export default async function AgentSettingsPage() {
  const client = await getPlatformClient();
  const { enabled } = await client.agents.capabilities({});
  if (!enabled) notFound();
  return <AgentKeys />;
}
