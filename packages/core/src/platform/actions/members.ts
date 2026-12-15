import type { ActionContext } from "../session";

import { ValidationError } from "@core/errors";
import {
  completeMemberOnboarding,
  type OnboardingInput,
} from "@services/members/services/onboarding.service";

import { getPreferredEthWalletFromAccounts } from "@utils/wallet";
import {
  type ActionResult,
  actionSuccess,
  actionError,
} from "../action-result";
import { membersService } from "@services/members";
import {
  syncWalletAddress,
  saveVerifiedWallet,
  removeWalletAddress,
  invalidateUserCacheByUserId,
} from "@core/database/queries/users";
import { normalizeEmail } from "@utils/verified-email";
import {
  db,
  members,
  users,
  membershipTiers,
  memberRoles,
  roles,
} from "@core/database";
import { eq, and, or, sql, asc, desc, inArray, isNull } from "drizzle-orm";
import type { z } from "zod";
import type {
  memberDirectoryInput,
  MemberDirectoryPage,
} from "@dao/contract/members";
import { verifyMessage } from "viem";
import { PrivyClient } from "@privy-io/node";

export async function listMembers(ctx: ActionContext) {
  await ctx.requirePaidMember();

  // Main member data with tier
  const rows = await db
    .select({
      id: members.id,
      userId: members.userId,
      username: users.username,
      avatarUrl: users.avatarUrl,
      walletAddress: users.walletAddress,
      membershipType: members.membershipType,
      contributionPoints: members.contributionPoints,
      votingPower: members.votingPower,
      status: members.status,
      joinedAt: members.joinedAt,
      firstName: members.firstName,
      lastName: members.lastName,
      jobTitle: members.jobTitle,
      employer: members.employer,
      city: members.city,
      state: members.state,
      industry: members.industry,
      skills: members.skills,
      bio: users.bio,
      linkedinUrl: members.linkedinUrl,
      twitterUrl: members.twitterUrl,
      githubUrl: members.githubUrl,
      websiteUrl: members.websiteUrl,
      civicInterests: members.civicInterests,
      availability: members.availability,
      tierName: membershipTiers.name,
      tierDisplayName: membershipTiers.displayName,
    })
    .from(members)
    .innerJoin(users, eq(members.userId, users.id))
    .leftJoin(membershipTiers, eq(members.currentTierId, membershipTiers.id))
    .where(eq(members.status, "active"))
    .orderBy(desc(members.contributionPoints));

  // Batch-fetch roles for all members in one query
  const memberIds = rows.map((r) => r.id);
  const allRoles =
    memberIds.length > 0
      ? await db
          .select({
            memberId: memberRoles.memberId,
            roleName: roles.name,
            roleDisplayName: roles.displayName,
            roleLevel: roles.level,
          })
          .from(memberRoles)
          .innerJoin(roles, eq(memberRoles.roleId, roles.id))
          .where(
            and(
              eq(memberRoles.isActive, true),
              inArray(memberRoles.memberId, memberIds),
            ),
          )
      : [];

  // Group roles by member
  const rolesByMember = new Map<
    string,
    { name: string; displayName: string | null; level: number }[]
  >();
  for (const r of allRoles) {
    const list = rolesByMember.get(r.memberId) || [];
    list.push({
      name: r.roleName,
      displayName: r.roleDisplayName,
      level: r.roleLevel,
    });
    rolesByMember.set(r.memberId, list);
  }

  return rows.map((row) => {
    const memberRoleList = rolesByMember.get(row.id) || [];
    const highestRole =
      memberRoleList.sort((a, b) => b.level - a.level)[0] || null;

    const isPaid = row.tierName === "monthly" || row.tierName === "annual";

    return {
      ...row,
      standingLabel: isPaid ? "Member" : "Observer",
      standingTier: row.tierName || "free",
      highestRole: highestRole?.name || "guest",
      roleNames: memberRoleList.map((r) => r.displayName || r.name),
    };
  });
}

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => "\\" + c);

