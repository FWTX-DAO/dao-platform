import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { createPlatformTestDb } from "./helpers/platform-db";
import * as schema from "@core/database/schema";
import { generateId } from "@utils/id-generator";
import { enqueueJob, type JobInput } from "@core/jobs/outbox";
import {
  notificationSecret,
  notificationSignature,
} from "@core/jobs/notification-signature";
import { JobAdministration } from "@core/jobs/admin";
import { claim, executeClaim, schedule } from "../apps/jobs/src/processor";
import { publicDestination } from "../apps/jobs/src/deliver";
import type { Course } from "../packages/content/src/manifests";

const testUrl = process.env.DAO_TEST_DATABASE_URL;
describe.skipIf(!testUrl)("scheduled DAO jobs", () => {
  let fixture: Awaited<ReturnType<typeof createPlatformTestDb>>,
    jobs: Pool,
    talent: Pool;
  let admin: JobAdministration;
  const memberId = generateId(),
    keyId = generateId(),
    taskId = generateId(),
    boardId = generateId(),
    leaseId = generateId();
  const course: Course = {
    slug: "test",
    sourceId: "test",
    license: "MIT",
    attribution: "DAO",
    sourceUrl: "https://example.test/course",
    sourceRevision: "1".repeat(40),
    title: "Course",
    summary: "Test",
    points: 25,
    tier: "free",
    status: "published",
    skills: ["sql"],
    lessons: [
      {
        slug: "reading",
        title: "Read",
        kind: "reading",
        body: "Learn",
        externalUrl: null,
        quiz: null,
        reviewRequired: false,
      },
    ],
  };
  beforeAll(async () => {
    fixture = await createPlatformTestDb(testUrl!);
    const connectionString = fixture.pool.options.connectionString;
    jobs = new Pool({ connectionString, options: "-c role=dao_platform_jobs" });
    talent = new Pool({
      connectionString,
      options: "-c role=dao_talent_intake",
    });
    admin = new JobAdministration(fixture.db);
    await fixture.pool.query(
      "insert into public.users(id,privy_did) values($1,$1)",
      [memberId],
    );
    await fixture.pool.query(
      "with t as (insert into public.membership_tiers(id,name,display_name,price_cents) values($1,'test','Test',5) returning id) insert into public.members(id,user_id,current_tier_id) select $1,$1,id from t",
      [memberId],
    );
    await fixture.pool.query(
      "insert into agents.api_keys(id,member_id,name,key_hash,scopes,expires_at,daily_budget,per_minute_limit,notification_url) values($1,$2,'Test','digest','{}',now()+interval '1 day',10,2,'https://hooks.fwtx.city/agent')",
      [keyId, memberId],
    );
  });
  afterAll(async () => {
    await Promise.all([jobs?.end(), talent?.end()]);
    await fixture?.dispose();
  });
  async function perform(input: JobInput) {
    await fixture.db.transaction((tx) =>
      enqueueJob(tx, { ...input, sourceKey: generateId() }),
    );
    const lease = await claim(jobs);
    expect(lease).toBeDefined();
    expect(await executeClaim(jobs, lease!, { courses: [course] })).toBe(true);
  }
  test("rolls back enqueues, fences a previous execution after restart and commits its course effects only once", async () => {
    const job = {
      kind: "learn.sync" as const,
      payload: {},
      sourceKey: generateId(),
    };
    await expect(
      fixture.db.transaction(async (tx) => {
        await enqueueJob(tx, job);
        throw new Error("abort");
      }),
    ).rejects.toThrow("abort");
    expect(await claim(jobs)).toBeUndefined();
    await fixture.db.transaction(async (tx) => {
      await enqueueJob(tx, job);
      await enqueueJob(tx, job);
    });
    const abandoned = await claim(jobs);
    expect(await claim(jobs)).toBeUndefined();
    await fixture.pool.query(
      "update analytics.job_outbox set lease_until=now()-interval '1 second' where id=$1",
      [abandoned!.id],
    );
    const replacement = await claim(jobs);
    expect(replacement!.token).not.toBe(abandoned!.token);
    expect(await executeClaim(jobs, abandoned!, { courses: [course] })).toBe(
      false,
    );
    expect(await executeClaim(jobs, replacement!, { courses: [course] })).toBe(
      true,
    );
    expect(await executeClaim(jobs, replacement!, { courses: [course] })).toBe(
      false,
    );
    expect(
      (await fixture.pool.query("select slug from learn.courses")).rows,
    ).toEqual([{ slug: "test" }]);
    const source = generateId();
    await fixture.db.transaction((tx) =>
      enqueueJob(tx, { ...job, sourceKey: source }),
    );
    const failure = await claim(jobs);
    expect(
      await executeClaim(jobs, failure!, {
        courses: [
          { ...course, slug: "would-roll-back" },
          { ...course, sourceId: "wrong" },
        ],
      }),
    ).toBe(false);
    expect(
      (await fixture.pool.query("select slug from learn.courses")).rows,
    ).toEqual([{ slug: "test" }]);
    await fixture.pool.query(
      "update analytics.job_outbox set state='failed' where id=$1",
      [failure!.id],
    );
    await admin.control({ id: failure!.id, action: "retry" });
    await admin.control({ id: failure!.id, action: "cancel" });
  });
  test("queues insert-only Talent follow-up for staff without exposing intake rows", async () => {
    const db = drizzle(talent, { schema }),
      profileId = generateId();
    await db.transaction(async (tx) => {
      await enqueueJob(tx, {
        kind: "talent.followup",
        payload: { profileId },
        sourceKey: "talent:" + profileId,
      });
    });
    expect(await claim(jobs)).toBeUndefined();
    await expect(talent.query("select * from talent.profiles")).rejects.toThrow(
      "permission denied",
    );
    const follow = (await admin.status({ offset: 0 })).jobs.find(
      (j) => j.profileId === profileId,
    )!;
    await admin.control({ id: follow.id, action: "acknowledge" });
    await expect(
      admin.control({ id: follow.id, action: "acknowledge" }),
    ).rejects.toHaveProperty("statusCode", 409);
  });
  test("returns expired agent work to Ready with one ordered event", async () => {
    await fixture.db.transaction(async (tx) => {
      await tx.insert(schema.boards).values({
        id: boardId,
        slug: "test",
        name: "Test",
        defaultRole: "contributor",
      });
      await tx.insert(schema.tasks).values({
        id: taskId,
        boardId,
        title: "Leased",
        agentEligible: true,
        position: "1",
        ownerMemberId: memberId,
        creatorMemberId: memberId,
        status: "in_progress",
      });
      await tx
        .insert(schema.taskAssignments)
        .values({ id: generateId(), taskId, memberId, assignedBy: memberId });
      await tx.insert(schema.taskLeases).values({
        id: leaseId,
        taskId,
        keyId,
        expiresAt: new Date(Date.now() - 1000),
      });
    });
    await perform({ kind: "leases.recover", payload: {} });
    expect(
      (
        await fixture.pool.query(
          "select status,open_for_claim,version from work.tasks where id=$1",
          [taskId],
        )
      ).rows[0],
    ).toEqual({ status: "ready", open_for_claim: true, version: 2 });
    expect(
      (
        await fixture.pool.query(
          "select kind from work.board_events where task_id=$1",
          [taskId],
        )
      ).rows,
    ).toEqual([{ kind: "task.lease_expired" }]);
  });
  test("signs configured public notifications and rejects private DNS results", async () => {
    const pepper = "test-pepper";
    const notices = await fixture.pool.query(
      "select event_key,payload from agents.notifications where key_id=$1",
      [keyId],
    );
    expect(notices.rowCount).toBe(1);
    const { event_key: eventKey, payload } = notices.rows[0];
    expect(payload).toMatchObject({
      boardId,
      taskId,
      kind: "task.lease_expired",
      status: "ready",
      version: 2,
    });
    const lease = await claim(jobs);
    let delivered = 0;
    const send = async (url: URL, options: RequestInit) => {
      if (url.hostname === "cloudflare-dns.com")
        return Response.json({
          Status: 0,
          Answer: [{ type: 1, data: "93.184.216.34" }],
        });
      const h = new Headers(options.headers);
      expect(options.redirect).toBe("error");
      expect(h.get("x-dao-signature")).toBe(
        await notificationSignature(
          await notificationSecret(pepper, keyId),
          h.get("x-dao-timestamp")!,
          eventKey,
          String(options.body),
        ),
      );
      expect(JSON.parse(String(options.body))).toEqual({
        id: eventKey,
        type: "agent.notification",
        data: payload,
      });
      delivered++;
      return new Response(null, { status: 204 });
    };
    expect(
      await executeClaim(jobs, lease!, { courses: [], pepper, send }),
    ).toBe(true);
    expect(
      await executeClaim(jobs, lease!, { courses: [], pepper, send }),
    ).toBe(false);
    expect(delivered).toBe(1);
    await perform({ kind: "leases.recover", payload: {} });
    expect(
      (
        await fixture.pool.query(
          "select 1 from agents.notifications where key_id=$1",
          [keyId],
        )
      ).rowCount,
    ).toBe(1);
    await expect(
      publicDestination("https://hooks.fwtx.city/", async () =>
        Response.json({
          Status: 0,
          Answer: [{ type: 1, data: "127.0.0.1" }],
        }),
      ),
    ).rejects.toThrow("public addresses");
  });
  test("retains operational records for 90 days and erases member usage without deleting durable awards or work", async () => {
    for (const age of [91, 1])
      await fixture.pool.query(
        "insert into agents.usage_events(id,key_id,request_id,tool,input_hash,units,created_at) values($1,$2,$1,'test','hash',1,now()-$3::int*interval '1 day')",
        [generateId(), keyId, age],
      );
    await fixture.pool.query(
      "insert into passport_stamps(id,member_id,event_name,event_type,points_awarded) values($1,$2,'Course','course',0)",
      [generateId(), memberId],
    );
    await perform({ kind: "operations.retain", payload: {} });
    expect(
      (await fixture.pool.query("select id from agents.usage_events")).rowCount,
    ).toBe(1);
    await perform({ kind: "operations.erase", payload: { memberId } });
    expect(
      (await fixture.pool.query("select id from agents.usage_events")).rowCount,
    ).toBe(0);
    expect(
      (await fixture.pool.query("select id from public.passport_stamps"))
        .rowCount,
    ).toBe(1);
    expect(
      (await fixture.pool.query("select id from work.tasks")).rowCount,
    ).toBe(1);
  });
  test("deduplicates minute triggers and records nightly ledger drift as a retryable error", async () => {
    const slot = Date.UTC(2026, 11, 15, 4, 2);
    await Promise.all([
      schedule(jobs, slot, false),
      schedule(jobs, slot + 60_000, false),
    ]);
    expect(
      (
        await fixture.pool.query(
          "select kind from analytics.job_outbox where source_key like 'cron:%' order by kind",
        )
      ).rows.map((r) => r.kind),
    ).toEqual(["leases.recover", "ledger.verify", "operations.retain"]);
    await schedule(jobs, slot, true);
    expect(
      (
        await fixture.pool.query(
          "select 1 from analytics.job_outbox where source_key like 'cron:%'",
        )
      ).rowCount,
    ).toBe(4);
    await fixture.pool.query(
      "insert into point_awards(id,member_id,source_key,kind,points) values($1,$2,$1,'test',5)",
      [generateId(), memberId],
    );
    for (let i = 0; i < 4; i++) {
      const lease = await claim(jobs);
      await executeClaim(jobs, lease!, { courses: [course] });
    }
    expect((await admin.status({ offset: 0 })).driftCount).toBe(1);
    expect(
      (
        await fixture.pool.query(
          "select last_error from analytics.job_outbox where kind='ledger.verify'",
        )
      ).rows[0].last_error,
    ).toBe("Point ledger drift affects 1 members");
  });
});
