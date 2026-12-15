import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import Stripe from "stripe";
import { subscriptionsService } from "@services/subscriptions";
import { Pool, Client } from "pg";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { resolve } from "node:path";
import { generateId } from "@utils/id-generator";
import { withRequestDatabase } from "@core/database";
import { seedBoards } from "@core/work/seed";
import { createPlatformClient } from "@/app/_lib/platform-client";
import { createPlatformTestDb } from "./helpers/platform-db";
import api from "../apps/api/src";
import type { Bindings } from "../apps/api/src/procedures";
import { claim, executeClaim, schedule } from "../apps/jobs/src/processor";
import type { TalentSubmission } from "../apps/talent/lib/talent";
import { insertSubmission } from "../apps/talent/lib/intake";
import { loadCatalog } from "../packages/content/src/catalog";

const target = process.env.DAO_TEST_DATABASE_URL;
const realFetch = globalThis.fetch;
const appId = "c000000000000000000000001";
const groups = [
  "dao_platform_api",
  "dao_platform_jobs",
  "dao_talent_intake",
] as const;
type Group = (typeof groups)[number];

function person() {
  const userId = generateId();
  return {
    userId,
    memberId: generateId(),
    did: "did:privy:" + userId,
    email: userId + "@example.test",
  };
}

async function payInvoice(env: Bindings, memberId: string) {
  const secret = "whsec_role_rehearsal";
  const originals = {
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
  };
  const now = Math.floor(Date.now() / 1000);
  const price = "price_role_test";
  const invoice = {
    id: "in_role_test",
    customer: "cus_role_test",
    status: "paid",
    currency: "usd",
    amount_paid: 500,
    total: 500,
    billing_reason: "subscription_create",
    created: now,
    status_transitions: { paid_at: now },
    parent: { subscription_details: { subscription: "sub_role_test" } },
    lines: {
      has_more: false,
      data: [
        {
          amount: 500,
          quantity: 1,
          pricing: { price_details: { price } },
          parent: { subscription_item_details: { proration: false } },
        },
      ],
    },
  };
  const subscription = {
    id: "sub_role_test",
    customer: invoice.customer,
    status: "active",
    metadata: { memberId },
    items: {
      data: [
        {
          current_period_start: now,
          current_period_end: now + 86400,
          price: { id: price },
        },
      ],
    },
  };
  const stripe = new Stripe("sk_test_role_fixture", {
    httpClient: Stripe.createFetchHttpClient((async (
      input: RequestInfo | URL,
    ) => {
      const url = new URL(
        input instanceof Request ? input.url : input.toString(),
      );
      if (url.pathname === "/v1/invoices/" + invoice.id)
        return Response.json(invoice);
      if (url.pathname === "/v1/subscriptions")
        return Response.json({
          object: "list",
          url: "/v1/subscriptions",
          data: [subscription],
          has_more: false,
        });
      throw Error("Unexpected Stripe read");
    }) as typeof fetch),
  });
  const serviceClient = spyOn(
    subscriptionsService as unknown as { getStripe(): Stripe },
    "getStripe",
  ).mockReturnValue(stripe);
  try {
    process.env.STRIPE_SECRET_KEY = "sk_test_role_fixture";
    process.env.STRIPE_WEBHOOK_SECRET = secret;
    const payload = JSON.stringify({
      id: "evt_role_test",
      type: "invoice.paid",
      data: {
        object: {
          id: invoice.id,
          object: "invoice",
          customer: invoice.customer,
        },
      },
    });
    const signature = await stripe.webhooks.generateTestHeaderStringAsync({
      payload,
      secret,
    });
    for (let i = 0; i < 2; i++)
      expect(
        (
          await api.request(
            "/api/webhooks/stripe",
            {
              method: "POST",
              headers: { "stripe-signature": signature },
              body: payload,
            },
            env,
          )
        ).status,
      ).toBe(200);
  } finally {
    serviceClient.mockRestore();
    for (const [name, value] of Object.entries(originals)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

describe.skipIf(!target)(
  "end-to-end login grants on migrated PostgreSQL",
  () => {
    let fixture: Awaited<ReturnType<typeof createPlatformTestDb>>;
    const runtime = new Map<Group, { name: string; url: string; pool: Pool }>();
    const learner = person(),
      reviewer = person(),
      steward = person(),
      free = person();
    let key: Awaited<ReturnType<typeof generateKeyPair>>;
    let env: Bindings;
    async function session(who: ReturnType<typeof person>) {
      const token = await new SignJWT({ sid: generateId() })
        .setProtectedHeader({ typ: "JWT", alg: "ES256", kid: "role-fixture" })
        .setIssuer("privy.io")
        .setAudience(appId)
        .setSubject(who.did)
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(key.privateKey);
      const rpc = createPlatformClient(
        "https://dao.test/rpc",
        async () => token,
        ((req: Request) => api.fetch(req, env)) as typeof fetch,
      );
      const http = (path: string) =>
        api.request(
          path,
          { headers: { authorization: "Bearer " + token } },
          env,
        );
      return { rpc, http };
    }
    beforeAll(async () => {
      fixture = await createPlatformTestDb(target!);
      for (const group of groups) {
        const name = group + "_" + generateId().replaceAll("-", "");
        const url = new URL(fixture.pool.options.connectionString!);
        url.username = name;
        url.password = generateId();
        await fixture.pool.query(
          `CREATE ROLE "${name}" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD '${url.password}' IN ROLE ${group}`,
        );
        runtime.set(group, {
          name,
          url: url.href,
          pool: new Pool({ connectionString: url.href }),
        });
      }
      const tier = generateId();
      await fixture.pool.query(
        "insert into membership_tiers(id,name,display_name,price_cents,stripe_price_id) values ($1,'paid','Paid',500,'price_role_test')",
        [tier],
      );
      await fixture.pool.query(
        "insert into roles(id,name,display_name,level) values ($1,'admin','Admin',100),($2,'member','Member',10)",
        [generateId(), generateId()],
      );
      for (const who of [learner, reviewer, steward, free]) {
        await fixture.pool.query(
          "insert into users(id,privy_did,username) values($1,$2,$3)",
          [who.userId, who.did, "u-" + who.userId],
        );
        await fixture.pool.query(
          "insert into members(id,user_id,email,current_tier_id,onboarding_status) values($1,$2,$3,$4,'completed')",
          [who.memberId, who.userId, who.email, who === steward ? tier : null],
        );
        const role =
          who === reviewer
            ? "learn_reviewer"
            : who === steward
              ? "admin"
              : null;
        if (role)
          await fixture.pool.query(
            "insert into member_roles(id,member_id,role_id) select $1,$2,id from roles where name=$3",
            [generateId(), who.memberId, role],
          );
      }
      env = {
        HYPERDRIVE: { connectionString: runtime.get("dao_platform_api")!.url },
        NEXT_PUBLIC_PRIVY_APP_ID: appId,
        PRIVY_APP_SECRET: "fixture-secret",
        BOARD_TICKET_SECRET: "fixture-ticket",
        get BOARD_ROOM(): never {
          throw new Error("No socket needed");
        },
      };
      key = await generateKeyPair("ES256");
      const jwk = {
        ...(await exportJWK(key.publicKey)),
        kid: "role-fixture",
        alg: "ES256",
        use: "sig",
      };
      globalThis.fetch = (async (input: RequestInfo | URL) => {
        const url = new URL(
          input instanceof Request ? input.url : input.toString(),
        );
        if (url.hostname === "api.privy.io") {
          if (url.pathname === "/v1/apps/" + appId + "/jwks.json")
            return Response.json({ keys: [jwk] });
          const identity = [learner, reviewer, steward, free].find(
            (w) => url.pathname === "/v1/users/" + w.did,
          );
          if (identity)
            return Response.json({
              id: identity.did,
              created_at: 1,
              linked_accounts: [
                { type: "email", address: identity.email, verified_at: 1 },
                {
                  type: "github_oauth",
                  subject: identity.userId,
                  username: "fixture",
                  verified_at: 1,
                },
              ],
            });
        }
        throw Error("Unexpected outbound request to " + url.hostname);
      }) as typeof fetch;
    });
    afterAll(async () => {
      globalThis.fetch = realFetch;
      try {
        for (const entry of runtime.values()) {
          await entry.pool.end();
          await fixture.pool.query(`DROP ROLE "${entry.name}"`);
        }
      } finally {
        await fixture?.dispose();
      }
    });
    test("logs in with three separate non-owner roles and enforces their SQL boundaries", async () => {
      for (const { name, pool } of runtime.values()) {
        expect(
          (
            await pool.query(
              "select current_user,session_user,rolsuper,rolcreaterole,rolcreatedb,rolbypassrls,(select datdba from pg_database where datname=current_database())=oid as owns_database from pg_roles where rolname=current_user",
            )
          ).rows,
        ).toEqual([
          {
            current_user: name,
            session_user: name,
            rolsuper: false,
            rolcreaterole: false,
            rolcreatedb: false,
            rolbypassrls: false,
            owns_database: false,
          },
        ]);
      }
      const denials: [Group, string][] = [
        [
          "dao_platform_api",
          "update talent.profiles set status='archived' where false",
        ],
        [
          "dao_platform_api",
          "update public.point_awards set points=0 where false",
        ],
        ["dao_platform_api", "delete from public.stamp_reversals where false"],
        [
          "dao_platform_jobs",
          "update public.users set username='' where false",
        ],
        ["dao_platform_jobs", "delete from learn.enrollments where false"],
        ["dao_talent_intake", "select id from talent.profiles limit 1"],
        [
          "dao_talent_intake",
          "update talent.profiles set status='archived' where false",
        ],
        ["dao_talent_intake", "select id from analytics.job_outbox limit 1"],
        ["dao_talent_intake", "select id from public.members limit 1"],
      ];
      for (const [group, query] of denials)
        await expect(
          runtime.get(group)!.pool.query(query),
        ).rejects.toMatchObject({ code: "42501" });
      await expect(
        runtime
          .get("dao_platform_api")!
          .pool.query("update members set contribution_points=1 where id=$1", [
            learner.memberId,
          ]),
      ).rejects.toThrow("Use the points ledger");
    });

    test("a learner earns a credential, delivers gated work, and an independent reviewer and admin audit the results", async () => {
      const [
        { rpc: member },
        { rpc: staff },
        { rpc: admin },
        { rpc: observer },
      ] = await Promise.all([
        session(learner),
        session(reviewer),
        session(steward),
        session(free),
      ] as const);
      const jobs = runtime.get("dao_platform_jobs")!.pool;
      const [content] = await loadCatalog(resolve(import.meta.dir, ".."), {
        only: "ai-agents-terminal",
      });
      if (!content) throw Error("First course is missing");
      await schedule(jobs, Date.now(), true);
      for (let i = 0; i < 4; i++) {
        const lease = await claim(jobs);
        if (!lease) throw Error("A scheduled job is missing");
        expect(await executeClaim(jobs, lease, { courses: [content] })).toBe(
          true,
        );
      }
      expect(await claim(jobs)).toBeUndefined();
      const course = content.slug;
      await admin.learn.staff.publication({ course, status: "published" });
      const courseId = (await member.learn.course({ course })).id;
      await withRequestDatabase(env.HYPERDRIVE.connectionString, (db) =>
        seedBoards(db, steward.email),
      );
      const task = await admin.work.create({
        board: "dao-ops",
        title: "Review the course evidence",
        requestId: generateId(),
        rewardPoints: 47,
        requiredCourseId: courseId,
      });
      const ready = await admin.work.transition({
        taskId: task.id,
        version: task.version,
        command: "ready",
      });
      const open = await admin.work.edit({
        taskId: task.id,
        version: ready.version,
        changes: { openForClaim: true },
      });
      expect((await member.identity.me({})).paidTier).toBe(false);
      await expect(member.work.home({})).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(
        admin.work.transition({
          taskId: task.id,
          version: open.version,
          command: "start",
        }),
      ).rejects.toThrow("Complete the required course");
      await member.learn.enroll({ course });
      for (const lesson of content.lessons.filter((l) => l.kind === "reading"))
        await member.learn.completeReading({ course, lesson: lesson.slug });
      const quiz = content.lessons.find((l) => l.kind === "quiz")!;
      const answers = Object.fromEntries(
        quiz.quiz!.questions.map((q) => [q.id, q.correctChoiceId]),
      );
      expect(
        (await member.learn.submitQuiz({ course, lesson: quiz.slug, answers }))
          .passed,
      ).toBe(true);
      const lab = await member.learn.submitLab({
        course,
        lesson: "reviewed-change",
        evidence: "Checked each result against the recorded baseline.",
      });
      const decision = {
        submissionId: lab.id,
        approve: true,
        feedback: "Checked the baseline and both results.",
      };
      await expect(member.learn.decideLab(decision)).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await staff.learn.decideLab(decision);
      const transcript = await member.learn.transcript({});
      expect(transcript.credentials).toHaveLength(1);
      expect((await observer.learn.transcript({})).credentials).toHaveLength(0);
      const beforeUpgrade = await fixture.pool.query(
        "select contribution_points from members where id=$1",
        [learner.memberId],
      );
      expect(beforeUpgrade.rows).toEqual([{ contribution_points: 25 }]);
      await payInvoice(env, learner.memberId);
      expect((await member.identity.me({})).paidTier).toBe(true);
      const payment = await fixture.pool.query(
        "select count(*)::int as invoices from payment_history where stripe_invoice_id='in_role_test'",
      );
      expect(payment.rows).toEqual([{ invoices: 1 }]);
      const claimed = await member.work.transition({
        taskId: task.id,
        version: open.version,
        command: "claim",
      });
      expect(claimed.ownerMemberId).toBe(learner.memberId);
      const submitted = await member.work.transition({
        taskId: task.id,
        version: claimed.version,
        command: "submit",
        note: "The course evidence includes the baseline and both results.",
      });
      await expect(
        member.work.transition({
          taskId: task.id,
          version: submitted.version,
          command: "approve",
        }),
      ).rejects.toThrow();
      expect(
        (
          await admin.work.transition({
            taskId: task.id,
            version: submitted.version,
            command: "approve",
          })
        ).status,
      ).toBe("done");
      await expect(
        admin.work.transition({
          taskId: task.id,
          version: submitted.version,
          command: "approve",
        }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
      const awards = await jobs.query(
        "select member_id,kind,points from point_awards where source_key=any($1::text[]) order by kind",
        [["task:" + task.id + ":done", "task:" + task.id + ":review"]],
      );
      expect(awards.rows).toEqual([
        { member_id: learner.memberId, kind: "task_completed", points: 47 },
        { member_id: steward.memberId, kind: "task_reviewed", points: 3 },
      ]);
      const subject = { memberId: learner.memberId };
      const report = await staff.learn.staff.report(subject);
      expect(report.courses[0]?.completedAt).toBeTruthy();
      await expect(member.learn.staff.report(subject)).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(
        staff.learn.staff.export({ ...subject, format: "json" }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      for (const format of ["csv", "json"] as const)
        expect(
          (await admin.learn.staff.export({ ...subject, format })).content,
        ).toContain(learner.memberId);
      expect(
        (
          await fixture.pool.query(
            "select author_member_id,body from learn.staff_notes where member_id=$1 order by created_at",
            [learner.memberId],
          )
        ).rows,
      ).toEqual(
        ["CSV", "JSON"].map((f) => ({
          author_member_id: steward.memberId,
          body: "Exported learner report as " + f,
        })),
      );
      const reversal = {
        stampId: transcript.credentials[0]!.id,
        reason: "Recheck the recorded baseline",
      };
      await expect(
        staff.learn.staff.reverseStamp(reversal),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await admin.learn.staff.reverseStamp(reversal);
      await expect(
        admin.learn.staff.reverseStamp(reversal),
      ).rejects.toMatchObject({ code: "CONFLICT" });
      const balance = await runtime
        .get("dao_platform_api")!
        .pool.query(
          "select contribution_points,voting_power from public.members where id=$1",
          [learner.memberId],
        );
      expect(balance.rows).toEqual([
        { contribution_points: 147, voting_power: 1 },
      ]);
      expect((await member.learn.transcript({})).credentials).toHaveLength(0);
      expect(
        (await jobs.query("select * from analytics.ledger_drift")).rows,
      ).toEqual([]);
    }, 30_000);

    test("Talent intake feeds the jobs admin and verified connections, and parity routes enforce authenticated exports", async () => {
      const intake = new Client({
        connectionString: runtime.get("dao_talent_intake")!.url,
      });
      await intake.connect();
      try {
        const form: TalentSubmission = {
          fullName: "Role rehearsal",
          email: learner.email,
          location: "Fort Worth",
          currentWork: "Testing",
          skills: "SQL",
          githubUrl: "https://github.com/fixture",
          opportunityInterests: ["collaboration"],
          workPreferences: ["remote"],
          whatDoYouWantToBuild: "Better reports",
          vision25Years: "Accessible records",
          consent: true,
          turnstileToken: "fixture",
        };
        await insertSubmission(intake, form);
        await insertSubmission(intake, {
          ...form,
          email: learner.email.toUpperCase(),
        });
      } finally {
        await intake.end();
      }
      const member = await session(learner),
        admin = await session(steward),
        other = await session(free);
      const matches = await member.rpc.connections.status({});
      expect(matches.talentMatches).toHaveLength(1);
      const profileId = matches.talentMatches[0]!.id;
      await expect(
        other.rpc.connections.confirm({ provider: "talent", profileId }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await member.rpc.connections.confirm({ provider: "talent", profileId });
      await member.rpc.connections.confirm({
        provider: "github",
        subject: learner.userId,
      });
      expect(
        (await admin.rpc.connections.review({ profileId })).githubLinked,
      ).toBe(true);
      const mapping = {
        profileId,
        rawSkill: "SQL",
        skillSlug: "sql",
        name: "SQL",
      };
      await expect(
        member.rpc.connections.importSkill(mapping),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(await admin.rpc.connections.importSkill(mapping)).toEqual({
        imported: true,
      });
      expect(await admin.rpc.connections.importSkill(mapping)).toEqual({
        imported: false,
      });
      await expect(member.rpc.jobs.status({})).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      const pending = (await admin.rpc.jobs.status({})).jobs.filter(
        (j) => j.profileId === profileId,
      );
      expect(pending).toHaveLength(1);
      expect(pending[0]?.contactEmail).toBe(learner.email);
      await admin.rpc.jobs.control({
        id: pending[0]!.id,
        action: "acknowledge",
      });
      expect(
        (await admin.rpc.jobs.status({})).jobs.find(
          (j) => j.id === pending[0]!.id,
        )?.state,
      ).toBe("completed");
      expect((await member.rpc.account.session({}))?.verifiedEmail).toBe(
        learner.email,
      );
      expect((await member.rpc.account.users.getUserProfile({})).value.id).toBe(
        learner.userId,
      );
      await expect(
        other.rpc.account.dashboard.getDashboardStats({}),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(
        (await admin.rpc.content.admin.getRoles({})).value.some(
          (r) => r.name === "admin",
        ),
      ).toBe(true);
      for (const route of [
        "/api/admin/census?format=csv",
        "/api/admin/member-emails?format=csv",
        "/api/admin/talent/export",
      ]) {
        expect((await member.http(route)).status).toBe(403);
        const response = await admin.http(route);
        expect(response.status).toBe(200);
        expect(response.headers.get("content-type")).toContain("text/csv");
        expect(response.headers.get("cache-control")).toContain("no-store");
        await response.text();
      }
    }, 30_000);
  },
);
