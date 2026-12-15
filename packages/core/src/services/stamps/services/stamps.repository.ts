import { db, type Transaction } from "@core/database";
import { passportStamps, members } from "@core/database/schema";
import { stampReversals } from "@core/database/platform/identity";
import { and, notExists, eq, desc, inArray } from "drizzle-orm";
import { generateId } from "@utils/id-generator";

export class StampsRepository {
  async create(
    tx: Transaction,
    data: {
      sourceKey: string;
      memberId: string;
      eventName: string;
      eventDate: Date | null;
      eventType: string;
      description?: string;
      issuedBy: string;
      pointsAwarded: number;
      metadata?: unknown;
    },
  ) {
    const id = generateId();

    const [created] = await tx
      .insert(passportStamps)
      .values({ id, ...data })
      .onConflictDoNothing({ target: passportStamps.sourceKey })
      .returning();
    if (created) return { stamp: created, inserted: true };
    const [stamp] = await tx
      .select()
      .from(passportStamps)
      .where(eq(passportStamps.sourceKey, data.sourceKey));
    if (
      !stamp ||
      stamp.memberId !== data.memberId ||
      stamp.pointsAwarded !== data.pointsAwarded
    )
      throw new Error("Stamp source already used");
    return { stamp, inserted: false };
  }

  async findByMember(memberId: string, limit = 50) {
    return db
      .select()
      .from(passportStamps)
      .where(
        and(
          eq(passportStamps.memberId, memberId),
          notExists(
            db
              .select({ id: stampReversals.stampId })
              .from(stampReversals)
              .where(eq(stampReversals.stampId, passportStamps.id)),
          ),
        ),
      )
      .orderBy(desc(passportStamps.createdAt))
      .limit(limit);
  }

  async findMembersByEmails(emails: string[]) {
    if (emails.length === 0) return [];

    return db
      .select({
        id: members.id,
        email: members.email,
      })
      .from(members)
      .where(inArray(members.email, emails));
  }
}

export const stampsRepository = new StampsRepository();
