"use server";

import {
  runPlatformAction,
  runPlatformMutation,
} from "@/app/_lib/platform-action";
import type { IssueStampsInput } from "@services/stamps/types";

export async function getMyStamps() {
  return runPlatformAction((client) => client.account.stamps.getMyStamps({}));
}

export async function getMemberStamps(memberId: string) {
  return runPlatformAction((client) =>
    client.account.stamps.getMemberStamps({ memberId }),
  );
}

export async function issueStamps(input: IssueStampsInput) {
  return runPlatformMutation((client) =>
    client.account.stamps.issueStamps({ input }),
  );
}
