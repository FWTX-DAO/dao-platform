import { Client, Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { getTableConfig } from "drizzle-orm/pg-core";
import { join, resolve } from "node:path";
import { readdir } from "node:fs/promises";
import { generateId } from "@utils/id-generator";
import { talentProfiles } from "@core/database/talent-schema";
import * as schema from "@core/database/schema";

// Each suite gets its own physical database. The legacy suite truncates rows
// in dao_referral_test and may be running concurrently.
export async function createPlatformTestDb(baseUrl: string) {
  const url = new URL(baseUrl);
  if (
    url.hostname !== "127.0.0.1" ||
    url.port !== "55433" ||
    url.pathname !== "/dao_referral_test"
  )
    throw new Error("Use the disposable local DAO_TEST_DATABASE_URL");
  const control = new Client({ connectionString: url.href });
  const name = "dao_platform_test_" + generateId().replaceAll("-", "");
  await control.connect();
  try {
    await control.query(`CREATE DATABASE "${name}" TEMPLATE template0`);
  } catch (err) {
    await control.end();
    throw err;
  }
  url.pathname = "/" + name;
  const pool = new Pool({ connectionString: url.href });
  async function dispose() {
    await pool.end();
    try {
      await control.query(`DROP DATABASE "${name}"`);
    } finally {
      await control.end();
    }
  }
  try {
    const columns = getTableConfig(talentProfiles).columns.map(
      (c) => `"${c.name}" ${c.getSQLType()}`,
    );
    await pool.query(
      `create schema talent;create table talent.profiles (${columns.join(",")});create unique index on talent.profiles(lower(email))`,
    );
    const migrations = resolve(
      import.meta.dir,
      "../../packages/db/src/migrations",
    );
    for (const file of (await readdir(migrations))
      .filter((f) => /^\d+_.*\.sql$/.test(f))
      .sort())
      await pool.query(await Bun.file(join(migrations, file)).text());
    return { db: drizzle(pool, { schema }), pool, dispose };
  } catch (err) {
    await dispose();
    throw err;
  }
}
