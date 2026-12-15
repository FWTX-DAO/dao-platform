import { z } from "zod";
import { platformAction } from "./action";
import * as activities from "@core/platform/actions/activities";
import * as auth from "@core/platform/actions/auth";
import * as members from "@core/platform/actions/members";
import * as users from "@core/platform/actions/users";
import * as referrals from "@core/platform/actions/referrals";
import * as stamps from "@core/platform/actions/stamps";
import * as subscriptions from "@core/platform/actions/subscriptions";
import * as dashboard from "@core/platform/actions/dashboard";
import { memberProfileInput, onboardingInput } from "./account-inputs";
import { recordId } from "@dao/contract/work";
import { memberDirectoryInput } from "@dao/contract/members";
import { IssueStampsSchema } from "@services/stamps/types";
import { publicProcedure } from "../procedures";
import { requestActions } from "./action";
import { referralCodes } from "@core/database";
import { eq } from "drizzle-orm";

export const account = {
  activities: {
    getMyActivities: platformAction(
      z.strictObject({
        options: z
          .strictObject({
            type: z.string().optional(),
            limit: z.number().int().min(1).max(500).optional(),
            offset: z.number().int().nonnegative().optional(),
          })
          .optional(),
      }),
      (ctx, input) => activities.getMyActivities(ctx, input.options),
    ),
    getPlatformFeed: platformAction(
      z.strictObject({ limit: z.number().int().min(1).max(500).optional() }),
      (ctx, input) => activities.getPlatformFeed(ctx, input.limit),
    ),
    getMemberActivities: platformAction(
      z.strictObject({
        memberId: recordId,
        options: z
          .strictObject({
            type: z.string().optional(),
            limit: z.number().int().min(1).max(500).optional(),
            offset: z.number().int().nonnegative().optional(),
          })
          .optional(),
      }),
      (ctx, input) =>
        activities.getMemberActivities(ctx, input.memberId, input.options),
    ),
  },
  auth: {
    verifySession: platformAction(z.strictObject({}), (ctx) =>
      auth.verifySession(ctx),
    ),
    getCurrentUser: platformAction(z.strictObject({}), (ctx) =>
      auth.getCurrentUser(ctx),
    ),
  },
  members: {
    listMembers: platformAction(z.strictObject({}), (ctx) =>
      members.listMembers(ctx),
    ),
    directory: platformAction(memberDirectoryInput, (ctx, input) =>
      members.listMemberDirectory(ctx, input),
    ),
    getMemberProfile: platformAction(z.strictObject({}), (ctx) =>
      members.getMemberProfile(ctx),
    ),
    updateMemberProfile: platformAction(
      z.strictObject({ data: memberProfileInput }),
      (ctx, input) => members.updateMemberProfile(ctx, input.data),
    ),
    getMemberStats: platformAction(z.strictObject({}), (ctx) =>
      members.getMemberStats(ctx),
    ),
    completeOnboarding: platformAction(
      z.strictObject({ data: onboardingInput }),
      (ctx, input) => members.completeOnboarding(ctx, input.data),
    ),
    searchMembers: platformAction(
      z.strictObject({
        filters: z.strictObject({
          city: z.string().optional(),
          industry: z.string().optional(),
          availability: z.string().optional(),
          search: z.string().optional(),
          limit: z.number().int().min(1).max(500).optional(),
          offset: z.number().int().nonnegative().optional(),
        }),
      }),
      (ctx, input) => members.searchMembers(ctx, input.filters),
    ),
    verifyWallet: platformAction(
      z.strictObject({
        data: z.strictObject({
          walletAddress: z.string(),
          signature: z.string(),
          message: z.string(),
        }),
      }),
      (ctx, input) => members.verifyWallet(ctx, input.data),
    ),
    disconnectWallet: platformAction(z.strictObject({}), (ctx) =>
      members.disconnectWallet(ctx),
    ),
    getWalletVerifyMessage: platformAction(
      z.strictObject({ walletAddress: z.string() }),
      (ctx, input) => members.getWalletVerifyMessage(ctx, input.walletAddress),
    ),
    backfillWallets: platformAction(z.strictObject({}), (ctx) =>
      members.backfillWallets(ctx),
    ),
  },
  users: {
    getUserProfile: platformAction(z.strictObject({}), (ctx) =>
      users.getUserProfile(ctx),
    ),
    updateProfile: platformAction(
      z.strictObject({
        data: z.strictObject({
          username: z.string().optional(),
          bio: z.string().optional(),
          avatarUrl: z.string().optional(),
        }),
      }),
      (ctx, input) => users.updateProfile(ctx, input.data),
    ),
  },
  referrals: {
    getReferralSummary: platformAction(z.strictObject({}), (ctx) =>
      referrals.getReferralSummary(ctx),
    ),
  },
  stamps: {
    getMyStamps: platformAction(z.strictObject({}), (ctx) =>
      stamps.getMyStamps(ctx),
    ),
    getMemberStamps: platformAction(
      z.strictObject({ memberId: recordId }),
      (ctx, input) => stamps.getMemberStamps(ctx, input.memberId),
    ),
    issueStamps: platformAction(
      z.strictObject({ input: IssueStampsSchema }),
      (ctx, input) => stamps.issueStamps(ctx, input.input),
    ),
  },
  subscriptions: {
    getSubscriptionTiers: platformAction(z.strictObject({}), (ctx) =>
      subscriptions.getSubscriptionTiers(ctx),
    ),
    getActiveSubscription: platformAction(z.strictObject({}), (ctx) =>
      subscriptions.getActiveSubscription(ctx),
    ),
  },
  dashboard: {
    getDashboardStats: platformAction(z.strictObject({}), (ctx) =>
      dashboard.getDashboardStats(ctx),
    ),
  },
  session: publicProcedure
    .input(z.strictObject({}))
    .handler(({ context }) => requestActions(context).getAuthUser()),
  referralExists: publicProcedure
    .input(z.strictObject({ code: z.string().max(128) }))
    .handler(
      async ({ context, input }) =>
        !!(
          await context.db
            .select({ id: referralCodes.code })
            .from(referralCodes)
            .where(eq(referralCodes.code, input.code))
            .limit(1)
        )[0],
    ),
};
