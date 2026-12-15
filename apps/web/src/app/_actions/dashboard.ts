"use server";

import { runPlatformAction } from "@/app/_lib/platform-action";

export async function getDashboardStats() {
  return runPlatformAction((client) =>
    client.account.dashboard.getDashboardStats({}),
  );
}
