"use server";

import { runPlatformAction } from "@/app/_lib/platform-action";
import type { TalentListParams } from "@shared/types/talent";

export async function getTalentProfiles(params?: TalentListParams) {
  return runPlatformAction((client) =>
    client.content.talent.getTalentProfiles({ params }),
  );
}
