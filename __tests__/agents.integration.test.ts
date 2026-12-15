import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { generateId } from "@utils/id-generator";
import * as schema from "@core/database/schema";
import { AgentService } from "@core/agents/tools";
import { issueKey, listKeys, revokeKey } from "@core/agents/keys";
import { WorkService } from "@core/work/service";
import { seedBoards } from "@core/work/seed";
import { agentScope, type AgentKeyInput } from "@dao/contract/agents";
import { handleMcp } from "../apps/api/src/agents/mcp";
import { claim, executeClaim } from "../apps/jobs/src/processor";
import { createPlatformTestDb } from "./helpers/platform-db";

const base = process.env.DAO_TEST_DATABASE_URL;
describe.skipIf(!base)("member agents", () => {
  let fixture: Awaited<ReturnType<typeof createPlatformTestDb>>,
    apiPool: Pool,
    jobs: Pool,
    agent: AgentService,
    steward: WorkService;
  const owner = generateId(),
    reviewer = generateId(),
    other = generateId(),
    pepper = "test-only-agent-pepper",
    email = "steward@example.test";
  beforeAll(async () => {
    fixture = await createPlatformTestDb(base!);
    const tier = generateId();
    await fixture.pool.query(
      "insert into public.membership_tiers(id,name,display_name,price_cents) values($1,$1,'Paid',10)",
      [tier],
    );
    for (const id of [owner, reviewer, other]) {
      await fixture.pool.query(
        "insert into public.users(id,privy_did) values($1,$1)",
        [id],
      );
      await fixture.pool.query(
        "insert into public.members(id,user_id,email,current_tier_id) values($1,$1,$2,$3)",
        [id, id === reviewer ? email : id + "@example.test", tier],
      );
    }
    await seedBoards(fixture.db, email);
    apiPool = new Pool({
      connectionString: fixture.pool.options.connectionString,
      options: "-c role=dao_platform_api",
    });
    jobs = new Pool({
      connectionString: fixture.pool.options.connectionString,
      options: "-c role=dao_platform_jobs",
    });
    const db = drizzle(apiPool, { schema });
    agent = new AgentService(db, pepper);
    steward = new WorkService(db, { memberId: reviewer });
  });
  afterAll(async () => {
    await Promise.all([apiPool?.end(), jobs?.end()]);
    await fixture?.dispose();
  });
  async function issue(options: Partial<AgentKeyInput> = {}, memberId = owner) {
    return issueKey(agent.db, memberId, pepper, {
      scopes: [...agentScope.options],
      name: "Assistant",
      dailyBudget: 100,
      perMinuteLimit: 100,
      notificationUrl: null,
      expiresInDays: 30,
      ...options,
    });
  }
  async function ready(eligible = true, board = "dao-ops") {
    const created = await steward.create({
      requestId: generateId(),
      board,
      title: "Test work",
      agentEligible: eligible,
    });
    const result = await steward.transition({
      taskId: created.id,
      command: "ready",
      version: created.version,
    });
    return steward.edit({
      taskId: created.id,
      version: result.version,
      changes: { openForClaim: true },
    });
  }
  test("issues scoped expiring credentials once and gates the native MCP transport", async () => {
    const issued = await issue({ scopes: ["read"] });
    const stored = (
      await agent.db
        .select()
        .from(schema.agentKeys)
        .where(eq(schema.agentKeys.id, issued.key.id))
    )[0]!;
    expect(stored.keyHash).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(stored)).not.toContain(issued.token);
    expect((await listKeys(agent.db, owner))[0]).toEqual(issued.key);
    expect(await listKeys(agent.db, other)).toEqual([]);
    await expect(
      revokeKey(agent.db, other, issued.key.id),
    ).rejects.toHaveProperty("statusCode", 404);
    await expect(
      issue({ notificationUrl: "https://localhost/hook" }),
    ).rejects.toHaveProperty("statusCode", 400);
    const request = (
      method: string,
      params: unknown,
      token = issued.token,
      headers: Record<string, string> = {},
    ) =>
      new Request("https://api.fwtx.city/mcp", {
        method: "POST",
        headers: {
          authorization: "Bearer " + token,
          "content-type": "application/json",
          ...headers,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: "a", method, params }),
      });
    expect(
      (await handleMcp(request("ping", {}), agent.db, undefined)).status,
    ).toBe(404);
    expect(
      (await handleMcp(request("ping", {}, "bad"), agent.db, pepper)).status,
    ).toBe(401);
    expect(
      (
        await handleMcp(
          request("ping", {}, issued.token, {
            origin: "https://outside.example",
          }),
          agent.db,
          pepper,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await handleMcp(
          request("ping", {}, issued.token, {
            "mcp-protocol-version": "invalid",
          }),
          agent.db,
          pepper,
        )
      ).status,
    ).toBe(400);
    const init = await (
      await handleMcp(
        request("initialize", { protocolVersion: "2025-11-25" }),
        agent.db,
        pepper,
      )
    ).json();
    expect(init.result.protocolVersion).toBe("2025-11-25");
    const tools = await (
      await handleMcp(request("tools/list", {}), agent.db, pepper)
    ).json();
    expect(tools.result.tools.map((t: { name: string }) => t.name)).toEqual([
      "list_tasks",
      "get_task",
    ]);
    expect(tools.result.tools[0].inputSchema.required).toContain("requestId");
    const denied = await (
      await handleMcp(
        request("tools/call", {
          name: "approve_task",
          arguments: { requestId: generateId() },
        }),
        agent.db,
        pepper,
      )
    ).json();
    expect(denied.result.isError).toBe(true);
    const list = await (
      await handleMcp(
        request("tools/call", {
          name: "list_tasks",
          arguments: { requestId: generateId() },
        }),
        agent.db,
        pepper,
      )
    ).json();
    expect(list.result.structuredContent.tasks).toEqual([]);
    const notice = new Request("https://api.fwtx.city/mcp", {
      method: "POST",
      headers: {
        authorization: "Bearer " + issued.token,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        method: "notifications/initialized",
      }),
    });
    expect((await handleMcp(notice, agent.db, pepper)).status).toBe(202);
    await revokeKey(agent.db, owner, issued.key.id);
    expect(
      (await handleMcp(request("tools/list", {}), agent.db, pepper)).status,
    ).toBe(401);
    const exp = await issue();
    await fixture.pool.query(
      "update agents.api_keys set expires_at=now()-interval '1 second' where id=$1",
      [exp.key.id],
    );
    await expect(agent.describe(exp.token)).rejects.toHaveProperty(
      "statusCode",
      401,
    );
  });
  test("limits visibility, rechecks membership and prevents replay from renewing a read budget", async () => {
    const visible = await ready(),
      hidden = await ready(false),
      privateTask = await ready(true, "platform");
    const k = await issue({ scopes: ["read", "replay"] });
    const readArgs = { requestId: generateId(), taskId: visible.id };
    await agent.call(k.token, "get_task", readArgs);
    for (const task of [hidden, privateTask])
      await expect(
        agent.call(k.token, "get_task", {
          ...readArgs,
          requestId: generateId(),
          taskId: task.id,
        }),
      ).rejects.toHaveProperty("statusCode", 404);
    const replay = (await agent.call(k.token, "replay_events", {
      requestId: generateId(),
      board: "dao-ops",
      after: "0",
    })) as { events: { taskId: string }[] };
    expect(replay.events.map((e) => e.taskId)).toContain(visible.id);
    expect(replay.events.map((e) => e.taskId)).not.toContain(hidden.id);
    const changed = await steward.edit({
      taskId: visible.id,
      version: visible.version,
      changes: { title: "Changed" },
    });
    await expect(
      agent.call(k.token, "get_task", readArgs),
    ).rejects.toHaveProperty("statusCode", 409);
    await steward.edit({
      taskId: visible.id,
      version: changed.version,
      changes: { agentEligible: false },
    });
    await expect(
      agent.call(k.token, "get_task", readArgs),
    ).rejects.toHaveProperty("statusCode", 404);
    await fixture.pool.query(
      "update public.members set expires_at=now()-interval '1 minute' where id=$1",
      [owner],
    );
    await expect(agent.describe(k.token)).rejects.toHaveProperty(
      "statusCode",
      403,
    );
    await fixture.pool.query(
      "update public.members set expires_at=null where id=$1",
      [owner],
    );
  });
  test("serializes two-hour claims, comments and subtasks, submits evidence and queues human decisions", async () => {
    const k = await issue({
        notificationUrl: "https://hooks.fwtx.city/events",
      }),
      competitor = await issue({}, other),
      sibling = await issue();
    const call = (name: string, args: Record<string, unknown>) =>
      agent.call(k.token, name, {
        requestId: generateId(),
        ...args,
      }) as Promise<{
        taskId: string;
        status: string;
        version: number;
        attachmentId: string;
        expiresAt: string;
      }>;
    const task = await ready();
    const args = {
      taskId: task.id,
      version: task.version,
      requestId: generateId(),
    };
    const [first, again] = await Promise.all([
      call("claim_task", args),
      call("claim_task", args),
    ]);
    expect(first).toEqual(again);
    expect(first.status).toBe("in_progress");
    const remaining = Date.parse(first.expiresAt) - Date.now();
    expect(remaining).toBeGreaterThan(7190000);
    expect(remaining).toBeLessThanOrEqual(7200000);
    await expect(
      agent.call(competitor.token, "claim_task", {
        ...args,
        requestId: generateId(),
      }),
    ).rejects.toHaveProperty("statusCode", 404);
    await expect(
      agent.call(sibling.token, "heartbeat", {
        requestId: generateId(),
        taskId: task.id,
      }),
    ).rejects.toHaveProperty("statusCode", 403);
    await fixture.pool.query(
      "update agents.task_leases set expires_at=now()+interval '1 minute' where task_id=$1",
      [task.id],
    );
    expect(
      Date.parse((await call("heartbeat", { taskId: task.id })).expiresAt) -
        Date.now(),
    ).toBeGreaterThan(7190000);
    const req = {
      requestId: generateId(),
      taskId: task.id,
      version: first.version,
      body: "Progress",
    };
    const comment = await call("add_comment", req);
    expect(await call("add_comment", req)).toEqual(comment);
    await expect(
      call("add_comment", { ...req, body: "Conflict" }),
    ).rejects.toHaveProperty("statusCode", 409);
    const sub = await call("add_subtask", {
      taskId: task.id,
      version: comment.version,
      title: "Verify",
    });
    const check = await call("check_subtask", {
      taskId: task.id,
      version: sub.version,
      subtaskId: sub.attachmentId,
      completed: true,
    });
    const review = await call("submit_task", {
      taskId: task.id,
      version: check.version,
      evidence: "Verified in rehearsal",
    });
    expect(review.status).toBe("review");
    await expect(
      call("approve_task", { taskId: task.id, version: review.version }),
    ).rejects.toHaveProperty("statusCode", 403);
    await steward.transition({
      taskId: task.id,
      version: review.version,
      command: "approve",
    });
    const detail = await steward.detail(task.id);
    expect(detail.comments).toHaveLength(1);
    expect(detail.evidence[0]!.body).toBe("Verified in rehearsal");
    expect(detail.subtasks[0]!.completed).toBe(true);
    expect(detail.reviews[0]!.reviewerMemberId).toBe(reviewer);
    const events = await fixture.pool.query(
      "select payload->>'kind' as kind from agents.notifications where key_id=$1 order by created_at,id",
      [k.key.id],
    );
    expect(events.rows.map((r) => r.kind)).toEqual([
      "task.claim",
      "task.comment",
      "task.subtask",
      "task.check_subtask",
      "task.submit",
      "task.approve",
    ]);
    // A queued destination loses access as soon as the key owner loses membership.
    await fixture.pool.query(
      "update public.members set expires_at=now() where id=$1",
      [owner],
    );
    const lease = await claim(jobs);
    expect(lease).toBeDefined();
    let sends = 0;
    expect(
      await executeClaim(jobs, lease!, {
        courses: [],
        send: async () => {
          sends++;
          return new Response();
        },
        pepper,
      }),
    ).toBe(true);
    expect(sends).toBe(0);
    await fixture.pool.query(
      "update public.members set expires_at=null where id=$1",
      [owner],
    );
    await revokeKey(agent.db, owner, k.key.id);
    const revoked = await claim(jobs);
    expect(
      await executeClaim(jobs, revoked!, {
        courses: [],
        send: async () => {
          sends++;
          return new Response();
        },
        pepper,
      }),
    ).toBe(true);
    expect(sends).toBe(0);
  });
  test("enforces release, expiry and separate minute and daily limits across concurrent calls", async () => {
    const task = await ready(),
      k = await issue();
    const claimTask = () =>
      agent.call(k.token, "claim_task", {
        taskId: task.id,
        requestId: generateId(),
        version: task.version,
      }) as Promise<{ version: number }>;
    const held = await claimTask();
    const released = (await agent.call(k.token, "release_task", {
      taskId: task.id,
      version: held.version,
      requestId: generateId(),
    })) as { status: string; version: number };
    expect(released.status).toBe("ready");
    await agent.call(k.token, "claim_task", {
      taskId: task.id,
      requestId: generateId(),
      version: released.version,
    });
    await fixture.pool.query(
      "update agents.task_leases set expires_at=now()-interval '1 second' where task_id=$1 and released_at is null",
      [task.id],
    );
    await expect(
      agent.call(k.token, "heartbeat", {
        taskId: task.id,
        requestId: generateId(),
      }),
    ).rejects.toHaveProperty("statusCode", 403);
    for (const limits of [
      { dailyBudget: 100, perMinuteLimit: 1 },
      { dailyBudget: 1, perMinuteLimit: 100 },
    ]) {
      const limited = await issue(limits);
      const request = { requestId: generateId() };
      const [left, right] = await Promise.all([
        agent.call(limited.token, "list_tasks", request),
        agent.call(limited.token, "list_tasks", request),
      ]);
      expect(left).toEqual(right);
      await expect(
        agent.call(limited.token, "list_tasks", { requestId: generateId() }),
      ).rejects.toHaveProperty("statusCode", 429);
      expect(
        (
          await fixture.pool.query(
            "select count(*)::int n from agents.usage_events where key_id=$1",
            [limited.key.id],
          )
        ).rows[0].n,
      ).toBe(1);
      await fixture.pool.query(
        "update agents.usage_events set created_at=now()-interval '2 minutes' where key_id=$1",
        [limited.key.id],
      );
      const next = agent.call(limited.token, "list_tasks", {
        requestId: generateId(),
      });
      if (limits.dailyBudget === 1)
        await expect(next).rejects.toHaveProperty("statusCode", 429);
      else expect(await next).toHaveProperty("tasks");
    }
  });
});
