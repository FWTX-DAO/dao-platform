import { generateId } from "@utils/id-generator";
import { WorkRepository } from "./repository";
import type { Database } from "@core/database";
import { resolveSteward } from "./seed";
import { MASTER_BOARD } from "@dao/contract/work";

const topics = [
  [
    "networking",
    "Networking fundamentals",
    "Teach learners to trace a request from a local client through DNS and routing to a service.",
  ],
  [
    "linux",
    "Linux",
    "Develop a lab on navigating files, permissions, processes and system logs in a disposable Linux environment.",
  ],
  [
    "ports-protocols",
    "Ports and protocols",
    "Show how to identify a service's listening port, interpret a protocol exchange and document a connectivity check.",
  ],
  [
    "manufacturing",
    "Manufacturing",
    "Build a lesson around a production handoff, a quality inspection record and the reasoning behind a corrective action.",
  ],
  [
    "construction",
    "Construction",
    "Develop a field-to-office handoff exercise using a drawing revision, an inspection and a change request.",
  ],
  [
    "defense",
    "Defense industry",
    "Explain contractor workforce roles, quality documentation and safe handling of public training examples.",
  ],
  [
    "aerospace",
    "Aerospace",
    "Teach traceability through a public aerospace maintenance or production documentation example.",
  ],
  [
    "expository-writing",
    "Expository writing",
    "Teach members to explain a technical decision to a reader who needs its evidence, context and implications.",
  ],
  [
    "analogical-reasoning",
    "Analogical reasoning",
    "Create an exercise comparing two workflows and testing where the analogy breaks down.",
  ],
  [
    "operational-sops",
    "Operational SOPs",
    "Turn an observed workflow into a repeatable procedure with prerequisites, verification steps and escalation criteria.",
  ],
  [
    "skill-obsolescence",
    "Skill obsolescence",
    "Develop a method for identifying which skills are changing and selecting a practical retraining exercise.",
  ],
  [
    "workforce-strategy",
    "Workforce strategy",
    "Have learners translate local industry needs into a skills inventory and training plan.",
  ],
  [
    "ai-displacement-labor-markets",
    "AI displacement and labor markets",
    "Build a source-based exercise on occupational tasks, automation exposure and local labor-market evidence.",
  ],
  [
    "industry-knowledge-agents",
    "Turn industry knowledge into agents",
    "Help an industry veteran document a recurring judgment, define the agent's authority and evaluate its output with a human reviewer.",
  ],
  [
    "graduate-placement-readiness",
    "Graduate placement readiness",
    "Create a portfolio and interview preparation exercise with a rubric suitable for graduate placement.",
  ],
  [
    "ai-governance",
    "AI governance and Claude Enterprise controls",
    "Map applicable AI regulations to organizational responsibilities and review current Claude Enterprise controls using primary sources.",
  ],
] as const;

export async function seedCurriculum(database: Database, email: string) {
  return database.transaction(async (tx) => {
    const steward = await resolveSteward(tx, email);
    const repo = new WorkRepository(tx);
    const board = await repo.board(MASTER_BOARD, steward, true);
    if (board.role !== "steward")
      throw new Error(
        "Seed the DAO Ops board with its designated steward first",
      );
    let created = 0;
    for (const [slug, title, brief] of topics) {
      const sourceKey = "curriculum:" + slug;
      if (await repo.taskWithSource(sourceKey)) continue;
      await repo.insertTask(
        {
          id: generateId(),
          sourceKey,
          boardId: board.id,
          ownerMemberId: steward,
          creatorMemberId: steward,
          title: "Develop course: " + title,
          description: brief,
          labels: ["curriculum"],
          position: await repo.nextPosition(board.id, "backlog"),
          acceptanceCriteria:
            "Submit an outline, a practical exercise, its grading criteria and attributed sources for curriculum review.",
        },
        steward,
      );
      created++;
    }
    return { created, topics: topics.length };
  });
}
