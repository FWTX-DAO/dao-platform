import type { ActionContext } from "../session";

import { type ActionResult, actionError } from "../action-result";
import { stampsService } from "@services/stamps";
import { membersService } from "@services/members";
import {
  IssueStampsSchema,
  type IssueStampsInput,
  type IssueStampsResult,
} from "@services/stamps";

export async function getMyStamps(ctx: ActionContext) {
  const { user } = await ctx.requireAuth();
  const member = await membersService.getMemberByUserId(user.id);
  return stampsService.getStampsForMember(member.id);
}

export async function getMemberStamps(ctx: ActionContext, memberId: string) {
  const auth = await ctx.requireMemberArea();
  if (auth.access?.memberId !== memberId) await ctx.requirePaidMember();
  return stampsService.getStampsForMember(memberId);
}

export async function issueStamps(
  ctx: ActionContext,
  input: IssueStampsInput,
): Promise<ActionResult<IssueStampsResult>> {
  try {
    const { user } = await ctx.requireAuth();
    const admin = await ctx.isUserAdmin(user.id);
    if (!admin) {
      return {
        success: false,
        error: "You do not have permission to issue stamps",
      };
    }

    const validated = IssueStampsSchema.parse(input);
    const result = await stampsService.issueStampsByEmail(validated, user.id);
    ctx.revalidatePath("/passport");
    return { success: true, data: result };
  } catch (err) {
    return actionError(err);
  }
}
