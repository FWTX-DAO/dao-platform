import type { ActionContext } from "../session";

import { updateUserProfile } from "@core/database/queries/users";
import { actionError, actionSuccess } from "../action-result";

export async function getUserProfile(ctx: ActionContext) {
  const { user } = await ctx.requireAuth();
  return user;
}

export async function updateProfile(
  ctx: ActionContext,
  data: {
    username?: string;
    bio?: string;
    avatarUrl?: string;
  },
) {
  const { user } = await ctx.requireAuth();
  try {
    const updated = await updateUserProfile(user.privyDid, data);
    ctx.revalidatePath("/passport");
    ctx.revalidatePath("/settings");
    return actionSuccess(updated);
  } catch (error) {
    return actionError(error);
  }
}
