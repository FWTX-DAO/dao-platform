import { sql } from "drizzle-orm";
import {
  pgTable,
  text,
  integer,
  primaryKey,
  unique,
  index,
  check,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { passportStamps } from "../schema";
import { id, member, createdAt } from "./common";

export const memberIdentities = pgTable(
  "member_identities",
  {
    id: id(),
    memberId: member().notNull(),
    provider: text("provider").notNull(),
    subject: text("subject").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.provider, t.subject),
    unique().on(t.memberId, t.provider),
    check(
      "member_identity_provider",
      sql`${t.provider} in ('github','talent')`,
    ),
  ],
);

export const skills = pgTable("skills", {
  slug: text("slug").primaryKey(),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

// Keep each source so reversing one credential preserves independently earned skills.
export const memberSkills = pgTable(
  "member_skills",
  {
    memberId: member().notNull(),
    skillSlug: text("skill_slug")
      .notNull()
      .references(() => skills.slug),
    sourceKey: text("source_key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.memberId, t.skillSlug, t.sourceKey] })],
);

export const pointAwards = pgTable(
  "point_awards",
  {
    id: id(),
    memberId: member().notNull(),
    sourceKey: text("source_key").notNull().unique(),
    kind: text("kind").notNull(),
    points: integer("points").notNull(),
    resourceType: text("resource_type"),
    resourceId: text("resource_id"),
    reversesId: text("reverses_id")
      .unique()
      .references((): AnyPgColumn => pointAwards.id),
    createdAt: createdAt(),
  },
  (t) => [index("point_awards_member_date").on(t.memberId, t.createdAt)],
);

export const stampReversals = pgTable(
  "stamp_reversals",
  {
    stampId: text("stamp_id")
      .primaryKey()
      .references(() => passportStamps.id),
    reviewerMemberId: member("reviewer_member_id").notNull(),
    reason: text("reason").notNull(),
    createdAt: createdAt(),
  },
  (t) => [check("stamp_reversal_reason", sql`length(btrim(${t.reason})) > 0`)],
);
