"use server";

import { runPlatformAction } from "@/app/_lib/platform-action";

export async function getMyActivities(options?: {
  type?: string;
  limit?: number;
  offset?: number;
}) {
  return runPlatformAction((client) =>
    client.account.activities.getMyActivities({ options }),
  );
}

export async function getPlatformFeed(limit?: number) {
  return runPlatformAction((client) =>
    client.account.activities.getPlatformFeed({ limit }),
  );
}

export async function getMemberActivities(
  memberId: string,
  options?: { type?: string; limit?: number; offset?: number },
) {
  return runPlatformAction((client) =>
    client.account.activities.getMemberActivities({ memberId, options }),
  );
}
