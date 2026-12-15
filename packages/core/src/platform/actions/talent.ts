import type { ActionContext } from "../session";

import { talentService, type TalentListParams } from "@services/talent";

export async function getTalentProfiles(
  ctx: ActionContext,
  params?: TalentListParams,
) {
  await ctx.requireAdmin();
  return talentService.listProfiles(params);
}
