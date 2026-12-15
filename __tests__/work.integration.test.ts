import { beforeAll, afterAll, describe, expect, test } from "bun:test";
import { generateId } from "@utils/id-generator";
import { WorkService } from "@core/work/service";
import { seedCurriculum } from "@core/work/curriculum";
import { consolidateBoards } from "@core/work/consolidate";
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
    const curriculum = (await steward.board("dao-ops")).tasks.filter((t) =>
      t.labels.includes("curriculum"),
    );
    expect(curriculum).toHaveLength(16);
    expect(
      curriculum.every(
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
  test("serializes gated claims and approvals, retains exactly one owner and awards both humans once", async () => {
    await seedBoards(fixture.db, email);
    const courseId = generateId();
    await fixture.pool.query(
      "insert into learn.courses(id,slug,title,summary,source_id,source_revision,license,attribution,source_url,status) values($1,$1,'Course','Course','source','revision','MIT','DAO','https://example.test','published')",
      [courseId],
    );
    const gated = await steward.create({
      requestId: generateId(),
      board: "dao-ops",
      title: "Review a report",
      requiredCourseId: courseId,
      rewardPoints: 47,
      skillSlugs: ["analysis"],
      agentEligible: true,
    });
    const ready = await steward.transition({
      taskId: gated.id,
      version: 1,
      command: "ready",
    });
    await expect(
      contributor.transition({
        taskId: gated.id,
        version: ready.version,
        command: "claim",
      }),
    ).rejects.toThrow("unavailable");
    await expect(
      steward.transition({
        taskId: gated.id,
        version: ready.version,
        command: "start",
      }),
    ).rejects.toThrow("Complete the required course");
    const open = await steward.edit({
      taskId: gated.id,
      version: ready.version,
      changes: { openForClaim: true },
    });
    await expect(
      contributor.transition({
        taskId: gated.id,
        version: open.version,
        command: "claim",
      }),
    ).rejects.toThrow("Complete the required course");
    for (const recipient of [stewardId, alice, bob]) {
      await fixture.pool.query(
        "insert into learn.enrollments(course_id,member_id,completed_at) values($1,$2,now())",
        [courseId, recipient],
      );
      const stampId = generateId();
      await fixture.pool.query(
        "insert into passport_stamps(id,member_id,source_key,event_name,event_type,points_awarded) values($1,$2,$3,'Course','course',0)",
        [stampId, recipient, "course:" + courseId + ":" + recipient + ":done"],
      );
      if (recipient === stewardId)
        await fixture.pool.query(
          "insert into stamp_reversals(stamp_id,reviewer_member_id,reason) values($1,$2,'Revoked')",
          [stampId, alice],
        );
    }
    await expect(
      steward.transition({
        taskId: gated.id,
        version: open.version,
        command: "start",
      }),
    ).rejects.toThrow("Complete the required course");
    const racers = [
      contributor,
      new WorkService(fixture.db, { memberId: bob }),
    ];
    const claims = await Promise.allSettled(
      racers.map((s) =>
        s.transition({
          taskId: gated.id,
          version: open.version,
          command: "claim",
        }),
      ),
    );
    expect(claims.filter((c) => c.status === "fulfilled")).toHaveLength(1);
    expect(claims.find((c) => c.status === "rejected")).toMatchObject({
      reason: { statusCode: 409 },
    });
    const claimed = (await steward.detail(gated.id)).task;
    const winner = racers.find(
      (s) => s.actor.memberId === claimed.ownerMemberId,
    )!;
    const released = await winner.transition({
      taskId: gated.id,
      version: claimed.version,
      command: "release",
    });
    expect(released.openForClaim).toBe(true);
    const worker = racers.find((s) => s !== winner)!;
    const second = await worker.transition({
      taskId: gated.id,
      version: released.version,
      command: "claim",
    });
    const submitted = await worker.transition({
      taskId: gated.id,
      version: second.version,
      command: "submit",
      note: "Validated report against fixture",
    });
    await steward.setMemberRole({
      board: "dao-ops",
      memberId: worker.actor.memberId,
      role: "steward",
    });
    await expect(
      worker.transition({
        taskId: gated.id,
        version: submitted.version,
        command: "approve",
      }),
    ).rejects.toThrow("unavailable");
    const agent = new WorkService(fixture.db, {
      memberId: stewardId,
      kind: "agent",
    });
    await expect(
      agent.transition({
        taskId: gated.id,
        version: submitted.version,
        command: "approve",
      }),
    ).rejects.toThrow("human");
    const revised = await steward.transition({
      taskId: gated.id,
      version: submitted.version,
      command: "request_changes",
      note: "Add one sample",
    });
    expect(revised.status).toBe("in_progress");
    const final = await worker.transition({
      taskId: gated.id,
      version: revised.version,
      command: "submit",
      note: "Added second sample",
    });
    const review = () =>
      steward.transition({
        taskId: gated.id,
        version: final.version,
        command: "approve",
      });
    const decisions = await Promise.allSettled([review(), review()]);
    expect(decisions.filter((c) => c.status === "fulfilled")).toHaveLength(1);
    expect(decisions.find((c) => c.status === "rejected")).toMatchObject({
      reason: { statusCode: 409 },
    });
    const detail = await steward.detail(gated.id);
    expect(detail.task.status).toBe("done");
    expect(detail.evidence).toHaveLength(2);
    expect(detail.reviews.map((r) => r.decision)).toEqual([
      "changes_requested",
      "approved",
    ]);
    expect(
      detail.assignments.filter((a) => !a.endedAt).map((a) => a.memberId),
    ).toEqual([worker.actor.memberId]);
    expect(
      (
        await fixture.pool.query(
          "select member_id,points from public.point_awards where resource_id=$1 order by points",
          [gated.id],
        )
      ).rows,
    ).toEqual([
      { member_id: stewardId, points: 3 },
      { member_id: worker.actor.memberId, points: 47 },
    ]);
    expect(
      (
        await fixture.pool.query(
          "select member_id,skill_slug from public.member_skills where source_key=$1",
          ["task:" + gated.id + ":done"],
        )
      ).rows,
    ).toEqual([{ member_id: worker.actor.memberId, skill_slug: "analysis" }]);
    expect(
      (await fixture.pool.query("select * from analytics.ledger_drift"))
        .rowCount,
    ).toBe(0);
  });
  test("reorders tasks by fractional position and limits cancellation to stewards", async () => {
    await seedBoards(fixture.db, email);
    const make = (title: string) =>
      steward.create({ requestId: generateId(), board: "research", title });
    const first = await make("1"),
      next = await make("2"),
      last = await make("3");
    const middle = await steward.reorder({
      taskId: last.id,
      version: last.version,
      beforeTaskId: next.id,
    });
    expect(Number(middle.position)).toBeGreaterThan(Number(first.position));
    expect(Number(middle.position)).toBeLessThan(Number(next.position));
    await steward.setMemberRole({
      board: "research",
      memberId: alice,
      role: "contributor",
    });
    await expect(
      contributor.transition({
        taskId: last.id,
        version: middle.version,
        command: "cancel",
      }),
    ).rejects.toThrow("unavailable");
    expect(
      (
        await steward.transition({
          taskId: last.id,
          version: middle.version,
          command: "cancel",
        })
      ).status,
    ).toBe("cancelled");
  });
  test("consolidates former boards into DAO Ops with their slug as a workstream", async () => {
    await seedBoards(fixture.db, email);
    const survey = await steward.create({
      requestId: generateId(),
      board: "research",
      title: "Survey civic data",
      labels: ["civic"],
    });
    const research = (await steward.board("research")).tasks.length;
    expect(await consolidateBoards(fixture.db, email)).toMatchObject({
      applied: false,
    });
    expect((await steward.board("research")).tasks).toHaveLength(research);

    const result = await consolidateBoards(fixture.db, email, { apply: true });
    expect(result.moved.find((m) => m.from === "research")?.tasks).toBe(
      research,
    );
    for (const slug of ["curriculum", "platform", "research"])
      expect((await steward.board(slug)).tasks).toHaveLength(0);
    const moved = (await steward.board("dao-ops")).tasks.find(
      (t) => t.id === survey.id,
    )!;
    expect(moved.labels).toEqual(["civic", "research"]);
    expect(moved.version).toBe(survey.version + 1);
    const { rows } = await fixture.pool.query(
      "select e.kind,e.payload from work.board_events e join work.boards b on b.id=e.board_id where e.task_id=$1 order by e.sequence",
      [survey.id],
    );
    expect(rows).toEqual([
      {
        kind: "task.moved",
        payload: { from: "research", version: moved.version },
      },
    ]);
    const edited = await steward.edit({
      taskId: moved.id,
      version: moved.version,
      changes: { priority: "high" },
    });
    expect(edited.priority).toBe("high");
    expect(
      (await consolidateBoards(fixture.db, email, { apply: true })).moved.every(
        (m) => m.tasks === 0,
      ),
    ).toBe(true);
  });
});
