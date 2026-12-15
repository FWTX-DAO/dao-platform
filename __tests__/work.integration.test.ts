import { beforeAll, afterAll, describe, expect, test } from "bun:test";
import { generateId } from "@utils/id-generator";
import { WorkService } from "@core/work/service";
import { seedCurriculum } from "@core/work/curriculum";
import { seedBoards } from "@core/work/seed";
import { createPlatformTestDb } from "./helpers/platform-db";

const baseUrl = process.env.DAO_TEST_DATABASE_URL;
describe.skipIf(!baseUrl)("Work boards", () => {
  let fixture: Awaited<ReturnType<typeof createPlatformTestDb>>;
  const stewardId = generateId(),
    alice = generateId(),
    bob = generateId(),
    viewerId = generateId(),
    observer = generateId();
  const email = "steward@example.test";
  let steward: WorkService, contributor: WorkService, viewer: WorkService;
  beforeAll(async () => {
    fixture = await createPlatformTestDb(baseUrl!);
    const tier = generateId();
    await fixture.pool.query(
      "insert into membership_tiers(id,name,display_name,price_cents) values ($1,'paid','Paid',500)",
      [tier],
    );
    for (const id of [stewardId, alice, bob, viewerId, observer]) {
      await fixture.pool.query(
        "insert into users(id,privy_did) values ($1,$2)",
        [id, "did:privy:" + id],
      );
      await fixture.pool.query(
        "insert into members(id,user_id,current_tier_id,email) values($1,$1,$2,$3)",
        [
          id,
          id === observer ? null : tier,
          id === stewardId ? email : id + "@example.test",
        ],
      );
    }
    steward = new WorkService(fixture.db, { memberId: stewardId });
    contributor = new WorkService(fixture.db, { memberId: alice });
    viewer = new WorkService(fixture.db, { memberId: viewerId });
  });
  afterAll(async () => {
    await fixture?.dispose();
  });
  test("merges roles, isolates boards and assignments, records ordered commits and retries the same creation", async () => {
    expect(
      (await seedBoards(fixture.db, email)).filter((b) => b.created),
    ).toHaveLength(4);
    expect(
      (await seedBoards(fixture.db, email)).filter((b) => b.created),
    ).toHaveLength(0);
    expect(await seedCurriculum(fixture.db, email)).toEqual({
      created: 16,
      topics: 16,
    });
    expect(await seedCurriculum(fixture.db, email)).toEqual({
      created: 0,
      topics: 16,
    });
    const curriculum = await steward.board("curriculum");
    expect(
      curriculum.tasks.every(
        (t) => t.ownerMemberId === stewardId && t.status === "backlog",
      ),
    ).toBe(true);
    expect((await contributor.home()).boards.map((b) => b.slug)).toEqual([
      "dao-ops",
    ]);
    await expect(contributor.board("platform")).rejects.toThrow(
      "Board not found",
    );
    await steward.setMemberRole({
      board: "dao-ops",
      memberId: viewerId,
      role: "viewer",
    });
    await expect(
      viewer.create({
        board: "dao-ops",
        title: "Read only",
        requestId: generateId(),
      }),
    ).rejects.toThrow("read-only");
    await expect(
      contributor.create({
        board: "dao-ops",
        title: "Reward",
        requestId: generateId(),
        rewardPoints: 10,
      }),
    ).rejects.toThrow("steward");
    await expect(
      steward.create({
        board: "dao-ops",
        title: "Observer",
        requestId: generateId(),
        ownerMemberId: observer,
      }),
    ).rejects.toThrow("eligible contributor");
    const input = {
      board: "dao-ops",
      title: "Roundtable agenda",
      requestId: generateId(),
    };
    const [a, b] = await Promise.all([
      contributor.create(input),
      contributor.create(input),
    ]);
    expect(a.id).toBe(b.id);
    expect(a.ownerMemberId).toBe(alice);
    expect(a.creatorMemberId).toBe(alice);
    expect(a.status).toBe("backlog");
    expect((await contributor.home()).tasks.map((t) => t.id)).toEqual([a.id]);
    const edit = {
      taskId: a.id,
      version: a.version,
      changes: { title: "Updated agenda" },
    };
    const result = await contributor.edit(edit);
    await expect(contributor.edit(edit)).rejects.toHaveProperty(
      "statusCode",
      409,
    );
    await expect(
      contributor.edit({
        ...edit,
        version: result.version,
        changes: { ownerMemberId: bob },
      }),
    ).rejects.toThrow("steward");
    const assigned = await steward.edit({
      taskId: a.id,
      version: result.version,
      changes: { ownerMemberId: bob },
    });
    const withComment = await contributor.attach({
      taskId: a.id,
      version: assigned.version,
      attachment: { kind: "comment", body: "See agenda", mentions: [bob] },
    });
    await expect(
      contributor.attach({
        taskId: a.id,
        version: withComment.version,
        attachment: { kind: "comment", body: "Observer", mentions: [observer] },
      }),
    ).rejects.toThrow("Mentions");
    const detail = await viewer.detail(a.id);
    expect(detail.task).toEqual(withComment);
    expect(detail.comments[0]?.mentions).toEqual([bob]);
    expect(
      detail.assignments.filter((a) => !a.endedAt).map((a) => a.memberId),
    ).toEqual([bob]);
    expect(detail.history.map((e) => e.kind)).toEqual([
      "task.created",
      "task.edited",
      "task.edited",
      "task.comment",
    ]);
    expect(detail.history.map((e) => Number(e.sequence))).toEqual(
      detail.history.map((e) => Number(e.sequence)).sort((a, b) => a - b),
    );
    expect((await contributor.home()).tasks).toHaveLength(0);
    const confidential = await steward.create({
      board: "platform",
      title: "Design review",
      requestId: generateId(),
    });
    await expect(contributor.detail(confidential.id)).rejects.toThrow(
      "Board not found",
    );
    await expect(
      contributor.reorder({
        taskId: a.id,
        version: withComment.version,
        beforeTaskId: confidential.id,
      }),
    ).rejects.toThrow("destination column");
  });
});
