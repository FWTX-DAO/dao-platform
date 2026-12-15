import { and, asc, eq, ne, sql } from "drizzle-orm";
import { db, type Database } from "@core/database";
import {
  boards,
  boardEvents,
  boardMembers,
  tasks,
} from "@core/database/schema";
import { MASTER_BOARD } from "@dao/contract/work";
import { WorkRepository } from "./repository";
import { resolveSteward } from "./seed";

/**
 * Moves every task on another board to DAO Ops and labels it with the former
 * board's slug as its workstream. Stewards of a former board become DAO Ops
 * stewards. Board events are a short-lived sync log, so each moved task's old
 * events are replaced by one `task.moved` event on DAO Ops. Without `apply`
 * the transaction only reports what would move.
 */
export async function consolidateBoards(
  database: Database,
  email: string,
  { apply = false }: { apply?: boolean } = {},
) {
  return database.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext('dao-work-seed'))`,
    );
    const actor = await resolveSteward(tx, email);
    const repo = new WorkRepository(tx);
    const [master] = await tx
      .select()
      .from(boards)
      .where(eq(boards.slug, MASTER_BOARD))
      .for("update");
    if (!master) throw new Error("Seed the DAO Ops board first");
    const others = await tx
      .select()
      .from(boards)
      .where(ne(boards.id, master.id))
      .orderBy(asc(boards.slug));
    const moved = [];
    for (const board of others) {
      const moving = await tx
        .select()
        .from(tasks)
        .where(eq(tasks.boardId, board.id))
        .orderBy(asc(tasks.status), asc(tasks.position), asc(tasks.id))
        .for("update");
      const stewards = (
        await tx
          .select({ memberId: boardMembers.memberId })
          .from(boardMembers)
          .where(
            and(
              eq(boardMembers.boardId, board.id),
              eq(boardMembers.role, "steward"),
            ),
          )
      ).map((s) => s.memberId);
      moved.push({
        from: board.slug,
        tasks: moving.length,
        stewards: stewards.length,
      });
      if (!apply) continue;
      for (const memberId of stewards) {
        const [binding] = await tx
          .select({ role: boardMembers.role })
          .from(boardMembers)
          .where(
            and(
              eq(boardMembers.boardId, master.id),
              eq(boardMembers.memberId, memberId),
            ),
          );
        if (binding?.role === "steward") continue;
        await repo.setRole(master.id, memberId, "steward");
        await repo.event(master.id, actor, null, "board.member_role", {
          memberId,
          role: "steward",
        });
      }
      for (const task of moving) {
        await tx
          .delete(boardEvents)
          .where(
            and(
              eq(boardEvents.boardId, board.id),
              eq(boardEvents.taskId, task.id),
            ),
          );
        const labels = task.labels.includes(board.slug)
          ? task.labels
          : [...task.labels.slice(0, 19), board.slug];
        const version = task.version + 1;
        await tx
          .update(tasks)
          .set({
            boardId: master.id,
            labels,
            position: await repo.nextPosition(master.id, task.status),
            version,
            updatedAt: new Date(),
          })
          .where(eq(tasks.id, task.id));
        await repo.event(master.id, actor, task.id, "task.moved", {
          from: board.slug,
          version,
        });
      }
    }
    return { applied: apply, board: MASTER_BOARD, moved };
  });
}

if (import.meta.main) {
  try {
    const apply = process.argv.includes("--apply");
    const target = new URL(process.env.DATABASE_URL ?? "");
    console.log(`Target database: ${target.hostname}${target.pathname}`);
    const result = await consolidateBoards(
      db,
      process.env.BOARD_STEWARD_EMAIL ?? "",
      { apply },
    );
    console.log(JSON.stringify(result, null, 2));
    if (!apply) console.log("Dry run. Re-run with --apply to move the tasks.");
  } finally {
    await db.$client.end();
  }
}
