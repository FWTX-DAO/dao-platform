import { sql } from "drizzle-orm";
import {
  pgSchema,
  text,
  jsonb,
  integer,
  index,
  unique,
  uniqueIndex,
  check,
} from "drizzle-orm/pg-core";
import { id, member, createdAt, instant } from "./common";
import { tasks } from "./work";

export const agentsSchema = pgSchema("agents");
export const analyticsSchema = pgSchema("analytics");

export const agentKeys = agentsSchema.table(
  "api_keys",
  {
    id: id(),
    memberId: member().notNull(),
    name: text("name").notNull(),
    keyHash: text("key_hash").notNull().unique(),
    scopes: text("scopes").array().notNull(),
    expiresAt: instant("expires_at").notNull(),
    revokedAt: instant("revoked_at"),
    dailyBudget: integer("daily_budget").notNull(),
    perMinuteLimit: integer("per_minute_limit").notNull(),
    notificationUrl: text("notification_url"),
    createdAt: createdAt(),
  },
  (t) => [
    index("agent_keys_member").on(t.memberId),
    check(
      "agent_key_limits",
      sql`${t.dailyBudget}>0 and ${t.perMinuteLimit}>0`,
    ),
  ],
);

export const taskLeases = agentsSchema.table(
  "task_leases",
  {
    id: id(),
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id),
    keyId: text("key_id")
      .notNull()
      .references(() => agentKeys.id),
    expiresAt: instant("expires_at").notNull(),
    heartbeatAt: instant("heartbeat_at").notNull().defaultNow(),
    releasedAt: instant("released_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("one_live_task_lease")
      .on(t.taskId)
      .where(sql`${t.releasedAt} is null`),
    index("task_leases_expiry")
      .on(t.expiresAt)
      .where(sql`${t.releasedAt} is null`),
  ],
);

export const agentUsageEvents = agentsSchema.table(
  "usage_events",
  {
    id: id(),
    keyId: text("key_id")
      .notNull()
      .references(() => agentKeys.id),
    requestId: text("request_id").notNull(),
    tool: text("tool").notNull(),
    inputHash: text("input_hash").notNull(),
    units: integer("units").notNull(),
    result: jsonb("result"),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.keyId, t.requestId),
    index("agent_usage_budget").on(t.keyId, t.createdAt),
    check("agent_usage_units", sql`${t.units}>=0`),
  ],
);

export const agentNotifications = agentsSchema.table(
  "notifications",
  {
    id: id(),
    keyId: text("key_id")
      .notNull()
      .references(() => agentKeys.id),
    eventKey: text("event_key").notNull(),
    payload: jsonb("payload").notNull(),
    createdAt: createdAt(),
    deliveredAt: instant("delivered_at"),
  },
  (t) => [unique().on(t.keyId, t.eventKey)],
);

export const jobOutbox = analyticsSchema.table(
  "job_outbox",
  {
    id: id(),
    sourceKey: text("source_key").notNull().unique(),
    kind: text("kind").notNull(),
    payload: jsonb("payload").notNull(),
    state: text("state").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    availableAt: instant("available_at").notNull().defaultNow(),
    leaseUntil: instant("lease_until"),
    leaseToken: text("lease_token"),
    lastError: text("last_error"),
    createdAt: createdAt(),
    completedAt: instant("completed_at"),
  },
  (t) => [
    index("job_outbox_ready").on(t.state, t.availableAt),
    check(
      "job_state",
      sql`${t.state} in ('pending','running','completed','failed','cancelled')`,
    ),
    check(
      "job_lease_state",
      sql`(${t.state} = 'running') = (${t.leaseUntil} is not null and ${t.leaseToken} is not null)`,
    ),
  ],
);
