import { and, eq, sql } from "drizzle-orm";
import { db, type Database, type Transaction } from "@core/database";
import { boards, boardMembers, members } from "@core/database/schema";
import { generateId } from "@utils/id-generator";
import { WorkRepository } from "./repository";

const seeds = [
  {
    slug: "dao-ops",
    name: "DAO Ops",
    description: "Coordinate DAO operations and events.",
    defaultRole: "contributor",
  },
  {
    slug: "platform",
    name: "Platform",
    description: "Build and maintain the member platform.",
    defaultRole: null,
  },
  {
    slug: "curriculum",
    name: "Curriculum",
    description: "Develop and review courses for DAO members.",
    defaultRole: null,
  },
  {
    slug: "research",
    name: "Research",
    description: "Coordinate civic and industry research.",
    defaultRole: null,
  },
] as const;

export async function resolveSteward(tx: Transaction, email: string) {
  if (!email.trim())
    throw new Error("Set BOARD_STEWARD_EMAIL to the designated member");
  const matches = await tx
    .select({ id: members.id })
    .from(members)
    .where(
      and(
        eq(members.status, "active"),
        sql`lower(trim(${members.email}))=${email.trim().toLowerCase()}`,
      ),
    )
    .limit(2);
  if (
    matches.length !== 1 ||
    !(await new WorkRepository(tx).memberEligible(matches[0]!.id))
  )
    throw new Error(
      "Expected exactly one eligible DAO member for BOARD_STEWARD_EMAIL",
    );
  return matches[0]!.id;
}

export async function seedBoards(database: Database, email: string) {
  return database.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext('dao-work-seed'))`,
    );
    const steward = await resolveSteward(tx, email);
    const repo = new WorkRepository(tx);
    const result = [];
    for (const seed of seeds) {
      const created = await repo.insertBoard({ ...seed, id: generateId() });
      const [board] = await tx
        .select({ id: boards.id })
        .from(boards)
        .where(eq(boards.slug, seed.slug))
        .for("update");
      const [binding] = await tx
        .select()
        .from(boardMembers)
        .where(
          and(
            eq(boardMembers.boardId, board!.id),
            eq(boardMembers.memberId, steward),
          ),
        );
      if (binding?.role !== "steward") {
        await repo.setRole(board!.id, steward, "steward");
        await repo.event(
          board!.id,
          steward,
          null,
          created ? "board.created" : "board.member_role",
          { memberId: steward, role: "steward" },
        );
      }
      result.push({ slug: seed.slug, created: !!created });
    }
    return result;
  });
}

if (import.meta.main) {
  try {
    const email = process.env.BOARD_STEWARD_EMAIL ?? "";
    const boards = await seedBoards(db, email);
    const { seedCurriculum } = await import("./curriculum");
    console.log(
      JSON.stringify(
        { boards, curriculum: await seedCurriculum(db, email) },
        null,
        2,
      ),
    );
  } finally {
    await db.$client.end();
  }
}
