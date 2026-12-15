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
  await ctx.requireMemberArea();
  return activitiesService.getPlatformFeed(limit);
}

export async function getMemberActivities(
  ctx: ActionContext,
  memberId: string,
  options?: { type?: string; limit?: number; offset?: number },
) {
  await ctx.requireMemberArea();
  return activitiesService.getActivityFeed(memberId, options);
}
