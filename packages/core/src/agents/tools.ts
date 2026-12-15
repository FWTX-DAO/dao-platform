import { and, eq, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { agentTools, isTool, type ToolName } from "@dao/contract/agents";
import {
  AppError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@core/errors";
import type { Database } from "@core/database";
import {
  agentKeys,
  agentUsageEvents,
  taskLeases,
  taskSubtasks,
} from "@core/database/schema";
import { generateId } from "@utils/id-generator";
import { WorkRepository, asTask } from "@core/work/repository";
import { checkVersion, requireContributor } from "@core/work/service";
import { applyTaskTransition } from "@core/work/workflow";
import { authenticateKey } from "./keys";
import { queueTaskNotice } from "./updates";

type Key = typeof agentKeys.$inferSelect;
type Call = {
  [N in ToolName]: { name: N; args: z.infer<(typeof agentTools)[N]["input"]> };
}[ToolName];
function parseCall(name: string, raw: unknown): Call {
  if (!isTool(name)) throw new ForbiddenError("This tool is unavailable");
  const parsed = agentTools[name].input.safeParse(raw);
  if (!parsed.success)
    throw new ValidationError(
      "Invalid tool arguments: " +
        parsed.error.issues.map((i) => i.path.join(".")).join(", "),
    );
  return { name, args: parsed.data } as Call;
}
function visibility(key: Key) {
  return sql`t.agent_eligible and coalesce(bm.role,b.default_role) is not null and
  (t.owner_member_id=${key.memberId} or (t.status='ready' and t.open_for_claim and coalesce(bm.role,b.default_role) in ('contributor','steward')))`;
}
async function assertVisible(
  repo: WorkRepository,
  key: Key,
  taskId: string,
  lock: boolean,
) {
  const result = await repo.findTask(taskId, key.memberId, lock);
  if (
    !result.task.agentEligible ||
    (result.task.ownerMemberId !== key.memberId &&
      !(
        result.task.status === "ready" &&
        result.task.openForClaim &&
        result.board.role !== "viewer"
      ))
  )
    throw new NotFoundError("Eligible task");
  return result;
}
async function readTool(
  repo: WorkRepository,
  key: Key,
  call: Extract<Call, { name: "list_tasks" | "get_task" | "replay_events" }>,
) {
  if (call.name === "get_task") {
    const { task } = await assertVisible(repo, key, call.args.taskId, false);
    const subtasks = await repo.tx
      .select({
        id: taskSubtasks.id,
        title: taskSubtasks.title,
        completed: taskSubtasks.completed,
      })
      .from(taskSubtasks)
      .where(eq(taskSubtasks.taskId, task.id))
      .orderBy(taskSubtasks.id);
    return { task: asTask(task), subtasks };
  }
  const board = call.args.board
    ? await repo.board(call.args.board, key.memberId)
    : null;
  if (call.name === "list_tasks") {
    const { rows } = await repo.tx
      .execute(sql`select t.id,b.slug as board,t.title,t.status,t.version,t.owner_member_id as "ownerMemberId",t.open_for_claim as "openForClaim"
    from work.tasks t join work.boards b on b.id=t.board_id left join work.board_members bm on bm.board_id=b.id and bm.member_id=${key.memberId}
    where ${visibility(key)} and ${board ? sql`b.id=${board.id}` : sql`true`} and ${call.args.after ? sql`t.id>${call.args.after}` : sql`true`}
    order by t.id limit ${call.args.limit}`);
    return { tasks: rows };
  }
  const { rows } = await repo.tx
    .execute(sql`select e.sequence::text as sequence,e.kind,e.task_id as "taskId",e.payload,e.created_at as "createdAt"
   from work.board_events e join work.tasks t on t.id=e.task_id join work.boards b on b.id=e.board_id and t.board_id=b.id
   left join work.board_members bm on bm.board_id=b.id and bm.member_id=${key.memberId}
   where b.id=${board!.id} and e.sequence>${call.args.after}::bigint and ${visibility(key)} order by e.sequence limit ${call.args.limit}`);
  return {
    events: rows,
    next:
      rows.length === call.args.limit
        ? String(rows.at(-1)!.sequence)
        : String(board!.eventSequence),
  };
}

async function changeTool(
  repo: WorkRepository,
  key: Key,
  call: Exclude<Call, { name: "list_tasks" | "get_task" | "replay_events" }>,
) {
  const { task, board } = await assertVisible(
    repo,
    key,
    call.args.taskId,
    true,
  );
  requireContributor(board);
  const actor = { memberId: key.memberId, kind: "agent" as const };
  if ("version" in call.args) checkVersion(task, call.args.version);
  if (call.name === "claim_task") {
    if (task.status !== "ready" || !task.openForClaim)
      throw new AppError(409, "Only open Ready tasks can be claimed");
    const changed = await applyTaskTransition(repo, board, task, actor, {
      taskId: task.id,
      version: task.version,
      command: task.ownerMemberId === key.memberId ? "start" : "claim",
    });
    const [lease] = await repo.tx
      .insert(taskLeases)
      .values({
        id: generateId(),
        taskId: task.id,
        keyId: key.id,
        expiresAt: sql`least(now()+interval '2 hours',${key.expiresAt.toISOString()}::timestamptz)`,
      })
      .returning({ expiresAt: taskLeases.expiresAt });
    // The task event is inserted before the newly claimed lease exists.
    await queueTaskNotice(repo.tx, board.id, task.id);
    return {
      taskId: task.id,
      version: changed.version,
      status: changed.status,
      expiresAt: lease!.expiresAt.toISOString(),
    };
  }
  const [lease] = await repo.tx
    .select()
    .from(taskLeases)
    .where(
      and(
        eq(taskLeases.taskId, task.id),
        eq(taskLeases.keyId, key.id),
        isNull(taskLeases.releasedAt),
        sql`${taskLeases.expiresAt}>clock_timestamp()`,
      ),
    )
    .for("update");
  if (
    !lease ||
    task.ownerMemberId !== key.memberId ||
    task.status !== "in_progress"
  )
    throw new ForbiddenError("This key needs an active lease on the task");
  if (call.name === "heartbeat") {
    const [renewed] = await repo.tx
      .update(taskLeases)
      .set({
        heartbeatAt: sql`now()`,
        expiresAt: sql`least(now()+interval '2 hours',${key.expiresAt.toISOString()}::timestamptz)`,
      })
      .where(eq(taskLeases.id, lease.id))
      .returning({ expiresAt: taskLeases.expiresAt });
    return {
      taskId: task.id,
      expiresAt: renewed!.expiresAt.toISOString(),
      version: task.version,
      status: task.status,
    };
  }
  if (call.name === "release_task" || call.name === "submit_task") {
    const updated = await applyTaskTransition(repo, board, task, actor, {
      taskId: task.id,
      version: task.version,
      command: call.name === "release_task" ? "release" : "submit",
      ...(call.name === "submit_task" ? { note: call.args.evidence } : {}),
    });
    return {
      taskId: task.id,
      status: updated.status,
      version: updated.version,
    };
  }
  const attachment =
    call.name === "add_comment"
      ? { kind: "comment" as const, body: call.args.body, mentions: [] }
      : call.name === "add_subtask"
        ? { kind: "subtask" as const, title: call.args.title }
        : {
            kind: "check_subtask" as const,
            id: call.args.subtaskId,
            completed: call.args.completed,
          };
  const id = await repo.insertAttachment(task.id, key.memberId, attachment);
  const changed = await repo.change(
    task,
    {},
    key.memberId,
    "task." + attachment.kind,
    { id },
  );
  return {
    taskId: task.id,
    version: changed.version,
    status: changed.status,
    attachmentId: id,
  };
}

async function digest(value: unknown) {
  // All argument objects have a fixed order from their strict Zod schema.
  return Buffer.from(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(JSON.stringify(value)),
    ),
  ).toString("hex");
}
function readOnly(
  call: Call,
): call is Extract<
  Call,
  { name: "list_tasks" | "get_task" | "replay_events" }
> {
  return (
    call.name === "list_tasks" ||
    call.name === "get_task" ||
    call.name === "replay_events"
  );
}
type Failure = { error: string; status: number };
type Receipt = { value?: unknown; failure?: Failure; readDigest?: string };

export class AgentService {
  constructor(
    readonly db: Database,
    readonly pepper: string,
  ) {}
  async describe(token: string) {
    return this.db.transaction(
      async (tx) => (await authenticateKey(tx, this.pepper, token)).scopes,
    );
  }
  async call(token: string, name: string, raw: unknown) {
    const receipt = await this.db.transaction<Receipt>(async (tx) => {
      const key = await authenticateKey(tx, this.pepper, token);
      const call = parseCall(name, raw);
      if (!key.scopes.includes(agentTools[call.name].scope))
        throw new ForbiddenError("Tool scope was not granted");
      const hash = await digest(call),
        requestId = call.args.requestId;
      const [prior] = await tx
        .select()
        .from(agentUsageEvents)
        .where(
          and(
            eq(agentUsageEvents.keyId, key.id),
            eq(agentUsageEvents.requestId, requestId),
          ),
        );
      if (prior) {
        if (prior.inputHash !== hash)
          throw new AppError(
            409,
            "Request ID already used for different arguments",
          );
        const saved = prior.result as Receipt;
        if (saved.failure) return saved;
        const repo = new WorkRepository(tx);
        if (readOnly(call)) {
          const value = await readTool(repo, key, call);
          if ((await digest(value)) !== saved.readDigest)
            throw new AppError(
              409,
              "Data changed. Use a new request ID for a fresh read.",
            );
          return { value };
        }
        const { board } = await assertVisible(
          repo,
          key,
          call.args.taskId,
          false,
        );
        requireContributor(board);
        return saved;
      }
      const { rows } = await tx.execute<{
        daily: number;
        recent: number;
      }>(sql`select
       coalesce(sum(units) filter (where created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC'),0)::int as daily,
       count(*) filter (where created_at>now()-interval '1 minute')::int as recent from agents.usage_events
       where key_id=${key.id} and created_at>=least(date_trunc('day',now() at time zone 'UTC') at time zone 'UTC',now()-interval '1 minute')`);
      if (
        rows[0]!.daily >= key.dailyBudget ||
        rows[0]!.recent >= key.perMinuteLimit
      )
        throw new AppError(429, "Agent key budget or rate limit reached");
      let result: Receipt;
      try {
        result = {
          value: await tx.transaction(async (savepoint) => {
            const repo = new WorkRepository(savepoint);
            return readOnly(call)
              ? readTool(repo, key, call)
              : changeTool(repo, key, call);
          }),
        };
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        result = {
          failure: { status: error.statusCode, error: error.message },
        };
      }
      await tx.insert(agentUsageEvents).values({
        id: generateId(),
        keyId: key.id,
        requestId,
        tool: name,
        inputHash: hash,
        units: 1,
        result:
          readOnly(call) && !result.failure
            ? { readDigest: await digest(result.value) }
            : result,
      });
      return result;
    });
    if (receipt.failure)
      throw new AppError(receipt.failure.status, receipt.failure.error);
    return receipt.value;
  }
}