/**
 * One page of the member directory. Only paid members and admins may browse
 * other members; search, standing and order run in the database.
 */
export async function listMemberDirectory(
  ctx: ActionContext,
  input: z.output<typeof memberDirectoryInput>,
): Promise<MemberDirectoryPage> {
  await ctx.requirePaidMember();
  const { page, pageSize, query, standing, sort, descending } = input;
  const paid = sql<boolean>`coalesce(${membershipTiers.priceCents} > 0 and ${membershipTiers.isActive}, false)`;
  const visible = and(
    eq(members.status, "active"),
    or(isNull(members.expiresAt), sql`${members.expiresAt} > now()`),
    query
      ? sql`concat_ws(' ', ${users.username}, ${members.firstName}, ${members.lastName}, ${members.jobTitle}, ${members.employer}, ${members.city}, ${members.state}, ${members.industry}) ilike ${"%" + escapeLike(query) + "%"}`
      : undefined,
  );
  const direction = descending ? desc : asc;
  const order =
    sort === "name"
      ? direction(
          sql`lower(coalesce(nullif(concat_ws(' ', ${members.firstName}, ${members.lastName}), ''), ${users.username}, ''))`,
        )
      : sort === "joined"
        ? direction(members.joinedAt)
        : direction(members.contributionPoints);
  const [[counts], rows] = await Promise.all([
    db
      .select({
        all: sql<number>`count(*)::int`,
        member: sql<number>`(count(*) filter (where ${paid}))::int`,
      })
      .from(members)
      .innerJoin(users, eq(members.userId, users.id))
      .leftJoin(membershipTiers, eq(members.currentTierId, membershipTiers.id))
      .where(visible),
    db
      .select({
        id: members.id,
        username: users.username,
        avatarUrl: users.avatarUrl,
        firstName: members.firstName,
        lastName: members.lastName,
        jobTitle: members.jobTitle,
        employer: members.employer,
        city: members.city,
        state: members.state,
        industry: members.industry,
        bio: users.bio,
        skills: members.skills,
        civicInterests: members.civicInterests,
        availability: members.availability,
        linkedinUrl: members.linkedinUrl,
        twitterUrl: members.twitterUrl,
        githubUrl: members.githubUrl,
        websiteUrl: members.websiteUrl,
        walletAddress: users.walletAddress,
        contributionPoints: members.contributionPoints,
        votingPower: members.votingPower,
        joinedAt: members.joinedAt,
        paid,
        tierDisplayName: membershipTiers.displayName,
      })
      .from(members)
      .innerJoin(users, eq(members.userId, users.id))
      .leftJoin(membershipTiers, eq(members.currentTierId, membershipTiers.id))
      .where(
        and(
          visible,
          standing === "member"
            ? paid
            : standing === "observer"
              ? sql`not ${paid}`
              : undefined,
        ),
      )
      .orderBy(order, asc(members.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
  ]);
  const roleRows = rows.length
    ? await db
        .select({
          memberId: memberRoles.memberId,
          name: roles.name,
          displayName: roles.displayName,
          level: roles.level,
        })
        .from(memberRoles)
        .innerJoin(roles, eq(memberRoles.roleId, roles.id))
        .where(
          and(
            eq(memberRoles.isActive, true),
            inArray(
              memberRoles.memberId,
              rows.map((r) => r.id),
            ),
          ),
        )
        .orderBy(desc(roles.level))
    : [];
  const all = counts?.all ?? 0,
    member = counts?.member ?? 0;
  return {
    page,
    pageSize,
    total:
      standing === "all" ? all : standing === "member" ? member : all - member,
    counts: { all, member, observer: all - member },
    rows: rows.map(({ paid: isPaid, joinedAt, ...row }) => {
      const held = roleRows.filter((r) => r.memberId === row.id);
      return {
        ...row,
        joinedAt: joinedAt.toISOString(),
        standing: isPaid ? "member" : "observer",
        highestRole: held[0]?.name ?? "guest",
        roleNames: held.map((r) => r.displayName || r.name),
      };
    }),
  };
}

export async function getMemberProfile(ctx: ActionContext) {
  const { user } = await ctx.requireAuth();
  await membersService.getOrCreateMember(user.id);
  return membersService.getMemberWithProfile(user.id);
}

export async function updateMemberProfile(
  ctx: ActionContext,
  data: Record<string, unknown>,
) {
  const { user, verifiedEmail } = await ctx.requireAuth();
  try {
    if (
      !verifiedEmail ||
      (data.email !== undefined &&
        (typeof data.email !== "string" ||
          normalizeEmail(data.email) !== verifiedEmail))
    ) {
      throw new ValidationError(
        "Link and verify your email with Privy before saving it.",
      );
    }
    const result = await membersService.updateMemberProfile(user.id, {
      ...data,
      email: verifiedEmail,
    });
    ctx.revalidatePath("/passport");
    return actionSuccess(result);
  } catch (err) {
    return actionError(err);
  }
}

export async function getMemberStats(ctx: ActionContext) {
  const { user } = await ctx.requireAuth();

  // Ensure member exists
  await membersService.getOrCreateMember(user.id);

  const [memberWithTier, forumPosts, projects, meetingNotes, votesReceived] =
    await Promise.all([
      db
        .select({
          member: members,
          tierDisplayName: membershipTiers.displayName,
          tierName: membershipTiers.name,
        })
        .from(members)
        .leftJoin(
          membershipTiers,
          eq(members.currentTierId, membershipTiers.id),
        )
        .where(eq(members.userId, user.id))
        .limit(1),
      db.execute(
        sql`SELECT COUNT(*) as count FROM forum_posts WHERE author_id = ${user.id} AND parent_id IS NULL`,
      ),
      db.execute(
        sql`SELECT COUNT(*) as count FROM projects WHERE creator_id = ${user.id}`,
      ),
      db.execute(
        sql`SELECT COUNT(*) as count FROM meeting_notes WHERE author_id = ${user.id}`,
      ),
      db.execute(
        sql`SELECT COUNT(*) as count FROM forum_votes fv INNER JOIN forum_posts fp ON fv.post_id = fp.id WHERE fp.author_id = ${user.id} AND fv.vote_type = 1`,
      ),
    ]);

  const row = memberWithTier[0];
  const memberData = row?.member;
  return {
    user: {
      id: user.id,
      username: user.username,
      createdAt: user.createdAt,
    },
    membership: {
      type:
        row?.tierDisplayName ??
        row?.tierName ??
        memberData?.membershipType ??
        "Free",
      contributionPoints: memberData?.contributionPoints ?? 0,
      votingPower: memberData?.votingPower ?? 1,
    },
    stats: {
      forumPosts: Number((forumPosts as any)?.rows?.[0]?.count ?? 0),
      projects: Number((projects as any)?.rows?.[0]?.count ?? 0),
      meetingNotes: Number((meetingNotes as any)?.rows?.[0]?.count ?? 0),
      votesReceived: Number((votesReceived as any)?.rows?.[0]?.count ?? 0),
    },
  };
}

/** Complete profile, verified email, RBAC, and referral attribution atomically. */
export async function completeOnboarding(
  ctx: ActionContext,
  data: OnboardingInput,
): Promise<ActionResult<{ memberId: string; walletSyncError?: string }>> {
  const auth = await ctx.requireAuth();
  try {
    const result = await completeMemberOnboarding(
      auth.user.id,
      data,
      auth.verifiedEmail,
      auth.walletAddress,
    );
    invalidateUserCacheByUserId(auth.user.id);
    ctx.clearReferral = true;
    for (const path of ["/dashboard", "/passport", "/settings"])
      ctx.revalidatePath(path);
    return actionSuccess(result);
  } catch (err) {
    const cause = err as {
      code?: string;
      constraint?: string;
      cause?: { code?: string; constraint?: string };
    };
    if ((cause.code ?? cause.cause?.code) === "23505")
      return actionError(
        new ValidationError(
          "That username or account detail is already in use. Please choose another.",
        ),
      );
    return actionError(err);
  }
}

export async function searchMembers(
  ctx: ActionContext,
  filters: {
    city?: string;
    industry?: string;
    availability?: string;
    search?: string;
    limit?: number;
    offset?: number;
  },
) {
  await ctx.requirePaidMember();
  return membersService.searchMembers(filters);
}

// ── Wallet verification ──

const WALLET_VERIFY_PREFIX =
  "FWTX DAO Wallet Verification\n\nI am verifying ownership of this wallet for my FWTX DAO account.\n\nWallet: ";

export async function verifyWallet(
  ctx: ActionContext,
  data: {
    walletAddress: string;
    signature: string;
    message: string;
  },
): Promise<ActionResult<{ walletAddress: string }>> {
  try {
    const { user } = await ctx.requireAuth();

    // Validate message format to prevent replay attacks
    if (!data.message.startsWith(WALLET_VERIFY_PREFIX)) {
      return actionError("Invalid verification message format");
    }

    // Extract address from message and ensure it matches
    const messageAddress = data.message
      .slice(WALLET_VERIFY_PREFIX.length)
      .trim()
      .toLowerCase();
    if (messageAddress !== data.walletAddress.toLowerCase()) {
      return actionError("Wallet address mismatch");
    }

    // Verify the signature using viem
    const valid = await verifyMessage({
      address: data.walletAddress as `0x${string}`,
      message: data.message,
      signature: data.signature as `0x${string}`,
    });

    if (!valid) {
      return actionError(
        "Invalid signature — wallet ownership could not be verified",
      );
    }

    // Save verified wallet (throws if another user already owns it)
    await saveVerifiedWallet(user.id, data.walletAddress);
    ctx.revalidatePath("/settings");
    ctx.revalidatePath("/passport");
    ctx.revalidatePath("/members");
    ctx.revalidatePath("/directory");

    return actionSuccess({ walletAddress: data.walletAddress.toLowerCase() });
  } catch (err) {
    return actionError(err);
  }
}

export async function disconnectWallet(
  ctx: ActionContext,
): Promise<ActionResult<null>> {
  try {
    const { user } = await ctx.requireAuth();
    await removeWalletAddress(user.id);
    ctx.revalidatePath("/settings");
    ctx.revalidatePath("/passport");
    ctx.revalidatePath("/members");
    ctx.revalidatePath("/directory");
    return actionSuccess(null);
  } catch (err) {
    return actionError(err);
  }
}

export async function getWalletVerifyMessage(
  _ctx: ActionContext,
  walletAddress: string,
) {
  return `${WALLET_VERIFY_PREFIX}${walletAddress}`;
}

// ── Admin: backfill wallet addresses from Privy ──

export async function backfillWallets(
  ctx: ActionContext,
): Promise<ActionResult<{ synced: number; failed: number; skipped: number }>> {
  try {
    const { isAdmin } = await ctx.requireAdmin();
    if (!isAdmin) return actionError("Admin access required");

    const privy = new PrivyClient({
      appId: process.env.NEXT_PUBLIC_PRIVY_APP_ID!,
      appSecret: process.env.PRIVY_APP_SECRET!,
    });

    // Get all users missing a wallet address
    const usersWithoutWallet = await db
      .select({ id: users.id, privyDid: users.privyDid })
      .from(users)
      .where(isNull(users.walletAddress));

    let synced = 0;
    let failed = 0;
    let skipped = 0;

    for (const u of usersWithoutWallet) {
      try {
        const privyUser = await privy.users()._get(u.privyDid);
        const wallet = getPreferredEthWalletFromAccounts(
          privyUser?.linked_accounts,
        );

        if (wallet?.address) {
          await syncWalletAddress(u.id, wallet.address);
          synced++;
        } else {
          skipped++;
        }
      } catch (err) {
        console.error(`[backfill] Failed for user ${u.id}:`, err);
        failed++;
      }
    }

    ctx.revalidatePath("/members");
    return actionSuccess({ synced, failed, skipped });
  } catch (err) {
    return actionError(err);
  }
}
