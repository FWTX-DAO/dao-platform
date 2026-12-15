import { and, asc, desc, eq, isNull, or, sql } from "drizzle-orm";
import {
  enrollments,
  passportStamps,
  stampReversals,
  memberSkills,
  skills,
  taskLeases,
  boards,
  boardEvents,
  boardMembers,
  courses,
  tasks,
  taskAssignments,
  taskComments,
  taskMentions,
  taskLinks,
  taskSubtasks,
  taskEvidence,
  taskReviews,
} from "@core/database/schema";
import type { Transaction } from "@core/database";
import { boardRole, taskRecord, type BoardRole } from "@dao/contract/work";
import { NotFoundError, ValidationError } from "@core/errors";
import { awardPoints } from "@core/database/points";
import { generateId } from "@utils/id-generator";

export type Board = typeof boards.$inferSelect;
export type BoardAccess = Board & { role: BoardRole };
export type StoredTask = typeof tasks.$inferSelect;
export function asTask(row: StoredTask) {
  return taskRecord
    .strip()
    .parse({ ...row, dueAt: row.dueAt?.toISOString() ?? null });
}

const memberAreaEligible = sql`m.status='active' and (m.expires_at is null or m.expires_at>now()) and (
  exists(select 1 from public.membership_tiers t where t.id=m.current_tier_id and t.is_active and t.price_cents>0)
  or exists(select 1 from public.member_roles mr join public.roles r on r.id=mr.role_id
    where mr.member_id=m.id and mr.is_active and mr.granted_at<=now() and (mr.expires_at is null or mr.expires_at>now()) and r.level>=10))`;

export class WorkRepository {
  constructor(readonly tx: Transaction) {}

