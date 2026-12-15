import { z } from "zod";
import {
  boardSummary,
  boardSnapshot,
  workHome,
  type CreateTaskInput,
  editTaskInput,
  type versionedTask,
  type transitionInput,
} from "@dao/contract/work";
import {
  taskDetail,
  type attachInput,
  type configureBoardInput,
  type createBoardInput,
  type setBoardRoleInput,
  type reorderInput,
} from "@dao/contract/work-detail";
import { AppError, ForbiddenError, ValidationError } from "@core/errors";
import type { Database } from "@core/database";
import { generateId } from "@utils/id-generator";
import {
  WorkRepository,
  asTask,
  type BoardAccess,
  type StoredTask,
} from "./repository";

import { applyTaskTransition } from "./workflow";

export type WorkActor = {
  kind?: "human" | "agent";
  memberId: string;
  permissions?: readonly string[];
};
type Versioned = z.infer<typeof versionedTask>;
function requireSteward(board: BoardAccess) {
  if (board.role !== "steward")
    throw new ForbiddenError("A board steward is required");
}
export function requireContributor(board: BoardAccess) {
  if (board.role === "viewer")
    throw new ForbiddenError("This board is read-only");
}
export function checkVersion(task: StoredTask, version: number) {
  if (task.version !== version)
    throw new AppError(409, "This task changed. Refresh and try again.");
}
function editable(task: StoredTask) {
  if (["done", "cancelled"].includes(task.status))
    throw new ValidationError("This task is closed");
}

export class WorkService {
  constructor(
    readonly db: Database,
    readonly actor: WorkActor,
  ) {}
  read<T>(fn: (repo: WorkRepository) => Promise<T>) {
    return this.db.transaction((tx) => fn(new WorkRepository(tx)), {
      isolationLevel: "repeatable read",
      accessMode: "read only",
    });
  }
  write<T>(fn: (repo: WorkRepository) => Promise<T>) {
    return this.db.transaction((tx) => fn(new WorkRepository(tx)));
  }
  async home() {
    return this.read(async (r) =>
      workHome.parse({
        boards: await r.listBoards(this.actor.memberId),
        tasks: await r.owned(this.actor.memberId),
      }),
    );
  }
  async board(ref: string) {
    return this.read(async (r) => {
      const b = await r.board(ref, this.actor.memberId);
      return boardSnapshot.parse({
        board: b,
        memberId: this.actor.memberId,
        sequence: String(b.eventSequence),
        tasks: await r.boardTasks(b.id),
        members: await r.eligible(b),
        courses: await r.courses(),
      });
    });
  }
  async detail(id: string) {
    return this.read(async (r) => {
      const { board, task } = await r.findTask(id, this.actor.memberId);
      return taskDetail.parse({
        task: asTask(task),
        board,
        memberId: this.actor.memberId,
        members: await r.eligible(board),
        courses: await r.courses(),
        ...(await r.detailRows(id)),
      });
    });
  }

