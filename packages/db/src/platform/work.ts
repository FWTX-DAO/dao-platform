import { sql } from "drizzle-orm";
import {
  pgSchema,
  text,
  boolean,
  integer,
  numeric,
  bigint,
  jsonb,
  check,
  primaryKey,
  unique,
  uniqueIndex,
  index,
  foreignKey,
} from "drizzle-orm/pg-core";
import { id, member, instant, createdAt } from "./common";
import { courses } from "./learn";

export const workSchema = pgSchema("work");
export const boards = workSchema.table(
  "boards",
  {
    id: id(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    defaultRole: text("default_role"),
    eventSequence: bigint("event_sequence", { mode: "number" })
      .notNull()
      .default(0),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      "board_default_role",
      sql`${t.defaultRole} in ('viewer','contributor')`,
    ),
  ],
);

export const boardMembers = workSchema.table(
  "board_members",
  {
    boardId: text("board_id")
      .notNull()
      .references(() => boards.id),
    memberId: member().notNull(),
    role: text("role").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.boardId, t.memberId] }),
    check(
      "board_member_role",
      sql`${t.role} in ('viewer','contributor','steward')`,
    ),
  ],
);

export const tasks = workSchema.table(
  "tasks",
  {
    id: id(),
    boardId: text("board_id")
      .notNull()
      .references(() => boards.id),
    creatorMemberId: member("creator_member_id").notNull(),
    ownerMemberId: member("owner_member_id").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    acceptanceCriteria: text("acceptance_criteria").notNull().default(""),
    status: text("status").notNull().default("backlog"),
    priority: text("priority").notNull().default("normal"),
    labels: text("labels")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    dueAt: instant("due_at"),
    requiredCourseId: text("required_course_id").references(() => courses.id),
    agentEligible: boolean("agent_eligible").notNull().default(false),
    openForClaim: boolean("open_for_claim").notNull().default(false),
    rewardPoints: integer("reward_points").notNull().default(0),
    skillSlugs: text("skill_slugs")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    position: numeric("position").notNull(),
    version: integer("version").notNull().default(1),
    sourceKey: text("source_key").unique(),
    createdAt: createdAt(),
    updatedAt: instant("updated_at").notNull().defaultNow(),
  },
  (t) => [
    unique().on(t.boardId, t.id),
    index("tasks_board_status_position").on(
      t.boardId,
      t.status,
      t.position,
      t.id,
    ),
    index("tasks_owner_updated").on(t.ownerMemberId, t.updatedAt),
    check("task_title", sql`length(btrim(${t.title})) > 0`),
    check("task_version", sql`${t.version} >= 1`),
    check(
      "task_status",
      sql`${t.status} in ('backlog','ready','in_progress','review','done','cancelled')`,
    ),
    check(
      "task_priority",
      sql`${t.priority} in ('low','normal','high','urgent')`,
    ),
    check("task_reward", sql`${t.rewardPoints} between 0 and 500`),
    check(
      "task_open_for_claim",
      sql`not ${t.openForClaim} or ${t.status}='ready'`,
    ),
  ],
);

const taskId = () =>
  text("task_id")
    .notNull()
    .references(() => tasks.id);
export const taskAssignments = workSchema.table(
  "task_assignments",
  {
    id: id(),
    taskId: taskId(),
    memberId: member().notNull(),
    assignedBy: member("assigned_by").notNull(),
    assignedAt: instant("assigned_at").notNull().defaultNow(),
    endedAt: instant("ended_at"),
  },
  (t) => [
    uniqueIndex("task_one_active_owner")
      .on(t.taskId)
      .where(sql`${t.endedAt} is null`),
    index("task_assignments_history").on(t.taskId, t.assignedAt),
  ],
);

export const boardEvents = workSchema.table(
  "board_events",
  {
    boardId: text("board_id")
      .notNull()
      .references(() => boards.id),
    sequence: bigint("sequence", { mode: "number" }).notNull(),
    taskId: text("task_id"),
    actorMemberId: member("actor_member_id"),
    kind: text("kind").notNull(),
    payload: jsonb("payload").notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.boardId, t.sequence] }),
    foreignKey({
      columns: [t.boardId, t.taskId],
      foreignColumns: [tasks.boardId, tasks.id],
    }),
    index("board_events_task").on(t.taskId, t.sequence),
    check("board_event_sequence", sql`${t.sequence}>0`),
  ],
);

export const taskComments = workSchema.table(
  "task_comments",
  {
    id: id(),
    taskId: taskId(),
    authorMemberId: member("author_member_id").notNull(),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("task_comments_task").on(t.taskId, t.createdAt)],
);
export const taskMentions = workSchema.table(
  "task_mentions",
  {
    commentId: text("comment_id")
      .notNull()
      .references(() => taskComments.id),
    memberId: member().notNull(),
  },
  (t) => [primaryKey({ columns: [t.commentId, t.memberId] })],
);
export const taskLinks = workSchema.table(
  "task_links",
  {
    id: id(),
    taskId: taskId(),
    authorMemberId: member("author_member_id").notNull(),
    url: text("url").notNull(),
    label: text("label"),
    createdAt: createdAt(),
  },
  (t) => [index("task_links_task").on(t.taskId)],
);
export const taskSubtasks = workSchema.table(
  "task_subtasks",
  {
    id: id(),
    taskId: taskId(),
    title: text("title").notNull(),
    completed: boolean("completed").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("task_subtasks_task").on(t.taskId)],
);
export const taskEvidence = workSchema.table(
  "task_evidence",
  {
    id: id(),
    taskId: taskId(),
    authorMemberId: member("author_member_id").notNull(),
    body: text("body").notNull(),
    url: text("url"),
    createdAt: createdAt(),
  },
  (t) => [index("task_evidence_task").on(t.taskId)],
);
export const taskReviews = workSchema.table(
  "task_reviews",
  {
    id: id(),
    taskId: taskId(),
    version: integer("version").notNull(),
    ownerMemberId: member("owner_member_id").notNull(),
    reviewerMemberId: member("reviewer_member_id").notNull(),
    decision: text("decision").notNull(),
    feedback: text("feedback"),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.taskId, t.version),
    uniqueIndex("one_approval_per_task")
      .on(t.taskId)
      .where(sql`${t.decision}='approved'`),
    check(
      "task_review_independent",
      sql`${t.ownerMemberId} <> ${t.reviewerMemberId}`,
    ),
    check(
      "task_review_decision",
      sql`${t.decision} in ('approved','changes_requested')`,
    ),
  ],
);
