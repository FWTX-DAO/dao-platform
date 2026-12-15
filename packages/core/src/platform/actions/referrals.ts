import type { ActionContext } from "../session";

import { referralsRepository } from "@services/referrals";

export async function getReferralSummary(ctx: ActionContext) {
  const { user } = await ctx.requireMemberArea();
  return referralsRepository.getSummary(user.id);
}