  async create(input: CreateTaskInput) {
    return this.write(async (r) => {
      const board = await r.board(input.board, this.actor.memberId, true);
      requireContributor(board);
      const sourceKey = `request:${board.id}:${this.actor.memberId}:${input.requestId}`;
      const existing = await r.taskWithSource(sourceKey);
      if (existing) return asTask(existing);
      const owner = input.ownerMemberId ?? this.actor.memberId;
      if (
        owner !== this.actor.memberId ||
        (input.rewardPoints ?? 0) > 0 ||
        input.skillSlugs?.length
      )
        requireSteward(board);
      if (input.openForClaim)
        throw new ValidationError(
          "Move a task to Ready before opening it for claim",
        );
      if (!(await r.eligible(board, owner)).length)
        throw new ValidationError("Choose an eligible contributor as owner");
      if (input.requiredCourseId)
        await r.requirePublishedCourse(input.requiredCourseId);
      return r.insertTask(
        {
          id: generateId(),
          sourceKey,
          boardId: board.id,
          creatorMemberId: this.actor.memberId,
          ownerMemberId: owner,
          status: "backlog",
          position: await r.nextPosition(board.id, "backlog"),
          title: input.title,
          description: input.description,
          acceptanceCriteria: input.acceptanceCriteria,
          rewardPoints: input.rewardPoints,
          skillSlugs: input.skillSlugs,
          requiredCourseId: input.requiredCourseId,
          priority: input.priority,
          labels: input.labels,
          agentEligible: input.agentEligible,
          dueAt: input.dueAt ? new Date(input.dueAt) : null,
        },
        this.actor.memberId,
      );
    });
  }
  async mutateTask<T>(
    input: Versioned,
    fn: (r: WorkRepository, board: BoardAccess, task: StoredTask) => Promise<T>,
  ) {
    return this.write(async (r) => {
      const { board, task } = await r.findTask(
        input.taskId,
        this.actor.memberId,
        true,
      );
      requireContributor(board);
      checkVersion(task, input.version);
      editable(task);
      return fn(r, board, task);
    });
  }
  async edit(input: z.infer<typeof editTaskInput>) {
    return this.mutateTask(input, async (r, board, task) => {
      const changes = input.changes;
      if (!Object.keys(changes).length) return asTask(task);
      const ownerChanged =
        changes.ownerMemberId !== undefined &&
        changes.ownerMemberId !== task.ownerMemberId;
      const gateChanged =
        changes.requiredCourseId !== undefined &&
        changes.requiredCourseId !== task.requiredCourseId;
      const skillsChanged =
        changes.skillSlugs !== undefined &&
        JSON.stringify(changes.skillSlugs) !== JSON.stringify(task.skillSlugs);
      if (
        ownerChanged ||
        gateChanged ||
        skillsChanged ||
        (changes.rewardPoints !== undefined &&
          changes.rewardPoints !== task.rewardPoints) ||
        (changes.openForClaim !== undefined &&
          changes.openForClaim !== task.openForClaim)
      )
        requireSteward(board);
      if (
        (ownerChanged || gateChanged) &&
        !["backlog", "ready"].includes(task.status)
      )
        throw new ValidationError(
          "Assignment and prerequisites can change before work starts",
        );
      if (changes.openForClaim && task.status !== "ready")
        throw new ValidationError("Only Ready tasks can be opened for claim");
      if (ownerChanged) {
        if (!(await r.eligible(board, changes.ownerMemberId!)).length)
          throw new ValidationError("Choose an eligible contributor as owner");
        await r.assign(task.id, changes.ownerMemberId!, this.actor.memberId);
      }
      if (gateChanged && changes.requiredCourseId)
        await r.requirePublishedCourse(changes.requiredCourseId);
      const { dueAt, ...other } = changes;
      return r.change(
        task,
        {
          ...other,
          ...(dueAt === undefined
            ? {}
            : { dueAt: dueAt ? new Date(dueAt) : null }),
        },
        this.actor.memberId,
        "task.edited",
        { fields: Object.keys(changes) },
      );
    });
  }
  async attach(input: z.infer<typeof attachInput>) {
    return this.mutateTask(input, async (r, board, task) => {
      const a = input.attachment;
      if (a.kind === "comment" && a.mentions.length) {
        const eligible = new Set(
          (await r.eligible(board, undefined, true)).map((m) => m.id),
        );
        if (a.mentions.some((id) => !eligible.has(id)))
          throw new ValidationError("Mentions must be members of this board");
      }
      const id = await r.insertAttachment(task.id, this.actor.memberId, a);
      return r.change(task, {}, this.actor.memberId, "task." + a.kind, { id });
    });
  }
  async transition(input: z.infer<typeof transitionInput>) {
    return this.mutateTask(input, (repo, board, task) =>
      applyTaskTransition(repo, board, task, this.actor, input),
    );
  }
  async reorder(input: z.infer<typeof reorderInput>) {
    return this.mutateTask(input, async (r, board, task) =>
      r.change(
        task,
        {
          position: await r.nextPosition(
            board.id,
            task.status,
            task.id,
            input.beforeTaskId,
          ),
        },
        this.actor.memberId,
        "task.reordered",
      ),
    );
  }
  async createBoard(input: z.infer<typeof createBoardInput>) {
    return this.write(async (r) => {
      if (
        !this.actor.permissions?.includes("work:manage") &&
        !(await r.listBoards(this.actor.memberId)).some(
          (b) => b.role === "steward",
        )
      )
        throw new ForbiddenError("Board creation requires a steward");
      const board = await r.insertBoard({ id: generateId(), ...input });
      if (!board) throw new AppError(409, "This board slug is in use");
      await r.setRole(board.id, this.actor.memberId, "steward");
      await r.event(board.id, this.actor.memberId, null, "board.created");
      return boardSummary.parse({ ...board, role: "steward" });
    });
  }
  async configure(input: z.infer<typeof configureBoardInput>) {
    return this.write(async (r) => {
      const board = await r.board(input.board, this.actor.memberId, true);
      requireSteward(board);
      const { board: _ref, ...fields } = input;
      if (Object.keys(fields).length) {
        await r.configureBoard(board.id, fields);
        await r.event(board.id, this.actor.memberId, null, "board.configured", {
          fields: Object.keys(fields),
        });
      }
      return boardSummary.parse({ ...board, ...fields });
    });
  }
  async setMemberRole(input: z.infer<typeof setBoardRoleInput>) {
    return this.write(async (r) => {
      const board = await r.board(input.board, this.actor.memberId, true);
      requireSteward(board);
      if (input.role && !(await r.memberEligible(input.memberId)))
        throw new ValidationError("Choose an active DAO member");
      if (
        input.role !== "steward" &&
        !(await r.remainingStewards(board.id, input.memberId))
      )
        throw new ValidationError("Keep at least one steward on this board");
      await r.setRole(board.id, input.memberId, input.role);
      await r.event(board.id, this.actor.memberId, null, "board.member_role", {
        memberId: input.memberId,
        role: input.role,
      });
      return { ok: true };
    });
  }
}
