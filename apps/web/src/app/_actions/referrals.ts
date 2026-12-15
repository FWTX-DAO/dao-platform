"use server";

import { runPlatformAction } from "@/app/_lib/platform-action";

export async function getReferralSummary() {
  return runPlatformAction((client) =>
    client.account.referrals.getReferralSummary({}),
  );
}
