"use server";

import { runPlatformAction } from "@/app/_lib/platform-action";

export async function verifySession() {
  return runPlatformAction((client) => client.account.auth.verifySession({}));
}

export async function getCurrentUser() {
  return runPlatformAction((client) => client.account.auth.getCurrentUser({}));
}
