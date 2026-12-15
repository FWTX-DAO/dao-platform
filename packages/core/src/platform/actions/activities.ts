import type { ActionContext } from "../session";

import { activitiesService } from "@services/activities";
import { membersService } from "@services/members";

export async function getMyActivities(
  ctx: ActionContext,
  options?: {
    type?: string;
    limit?: number;
    offset?: number;
  },
) {
  const { user } = await ctx.requireAuth();
  const member = await membersService.getMemberByUserId(user.id);
  return activitiesService.getActivityFeed(member.id, options);
}

export async function getPlatformFeed(ctx: ActionContext, limit?: number) {
  await ctx.requirePaidMember();
  return activitiesService.getPlatformFeed(limit);
}

export async function getMemberActivities(
  ctx: ActionContext,
  memberId: string,
  options?: { type?: string; limit?: number; offset?: number },
) {
  // Members may read their own history; other members' needs a paid membership.
  const auth = await ctx.requireMemberArea();
  if (auth.access?.memberId !== memberId) await ctx.requirePaidMember();
  return activitiesService.getActivityFeed(memberId, options);
}