  async listBoards(memberId: string) {
    const role = sql<string>`coalesce(${boardMembers.role},${boards.defaultRole})`;
    return this.tx
      .select({
        id: boards.id,
        slug: boards.slug,
        name: boards.name,
        description: boards.description,
        role,
      })
      .from(boards)
      .leftJoin(
        boardMembers,
        and(
          eq(boardMembers.boardId, boards.id),
          eq(boardMembers.memberId, memberId),
        ),
      )
      .where(sql`${role} is not null`)
      .orderBy(asc(boards.name));
  }
  async board(
    ref: string,
    memberId: string,
    lock = false,
  ): Promise<BoardAccess> {
    const query = this.tx
      .select()
      .from(boards)
      .where(or(eq(boards.id, ref), eq(boards.slug, ref)))
      .limit(1);
    const [board] = await (lock ? query.for("update") : query);
    if (!board) throw new NotFoundError("Board");
    const [binding] = await this.tx
      .select()
      .from(boardMembers)
      .where(
        and(
          eq(boardMembers.boardId, board.id),
          eq(boardMembers.memberId, memberId),
        ),
      );
    const role = binding?.role ?? board.defaultRole;
    if (!role) throw new NotFoundError("Board");
    return { ...board, role: boardRole.parse(role) };
  }
  async eligible(board: Board, memberId?: string, includeViewers = false) {
    const role = sql`coalesce(bm.role,${board.defaultRole}::text)`;
    const result = await this.tx.execute<{ id: string; name: string }>(sql`
      select m.id,coalesce(nullif(u.username,''),nullif(trim(concat_ws(' ',m.first_name,m.last_name)),''),'DAO member') as name
      from public.members m join public.users u on u.id=m.user_id
      left join work.board_members bm on bm.member_id=m.id and bm.board_id=${board.id}
      where ${memberAreaEligible} and ${memberId ? sql`m.id=${memberId}` : sql`true`}
      and ${includeViewers ? sql`${role} is not null` : sql`${role} in ('contributor','steward')`}
      order by lower(coalesce(u.username,m.first_name,'')),m.id`);
    return result.rows;
  }
  async memberEligible(memberId: string) {
    return !!(
      await this.tx.execute(
        sql`select 1 from public.members m where m.id=${memberId} and ${memberAreaEligible}`,
      )
    ).rows.length;
  }
  async findTask(taskId: string, memberId: string, lock = false) {
    const [ref] = await this.tx
      .select({ board: tasks.boardId })
      .from(tasks)
      .where(eq(tasks.id, taskId));
    if (!ref) throw new NotFoundError("Task");
    const board = await this.board(ref.board, memberId, lock);
    // Read after acquiring the board lock so competing moves and role changes serialize.
    const [task] = await this.tx
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, taskId), eq(tasks.boardId, board.id)));
    if (!task) throw new NotFoundError("Task");
    return { board, task };
  }
  async boardTasks(boardId: string) {
    return (
      await this.tx
        .select()
        .from(tasks)
        .where(eq(tasks.boardId, boardId))
        .orderBy(asc(tasks.position), asc(tasks.id))
    ).map(asTask);
  }
  async owned(memberId: string) {
    return (
      await this.tx
        .select({ task: tasks })
        .from(tasks)
        .innerJoin(boards, eq(boards.id, tasks.boardId))
        .leftJoin(
          boardMembers,
          and(
            eq(boardMembers.boardId, boards.id),
            eq(boardMembers.memberId, memberId),
          ),
        )
        .where(
          and(
            eq(tasks.ownerMemberId, memberId),
            sql`coalesce(${boardMembers.role},${boards.defaultRole}) is not null`,
          ),
        )
        .orderBy(desc(tasks.updatedAt))
    ).map((row) => asTask(row.task));
  }
  async courses() {
    return this.tx
      .select({ id: courses.id, title: courses.title })
      .from(courses)
      .where(eq(courses.status, "published"))
      .orderBy(asc(courses.title));
  }
  async requirePublishedCourse(id: string) {
    if (
      !(
        await this.tx
          .select({ id: courses.id })
          .from(courses)
          .where(and(eq(courses.id, id), eq(courses.status, "published")))
      ).length
    )
      throw new ValidationError("Choose a published course");
  }
  async assign(taskId: string, memberId: string, actorId: string) {
    await this.tx
      .update(taskAssignments)
      .set({ endedAt: new Date() })
      .where(
        and(
          eq(taskAssignments.taskId, taskId),
          isNull(taskAssignments.endedAt),
        ),
      );
    await this.tx
      .insert(taskAssignments)
      .values({ id: generateId(), taskId, memberId, assignedBy: actorId });
  }
  async event(
    boardId: string,
    actorMemberId: string,
    taskId: string | null,
    kind: string,
    payload: Record<string, unknown> = {},
  ) {
    const [board] = await this.tx
      .update(boards)
      .set({ eventSequence: sql`${boards.eventSequence}+1` })
      .where(eq(boards.id, boardId))
      .returning({ sequence: boards.eventSequence });
    await this.tx.insert(boardEvents).values({
      boardId,
      sequence: board!.sequence,
      taskId,
      actorMemberId,
      kind,
      payload,
    });
  }
  async nextPosition(
    boardId: string,
    status: string,
    excludeId?: string,
    beforeId?: string,
  ) {
    const eligible = and(
      eq(tasks.boardId, boardId),
      eq(tasks.status, status),
      excludeId ? sql`${tasks.id}<>${excludeId}` : undefined,
    );
    if (!beforeId) {
      const [row] = await this.tx
        .select({
          position: sql<string>`(coalesce(max(${tasks.position}),0)+1024)::text`,
        })
        .from(tasks)
        .where(eligible);
      return row!.position;
    }
    const [anchor] = await this.tx
      .select({ position: tasks.position })
      .from(tasks)
      .where(and(eligible, eq(tasks.id, beforeId)));
    if (!anchor)
      throw new ValidationError(
        "Position must reference a different task in the destination column",
      );
    const [row] = await this.tx
      .select({
        position: sql<string>`(coalesce(max(${tasks.position}),${anchor.position}::numeric-2048)*0.5+${anchor.position}::numeric*0.5)::text`,
      })
      .from(tasks)
      .where(and(eligible, sql`${tasks.position}<${anchor.position}::numeric`));
    return row!.position;
  }
  async change(
    task: StoredTask,
    data: Partial<typeof tasks.$inferInsert>,
    actorId: string,
    kind: string,
    payload: Record<string, unknown> = {},
  ) {
    const [row] = await this.tx
      .update(tasks)
      .set({ ...data, version: task.version + 1, updatedAt: new Date() })
      .where(eq(tasks.id, task.id))
      .returning();
    await this.event(task.boardId, actorId, task.id, kind, {
      version: row!.version,
      ...payload,
    });
    return asTask(row!);
  }
  async taskWithSource(sourceKey: string) {
    return (
      await this.tx.select().from(tasks).where(eq(tasks.sourceKey, sourceKey))
    )[0];
  }
  async insertTask(input: typeof tasks.$inferInsert, actorId: string) {
    const [row] = await this.tx.insert(tasks).values(input).returning();
    await this.assign(row!.id, row!.ownerMemberId, actorId);
    await this.event(row!.boardId, actorId, row!.id, "task.created", {
      version: row!.version,
      ownerMemberId: row!.ownerMemberId,
    });
    return asTask(row!);
  }
  async insertBoard(input: typeof boards.$inferInsert) {
    return (
      await this.tx
        .insert(boards)
        .values(input)
        .onConflictDoNothing({ target: boards.slug })
        .returning()
    )[0];
  }
  async configureBoard(
    boardId: string,
    fields: Pick<Partial<Board>, "name" | "description" | "defaultRole">,
  ) {
    await this.tx.update(boards).set(fields).where(eq(boards.id, boardId));
  }
  async remainingStewards(boardId: string, otherThan: string) {
    return (
      await this.tx
        .select({ memberId: boardMembers.memberId })
        .from(boardMembers)
        .where(
          and(
            eq(boardMembers.boardId, boardId),
            eq(boardMembers.role, "steward"),
            sql`${boardMembers.memberId}<>${otherThan}`,
          ),
        )
        .limit(1)
    ).length;
  }
  async setRole(boardId: string, memberId: string, role: BoardRole | null) {
    if (!role) {
      await this.tx
        .delete(boardMembers)
        .where(
          and(
            eq(boardMembers.boardId, boardId),
            eq(boardMembers.memberId, memberId),
          ),
        );
      return;
    }
    await this.tx
      .insert(boardMembers)
      .values({ boardId, memberId, role })
      .onConflictDoUpdate({
        target: [boardMembers.boardId, boardMembers.memberId],
        set: { role },
      });
  }
  async completedCourse(courseId: string, memberId: string) {
    return !!(
      await this.tx
        .select({ id: enrollments.courseId })
        .from(enrollments)
        .innerJoin(
          passportStamps,
          and(
            eq(passportStamps.memberId, enrollments.memberId),
            eq(passportStamps.eventType, "course"),
            eq(passportStamps.sourceKey, `course:${courseId}:${memberId}:done`),
          ),
        )
        .leftJoin(stampReversals, eq(stampReversals.stampId, passportStamps.id))
        .where(
          and(
            isNull(stampReversals.stampId),
            eq(enrollments.courseId, courseId),
            eq(enrollments.memberId, memberId),
            sql`${enrollments.completedAt} is not null`,
          ),
        )
    ).length;
  }
  async review(
    task: StoredTask,
    reviewerMemberId: string,
    decision: "approved" | "changes_requested",
    feedback?: string,
  ) {
    await this.tx.insert(taskReviews).values({
      id: generateId(),
      taskId: task.id,
      version: task.version,
      ownerMemberId: task.ownerMemberId,
      reviewerMemberId,
      decision,
      feedback,
    });
  }
  async awardCompletion(task: StoredTask, reviewer: string) {
    // Taking both member locks in ID order also serializes approvals across boards.
    const awards = [
      {
        memberId: task.ownerMemberId,
        kind: "task_completed",
        sourceKey: "task:" + task.id + ":done",
        points: task.rewardPoints,
      },
      {
        memberId: reviewer,
        kind: "task_reviewed",
        sourceKey: "task:" + task.id + ":review",
        points: 3,
      },
    ];
    for (const award of awards.sort((a, b) =>
      a.memberId < b.memberId ? -1 : 1,
    ))
      await awardPoints(this.tx, {
        ...award,
        resourceType: "task",
        resourceId: task.id,
      });
    for (const slug of [...new Set(task.skillSlugs)].sort()) {
      await this.tx
        .insert(skills)
        .values({ slug, name: slug.replaceAll("-", " ") })
        .onConflictDoNothing();
      await this.tx
        .insert(memberSkills)
        .values({
          memberId: task.ownerMemberId,
          skillSlug: slug,
          sourceKey: "task:" + task.id + ":done",
        })
        .onConflictDoNothing();
    }
  }
  async closeLeases(taskId: string) {
    await this.tx
      .update(taskLeases)
      .set({ releasedAt: new Date() })
      .where(and(eq(taskLeases.taskId, taskId), isNull(taskLeases.releasedAt)));
  }
  async insertAttachment(
    taskId: string,
    memberId: string,
    attachment: import("zod").infer<
      typeof import("@dao/contract/work").attachmentInput
    >,
  ) {
    const id = generateId();
    switch (attachment.kind) {
      case "comment":
        await this.tx.insert(taskComments).values({
          id,
          taskId,
          authorMemberId: memberId,
          body: attachment.body,
        });
        if (attachment.mentions.length)
          await this.tx.insert(taskMentions).values(
            [...new Set(attachment.mentions)].map((memberId) => ({
              commentId: id,
              memberId,
            })),
          );
        break;
      case "link":
        await this.tx.insert(taskLinks).values({
          id,
          taskId,
          authorMemberId: memberId,
          url: attachment.url,
          label: attachment.label,
        });
        break;
      case "subtask":
        await this.tx
          .insert(taskSubtasks)
          .values({ id, taskId, title: attachment.title });
        break;
      case "evidence":
        await this.tx.insert(taskEvidence).values({
          id,
          taskId,
          authorMemberId: memberId,
          body: attachment.body,
          url: attachment.url,
        });
        break;
      case "check_subtask": {
        const [changed] = await this.tx
          .update(taskSubtasks)
          .set({ completed: attachment.completed })
          .where(
            and(
              eq(taskSubtasks.taskId, taskId),
              eq(taskSubtasks.id, attachment.id),
            ),
          )
          .returning({ id: taskSubtasks.id });
        if (!changed) throw new NotFoundError("Subtask");
        return changed.id;
      }
    }
    return id;
  }
  async detailRows(taskId: string) {
    const raw = await this.tx
      .select()
      .from(taskComments)
      .where(eq(taskComments.taskId, taskId))
      .orderBy(asc(taskComments.createdAt));
    const mentions = await this.tx
      .select({
        commentId: taskMentions.commentId,
        memberId: taskMentions.memberId,
      })
      .from(taskMentions)
      .innerJoin(taskComments, eq(taskComments.id, taskMentions.commentId))
      .where(eq(taskComments.taskId, taskId));
    const comments = raw.map((c) => ({
      ...c,
      createdAt: c.createdAt.toISOString(),
      mentions: mentions
        .filter((m) => m.commentId === c.id)
        .map((m) => m.memberId),
    }));
    const links = await this.tx
      .select()
      .from(taskLinks)
      .where(eq(taskLinks.taskId, taskId))
      .orderBy(asc(taskLinks.createdAt));
    const subtasks = await this.tx
      .select()
      .from(taskSubtasks)
      .where(eq(taskSubtasks.taskId, taskId))
      .orderBy(asc(taskSubtasks.createdAt));
    const evidence = (
      await this.tx
        .select()
        .from(taskEvidence)
        .where(eq(taskEvidence.taskId, taskId))
        .orderBy(asc(taskEvidence.createdAt))
    ).map((e) => ({ ...e, createdAt: e.createdAt.toISOString() }));
    const reviews = (
      await this.tx
        .select()
        .from(taskReviews)
        .where(eq(taskReviews.taskId, taskId))
        .orderBy(asc(taskReviews.createdAt))
    ).map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
    const history = (
      await this.tx
        .select()
        .from(boardEvents)
        .where(eq(boardEvents.taskId, taskId))
        .orderBy(asc(boardEvents.sequence))
    ).map((e) => ({
      ...e,
      sequence: String(e.sequence),
      createdAt: e.createdAt.toISOString(),
    }));
    const assignments = (
      await this.tx
        .select()
        .from(taskAssignments)
        .where(eq(taskAssignments.taskId, taskId))
        .orderBy(asc(taskAssignments.assignedAt))
    ).map((a) => ({
      ...a,
      assignedAt: a.assignedAt.toISOString(),
      endedAt: a.endedAt?.toISOString() ?? null,
    }));
    return {
      comments,
      links,
      subtasks,
      evidence,
      reviews,
      history,
      assignments,
    };
  }
}
