import { awardPoints } from "@core/database/points";
import { db } from "@core/database";
import { members } from "@core/database/schema";
import { eq } from "drizzle-orm";
import { ACTIVITY_POINTS, type ACTIVITY_TYPES } from "@shared/constants";
import { ActivitiesRepository } from "./activities.repository";
import type { ActivityFilters } from "../types";

type ActivityType = (typeof ACTIVITY_TYPES)[number];

export class ActivitiesService {
  constructor(private repository: ActivitiesRepository) {}

  /**
   * Track a user activity — resolves member from the database user ID,
   * awards contribution points atomically, and creates the activity record.
   *
   * Silently returns null if the user has no member record (don't break callers).
   */
  async trackActivity(
    userId: string,
    activityType: ActivityType,
    resourceType?: string,
    resourceId?: string,
    metadata?: Record<string, unknown>,
    eventId: string | undefined = resourceId,
  ) {
    // Resolve member
    const member = await db
      .select({ id: members.id })
      .from(members)
      .where(eq(members.userId, userId))
      .limit(1)
      .then((r) => r[0]);

    if (!member) return null;

    const points = ACTIVITY_POINTS[activityType] ?? 0;

    if (!eventId)
      throw new Error(
        "A durable event ID is required to award activity points",
      );
    return db.transaction((tx) =>
      awardPoints(tx, {
        memberId: member.id,
        kind: activityType,
        resourceType,
        resourceId,
        metadata,
        points,
        sourceKey: JSON.stringify([
          "activity",
          activityType,
          member.id,
          resourceType,
          eventId,
        ]),
      }),
    );
  }

  async getActivityFeed(memberId: string, filters?: ActivityFilters) {
    return this.repository.findByMember(memberId, filters);
  }

  async getPlatformFeed(limit?: number) {
    return this.repository.findRecent(limit);
  }

  async getMemberActivityStats(memberId: string) {
    return this.repository.getStatsByMember(memberId);
  }
}

export const activitiesService = new ActivitiesService(
  new ActivitiesRepository(),
);
