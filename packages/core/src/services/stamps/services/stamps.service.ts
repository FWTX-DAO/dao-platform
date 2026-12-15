import { db } from "@core/database";
import { awardPoints } from "@core/database/points";
import { StampsRepository } from "./stamps.repository";
import { ValidationError } from "@core/errors";
import type { IssueStampsInput, IssueStampsResult } from "../types";

export class StampsService {
  constructor(private repository: StampsRepository) {}

  async getStampsForMember(memberId: string) {
    return this.repository.findByMember(memberId);
  }

  async issueStamp(data: {
    memberId: string;
    eventName: string;
    eventDate: Date | null;
    eventType: string;
    description?: string;
    issuedBy: string;
    pointsAwarded: number;
  }) {
    const sourceKey = JSON.stringify([
      "stamp",
      data.memberId,
      data.eventType,
      data.eventName.trim(),
      data.eventDate?.toISOString().slice(0, 10),
    ]);
    return db.transaction(async (tx) => {
      const result = await this.repository.create(tx, { ...data, sourceKey });
      if (result.inserted && data.pointsAwarded)
        await awardPoints(tx, {
          sourceKey,
          memberId: data.memberId,
          kind: "stamp_issued",
          points: data.pointsAwarded,
          resourceType: "stamp",
          resourceId: result.stamp.id,
        });
      return result;
    });
  }

  async issueStampsByEmail(
    input: IssueStampsInput,
    issuedByUserId: string,
  ): Promise<IssueStampsResult> {
    const normalizedEmails = input.emails.map((e) => e.toLowerCase().trim());

    if (normalizedEmails.length === 0) {
      throw new ValidationError("At least one email is required");
    }

    // Look up members by email
    const matchedMembers =
      await this.repository.findMembersByEmails(normalizedEmails);
    const matchedEmailSet = new Set(
      matchedMembers.map((m) => m.email?.toLowerCase()),
    );

    const notFound = normalizedEmails.filter((e) => !matchedEmailSet.has(e));

    // Issue stamps for matched members
    let issued = 0;
    const eventDate = input.eventDate ? new Date(input.eventDate) : null;

    for (const member of matchedMembers) {
      const result = await this.issueStamp({
        memberId: member.id,
        eventName: input.eventName,
        eventDate,
        eventType: input.eventType,
        description: input.description,
        issuedBy: issuedByUserId,
        pointsAwarded: input.pointsAwarded ?? 5,
      });
      if (result.inserted) issued++;
    }

    return { issued, notFound };
  }
}

export const stampsService = new StampsService(new StampsRepository());
