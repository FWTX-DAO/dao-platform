import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "pg";
import { getTableConfig } from "drizzle-orm/pg-core";
import { talentProfiles } from "../packages/db/src/talent-schema";
import { generateId } from "../packages/shared/src/utils/id-generator";

const baseUrl = process.env.DAO_TEST_DATABASE_URL;
describe.skipIf(!baseUrl)("targeted platform migration", () => {
  const database = "dao_platform_test_" + generateId().replaceAll("-", "");
  const migrations = resolve("packages/db/src/migrations");
  let control: Client;
  let db: Client;
  let directory: string;
  let envFile: string;

  beforeAll(async () => {
    const url = new URL(baseUrl!);
    if (
      url.hostname !== "127.0.0.1" ||
      url.port !== "55433" ||
      url.pathname !== "/dao_referral_test"
    )
      throw new Error("Expected the isolated localhost DAO_TEST_DATABASE_URL");
    control = new Client({ connectionString: url.href });
    await control.connect();
    await control.query(`CREATE DATABASE "${database}" TEMPLATE template0`);
    url.pathname = "/" + database;
    db = new Client({ connectionString: url.href });
    await db.connect();
    for (const file of (await readdir(migrations))
      .filter((name) => /^000[0-4]_.*\.sql$/.test(name))
      .sort())
      await db.query(await Bun.file(join(migrations, file)).text());
    // Talent owns its own migration history. Model its published read contract
    // and email conflict target separately from the platform migration.
    const columns = getTableConfig(talentProfiles).columns.map(
      (col) => `"${col.name}" ${col.getSQLType()}`,
    );
    await db.query(`CREATE SCHEMA talent; CREATE TABLE talent.profiles (${columns.join(",")});
      CREATE UNIQUE INDEX ON talent.profiles (lower(email))`);
    directory = await mkdtemp(join(tmpdir(), "dao-platform-test-"));
    envFile = join(directory, "operations.env");
    await writeFile(envFile, `DATABASE_URL=${url.href}\n`, { mode: 0o600 });
  });

  afterAll(async () => {
    await db?.end();
    if (control) {
      try {
        await control.query(
          `DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`,
        );
      } finally {
        await control.end();
      }
    }
    if (directory) await rm(directory, { recursive: true, force: true });
  }, 30_000);

  function run(...args: string[]) {
    return Bun.spawnSync(
      [
        process.execPath,
        resolve("packages/db/src/referral-migration.ts"),
        ...(args.some((a) => a.startsWith("--feature="))
          ? []
          : ["--feature=platform"]),
        "--env=" + envFile,
        ...args,
      ],
      {
        cwd: directory,
        stderr: "pipe",
        stdout: "pipe",
      },
    );
  }

  test("plans read-only, checks baseline and digest, applies atomically once, preserves balance and ownership invariants", async () => {
    const [userId, memberId, boardId, taskId] = Array.from(
      { length: 4 },
      generateId,
    ) as [string, string, string, string];
    await db.query("INSERT INTO users(id,privy_did) VALUES ($1,$2)", [
      userId,
      "did:privy:" + userId,
    ]);
    await db.query(
      "INSERT INTO members(id,user_id,contribution_points,voting_power) VALUES($1,$2,24,7)",
      [memberId, userId],
    );
    const initial = run();
    expect(initial.stderr.toString()).toBe("");
    expect(initial.exitCode).toBe(0);
    const plan = JSON.parse(initial.stdout.toString());
    expect(plan.mode).toBe("read-only plan");
    expect(plan.baselineColumnsVerified).toBe(298);
    expect(
      (await db.query("select to_regnamespace('work') as s")).rows[0].s,
    ).toBeNull();
    for (const [sha, target] of [
      ["invalid", plan.target],
      [plan.sha256, "invalid"],
    ]) {
      const bad = run("--apply", "--sha256=" + sha, "--target=" + target);
      expect(bad.exitCode).toBe(1);
      expect(bad.stderr.toString()).toContain("exact --sha256 and --target");
    }
    const flags = [
      "--apply",
      "--sha256=" + plan.sha256,
      "--target=" + plan.target,
    ];
    await db.query("create schema work");
    expect(run(...flags).stderr.toString()).toContain("partial migration");
    await db.query("drop schema work");
    const result = run(...flags);
    expect(result.stderr.toString()).toBe("");
    expect(result.exitCode).toBe(0);
    expect(run(...flags).stderr.toString()).toContain("partial migration");
    expect(
      (
        await db.query(
          "select to_regclass('drizzle.__drizzle_migrations') as journal",
        )
      ).rows[0].journal,
    ).toBeNull();
    expect(
      (
        await db.query(
          "select source_key,points from public.point_awards where member_id=$1",
          [memberId],
        )
      ).rows,
    ).toEqual([{ source_key: "opening:" + memberId, points: 24 }]);
    expect(
      (
        await db.query("select voting_power from members where id=$1", [
          memberId,
        ])
      ).rows[0].voting_power,
    ).toBe(7);
    const increment = () =>
      db.query(
        "update public.members set contribution_points=contribution_points+1 where id=$1",
        [memberId],
      );
    await increment();
    expect(
      (
        await db.query(
          "select points from public.point_awards where kind='legacy_adjustment'",
        )
      ).rows,
    ).toEqual([{ points: 1 }]);
    await db.query("set role dao_platform_api");
    await expect(increment()).rejects.toThrow("Use the points ledger");
    await db.query("begin");
    await db.query("set local dao.points_writer='ledger'");
    const awardId = generateId();
    await db.query(
      "insert into point_awards(id,member_id,source_key,kind,points) values($1,$2,$1,'test',1)",
      [awardId, memberId],
    );
    await increment();
    await db.query("commit");
    await db.query("reset role");
    expect(
      (await db.query("select * from analytics.ledger_drift")).rowCount,
    ).toBe(0);
    const retirement = run("--feature=platform-points-cutover");
    expect(retirement.exitCode).toBe(0);
    const retirementPlan = JSON.parse(retirement.stdout.toString());
    const retireFlags = [
      "--feature=platform-points-cutover",
      "--apply",
      "--target=" + retirementPlan.target,
      "--sha256=" + retirementPlan.sha256,
    ];
    await db.query("update public.point_awards set points=2 where id=$1", [
      awardId,
    ]);
    await expect(increment()).rejects.toThrow("ledger drift");
    expect(run(...retireFlags).stderr.toString()).toContain("ledger drift");
    await db.query("update public.point_awards set points=1 where id=$1", [
      awardId,
    ]);
    expect(run(...retireFlags).exitCode).toBe(0);
    expect(run(...retireFlags).stderr.toString()).toContain(
      "absent or disabled",
    );
    expect(
      (
        await db.query(`SELECT has_column_privilege('dao_platform_jobs','public.membership_tiers','price_cents','SELECT') as pricing,
      has_column_privilege('dao_platform_jobs','public.membership_tiers','stripe_price_id','SELECT') as stripe,
      has_column_privilege('dao_platform_jobs','public.member_roles','is_active','UPDATE') as edit`)
      ).rows[0],
    ).toEqual({ pricing: true, stripe: false, edit: false });
    const grants =
      await db.query(`select has_table_privilege('dao_talent_intake','talent.profiles','INSERT') as insert,
      has_table_privilege('dao_talent_intake','talent.profiles','UPDATE') as update,
      has_table_privilege('dao_talent_intake','learn.enrollments','SELECT') as read_learning`);
    expect(grants.rows[0]).toEqual({
      insert: true,
      update: false,
      read_learning: false,
    });
    await db.query(
      "insert into work.boards(id,name,slug) values($1,'Test','test')",
      [boardId],
    );
    const insertTask = () =>
      db.query(
        "insert into work.tasks(id,board_id,creator_member_id,owner_member_id,title,position) values($1,$2,$3,$3,'Owned task',0)",
        [taskId, boardId, memberId],
      );
    await expect(insertTask()).rejects.toThrow("matching active owner");
    await db.query("begin");
    await insertTask();
    const assignment = () =>
      db.query(
        "insert into work.task_assignments(id,task_id,member_id,assigned_by) values ($1,$2,$3,$3)",
        [generateId(), taskId, memberId],
      );
    await assignment();
    await db.query("commit");
    await expect(assignment()).rejects.toThrow("task_one_active_owner");
    await expect(
      db.query(
        "update work.task_assignments set ended_at=now() where task_id=$1",
        [taskId],
      ),
    ).rejects.toThrow("matching active owner");
  }, 20000);
});
