"use server";

import {
  runPlatformAction,
  runPlatformMutation,
} from "@/app/_lib/platform-action";

export async function getUserProfile() {
  return runPlatformAction((client) => client.account.users.getUserProfile({}));
}

export async function updateProfile(data: {
  username?: string;
  bio?: string;
  avatarUrl?: string;
}) {
  return runPlatformMutation((client) =>
    client.account.users.updateProfile({ data }),
  );
}
