import type { ActionContext } from "../session";

import { membersService } from "@services/members";
import { subscriptionsService } from "@services/subscriptions";

export async function getSubscriptionTiers(_ctx: ActionContext) {
  return subscriptionsService.getActiveTiers();
}

export async function getActiveSubscription(ctx: ActionContext) {
  const { user } = await ctx.requireAuth();
  const member = await membersService.getOrCreateMember(user.id);
  if (!member) return null;
  return subscriptionsService.getCurrentSubscription(member.id);
}
