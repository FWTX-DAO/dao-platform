import { eq, sql } from "drizzle-orm";
import type { Transaction } from "./index";
import { members, memberActivities } from "./schema";
import { pointAwards } from "./platform/identity";
import { generateId } from "@utils/id-generator";

interface Award {
  memberId: string;
  sourceKey: string;
  kind: string;
  points: number;
  resourceType?: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
  reversesId?: string;
}

// Called inside the same transaction as the originating invoice, stamp, review or activity.
export async function awardPoints(tx: Transaction, award: Award) {
  const [member] = await tx
    .select({ balance: members.contributionPoints })
    .from(members)
    .where(eq(members.id, award.memberId))
    .for("update");
  if (!member) throw new Error("Point recipient does not exist");
  const { metadata, ...values } = award;
  const [entry] = await tx
    .insert(pointAwards)
    .values({ id: generateId(), ...values })
    .onConflictDoNothing({ target: pointAwards.sourceKey })
    .returning({ id: pointAwards.id });
  if (!entry) {
    const [prior] = await tx
      .select()
      .from(pointAwards)
      .where(eq(pointAwards.sourceKey, award.sourceKey));
    if (
      !prior ||
      prior.memberId !== award.memberId ||
      prior.points !== award.points ||
      prior.kind !== award.kind ||
      prior.resourceId !== (award.resourceId ?? null) ||
      prior.resourceType !== (award.resourceType ?? null) ||
      prior.reversesId !== (award.reversesId ?? null)
    ) {
      throw new Error(
        "Point source key was already used for a different award",
      );
    }
    return { id: prior.id, inserted: false, balance: member.balance };
  }
  await tx.execute(sql`select set_config('dao.points_writer','ledger', true)`);
  const [updated] = await tx
    .update(members)
    .set({
      contributionPoints: sql`${members.contributionPoints} + ${award.points}`,
      updatedAt: new Date(),
    })
    .where(eq(members.id, award.memberId))
    .returning({ balance: members.contributionPoints });
  await tx
    .insert(memberActivities)
    .values({
      id: entry.id,
      memberId: award.memberId,
      activityType: award.kind,
      resourceType: award.resourceType,
      resourceId: award.resourceId,
      pointsAwarded: award.points,
      metadata,
    });
  return { id: entry.id, inserted: true, balance: updated!.balance };
}

export async function reversePoints(
  tx: Transaction,
  sourceKey: string,
  reason: string,
  reviewerMemberId: string,
) {
  if (!reason.trim()) throw new Error("A reversal reason is required");
  const [original] = await tx
    .select()
    .from(pointAwards)
    .where(eq(pointAwards.sourceKey, sourceKey));
  if (!original || original.reversesId || original.kind === "opening_balance")
    throw new Error("Award cannot be reversed");
  return awardPoints(tx, {
    memberId: original.memberId,
    sourceKey: "reversal:" + original.id,
    kind: "award_reversed",
    points: -original.points,
    resourceType: "award",
    resourceId: original.id,
    reversesId: original.id,
    metadata: { reason, reviewerMemberId },
  });
}
