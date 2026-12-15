"use server";

import { runPlatformAction } from "@/app/_lib/platform-action";

export async function getSubscriptionTiers() {
  return runPlatformAction((client) =>
    client.account.subscriptions.getSubscriptionTiers({}),
  );
}

export async function getActiveSubscription() {
  return runPlatformAction((client) =>
    client.account.subscriptions.getActiveSubscription({}),
  );
}
